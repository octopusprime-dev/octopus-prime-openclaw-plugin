import { getSessionEntry } from "openclaw/plugin-sdk/session-store-runtime";
export const SESSION_STATS_FRAME = "session.stats";
const TOKENS_MAX = 100_000_000;
const COMPACTIONS_MAX = 1_000_000;
export const BACKGROUND_CHILDREN_MAX = 50;
const UNFINISHED = new Set(["running", "queued"]);
function tokens(value, min) {
    if (typeof value !== "number" || !Number.isFinite(value))
        return null;
    const whole = Math.floor(value);
    return whole >= min && whole <= TOKENS_MAX ? whole : null;
}
export function sessionStatsFromEntry(entry) {
    if (!entry)
        return null;
    const fresh = entry.totalTokensFresh === true && entry.totalTokensVersion === 1 ? tokens(entry.totalTokens, 1) : null;
    const budget = entry.contextBudgetStatus;
    const estimate = budget?.source === "pre-prompt-estimate" && budget.sessionId && budget.sessionId === entry.sessionId
        ? budget : undefined;
    const count = entry.compactionCount;
    return {
        context_used_tokens: fresh ?? tokens(estimate?.estimatedPromptTokens, 0),
        context_window_tokens: tokens(entry.contextTokens, 1) ?? tokens(estimate?.contextTokenBudget, 1),
        compactions: typeof count === "number" && Number.isSafeInteger(count) && count >= 0 && count <= COMPACTIONS_MAX ? count : 0,
    };
}
export function sessionStatsFrame(eventId, agentId, stats) {
    return { type: SESSION_STATS_FRAME, event_id: eventId, agent_id: agentId, ...stats };
}
export const readSessionEntry = ({ agentId, sessionKey }) => getSessionEntry({ agentId, sessionKey });
export function readSessionStats(read, agentId, sessionKey) {
    const entry = read({ agentId, sessionKey });
    const stats = sessionStatsFromEntry(entry);
    if (!stats)
        return null;
    const running = backgroundRuns(read, agentId, entry);
    return running > 0 ? { ...stats, background_runs: running } : stats;
}
export function backgroundRuns(read, agentId, entry) {
    const children = entry?.childSessions;
    if (!Array.isArray(children))
        return 0;
    let running = 0;
    for (const child of children.slice(0, BACKGROUND_CHILDREN_MAX)) {
        if (typeof child !== "string" || !child)
            continue;
        const owner = child.startsWith("agent:") ? child.split(":")[1] || agentId : agentId;
        try {
            const status = read({ agentId: owner, sessionKey: child })?.status;
            if (typeof status === "string" && UNFINISHED.has(status))
                running += 1;
        }
        catch {
        }
    }
    return running;
}
