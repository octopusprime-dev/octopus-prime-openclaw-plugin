import { conversationSessionFor } from "./channel-history.js";
import { CHANNELS_PARAMETERS, CHANNELS_TOOL, CHANNELS_TOOL_DESCRIPTION, CHANNELS_TOOL_UNAVAILABLE, channelsRequest, channelsToolResult, DirectoryRefusedError, } from "./channel-directory.js";
import { traceToolFactory } from "./session-bindings.js";
import { requestChannelDirectory } from "./transport.js";
const agentKey = (id) => id.trim().toLowerCase();
export function createChannelDirectoryTool(ctx) {
    const session = conversationSessionFor(ctx.sessionKey);
    traceToolFactory(CHANNELS_TOOL, ctx, session);
    if (!session || (typeof ctx.agentId === "string" && agentKey(ctx.agentId) !== agentKey(session.agentId)))
        return null;
    return {
        name: CHANNELS_TOOL,
        label: "Channels you are in",
        description: CHANNELS_TOOL_DESCRIPTION,
        parameters: CHANNELS_PARAMETERS,
        async execute(_toolCallId, params, signal) {
            const request = channelsRequest(session, params);
            try {
                const answer = await requestChannelDirectory(request, { accountId: session.accountId, signal });
                return channelsToolResult(request, answer);
            }
            catch (error) {
                if (error instanceof DirectoryRefusedError) {
                    return { content: [{ type: "text", text: CHANNELS_TOOL_UNAVAILABLE }], details: { ok: false, reason: error.reason } };
                }
                throw error;
            }
        },
    };
}
