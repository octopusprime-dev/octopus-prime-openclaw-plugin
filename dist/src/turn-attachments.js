import { sharedMap } from "./shared-state.js";
export const MAX_MESSAGE_ATTACHMENTS = 10;
const REMEMBERED_MAX = 500;
const FILE_ID_MAX_CHARS = 128;
const pending = sharedMap("turnAttachments.pending");
const sent = sharedMap("turnAttachments.sent");
const keyOf = (where, ...more) => JSON.stringify([where.accountId, where.channelId, where.eventId, ...more]);
function keep(map, key, ids) {
    map.delete(key);
    map.set(key, ids);
    while (map.size > REMEMBERED_MAX)
        map.delete(map.keys().next().value);
}
const usable = (where) => Boolean(where.accountId && where.channelId && where.eventId);
export function attachedFileId(answer) {
    const attachment = answer.attachment;
    if (!attachment || typeof attachment !== "object" || Array.isArray(attachment))
        return undefined;
    const fileId = attachment.file_id;
    return typeof fileId === "string" && fileId && fileId.length <= FILE_ID_MAX_CHARS ? fileId : undefined;
}
export function rememberTurnAttachment(where, fileId) {
    if (!usable(where) || !fileId)
        return;
    const key = keyOf(where);
    const ids = pending.get(key) ?? [];
    if (!ids.includes(fileId))
        keep(pending, key, [...ids, fileId]);
}
export function turnAttachmentsFor(where) {
    if (!usable(where) || !where.outboundId)
        return [];
    const sentKey = keyOf(where, where.outboundId);
    const before = sent.get(sentKey);
    if (before)
        return [...before];
    const key = keyOf(where);
    const ids = pending.get(key);
    if (!ids?.length)
        return [];
    pending.delete(key);
    keep(sent, sentKey, ids);
    return [...ids];
}
export function forgetTurnAttachments(where) {
    pending.delete(keyOf(where));
}
export function replyAttachments(uploaded, made) {
    const all = [...new Set([...uploaded, ...made])];
    return { attachments: all.slice(0, MAX_MESSAGE_ATTACHMENTS), left: Math.max(0, all.length - MAX_MESSAGE_ATTACHMENTS) };
}
