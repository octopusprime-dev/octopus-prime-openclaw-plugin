export const USAGE_FRAME = "agent.usage";
const TOKENS_MAX = 1_000_000_000;
const COST_MAX_USD = 10_000;
const NAME_MAX = 128;
const REMEMBERED_SESSIONS = 1_000;
function count(value) {
    if (typeof value !== "number" || !Number.isFinite(value))
        return 0;
    const whole = Math.floor(value);
    return whole >= 0 && whole <= TOKENS_MAX ? whole : 0;
}
function name(value) {
    if (typeof value !== "string")
        return null;
    const trimmed = value.trim();
    return trimmed && trimmed.length <= NAME_MAX && !/[\u0000-\u001f\u007f]/.test(trimmed) ? trimmed : null;
}
function cost(value) {
    return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= COST_MAX_USD ? value : null;
}
export function usageFromEntry(entry) {
    if (!entry)
        return null;
    const usage = {
        provider: name(entry.modelProvider),
        model: name(entry.model),
        input_tokens: count(entry.inputTokens),
        output_tokens: count(entry.outputTokens),
        cache_read_tokens: count(entry.cacheRead),
        cache_write_tokens: count(entry.cacheWrite),
        cost_usd: cost(entry.estimatedCostUsd),
        cost_source: null,
    };
    if (usage.cost_usd !== null)
        usage.cost_source = "estimate";
    const tokens = usage.input_tokens + usage.output_tokens + usage.cache_read_tokens + usage.cache_write_tokens;
    return tokens > 0 || usage.cost_usd !== null ? usage : null;
}
export function usageFrame(eventId, agentId, usage) {
    return { type: USAGE_FRAME, event_id: eventId, agent_id: agentId, ...usage };
}
export function turnUsage(entry, startedAt, sessionKey, memory) {
    const usage = usageFromEntry(entry);
    if (!usage || !entry)
        return null;
    if (typeof entry.updatedAt !== "number" || entry.updatedAt < startedAt)
        return null;
    const fingerprint = JSON.stringify([entry.sessionId ?? null, usage]);
    return memory.fresh(sessionKey, fingerprint) ? usage : null;
}
export class UsageMemory {
    last = new Map();
    fresh(sessionKey, fingerprint) {
        if (this.last.get(sessionKey) === fingerprint)
            return false;
        this.last.delete(sessionKey);
        this.last.set(sessionKey, fingerprint);
        while (this.last.size > REMEMBERED_SESSIONS)
            this.last.delete(this.last.keys().next().value);
        return true;
    }
    get size() {
        return this.last.size;
    }
}
