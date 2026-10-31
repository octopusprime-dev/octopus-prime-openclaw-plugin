export const INBOUND_PICTURE_TYPES = new Set([
    "image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif",
]);
export const MAX_INBOUND_PICTURE_BYTES = 25 * 1024 * 1024;
export const MAX_INBOUND_PICTURES = 5;
export const INBOUND_PICTURE_TIMEOUT_MS = 30_000;
const FILE_ID = /^[A-Za-z0-9_-]{1,128}$/;
export function parseInboundPictures(value) {
    if (!Array.isArray(value))
        return undefined;
    const pictures = [];
    const seen = new Set();
    for (const entry of value) {
        if (pictures.length >= MAX_INBOUND_PICTURES)
            break;
        if (!entry || typeof entry !== "object")
            continue;
        const { id, name, content_type: type, size } = entry;
        if (typeof id !== "string" || !FILE_ID.test(id) || seen.has(id))
            continue;
        if (typeof type !== "string" || !INBOUND_PICTURE_TYPES.has(type.toLowerCase()))
            continue;
        if (typeof size !== "number" || !Number.isSafeInteger(size) || size < 0)
            continue;
        seen.add(id);
        pictures.push({
            id,
            name: typeof name === "string" && name.trim() ? name.trim().slice(0, 255) : "picture",
            content_type: type.toLowerCase(),
            size,
        });
    }
    return pictures.length > 0 ? pictures : undefined;
}
function mediaType(response) {
    return (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
}
class TooLarge extends Error {
}
async function cappedBody(response, limit) {
    const declared = Number(response.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > limit) {
        await response.body?.cancel().catch(() => undefined);
        throw new TooLarge();
    }
    if (!response.body)
        return Buffer.alloc(0);
    const reader = response.body.getReader();
    const pieces = [];
    let total = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done)
            break;
        total += value.byteLength;
        if (total > limit) {
            await reader.cancel().catch(() => undefined);
            throw new TooLarge();
        }
        pieces.push(value);
    }
    return Buffer.concat(pieces, total);
}
export async function loadInboundPictures(params) {
    const media = [];
    const missing = [];
    const count = params.pictures.length;
    for (const [index, picture] of params.pictures.entries()) {
        if (params.signal?.aborted)
            throw new Error("Octopus dispatch was cancelled");
        const said = (reason) => params.warn?.(`picture ${index + 1} of ${count} of event ${params.eventId} was not given to the agent: ${reason}`);
        if (picture.size > MAX_INBOUND_PICTURE_BYTES) {
            missing.push({ name: picture.name, reason: "too_large" });
            said("it is larger than 25 MB");
            continue;
        }
        const timeout = AbortSignal.timeout(params.timeoutMs ?? INBOUND_PICTURE_TIMEOUT_MS);
        const signal = params.signal ? AbortSignal.any([params.signal, timeout]) : timeout;
        try {
            const response = await params.download(picture, signal);
            if (!response.ok) {
                await response.body?.cancel().catch(() => undefined);
                throw new Error(`the backend answered ${response.status}`);
            }
            const type = mediaType(response) || picture.content_type;
            if (!INBOUND_PICTURE_TYPES.has(type)) {
                await response.body?.cancel().catch(() => undefined);
                throw new Error("the backend did not answer a picture");
            }
            const buffer = await cappedBody(response, MAX_INBOUND_PICTURE_BYTES);
            const saved = await params.save(buffer, type, MAX_INBOUND_PICTURE_BYTES, picture.name);
            media.push({
                path: saved.path,
                url: saved.path,
                contentType: saved.contentType || type,
                kind: "image",
                fileName: picture.name,
                sizeBytes: buffer.byteLength,
                messageId: params.eventId,
            });
        }
        catch (error) {
            if (params.signal?.aborted)
                throw new Error("Octopus dispatch was cancelled");
            const tooLarge = error instanceof TooLarge;
            missing.push({ name: picture.name, reason: tooLarge ? "too_large" : "unavailable" });
            said(tooLarge ? "it is larger than 25 MB" : error instanceof Error && error.name === "TimeoutError"
                ? "the download took too long" : error instanceof Error ? error.message : "it could not be downloaded");
        }
    }
    return { media, missing };
}
export function missingPicturesNote(missing) {
    if (missing.length === 0)
        return undefined;
    const names = missing.map((item) => `"${item.name}"${item.reason === "too_large" ? " (over 25 MB)" : ""}`).join(", ");
    const one = missing.length === 1;
    return `${one ? "A picture" : `${missing.length} pictures`} shared with this message ${one ? "isn't" : "aren't"} shown to you as ${one ? "an image" : "images"}: ${names}. Read ${one ? "it" : "them"} from the link${one ? "" : "s"} above.`;
}
export function withMissingPicturesNote(body, missing) {
    const note = missingPicturesNote(missing);
    if (!note)
        return body;
    return body ? `${body}\n\n${note}` : note;
}
