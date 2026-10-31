import { PLAIN_REFUSALS, refusalMessage, refusedToolResult, SESSION_TITLE_PARAMETERS, SESSION_TITLE_TOOL, SESSION_TITLE_TOOL_DESCRIPTION, titledSessionFor, titleRequest, titleToolResult, } from "./session-title.js";
import { sessionForContext, titledOf, traceToolFactory } from "./session-bindings.js";
import { requestSessionTitle, SessionTitleRefusedError, sessionTitleOffered } from "./transport.js";
const agentKey = (id) => id.trim().toLowerCase();
export function createSessionTitleTool(ctx) {
    const { session, via } = sessionForContext(ctx, titledSessionFor, titledOf);
    traceToolFactory(SESSION_TITLE_TOOL, ctx, session, { via });
    if (!session || (typeof ctx.agentId === "string" && agentKey(ctx.agentId) !== agentKey(session.agentId)))
        return null;
    if (!sessionTitleOffered(session.accountId))
        return null;
    return {
        name: SESSION_TITLE_TOOL,
        label: "Session title",
        description: SESSION_TITLE_TOOL_DESCRIPTION,
        parameters: SESSION_TITLE_PARAMETERS,
        async execute(_toolCallId, params, signal) {
            const request = titleRequest(session, params);
            let answer;
            try {
                answer = await requestSessionTitle(request, {
                    accountId: session.accountId, signal, assertHandoff: ctx.assertInvocationCurrent,
                });
            }
            catch (error) {
                if (error instanceof SessionTitleRefusedError) {
                    if (PLAIN_REFUSALS.has(error.reason))
                        return refusedToolResult(request, error.reason);
                    throw new Error(refusalMessage(error.reason));
                }
                throw error;
            }
            return titleToolResult(request, answer);
        },
    };
}
