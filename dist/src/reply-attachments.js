import { statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MAX_REPLY_FILE_BYTES } from "./reply-media.js";
const ATTACHMENT_FIELDS = [
    "mediaUrl",
    "mediaUrls",
    "attachments",
    "trustedLocalMedia",
    "sensitiveMedia",
    "audioAsVoice",
    "videoAsNote",
];
function named(value) {
    return typeof value === "string" && value.trim() ? value.trim() : undefined;
}
export function attachmentCount(payload) {
    const files = new Set();
    for (const url of [payload.mediaUrl, ...(Array.isArray(payload.mediaUrls) ? payload.mediaUrls : [])]) {
        const name = named(url);
        if (name)
            files.add(name);
    }
    let unnamed = 0;
    for (const attachment of Array.isArray(payload.attachments) ? payload.attachments : []) {
        if (!attachment || typeof attachment !== "object")
            continue;
        const name = named(attachment.url) ?? named(attachment.mediaUrl) ?? named(attachment.path) ?? named(attachment.filePath);
        if (name)
            files.add(name);
        else
            unnamed += 1;
    }
    return files.size > 0 ? files.size : unnamed;
}
export function attachmentsNote(count) {
    return `(${count} attachment${count === 1 ? "" : "s"} couldn't be delivered in Octopus.)`;
}
const TRAILING_NOTE = /(?:^|\n\n)\((\d+) attachments? couldn't be delivered in Octopus\.\)$/;
export function withAttachmentsNote(text, count) {
    if (count === 0)
        return text;
    const earlier = TRAILING_NOTE.exec(text);
    if (earlier) {
        const before = text.slice(0, earlier.index);
        const note = attachmentsNote(Number(earlier[1]) + count);
        return before ? `${before}\n\n${note}` : note;
    }
    const note = attachmentsNote(count);
    const gap = text.endsWith("\n\n") ? "" : text.endsWith("\n") ? "\n" : "\n\n";
    return text.trim() ? `${text}${gap}${note}` : note;
}
const SHRUNK_IMAGES = /\.(?:jpe?g|png|webp)$/i;
const COPIED_KINDS = new RegExp("\\.(?:jpe?g|png|gif|webp|bmp|tiff?|heic|heif|avif"
    + "|mp3|m4a|aac|wav|ogg|oga|opus|flac|weba|mp4|m4v|mov|webm|mkv|avi"
    + "|pdf|docx?|xlsx?|xlsm|pptx?|zip|gz|tgz|7z|tar|txt|md|csv|json|ya?ml)$", "i");
function localPath(source) {
    if (/^file:/i.test(source)) {
        try {
            return fileURLToPath(source);
        }
        catch {
            return undefined;
        }
    }
    if (source === "~" || source.startsWith("~/"))
        return path.join(homedir(), source.slice(1));
    return path.isAbsolute(source) ? source : undefined;
}
function copyable(source) {
    const file = localPath(source);
    if (file === undefined)
        return true;
    if (!COPIED_KINDS.test(file))
        return false;
    try {
        const stats = statSync(file);
        return stats.isFile() && (stats.size <= MAX_REPLY_FILE_BYTES || SHRUNK_IMAGES.test(file));
    }
    catch {
        return false;
    }
}
export function withoutAttachments(payload) {
    const text = typeof payload.text === "string" ? payload.text : "";
    const sources = [payload.mediaUrl, ...(Array.isArray(payload.mediaUrls) ? payload.mediaUrls : [])]
        .flatMap((url) => (named(url) ? [named(url)] : []));
    const left = new Set(sources.filter((source) => !copyable(source)));
    if (sources.length > 0 && left.size < new Set(sources).size) {
        if (left.size === 0)
            return payload;
        const sent = (url) => !(named(url) && left.has(named(url)));
        const narrowed = { ...payload, text: withAttachmentsNote(text, left.size) };
        if (!sent(payload.mediaUrl))
            delete narrowed.mediaUrl;
        if (Array.isArray(payload.mediaUrls))
            narrowed.mediaUrls = payload.mediaUrls.filter(sent);
        if (Array.isArray(payload.attachments)) {
            narrowed.attachments = payload.attachments.filter((attachment) => !attachment || typeof attachment !== "object"
                || sent(named(attachment.url) ?? named(attachment.mediaUrl) ?? named(attachment.path) ?? named(attachment.filePath)));
        }
        return narrowed;
    }
    const count = attachmentCount(payload);
    if (count === 0)
        return payload;
    const kept = { ...payload };
    for (const field of ATTACHMENT_FIELDS)
        delete kept[field];
    return { ...kept, text: withAttachmentsNote(text, count) };
}
