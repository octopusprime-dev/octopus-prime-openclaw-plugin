import { CHANNEL_HISTORY_PARAMETERS, CHANNEL_HISTORY_TOOL, CHANNEL_HISTORY_TOOL_DESCRIPTION, conversationSessionFor, historyRequest, historyToolResult, refusalMessage, } from "./channel-history.js";
import { conversationOf, sessionForContext, traceToolFactory } from "./session-bindings.js";
import { ChannelHistoryRefusedError, channelHistoryOffered, requestChannelHistory } from "./transport.js";
const agentKey = (id) => id.trim().toLowerCase();
export function createChannelHistoryTool(ctx) {
    const { session, via } = sessionForContext(ctx, conversationSessionFor, conversationOf);
    traceToolFactory(CHANNEL_HISTORY_TOOL, ctx, session, { via });
    if (!session || (typeof ctx.agentId === "string" && agentKey(ctx.agentId) !== agentKey(session.agentId)))
        return null;
    if (!channelHistoryOffered(session.accountId))
        return null;
    return {
        name: CHANNEL_HISTORY_TOOL,
        label: "Conversation history",
        description: CHANNEL_HISTORY_TOOL_DESCRIPTION,
        parameters: CHANNEL_HISTORY_PARAMETERS,
        async execute(_toolCallId, params, signal) {
            const request = historyRequest(session, params);
            let answer;
            try {
                answer = await requestChannelHistory(request, {
                    accountId: session.accountId, signal, assertHandoff: ctx.assertInvocationCurrent,
                });
            }
            catch (error) {
                if (error instanceof ChannelHistoryRefusedError)
                    throw new Error(refusalMessage(error.reason));
                throw error;
            }
            return historyToolResult(request, answer);
        },
    };
}
