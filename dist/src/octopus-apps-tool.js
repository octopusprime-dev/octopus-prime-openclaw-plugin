import { conversationSessionFor } from "./channel-history.js";
import { APPS_PARAMETERS, APPS_TOOL, appsRequest, appsToolDescription, appsToolResult, knownApps, LIST_FRESH_MS, notSentToolResult, refreshApps, unansweredToolResult, } from "./octopus-apps.js";
import { conversationOf, sessionForContext, traceToolFactory } from "./session-bindings.js";
import { appsOffered, AppsUnansweredError, requestApps } from "./transport.js";
const agentKey = (id) => id.trim().toLowerCase();
export function createAppsTool(ctx) {
    const { session, via } = sessionForContext(ctx, conversationSessionFor, conversationOf);
    traceToolFactory(APPS_TOOL, ctx, session, { via });
    if (!session || (typeof ctx.agentId === "string" && agentKey(ctx.agentId) !== agentKey(session.agentId)))
        return null;
    if (!appsOffered(session.accountId))
        return null;
    const known = knownApps(session);
    if (!known || Date.now() - known.at >= LIST_FRESH_MS) {
        void refreshApps(session, (request) => requestApps(request, { accountId: session.accountId }));
    }
    if (!known || known.apps.length === 0)
        return null;
    return {
        name: APPS_TOOL,
        label: "Apps",
        description: appsToolDescription(known.apps),
        parameters: APPS_PARAMETERS,
        async execute(_toolCallId, params, signal) {
            const request = appsRequest(session, params);
            let answer;
            try {
                answer = await requestApps(request, {
                    accountId: session.accountId, signal, assertHandoff: ctx.assertInvocationCurrent,
                });
            }
            catch (error) {
                if (error instanceof AppsUnansweredError)
                    return unansweredToolResult(request);
                return notSentToolResult(request);
            }
            return appsToolResult(request, answer);
        },
    };
}
