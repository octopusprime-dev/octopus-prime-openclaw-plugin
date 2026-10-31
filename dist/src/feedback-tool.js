import { conversationSessionFor } from "./channel-history.js";
import { FEEDBACK_PARAMETERS, FEEDBACK_TOOL, FEEDBACK_TOOL_DESCRIPTION, feedbackRequest, feedbackToolResult, refusedToolResult, } from "./feedback.js";
import { conversationOf, sessionForContext, traceToolFactory } from "./session-bindings.js";
import { FeedbackRefusedError, feedbackOffered, requestFeedback } from "./transport.js";
const agentKey = (id) => id.trim().toLowerCase();
export function createFeedbackTool(ctx) {
    const { session, via } = sessionForContext(ctx, conversationSessionFor, conversationOf);
    traceToolFactory(FEEDBACK_TOOL, ctx, session, { via });
    if (!session || (typeof ctx.agentId === "string" && agentKey(ctx.agentId) !== agentKey(session.agentId)))
        return null;
    if (!feedbackOffered(session.accountId))
        return null;
    return {
        name: FEEDBACK_TOOL,
        label: "Bug report",
        description: FEEDBACK_TOOL_DESCRIPTION,
        parameters: FEEDBACK_PARAMETERS,
        async execute(_toolCallId, params, signal) {
            const checked = feedbackRequest(session, params);
            if ("reason" in checked)
                return refusedToolResult(checked.reason);
            let answer;
            try {
                answer = await requestFeedback(checked.request, {
                    accountId: session.accountId, signal, assertHandoff: ctx.assertInvocationCurrent,
                });
            }
            catch (error) {
                if (error instanceof FeedbackRefusedError)
                    return refusedToolResult(error.reason);
                throw error;
            }
            return feedbackToolResult(answer);
        },
    };
}
