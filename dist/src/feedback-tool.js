import { conversationSessionFor } from "./channel-history.js";
import { FEEDBACK_PARAMETERS, FEEDBACK_TOOL, FEEDBACK_TOOL_DESCRIPTION, STREAM_PARAMETERS, STREAM_TOOL_DESCRIPTION, feedbackRequest, feedbackToolResult, refusedToolResult, streamRefusedResult, streamRequest, streamSentResult, } from "./feedback.js";
import { conversationOf, sessionForContext, traceToolFactory } from "./session-bindings.js";
import { FeedbackRefusedError, agentFeedbackSettings, feedbackOffered, requestFeedback } from "./transport.js";
const agentKey = (id) => id.trim().toLowerCase();
export function createFeedbackTool(ctx) {
    const { session, via } = sessionForContext(ctx, conversationSessionFor, conversationOf);
    traceToolFactory(FEEDBACK_TOOL, ctx, session, { via });
    if (!session || (typeof ctx.agentId === "string" && agentKey(ctx.agentId) !== agentKey(session.agentId)))
        return null;
    const stream = agentFeedbackSettings(session.accountId) !== undefined;
    if (!stream && !feedbackOffered(session.accountId))
        return null;
    return {
        name: FEEDBACK_TOOL,
        label: stream ? "Feedback" : "Bug report",
        description: stream ? STREAM_TOOL_DESCRIPTION : FEEDBACK_TOOL_DESCRIPTION,
        parameters: (stream ? STREAM_PARAMETERS : FEEDBACK_PARAMETERS),
        async execute(_toolCallId, params, signal) {
            const settings = agentFeedbackSettings(session.accountId);
            if (settings) {
                const checked = streamRequest(session, params, settings);
                if ("reason" in checked)
                    return streamRefusedResult(checked.reason, checked.type, settings);
                let stored;
                try {
                    stored = await requestFeedback(checked.request, {
                        accountId: session.accountId, signal, assertHandoff: ctx.assertInvocationCurrent,
                    });
                }
                catch (error) {
                    if (error instanceof FeedbackRefusedError) {
                        return streamRefusedResult(error.reason, error.frame.item_type ?? checked.request.item_type, settings);
                    }
                    throw error;
                }
                return streamSentResult(checked.request.item_type, stored);
            }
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
