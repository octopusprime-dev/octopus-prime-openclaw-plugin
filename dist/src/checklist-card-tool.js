import { conversationSessionFor } from "./channel-history.js";
import { CHECKLIST_PARAMETERS, CHECKLIST_TOOL, CHECKLIST_TOOL_DESCRIPTION, checklistSend, doneRequest, doneToolResult, refusedToolResult, sentToolResult, UNREACHABLE_LINE, } from "./checklist-card.js";
import { conversationOf, sessionForContext, traceToolFactory } from "./session-bindings.js";
import { sessionRef } from "./session-home.js";
import { messageChecklistOffered, postChecklistCard, PostRefusedError, postRefusalWords, requestChecklistDone, } from "./transport.js";
const agentKey = (id) => id.trim().toLowerCase();
export function createChecklistTool(ctx) {
    const { session, via } = sessionForContext(ctx, conversationSessionFor, conversationOf);
    traceToolFactory(CHECKLIST_TOOL, ctx, session, { via });
    if (!session || (typeof ctx.agentId === "string" && agentKey(ctx.agentId) !== agentKey(session.agentId)))
        return null;
    if (!messageChecklistOffered(session.accountId))
        return null;
    return {
        name: CHECKLIST_TOOL,
        label: "Checklist card",
        description: CHECKLIST_TOOL_DESCRIPTION,
        parameters: CHECKLIST_PARAMETERS,
        async execute(_toolCallId, params, signal) {
            const action = (params && typeof params === "object" ? params.action : undefined);
            const options = { accountId: session.accountId, signal, assertHandoff: ctx.assertInvocationCurrent };
            if (action === "send") {
                const checked = checklistSend(params);
                if ("refusal" in checked)
                    return refusedToolResult("send", checked.refusal);
                try {
                    const messageId = await postChecklistCard({
                        ...options, channelId: session.channelId, body: checked.body, presentation: checked.card,
                        ...(ctx.sessionKey ? { sessionRef: sessionRef(ctx.sessionKey) } : {}),
                    });
                    return sentToolResult(messageId, checked.rows);
                }
                catch (error) {
                    if (error instanceof PostRefusedError) {
                        return refusedToolResult("send", `Octopus Prime did not post the card: ${postRefusalWords(error.reason, error.detail)}.`);
                    }
                    throw error;
                }
            }
            if (action === "done") {
                const request = doneRequest(params);
                if ("refusal" in request)
                    return refusedToolResult("done", request.refusal);
                let answer;
                try {
                    answer = await requestChecklistDone(request, options);
                }
                catch (error) {
                    if (signal?.aborted)
                        throw error;
                    return refusedToolResult("done", UNREACHABLE_LINE);
                }
                return doneToolResult(answer);
            }
            return refusedToolResult(undefined, "action must be send or done.");
        },
    };
}
