export const UPDATE_NOTICE_FRAME = "plugin.update_notice";
export const UPDATE_NOTICE_EVERY_MS = 24 * 60 * 60_000;
const STATES = new Set(["update_available", "update_needed", "too_old"]);
const MESSAGE_MAX = 300;
const COMMAND_MAX = 400;
const KEYS_KEPT = 20;
function plain(value, max) {
    if (typeof value !== "string")
        return "";
    return value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}
export function updateNoticeLine(frame) {
    if (typeof frame.state !== "string" || !STATES.has(frame.state))
        return undefined;
    const message = plain(frame.message, MESSAGE_MAX);
    if (!message)
        return undefined;
    const command = plain(frame.command, COMMAND_MAX);
    return command ? `${message} To update, run: ${command}` : message;
}
export function createUpdateNoticeLog(now = Date.now) {
    const written = new Map();
    return (frame) => {
        const line = updateNoticeLine(frame);
        if (!line)
            return undefined;
        const key = `${frame.state}|${plain(frame.latest, 64)}`;
        const at = now();
        const before = written.get(key);
        if (before !== undefined && at - before >= 0 && at - before < UPDATE_NOTICE_EVERY_MS)
            return undefined;
        written.delete(key);
        written.set(key, at);
        while (written.size > KEYS_KEPT)
            written.delete(written.keys().next().value);
        return line;
    };
}
