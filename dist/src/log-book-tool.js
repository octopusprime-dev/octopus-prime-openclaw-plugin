import { contextReadFor, LOG_BOOK_PARAMETERS, LOG_BOOK_TOOL, LOG_BOOK_TOOL_DESCRIPTION, logBookAnswer, logBookRequest, logBookToolResult, noteContextRead, noteSummaryAnswer, projectSessionFor, refusalMessage, SET_SUMMARY_FRAME, setSummaryFrame, summaryRefusalMessage, summaryToolResult, } from "./log-book.js";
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
            const accountId = session.accountId;
            const options = { accountId, signal, assertHandoff: ctx.assertInvocationCurrent };
            const place = request.type === SET_SUMMARY_FRAME ? request.read : request;
            const send = async (frame) => {
                try {
                    return await requestLogBook(frame, options);
                }
                catch (error) {
                    if (error instanceof LogBookRefusedError) {
                        if (error.reason === "invalid_request" && place.project !== undefined)
                            throw new Error(NAMED_PROJECT_UNKNOWN);
                        throw new Error(refusalMessage(error.reason, error.frame));
                    }
                    throw error;
                }
            };
            if (request.type === SET_SUMMARY_FRAME)
                return saveSummary(accountId, request, send, options);
            const answer = await send(request);
            const result = logBookToolResult(request, answer);
            if (request.type === "log_book.read")
                noteContextRead(accountId, request, logBookAnswer(answer));
            return result;
        },
    };
}
async function saveSummary(accountId, call, send, options) {
    let read = contextReadFor(accountId, call.read);
    if (!read) {
        const answer = logBookAnswer(await send(call.read));
        noteContextRead(accountId, call.read, answer);
        if (answer.version === undefined)
            throw new Error("This Octopus Prime server can't save the summary yet.");
        read = { projectId: answer.projectId, version: answer.version };
    }
    const frame = setSummaryFrame(accountId, call, read);
    let answer;
    try {
        answer = await requestLogBook(frame, options);
    }
    catch (error) {
        if (!(error instanceof LogBookRefusedError))
            throw error;
        if (error.reason === "log_book_changed")
            noteSummaryAnswer(accountId, call, frame, { changed: true });
        throw new Error(summaryRefusalMessage(error.reason, error.frame));
    }
    const result = summaryToolResult(answer);
    if (typeof answer.version === "number")
        noteSummaryAnswer(accountId, call, frame, { saved: answer.version });
    return result;
}
