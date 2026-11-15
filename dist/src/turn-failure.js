import { createHash } from "node:crypto";
import { OUTBOUND_ID_MAX_LENGTH } from "./reply-parts.js";
export const TURN_FAILED_NOTICE = "turn_failed";
export const TURN_SILENT_FRAME = "turn.silent";
export function turnSilentFrame(frame) {
    return { type: TURN_SILENT_FRAME, event_id: frame.event_id, channel_id: frame.channel_id, agent_id: frame.agent_id, reason: "no_reply" };
}
const TEMPORARY_TEXT = "Something went wrong on my side — please send that again.";
const SETUP_TEXT = "My Octopus Prime setup needs attention — the workspace owner needs to check it.";
export const TURN_FAILED_TEXT = {
    rate_limit: "I'm at my usage limit right now — try again in a few minutes.",
    temporary: TEMPORARY_TEXT,
    ai_account: SETUP_TEXT,
    setup: SETUP_TEXT,
    busy: "I was still working on an earlier message — please send that again in a moment.",
    context_full: "This conversation got too long for my AI model — please send that again. If it keeps happening, the workspace owner needs to check the agent's model.",
    unknown: TEMPORARY_TEXT,
};
export function turnFailedOutboundId(eventId, attempt) {
    const named = attempt !== undefined && attempt > 1 ? `${eventId}:${attempt}` : eventId;
    const id = `turn-failed:${named}`;
    if (id.length <= OUTBOUND_ID_MAX_LENGTH)
        return id;
    return `turn-failed:${createHash("sha256").update(named).digest("hex")}`;
}
export const HELD_FOR_REVIEW = "held_for_review";
export const HELD_REPLY_RESULT = "Octopus didn't post this reply: it was held for review.";
export const HELD_REPLY_NOTICE = "My last reply was held for review and wasn't posted.";
export function heldNoticeOutboundId(outboundId) {
    const id = `held-notice:${outboundId}`;
    if (id.length <= OUTBOUND_ID_MAX_LENGTH)
        return id;
    return `held-notice:${createHash("sha256").update(outboundId).digest("hex")}`;
}
const ACCOUNT_REASONS = new Set(["billing", "auth", "auth_permanent", "session_expired"]);
const SETUP_REASONS = new Set(["model_not_found"]);
const TEMPORARY_REASONS = new Set(["overloaded", "server_error", "timeout", "empty_response", "tls_certificate"]);
const CONTEXT_REASONS = new Set(["context_overflow"]);
const ACCOUNT_STATUS = new Set([401, 402, 403]);
const TEMPORARY_STATUS = new Set([408, 425, 500, 502, 503, 504, 529]);
const CORE_RATE_LIMIT_WORDS = /needs a short break|can't accept more requests|is asking us to slow down|AI services are busy/i;
const BILLING_WORDS = /billing|insufficient[ _](?:quota|credit|balance|funds)|exceeded your current quota|credit balance|out of credits|payment required/i;
const ACCOUNT_WORDS = /billing|insufficient[ _](?:quota|credit|balance|funds)|exceeded your current quota|credit balance|out of credits|payment required|api[ _-]?key|unauthori[sz]ed|authenticat|oauth|re-?auth|sign[ -]?in|log[ -]?in|credentials? (?:expired|invalid|revoked)|token (?:expired|revoked)|\b40[12]\b/i;
const SETUP_WORDS = /model (?:was )?not found|unknown model|no model (?:is )?(?:configured|selected|set)|isn't set up yet|not set up yet/i;
const RATE_LIMIT_WORDS = /rate[ -]?limit|too many requests|usage limit|hit your (?:[\w-]+ ){0,3}limit|(?:session|hourly|daily|weekly|monthly|\d+-hour) limit|limit (?:reached|exceeded|exhausted)|\b429\b/i;
const TEMPORARY_WORDS = /timed? ?out|timeout|no output for|stalled|stopped making progress|interrupted|aborted|overloaded|at capacity|temporar|service unavailable|currently unavailable|try again (?:later|shortly)|econnreset|econnrefused|etimedout|socket hang up|network|\b(?:50[0234]|529)\b/i;
const CORE_BUSY_REPLIES = [
    "⚠️ Previous run is still shutting down.",
    "This message was not queued because the session queue is full.",
];
const BUSY_WORDS = /previous run is still shutting down|session queue is full/i;
const CONTEXT_WORDS = /context overflow|context (?:is )?too (?:large|long)|prompt (?:is )?too (?:large|long)|maximum context length|context[ _](?:length|window)[ _](?:exceeded|too)|context_length_exceeded/i;
export function isCoreBusyReply(text) {
    return CORE_BUSY_REPLIES.some((reply) => text.startsWith(reply));
}
function record(value) {
    return value && typeof value === "object" ? value : undefined;
}
function errorChain(error) {
    const chain = [];
    const queue = [error];
    const seen = new Set();
    while (queue.length > 0 && chain.length < 12) {
        const next = record(queue.shift());
        if (!next || seen.has(next))
            continue;
        seen.add(next);
        chain.push(next);
        queue.push(next.cause, next.error, ...(Array.isArray(next.errors) ? next.errors : []));
    }
    return chain;
}
function textCause(text) {
    if (BUSY_WORDS.test(text))
        return "busy";
    if (CONTEXT_WORDS.test(text))
        return "context_full";
    if (CORE_RATE_LIMIT_WORDS.test(text))
        return "rate_limit";
    if (ACCOUNT_WORDS.test(text))
        return "ai_account";
    if (SETUP_WORDS.test(text))
        return "setup";
    if (RATE_LIMIT_WORDS.test(text))
        return "rate_limit";
    if (TEMPORARY_WORDS.test(text))
        return "temporary";
    return undefined;
}
export function classifyTurnFailure(error, failureText) {
    const chain = errorChain(error);
    for (const entry of chain) {
        const reason = typeof entry.reason === "string" ? entry.reason : undefined;
        const status = typeof entry.status === "number" ? entry.status
            : typeof entry.statusCode === "number" ? entry.statusCode : undefined;
        const message = typeof entry.message === "string" ? entry.message : "";
        if (reason && ACCOUNT_REASONS.has(reason))
            return "ai_account";
        if (reason && SETUP_REASONS.has(reason))
            return "setup";
        if (reason && CONTEXT_REASONS.has(reason))
            return "context_full";
        if (reason === "rate_limit" || status === 429)
            return BILLING_WORDS.test(message) ? "ai_account" : "rate_limit";
        if (reason && TEMPORARY_REASONS.has(reason))
            return "temporary";
        if (status !== undefined && ACCOUNT_STATUS.has(status))
            return "ai_account";
        if (status !== undefined && TEMPORARY_STATUS.has(status))
            return "temporary";
        if (entry.name === "TimeoutError" || entry.code === "ETIMEDOUT")
            return "temporary";
    }
    for (const entry of chain) {
        const cause = typeof entry.message === "string" ? textCause(entry.message) : undefined;
        if (cause)
            return cause;
    }
    return (failureText ? textCause(failureText) : undefined) ?? "unknown";
}
const MAX_RETRY_AFTER_S = 7 * 86_400;
const UNIT_SECONDS = { s: 1, m: 60, h: 3_600, d: 86_400 };
const EPOCH_WORDS = /limit reached\|(\d{10})\b/i;
const RESET_WORDS = /\bresets?\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*\(([A-Za-z][\w+-]*(?:\/[\w+-]+)*)\)/i;
const WAIT_WORDS = /\b(?:try again in|retry[ -]after:?)\s*~?\s*(\d+(?:\.\d+)?)(?:\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d)\b|(?!\s*[A-Za-z]))/i;
function untilReset(match, now) {
    const half = match[3]?.toLowerCase();
    const minute = Number(match[2] ?? 0);
    let hour = Number(match[1]);
    if (minute > 59 || (half ? hour < 1 || hour > 12 : hour > 23))
        return undefined;
    if (half)
        hour = (hour % 12) + (half === "pm" ? 12 : 0);
    let parts;
    try {
        parts = new Intl.DateTimeFormat("en-US", {
            timeZone: match[4], hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit",
        }).formatToParts(now);
    }
    catch {
        return undefined;
    }
    const part = (type) => Number(parts.find((entry) => entry.type === type)?.value);
    const current = part("hour") * 3_600 + part("minute") * 60 + part("second");
    if (!Number.isFinite(current))
        return undefined;
    return (hour * 3_600 + minute * 60 - current + 86_400) % 86_400;
}
export function retryAfterSeconds(text, now = Date.now()) {
    let seconds;
    const epoch = EPOCH_WORDS.exec(text);
    const reset = RESET_WORDS.exec(text);
    const wait = WAIT_WORDS.exec(text);
    if (epoch)
        seconds = Number(epoch[1]) - now / 1_000;
    else if (reset)
        seconds = untilReset(reset, now);
    else if (wait)
        seconds = Number(wait[1]) * UNIT_SECONDS[(wait[2] ?? "s")[0].toLowerCase()];
    return seconds !== undefined && seconds >= 1 && seconds <= MAX_RETRY_AFTER_S ? Math.ceil(seconds) : undefined;
}
function failureWords(error, failureText) {
    return [...errorChain(error).map((entry) => (typeof entry.message === "string" ? entry.message : "")), failureText ?? ""]
        .filter(Boolean).join("\n");
}
const CORE_NO_VISIBLE_REPLY = "⚠️ OpenClaw couldn't produce or deliver a reply.";
const REPLY_KINDS = ["final", "block"];
function delivered(counts) {
    let total = 0;
    for (const kind of REPLY_KINDS) {
        const entry = counts?.[kind];
        total += typeof entry === "number" ? entry : entry?.delivered ?? 0;
    }
    return total;
}
export function createTurnWatch(options = {}) {
    let planned = false;
    let visible = false;
    let runFailed = false;
    let failureText;
    let deliveryError;
    let deliveryFailed = false;
    return {
        planned() { planned = true; },
        preparePayload(payload, info) {
            if (info?.kind !== "final")
                return payload;
            const text = typeof payload.text === "string" ? payload.text : "";
            if (payload.isError === true || isCoreBusyReply(text)) {
                failureText ??= text;
                return null;
            }
            if (text.startsWith(CORE_NO_VISIBLE_REPLY))
                return runFailed || failureText !== undefined ? null : options.lastNote?.() ?? null;
            return payload;
        },
        onDelivered(_payload, info, result) {
            if (REPLY_KINDS.includes(info?.kind ?? "") && result?.visibleReplySent !== false)
                visible = true;
        },
        onError(error, info) {
            if (!REPLY_KINDS.includes(info?.kind ?? ""))
                return;
            deliveryFailed = true;
            deliveryError ??= error;
        },
        onAgentRunTerminalOutcome(outcome) {
            if (outcome === "failed")
                runFailed = true;
        },
        verdict(outcome) {
            if (!planned || outcome.cancelled)
                return { kind: "none" };
            const result = outcome.dispatchResult;
            const failed = outcome.error !== undefined || runFailed || failureText !== undefined;
            if (visible || delivered(result?.settledReceipt?.counts) > 0)
                return { kind: "ok" };
            if (result?.observedReplyDelivery && !failed)
                return { kind: "ok" };
            if (result?.deferredToActiveRun)
                return { kind: "none" };
            const undelivered = deliveryFailed || delivered(result?.failedCounts) > 0;
            const unanswered = result?.noVisibleReplyFallbackEligible === true || result?.noVisibleReplyFallbackDelivered === true;
            if (!failed && result?.deliberateSilentTerminalReply)
                return { kind: "silent" };
            if (!failed && !undelivered && (!unanswered || result?.settledReceipt?.hasPendingDelivery))
                return { kind: "none" };
            const error = outcome.error ?? deliveryError;
            const retryAfter = retryAfterSeconds(failureWords(error, failureText));
            return {
                kind: "failed", cause: classifyTurnFailure(error, failureText),
                ...(retryAfter === undefined ? {} : { retryAfterSeconds: retryAfter }),
            };
        },
    };
}
const MAX_REMEMBERED = 1_000;
const decidedNotices = new Map();
function remember(map, key, value) {
    map.delete(key);
    map.set(key, value);
    while (map.size > MAX_REMEMBERED)
        map.delete(map.keys().next().value);
}
export function turnFailedNotice(target, cause, retryAfterSeconds) {
    const attempt = target.attempt !== undefined && target.attempt > 1 ? target.attempt : undefined;
    const eventKey = JSON.stringify(attempt === undefined ? [target.accountId, target.eventId] : [target.accountId, target.eventId, attempt]);
    const decided = decidedNotices.get(eventKey);
    if (decided)
        return decided;
    const notice = {
        outboundId: turnFailedOutboundId(target.eventId, attempt), cause, body: TURN_FAILED_TEXT[cause],
        ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
    };
    remember(decidedNotices, eventKey, notice);
    return notice;
}
export const AGENT_UNAVAILABLE_FRAME = "agent.unavailable";
export const AGENT_AVAILABLE_FRAME = "agent.available";
export const UNAVAILABLE_CAUSES = new Set(["rate_limit", "temporary", "busy", "unknown"]);
export function agentUnavailableFrame(frame, notice) {
    return {
        type: AGENT_UNAVAILABLE_FRAME, event_id: frame.event_id, channel_id: frame.channel_id, agent_id: frame.agent_id,
        cause: notice.cause, ...(notice.retryAfterSeconds === undefined ? {} : { retry_after_s: notice.retryAfterSeconds }),
    };
}
export function agentAvailableFrame(agentId) {
    return { type: AGENT_AVAILABLE_FRAME, agent_id: agentId };
}
