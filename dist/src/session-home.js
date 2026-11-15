import { createHash } from "node:crypto";
import { sharedMap } from "./shared-state.js";
export const SESSION_HOME_FRAME = "session.home";
export function sessionRef(sessionKey) {
    return createHash("sha256").update(sessionKey.trim().toLowerCase()).digest("hex").slice(0, 32);
}
export function sessionHomeFrame(agentId, sessionKey, channelId) {
    return { type: SESSION_HOME_FRAME, agent_id: agentId, session_ref: sessionRef(sessionKey), channel_id: channelId };
}
const OUTBOUND_KEEP_MS = 120_000;
const OUTBOUND_MAX = 200;
const outbound = sharedMap("sessionHome.outbound");
const outboundKey = (accountId, to, text) => `${(accountId ?? "default").trim().toLowerCase() || "default"}\u0000${to.trim()}\u0000${text}`;
export function rememberOutboundSession(event, now = Date.now()) {
    if (!event.sessionKey?.trim() || !event.to?.trim() || typeof event.text !== "string")
        return;
    const key = outboundKey(event.accountId, event.to, event.text);
    outbound.delete(key);
    outbound.set(key, { ref: sessionRef(event.sessionKey), at: now, ...(event.helper ? { helper: true } : {}) });
    for (const [kept, entry] of outbound) {
        if (outbound.size <= OUTBOUND_MAX && now - entry.at <= OUTBOUND_KEEP_MS)
            break;
        outbound.delete(kept);
    }
}
export function outboundSessionRef(event, now = Date.now()) {
    const entry = outbound.get(outboundKey(event.accountId, event.to, event.text));
    return entry && now - entry.at <= OUTBOUND_KEEP_MS ? entry.ref : undefined;
}
export function outboundFromHelper(event, now = Date.now()) {
    const entry = outbound.get(outboundKey(event.accountId, event.to, event.text));
    return entry !== undefined && now - entry.at <= OUTBOUND_KEEP_MS && entry.helper === true;
}
export function forgetOutboundSessions() {
    outbound.clear();
}
export const OPEN_WORK_MAX = 3;
const TITLE_MAX = 80;
const HOME_NAME_MAX = 60;
const BACKEND_ID = /^[A-Za-z0-9_-]{1,128}$/;
const oneLine = (value, max) => [...value.replace(/[\u0000-\u001f\u007f\s]+/gu, " ").trim()].slice(0, max).join("").trim();
export function parseOpenWork(value) {
    if (!Array.isArray(value))
        return undefined;
    const items = [];
    for (const raw of value) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw))
            continue;
        const { title, home_name: homeName, channel_id: channelId } = raw;
        if (typeof title !== "string" || typeof homeName !== "string")
            continue;
        const cleanTitle = oneLine(title, TITLE_MAX);
        const cleanHome = oneLine(homeName, HOME_NAME_MAX);
        if (!cleanTitle || !cleanHome)
            continue;
        items.push({
            title: cleanTitle, home_name: cleanHome,
            ...(typeof channelId === "string" && BACKEND_ID.test(channelId) ? { channel_id: channelId } : {}),
        });
        if (items.length === OPEN_WORK_MAX)
            break;
    }
    return items.length ? items : undefined;
}
export function openWorkLine(items, channelId) {
    const elsewhere = (items ?? []).filter((item) => item.channel_id !== channelId).slice(0, OPEN_WORK_MAX);
    if (elsewhere.length === 0)
        return undefined;
    return `Open work waiting on this person: ${elsewhere.map((item) => `${item.title} (home: ${item.home_name})`).join("; ")}.`;
}
