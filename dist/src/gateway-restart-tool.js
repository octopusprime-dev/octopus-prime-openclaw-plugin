import { conversationSessionFor } from "./channel-history.js";
import { RESTART_PARAMETERS, RESTART_TOOL, RESTART_TOOL_DESCRIPTION, restartBooking, restartToolResult, unansweredToolResult, } from "./gateway-restart.js";
import { conversationOf, sessionForContext, traceToolFactory } from "./session-bindings.js";
import { agentRestartsOffered, requestAgentRestart, RestartUnansweredError } from "./transport.js";
const agentKey = (id) => id.trim().toLowerCase();
export function createGatewayRestartTool(ctx) {
    const { session, via } = sessionForContext(ctx, conversationSessionFor, conversationOf);
    traceToolFactory(RESTART_TOOL, ctx, session, { via });
    if (!session || (typeof ctx.agentId === "string" && agentKey(ctx.agentId) !== agentKey(session.agentId)))
        return null;
    if (!agentRestartsOffered(session.accountId))
        return null;
    return {
        name: RESTART_TOOL,
        label: "Gateway restart",
        description: RESTART_TOOL_DESCRIPTION,
        parameters: RESTART_PARAMETERS,
        async execute(_toolCallId, params, signal) {
            const booking = restartBooking(session, params);
            let answer;
            try {
                answer = await requestAgentRestart(booking, {
                    accountId: session.accountId, signal, assertHandoff: ctx.assertInvocationCurrent,
                });
            }
            catch (error) {
                if (error instanceof RestartUnansweredError)
                    return unansweredToolResult();
                throw error;
            }
            return restartToolResult(answer);
        },
    };
}
