import { conversationSessionFor } from "./channel-history.js";
import { COMPARE_PARAMETERS, COMPARE_TOOL, COMPARE_TOOL_DESCRIPTION, compareSend, refusedToolResult, sentToolResult, } from "./compare-card.js";
import { conversationOf, sessionForContext, traceToolFactory } from "./session-bindings.js";
import { sessionRef } from "./session-home.js";
import { messageCompareOffered, postCompareCard, PostRefusedError, postRefusalWords } from "./transport.js";
const agentKey = (id) => id.trim().toLowerCase();
export function createCompareTool(ctx) {
    const { session, via } = sessionForContext(ctx, conversationSessionFor, conversationOf);
    traceToolFactory(COMPARE_TOOL, ctx, session, { via });
    if (!session || (typeof ctx.agentId === "string" && agentKey(ctx.agentId) !== agentKey(session.agentId)))
        return null;
    if (!messageCompareOffered(session.accountId))
        return null;
    return {
        name: COMPARE_TOOL,
        label: "Compare card",
        description: COMPARE_TOOL_DESCRIPTION,
        parameters: COMPARE_PARAMETERS,
        async execute(_toolCallId, params, signal) {
            const checked = compareSend(params);
            if ("refusal" in checked)
                return refusedToolResult(checked.refusal);
            try {
                const messageId = await postCompareCard({
                    accountId: session.accountId, signal, assertHandoff: ctx.assertInvocationCurrent,
                    channelId: session.channelId, body: checked.body, presentation: checked.card,
                    ...(ctx.sessionKey ? { sessionRef: sessionRef(ctx.sessionKey) } : {}),
                });
                return sentToolResult(messageId, checked.options);
            }
            catch (error) {
                if (error instanceof PostRefusedError) {
                    return refusedToolResult(`Octopus Prime did not post the card: ${postRefusalWords(error.reason, error.detail)}.`);
                }
                throw error;
            }
        },
    };
}
