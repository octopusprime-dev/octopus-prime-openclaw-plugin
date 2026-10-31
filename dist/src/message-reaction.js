import { oneLine, reactionEmoji, reactionSummaries, reactionsLine } from "./channel-history.js";
import { octopusSessionKey } from "./host-dispatch.js";
export const MESSAGE_REACTION_FRAME = "message.reaction";
export const MESSAGE_REACTION_ACK_FRAME = "message.reaction.ack";
const NAME_MAX = 200;
const EXCERPT_MAX = 400;
const ID = /^[A-Za-z0-9_.:-]{1,256}$/;
const isRecord = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
export function parseMessageReaction(raw) {
    const changed = raw.changed;
    if (raw.type !== MESSAGE_REACTION_FRAME ||
        !(raw.event_id === null || (typeof raw.event_id === "string" && ID.test(raw.event_id))) ||
        typeof raw.channel_id !== "string" || !ID.test(raw.channel_id) ||
        typeof raw.message_id !== "string" || !ID.test(raw.message_id) ||
        typeof raw.agent_id !== "string" || !raw.agent_id.trim() ||
        typeof raw.own !== "boolean" ||
        typeof raw.excerpt !== "string" ||
        !isRecord(changed) || typeof changed.added !== "boolean" || !isRecord(changed.by))
        return undefined;
    if (raw.thread_id !== undefined && raw.thread_id !== null && typeof raw.thread_id !== "string")
        return undefined;
    const reactions = reactionSummaries(raw.reactions);
    const emoji = reactionEmoji(changed.emoji);
    const by = changed.by;
    if (!reactions || !emoji || typeof by.id !== "string" || !by.id
        || (by.name !== undefined && typeof by.name !== "string")
        || (by.kind !== "person" && by.kind !== "agent"))
        return undefined;
    return {
        type: MESSAGE_REACTION_FRAME,
        event_id: raw.event_id,
        channel_id: raw.channel_id,
        ...(raw.thread_id === undefined ? {} : { thread_id: raw.thread_id }),
        message_id: raw.message_id,
        agent_id: raw.agent_id,
        own: raw.own,
        excerpt: raw.excerpt,
        reactions,
        changed: {
            emoji,
            added: changed.added,
            by: { id: by.id, ...(typeof by.name === "string" ? { name: by.name } : {}), kind: by.kind },
        },
    };
}
export function reactionContext(frame) {
    const excerpt = oneLine(frame.excerpt).slice(0, EXCERPT_MAX);
    const now = frame.reactions.length ? reactionsLine(frame.reactions) : "none now";
    const who = oneLine(frame.changed.by.name ?? "").slice(0, NAME_MAX) || "Someone";
    return `Reactions on ${frame.own ? "your" : "a"} message ("${excerpt}"): ${now}. `
        + `${who} ${frame.changed.added ? "added" : "removed"} ${frame.changed.emoji}.`;
}
export function noteMessageReaction(api, frame, accountId) {
    const enqueue = api.runtime.system?.enqueueSystemEvent;
    if (typeof enqueue !== "function")
        return false;
    return enqueue(reactionContext(frame), {
        sessionKey: octopusSessionKey(frame.agent_id, frame.channel_id, accountId),
        agentId: frame.agent_id,
        contextKey: `octopus-reaction:${frame.message_id}`,
        replace: true,
    });
}
export function reactionAckFrame(ack) {
    return { type: MESSAGE_REACTION_ACK_FRAME, event_id: ack.event_id, channel_id: ack.channel_id, agent_id: ack.agent_id };
}
