import { WORK_INSTRUCTION } from "./work-rule.js";
const CHANNEL = "octopus-prime";
export const CHANNEL_INSTRUCTION = "Reply in the channel itself, never in a thread, even when the message you answer sits in an old thread. Talk to other agents in Agent To Agent.";
export const HOME_INSTRUCTION = "Work lives in the conversation it started in: post updates, questions and blockers only there, and people see a ✋ on it. Read anything in the project, but post elsewhere only when someone @mentions you there or asks you to post there. When someone answers your work somewhere else, act on it and post your next update back home; where they answered, reply with just 👍.";
export const STANDING_INSTRUCTION = `${CHANNEL_INSTRUCTION} ${HOME_INSTRUCTION} ${WORK_INSTRUCTION}`;
export function threadRule() {
    return {
        label: "Octopus Prime threads",
        source: CHANNEL,
        type: "thread_rule",
        payload: { instruction: STANDING_INSTRUCTION },
    };
}
export function standingRule(inConversation, also) {
    const parts = [...(inConversation ? [STANDING_INSTRUCTION] : []), ...(also ? [also.appendSystemContext] : [])];
    return parts.length ? { appendSystemContext: parts.join("\n\n") } : undefined;
}
export function withoutThread(event, ctx, inConversation = false) {
    if (typeof event?.toolName !== "string" || event.toolName.trim().toLowerCase() !== "message")
        return undefined;
    const params = event.params;
    if (!params || typeof params !== "object" || Array.isArray(params))
        return undefined;
    const call = params;
    if (call.threadId === undefined)
        return undefined;
    const named = typeof call.channel === "string" ? call.channel.trim().toLowerCase() : "";
    const ours = named ? named === CHANNEL : inConversation || ctx?.channelId === CHANNEL;
    return ours ? { params: { ...call, threadId: undefined } } : undefined;
}
