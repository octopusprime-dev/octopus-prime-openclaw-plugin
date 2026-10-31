import { deleteSessionEntry } from "openclaw/plugin-sdk/session-store-runtime";
import { CHANNEL_HISTORY_TOOL } from "./channel-history.js";
export const SESSION_RESET_RECENT_MAX = 10;
export const SESSION_RESET_TEXT_MAX_CHARS = 4_000;
const RESET_ID = /^[A-Za-z0-9_-]{1,64}$/;
export const deleteOctopusSession = (params) => deleteSessionEntry(params);
export function parseSessionReset(raw) {
    if (!raw || typeof raw !== "object")
        return undefined;
    const value = raw;
    if (typeof value.id !== "string" || !RESET_ID.test(value.id))
        return undefined;
    if (typeof value.at !== "string" || !Number.isFinite(Date.parse(value.at)))
        return undefined;
    const reset = { id: value.id, at: value.at };
    const recent = parseRecentMessages(value.recent);
    if (recent)
        reset.recent = recent;
    return reset;
}
export function parseRecentMessages(raw) {
    if (!Array.isArray(raw))
        return undefined;
    return raw.slice(-SESSION_RESET_RECENT_MAX).flatMap((item) => {
        if (!item || typeof item !== "object")
            return [];
        const entry = item;
        if (typeof entry.sender !== "string" || typeof entry.text !== "string")
            return [];
        return [{
                sender: entry.sender.slice(0, 200),
                ...(typeof entry.time === "string" ? { time: entry.time.slice(0, 64) } : {}),
                text: entry.text.slice(0, SESSION_RESET_TEXT_MAX_CHARS),
                ...(entry.trimmed === true ? { trimmed: true } : {}),
            }];
    });
}
export function recentForAgent(recent) {
    return recent.map((item) => ({
        sender: item.sender,
        ...(item.time ? { time: item.time } : {}),
        text: item.trimmed ? `${item.text}\n[cut: the rest is in the conversation]` : item.text,
    }));
}
export function resetDue(reset, entry, applied) {
    if (applied === reset.id)
        return false;
    if (!entry || !entry.sessionId)
        return false;
    const began = typeof entry.sessionStartedAt === "number" ? entry.sessionStartedAt : entry.updatedAt;
    return !(typeof began === "number" && Number.isFinite(began) && began >= Date.parse(reset.at));
}
export async function applySessionReset(options) {
    const { reset, agentId, sessionKey } = options;
    const entry = options.readSessionEntry({ agentId, sessionKey });
    if (!resetDue(reset, entry, options.applied))
        return { applied: true, startsNew: !entry };
    const deleted = await options.deleteSessionEntry({
        agentId, sessionKey, archiveTranscript: true, ...(entry?.sessionId ? { expectedSessionId: entry.sessionId } : {}),
    });
    return { applied: deleted, startsNew: deleted };
}
export const SESSION_RESET_INSTRUCTION = "Your session for this Octopus Prime conversation was just started fresh. "
    + "The conversation itself is unchanged: everyone still has its whole history. Below are its last messages, "
    + `word for word, so you can pick up where it left off; read anything older with ${CHANNEL_HISTORY_TOOL}. `
    + "Don't post a recap or say you were reset; just answer the message.";
export function sessionHandoff(reset, startsNew) {
    if (!reset || !startsNew || !reset.recent)
        return undefined;
    return {
        label: "Octopus Prime fresh session",
        source: "octopus-prime",
        type: "session_reset",
        payload: {
            instruction: SESSION_RESET_INSTRUCTION,
            recent_messages: recentForAgent(reset.recent ?? []),
        },
    };
}
