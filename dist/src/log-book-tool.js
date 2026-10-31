import { LOG_BOOK_PARAMETERS, LOG_BOOK_TOOL, LOG_BOOK_TOOL_DESCRIPTION, logBookRequest, logBookToolResult, projectSessionFor, refusalMessage, } from "./log-book.js";
import { NAMED_PROJECT_UNKNOWN } from "./project-folder.js";
import { namedProjectSession, projectOf, SEVERAL_ORGANIZATIONS, sessionForContext, traceToolFactory, } from "./session-bindings.js";
import { LogBookRefusedError, logBookOffered, requestLogBook } from "./transport.js";
const agentKey = (id) => id.trim().toLowerCase();
export function createLogBookTool(ctx) {
    const found = sessionForContext(ctx, projectSessionFor, projectOf);
    const outside = found.session ? undefined : namedProjectSession(ctx, (account) => logBookOffered(account));
    const session = found.session
        ?? (outside && { accountId: outside.accountId ?? "", channelId: "", agentId: outside.agentId, projectId: "" });
    traceToolFactory(LOG_BOOK_TOOL, ctx, session, { via: outside ? "project" : found.via });
    if (!session || (typeof ctx.agentId === "string" && agentKey(ctx.agentId) !== agentKey(session.agentId)))
        return null;
    return {
        name: LOG_BOOK_TOOL,
        label: "Project log book",
        description: LOG_BOOK_TOOL_DESCRIPTION,
        parameters: LOG_BOOK_PARAMETERS,
        async execute(_toolCallId, params, signal) {
            const request = logBookRequest(session, params);
            if (!session.accountId)
                throw new Error(SEVERAL_ORGANIZATIONS);
            let answer;
            try {
                answer = await requestLogBook(request, {
                    accountId: session.accountId, signal, assertHandoff: ctx.assertInvocationCurrent,
                });
            }
            catch (error) {
                if (error instanceof LogBookRefusedError) {
                    if (error.reason === "invalid_request" && request.project !== undefined)
                        throw new Error(NAMED_PROJECT_UNKNOWN);
                    throw new Error(refusalMessage(error.reason, error.frame));
                }
                throw error;
            }
            return logBookToolResult(request, answer);
        },
    };
}
