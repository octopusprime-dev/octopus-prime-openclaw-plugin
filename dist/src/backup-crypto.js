import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, scrypt as scryptCallback, timingSafeEqual, } from "node:crypto";
import { promisify } from "node:util";
import { deflateRaw, deflateRawSync, inflateRawSync } from "node:zlib";
export const SCRYPT_N = 2 ** 17;
export const SCRYPT_R = 8;
export const SCRYPT_P = 1;
export const DATA_KEY_BYTES = 32;
export const RECOVERY_KEY_BYTES = 32;
export const PIECE_MAX_BYTES = 4 * 1024 * 1024;
export const PASSPHRASE_MIN_CHARS = 12;
const WRAP_AAD = Buffer.from("octopus-backup v1 dk-wrap", "utf8");
const INFO_CHUNK_ID = "octopus-backup v1 chunk-id";
const INFO_CHUNK_KEY = "octopus-backup v1 chunk-key";
const INFO_MANIFEST_KEY = "octopus-backup v1 manifest-key";
const INFO_KEY_ID = "octopus-backup v1 key-id";
const INFO_RECOVERY = "octopus-backup v1 recovery-wrap";
const RECOVERY_CHECK = "octopus-backup v1 recovery-check";
const FORMAT_VERSION = 0x01;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const SALT_BYTES = 16;
const MANIFEST_PLAIN_MAX = 1024 * 1024 * 1024;
export class BackupKeyError extends Error {
    constructor(message = "That's the wrong passphrase or recovery key for this backup.") {
        super(message);
    }
}
export class BackupIntegrityError extends Error {
}
const b64 = (bytes) => bytes.toString("base64");
const deflateRawAsync = promisify(deflateRaw);
function subkey(key, info, salt = Buffer.alloc(0)) {
    return Buffer.from(hkdfSync("sha256", key, salt, Buffer.from(info, "utf8"), 32));
}
function checkDataKey(dk) {
    if (!Buffer.isBuffer(dk) || dk.length !== DATA_KEY_BYTES)
        throw new Error("A backup data key is 32 bytes");
}
export function newDataKey() {
    return randomBytes(DATA_KEY_BYTES);
}
export function keyIdOf(dk) {
    checkDataKey(dk);
    return createHmac("sha256", subkey(dk, INFO_KEY_ID)).update("key-id").digest("hex").slice(0, 32);
}
export function deriveKeys(dk) {
    checkDataKey(dk);
    return Object.freeze({
        chunkId: subkey(dk, INFO_CHUNK_ID),
        chunkKey: subkey(dk, INFO_CHUNK_KEY),
        manifestKey: subkey(dk, INFO_MANIFEST_KEY),
        keyId: keyIdOf(dk),
    });
}
export function sha256Hex(bytes) {
    return createHash("sha256").update(bytes).digest("hex");
}
function seal(key, plain, aad) {
    const nonce = randomBytes(NONCE_BYTES);
    const cipher = createCipheriv("aes-256-gcm", key, nonce);
    cipher.setAAD(aad);
    const body = Buffer.concat([cipher.update(plain), cipher.final()]);
    return Buffer.concat([nonce, body, cipher.getAuthTag()]);
}
function unseal(key, nonce, body, tag, aad) {
    const decipher = createDecipheriv("aes-256-gcm", key, nonce);
    decipher.setAAD(aad);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(body), decipher.final()]);
}
function sealCompressed(key, compressed, aad) {
    return Buffer.concat([Buffer.from([FORMAT_VERSION]), seal(key, compressed, aad)]);
}
function sealObject(key, plain, aad) {
    return sealCompressed(key, deflateRawSync(plain), aad);
}
function openObject(key, sealed, aad, maxPlain, what) {
    if (!Buffer.isBuffer(sealed) || sealed.length < 1 + NONCE_BYTES + TAG_BYTES || sealed[0] !== FORMAT_VERSION) {
        throw new BackupIntegrityError(`${what} is not in a format this plugin reads`);
    }
    let compressed;
    try {
        compressed = unseal(key, sealed.subarray(1, 1 + NONCE_BYTES), sealed.subarray(1 + NONCE_BYTES, sealed.length - TAG_BYTES), sealed.subarray(sealed.length - TAG_BYTES), aad);
    }
    catch {
        throw new BackupIntegrityError(`${what} failed its integrity check (changed, swapped or cut)`);
    }
    try {
        return inflateRawSync(compressed, { maxOutputLength: maxPlain });
    }
    catch {
        throw new BackupIntegrityError(`${what} could not be unpacked`);
    }
}
export function chunkIdOf(keys, piece) {
    return createHmac("sha256", keys.chunkId).update(piece).digest("hex");
}
export function encryptChunk(keys, piece, id = chunkIdOf(keys, piece)) {
    if (piece.length > PIECE_MAX_BYTES)
        throw new Error("A backup piece is at most 4 MiB");
    const bytes = sealObject(keys.chunkKey, piece, Buffer.from(id, "ascii"));
    return { id, bytes, size: bytes.length, sha256: sha256Hex(bytes) };
}
export async function sealChunk(keys, piece, id = chunkIdOf(keys, piece)) {
    if (piece.length > PIECE_MAX_BYTES)
        throw new Error("A backup piece is at most 4 MiB");
    const bytes = sealCompressed(keys.chunkKey, await deflateRawAsync(piece), Buffer.from(id, "ascii"));
    return { id, bytes, size: bytes.length, sha256: sha256Hex(bytes) };
}
export function decryptChunk(keys, id, sealed) {
    const piece = openObject(keys.chunkKey, sealed, Buffer.from(id, "ascii"), PIECE_MAX_BYTES, "A backup piece");
    const again = Buffer.from(chunkIdOf(keys, piece), "ascii");
    const asked = Buffer.from(id, "ascii");
    if (again.length !== asked.length || !timingSafeEqual(again, asked)) {
        throw new BackupIntegrityError("A backup piece is not the one asked for");
    }
    return piece;
}
export function encryptManifest(keys, snapshotId, plain) {
    return sealObject(keys.manifestKey, plain, Buffer.from(snapshotId, "utf8"));
}
export function decryptManifest(keys, snapshotId, sealed) {
    return openObject(keys.manifestKey, sealed, Buffer.from(snapshotId, "utf8"), MANIFEST_PLAIN_MAX, "The backup's file list");
}
export function passphraseProblem(passphrase) {
    if ([...passphrase.normalize("NFC")].length < PASSPHRASE_MIN_CHARS) {
        return `A backup passphrase needs at least ${PASSPHRASE_MIN_CHARS} characters.`;
    }
    return null;
}
function scryptKey(passphrase, salt, n, r, p) {
    return new Promise((resolve, reject) => {
        scryptCallback(Buffer.from(passphrase.normalize("NFC"), "utf8"), salt, 32, { N: n, r, p, maxmem: 256 * n * r * p + 1024 * 1024 }, (error, key) => (error ? reject(error) : resolve(key)));
    });
}
function recoveryWrapKey(recoveryKey, salt) {
    if (!Buffer.isBuffer(recoveryKey) || recoveryKey.length !== RECOVERY_KEY_BYTES)
        throw new Error("A recovery key is 32 bytes");
    return subkey(recoveryKey, INFO_RECOVERY, salt);
}
function wrap(key, dk) {
    const sealed = seal(key, dk, WRAP_AAD);
    return { nonce: b64(sealed.subarray(0, NONCE_BYTES)), data: b64(sealed.subarray(NONCE_BYTES)) };
}
function unwrap(key, wrapped) {
    const nonce = Buffer.from(wrapped.nonce, "base64");
    const data = Buffer.from(wrapped.data, "base64");
    if (nonce.length !== NONCE_BYTES || data.length !== DATA_KEY_BYTES + TAG_BYTES)
        throw new BackupKeyError();
    try {
        return unseal(key, nonce, data.subarray(0, DATA_KEY_BYTES), data.subarray(DATA_KEY_BYTES), WRAP_AAD);
    }
    catch {
        throw new BackupKeyError();
    }
}
export async function passphraseWrap(dk, passphrase, options = {}) {
    checkDataKey(dk);
    const problem = passphraseProblem(passphrase);
    if (problem)
        throw new Error(problem);
    const n = options.n ?? SCRYPT_N;
    const salt = randomBytes(SALT_BYTES);
    const key = await scryptKey(passphrase, salt, n, SCRYPT_R, SCRYPT_P);
    return { kdf: { name: "scrypt", n, r: SCRYPT_R, p: SCRYPT_P, salt: b64(salt) }, passphrase: wrap(key, dk) };
}
export function recoveryWrap(dk, recoveryKey) {
    checkDataKey(dk);
    const salt = randomBytes(SALT_BYTES);
    return { salt: b64(salt), ...wrap(recoveryWrapKey(recoveryKey, salt), dk) };
}
export async function buildEnvelope(dk, passphrase, recoveryKey, options = {}) {
    const byPassphrase = await passphraseWrap(dk, passphrase, options);
    return { v: 1, key_id: keyIdOf(dk), ...byPassphrase, recovery: recoveryWrap(dk, recoveryKey) };
}
export async function rewrapEnvelope(envelope, dk, passphrase, options = {}) {
    if (keyIdOf(dk) !== envelope.key_id)
        throw new BackupKeyError("This key isn't the backup's key.");
    const byPassphrase = await passphraseWrap(dk, passphrase, options);
    return {
        v: 1, key_id: envelope.key_id, ...byPassphrase,
        recovery: options.recoveryKey ? recoveryWrap(dk, options.recoveryKey) : { ...envelope.recovery },
    };
}
const isRecord = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isText = (value) => typeof value === "string" && value.length > 0 && value.length <= 1024;
export function checkedEnvelope(value) {
    const bad = () => new Error("This backup's key envelope can't be read");
    if (!isRecord(value) || value.v !== 1 || typeof value.key_id !== "string" || !/^[0-9a-f]{32}$/.test(value.key_id))
        throw bad();
    const { kdf, passphrase, recovery } = value;
    if (!isRecord(kdf) || kdf.name !== "scrypt" || !isText(kdf.salt))
        throw bad();
    for (const [name, low, high] of [["n", 2 ** 10, 2 ** 20], ["r", 1, 32], ["p", 1, 16]]) {
        const number = kdf[name];
        if (typeof number !== "number" || !Number.isSafeInteger(number) || number < low || number > high)
            throw bad();
    }
    if (!Number.isInteger(Math.log2(kdf.n)))
        throw bad();
    if (!isRecord(passphrase) || !isText(passphrase.nonce) || !isText(passphrase.data))
        throw bad();
    if (!isRecord(recovery) || !isText(recovery.salt) || !isText(recovery.nonce) || !isText(recovery.data))
        throw bad();
    return {
        v: 1, key_id: value.key_id,
        kdf: { name: "scrypt", n: kdf.n, r: kdf.r, p: kdf.p, salt: kdf.salt },
        passphrase: { nonce: passphrase.nonce, data: passphrase.data },
        recovery: { salt: recovery.salt, nonce: recovery.nonce, data: recovery.data },
    };
}
export async function openEnvelope(value, secret) {
    const envelope = checkedEnvelope(value);
    let dk;
    if ("passphrase" in secret) {
        const salt = Buffer.from(envelope.kdf.salt, "base64");
        const key = await scryptKey(secret.passphrase, salt, envelope.kdf.n, envelope.kdf.r, envelope.kdf.p);
        dk = unwrap(key, envelope.passphrase);
    }
    else {
        dk = unwrap(recoveryWrapKey(secret.recoveryKey, Buffer.from(envelope.recovery.salt, "base64")), envelope.recovery);
    }
    if (keyIdOf(dk) !== envelope.key_id)
        throw new BackupKeyError("This backup's key doesn't match its key id.");
    return dk;
}
export async function openEnvelopeWithTyped(value, typed) {
    if (looksLikeRecoveryKey(typed)) {
        try {
            return await openEnvelope(value, { recoveryKey: parseRecoveryKey(typed) });
        }
        catch (error) {
            if (!(error instanceof BackupKeyError) && !(error instanceof RecoveryKeyFormatError))
                throw error;
        }
    }
    return openEnvelope(value, { passphrase: typed });
}
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const RECOVERY_PREFIX = "OPRK1";
const DATA_CHARS = 52;
const CHECK_CHARS = 4;
export class RecoveryKeyFormatError extends Error {
    constructor(message = "That isn't a recovery key: check it for typos.") {
        super(message);
    }
}
function base32(bytes, chars) {
    let bits = 0, value = 0, out = "";
    for (const byte of bytes) {
        value = (value << 8) | byte;
        bits += 8;
        while (bits >= 5) {
            out += CROCKFORD[(value >>> (bits - 5)) & 31];
            bits -= 5;
        }
        value &= (1 << bits) - 1;
    }
    if (bits > 0)
        out += CROCKFORD[(value << (5 - bits)) & 31];
    return out.slice(0, chars);
}
function checksum(key) {
    const digest = createHash("sha256").update(RECOVERY_CHECK, "utf8").update(key).digest();
    return base32(digest.subarray(0, 3), CHECK_CHARS);
}
export function newRecoveryKey() {
    return randomBytes(RECOVERY_KEY_BYTES);
}
export function formatRecoveryKey(key) {
    if (!Buffer.isBuffer(key) || key.length !== RECOVERY_KEY_BYTES)
        throw new Error("A recovery key is 32 bytes");
    const text = base32(key, DATA_CHARS) + checksum(key);
    return [RECOVERY_PREFIX, ...text.match(/.{4}/g)].join("-");
}
function normalizedRecoveryText(text) {
    let squeezed = text.toUpperCase().replace(/[\s\-_.]/g, "");
    if (squeezed.length === RECOVERY_PREFIX.length + DATA_CHARS + CHECK_CHARS && /^[O0]PRK[1IL]/.test(squeezed)) {
        squeezed = squeezed.slice(RECOVERY_PREFIX.length);
    }
    return squeezed.replace(/[IL]/g, "1").replace(/O/g, "0");
}
export function looksLikeRecoveryKey(text) {
    return /^[0-9A-HJKMNP-TV-Z]{56}$/.test(normalizedRecoveryText(text));
}
export function parseRecoveryKey(text) {
    const normalized = normalizedRecoveryText(text);
    if (!/^[0-9A-HJKMNP-TV-Z]{56}$/.test(normalized))
        throw new RecoveryKeyFormatError();
    let bits = 0, value = 0;
    const bytes = [];
    for (const char of normalized.slice(0, DATA_CHARS)) {
        value = (value << 5) | CROCKFORD.indexOf(char);
        bits += 5;
        if (bits >= 8) {
            bytes.push((value >>> (bits - 8)) & 0xff);
            bits -= 8;
            value &= (1 << bits) - 1;
        }
    }
    if (bytes.length !== RECOVERY_KEY_BYTES || value !== 0)
        throw new RecoveryKeyFormatError();
    const key = Buffer.from(bytes);
    if (checksum(key) !== normalized.slice(DATA_CHARS))
        throw new RecoveryKeyFormatError();
    return key;
}
export function recoveryKeyLastGroup(formatted) {
    return formatted.slice(-CHECK_CHARS);
}
export function confirmsLastGroup(formatted, typed) {
    const want = recoveryKeyLastGroup(formatted);
    const got = typed.toUpperCase().replace(/[\s\-]/g, "").replace(/[IL]/g, "1").replace(/O/g, "0");
    return got === want;
}
