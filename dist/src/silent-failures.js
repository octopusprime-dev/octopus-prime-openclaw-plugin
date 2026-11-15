export const SILENT_FAILURES_CAPABILITY = "silent-failures";
export const SILENT_FAILURES_FRAME = "plugin.silent_failures";
export const SILENT_FAILURES_RESULT_FRAME = "plugin.silent_failures.result";
export const SILENT_FAILURES_REJECTED_FRAME = "plugin.silent_failures.rejected";
export const HELD_FOR_REVIEW_TYPE = "held_for_review";
export const RETRIES_GIVEN_UP_TYPE = "retries_given_up";
export const REFUSED_OTHER_TYPE = "refused_other";
const REFUSED_PREFIX = "refused_";
export const REPORT_EVERY_MS = 5 * 60_000;
export const FLUSH_QUIET_MS = 30_000;
export const MIN_GAP_MS = 60_000;
export const FLUSH_AT = 20;
export const MAX_ENTRIES = 20;
export const MAX_KEYS = 200;
export const MAX_COUNT = 1_000;
export const MAX_STRING = 64;
export const REMEMBERED_REPLIES = 1_000;
const TYPE_SHAPE = /^[a-z0-9_]{1,64}$/;
const AGENT_SHAPE = /^[A-Za-z0-9_-]{1,64}$/;
export function failureTypeOf(reason, known) {
    if (reason === HELD_FOR_REVIEW_TYPE)
        return HELD_FOR_REVIEW_TYPE;
    if (typeof reason !== "string" || !known.has(reason))
        return REFUSED_OTHER_TYPE;
    const type = REFUSED_PREFIX + reason;
    return TYPE_SHAPE.test(type) ? type : REFUSED_OTHER_TYPE;
}
export function agentIdOf(value) {
    return typeof value === "string" && AGENT_SHAPE.test(value) ? value : undefined;
}
export function frameOf(version, windowSeconds, entries) {
    const counts = [];
    for (const entry of entries) {
        if (counts.length >= MAX_ENTRIES)
            break;
        if (!entry || typeof entry !== "object")
            continue;
        const { type, count, agent_id: agent } = entry;
        if (typeof type !== "string" || !TYPE_SHAPE.test(type))
            continue;
        if (typeof count !== "number" || !Number.isInteger(count) || count < 1)
            continue;
        const agentId = agentIdOf(agent);
        counts.push({ type, count: Math.min(count, MAX_COUNT), ...(agentId ? { agent_id: agentId } : {}) });
    }
    if (!counts.length)
        return undefined;
    return {
        type: SILENT_FAILURES_FRAME,
        version: version.slice(0, MAX_STRING),
        window_seconds: Math.max(1, Math.min(Math.round(windowSeconds), 24 * 3600)),
        counts,
    };
}
export function createSilentFailureReporter(options) {
    const clock = options.now ?? Date.now;
    const tally = new Map();
    const counted = new Set();
    let inFlight;
    let lastSentAt;
    let blockedUntil = 0;
    let windowStart;
    let tick;
    let quiet;
    let closed = false;
    const keyOf = (type, agentId) => `${type}|${agentId ?? ""}`;
    const unref = (timer) => { timer.unref?.(); return timer; };
    function armTick() {
        if (closed)
            return;
        if (tick)
            clearTimeout(tick);
        tick = unref(setTimeout(onTick, REPORT_EVERY_MS));
    }
    function onTick() {
        tick = undefined;
        if (closed)
            return;
        if (inFlight && clock() - inFlight.sentAt >= REPORT_EVERY_MS)
            inFlight = undefined;
        attempt();
        if (tally.size || inFlight)
            armTick();
    }
    function onQuiet() {
        quiet = undefined;
        if (closed || tally.size < FLUSH_AT || inFlight)
            return;
        const wait = Math.max(lastSentAt === undefined ? 0 : MIN_GAP_MS - (clock() - lastSentAt), blockedUntil - clock());
        if (wait > 0) {
            quiet = unref(setTimeout(onQuiet, wait));
            return;
        }
        attempt();
    }
    function attempt() {
        if (closed || inFlight || !tally.size || !options.offered())
            return;
        const at = clock();
        if (at < blockedUntil)
            return;
        const batch = [...tally.values()].slice(0, MAX_ENTRIES).map((entry) => ({ ...entry }));
        const frame = frameOf(options.version, Math.max(1, Math.round((at - (windowStart ?? at)) / 1_000)), batch);
        if (!frame) {
            for (const entry of batch)
                tally.delete(keyOf(entry.type, entry.agent_id));
            return;
        }
        try {
            options.send(frame);
        }
        catch {
            return;
        }
        inFlight = { entries: batch, sentAt: at };
        lastSentAt = at;
        armTick();
    }
    function settle() {
        const sent = inFlight;
        inFlight = undefined;
        if (!sent)
            return;
        for (const entry of sent.entries) {
            const key = keyOf(entry.type, entry.agent_id);
            const held = tally.get(key);
            if (!held)
                continue;
            held.count -= entry.count;
            if (held.count <= 0)
                tally.delete(key);
        }
        if (!tally.size)
            windowStart = undefined;
        else
            windowStart = clock();
    }
    return {
        record(entry) {
            if (closed || !TYPE_SHAPE.test(entry.type))
                return;
            const replyKey = `${entry.type}|${entry.replyKey}`;
            if (counted.has(replyKey))
                return;
            counted.add(replyKey);
            while (counted.size > REMEMBERED_REPLIES)
                counted.delete(counted.values().next().value);
            const agentId = agentIdOf(entry.agentId);
            const key = keyOf(entry.type, agentId);
            const held = tally.get(key);
            if (held)
                held.count = Math.min(held.count + 1, MAX_COUNT);
            else if (tally.size < MAX_KEYS) {
                tally.set(key, { type: entry.type, count: 1, ...(agentId ? { agent_id: agentId } : {}) });
            }
            else
                return;
            windowStart ??= clock();
            if (!tick)
                armTick();
            if (tally.size >= FLUSH_AT) {
                if (quiet)
                    clearTimeout(quiet);
                quiet = unref(setTimeout(onQuiet, FLUSH_QUIET_MS));
            }
        },
        result(frame) {
            if (closed || !inFlight)
                return;
            if (frame.ok === true)
                settle();
            else
                this.rejected();
        },
        rejected() {
            if (closed || !inFlight)
                return;
            settle();
            blockedUntil = clock() + REPORT_EVERY_MS;
            armTick();
        },
        disconnected() {
            inFlight = undefined;
        },
        size() {
            return tally.size;
        },
        close() {
            closed = true;
            if (tick)
                clearTimeout(tick);
            if (quiet)
                clearTimeout(quiet);
            tick = quiet = undefined;
            tally.clear();
            counted.clear();
            inFlight = undefined;
        },
    };
}
