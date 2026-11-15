import { sharedMap } from "./shared-state.js";
const AGENT_CHANNELS_MAX = 500;
const agentChannels = sharedMap("agentOnly.channels");
const channelKey = (accountId, channelId) => `${(accountId ?? "default").trim().toLowerCase() || "default"}\u0000${channelId.trim()}`;
export function rememberAgentChannels(accountId, channels) {
    for (const channel of channels ?? []) {
        if (typeof channel?.id !== "string" || !channel.id.trim())
            continue;
        const key = channelKey(accountId, channel.id);
        agentChannels.delete(key);
        if (channel.kind === "agent_to_agent")
            agentChannels.set(key, true);
    }
    while (agentChannels.size > AGENT_CHANNELS_MAX)
        agentChannels.delete(agentChannels.keys().next().value);
}
export function isAgentToAgentChannel(accountId, channelId) {
    return agentChannels.has(channelKey(accountId, channelId));
}
export function agentOnlySend(params) {
    return params.helper === true || isAgentToAgentChannel(params.accountId, params.channelId);
}
const SUBAGENT_KEY = /^agent:[^\s:]+:subagent:\S+$/u;
export function isSubagentSessionKey(sessionKey) {
    return typeof sessionKey === "string" && SUBAGENT_KEY.test(sessionKey.trim().toLowerCase());
}
export function forgetAgentChannels() {
    agentChannels.clear();
}
