export const MAX_REPLY_FILES = 5;
export const MAX_REPLY_FILE_BYTES = 5 * 1024 * 1024;
function named(value) {
    return typeof value === "string" && value.trim() ? value.trim() : undefined;
}
export function replyMediaUrls(payload) {
    const urls = [];
    for (const url of [payload.mediaUrl, ...(Array.isArray(payload.mediaUrls) ? payload.mediaUrls : [])]) {
        const name = named(url);
        if (name && !urls.includes(name))
            urls.push(name);
    }
    return urls;
}
export const loadReplyFile = async (mediaUrl, access) => {
    const [{ loadWebMediaRaw }, { buildOutboundMediaLoadOptions }] = await Promise.all([
        import("openclaw/plugin-sdk/web-media"),
        import("openclaw/plugin-sdk/media-runtime"),
    ]);
    const loaded = await loadWebMediaRaw(mediaUrl, buildOutboundMediaLoadOptions({
        maxBytes: MAX_REPLY_FILE_BYTES,
        ...(access.mediaAccess ? { mediaAccess: access.mediaAccess } : {}),
        ...(access.mediaLocalRoots ? { mediaLocalRoots: access.mediaLocalRoots } : {}),
        ...(access.mediaReadFile ? { mediaReadFile: access.mediaReadFile } : {}),
    }));
    if (loaded.buffer.byteLength > MAX_REPLY_FILE_BYTES)
        throw new Error("The file is larger than 5 MB");
    return { buffer: loaded.buffer, contentType: loaded.contentType, fileName: loaded.fileName };
};
