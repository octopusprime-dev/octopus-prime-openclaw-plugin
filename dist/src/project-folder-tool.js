import { normalizeAccountId } from "./accounts.js";
import { CORTEX_UNAVAILABLE, HABITS_UNAVAILABLE, isCortexAction, isHabitsAction } from "./agent-cortex.js";
import { isNestAction, NEST_UNAVAILABLE } from "./agent-nest.js";
import { DECISIONS_UNAVAILABLE, isDecisionsAction } from "./decisions.js";
import { conversationSessionFor } from "./channel-history.js";
import { projectSessionFor } from "./log-book.js";
import { FOLDER_PARAMETERS, FOLDER_TOOL, FOLDER_TOOL_DESCRIPTION, folderRequest, folderToolResult, NAMED_PROJECT_UNKNOWN, refusalMessage, } from "./project-folder.js";
import { conversationOf, namedProjectSession, projectOf, SEVERAL_ORGANIZATIONS, sessionForContext, traceToolFactory, } from "./session-bindings.js";
import { cortexOffered, decisionsOffered, FolderRefusedError, habitsOffered, nestOffered, projectFolderOffered, requestFolder, } from "./transport.js";
import { attachedFileId, rememberTurnAttachment } from "./turn-attachments.js";
const agentKey = (id) => id.trim().toLowerCase();
function sessionOf(sessionKey) {
    const project = projectSessionFor(sessionKey);
    if (project)
        return project;
    const conversation = conversationSessionFor(sessionKey);
    return conversation ? { ...conversation, projectId: "" } : undefined;
}
export function createFolderTool(ctx) {
    const found = sessionForContext(ctx, sessionOf, (binding) => projectOf(binding) ?? { ...conversationOf(binding), projectId: "" });
    const outside = found.session ? undefined : namedProjectSession(ctx, (account) => projectFolderOffered(account));
    const session = found.session
        ?? (outside && { accountId: outside.accountId ?? "", channelId: "", agentId: outside.agentId, projectId: "" });
    traceToolFactory(FOLDER_TOOL, ctx, session, { via: outside ? "project" : found.via });
    if (!session || (typeof ctx.agentId === "string" && agentKey(ctx.agentId) !== agentKey(session.agentId)))
        return null;
    if (!outside && !projectFolderOffered(session.accountId))
        return null;
    return {
        name: FOLDER_TOOL,
        label: "Project folder",
        description: FOLDER_TOOL_DESCRIPTION,
        parameters: FOLDER_PARAMETERS,
        async execute(_toolCallId, params, signal) {
            const action = params && typeof params === "object" ? params.action : undefined;
            if (isCortexAction(action) && session.channelId && !cortexOffered(session.accountId))
                throw new Error(CORTEX_UNAVAILABLE);
            if (isHabitsAction(action) && session.channelId && !habitsOffered(session.accountId))
                throw new Error(HABITS_UNAVAILABLE);
            if (isNestAction(action) && session.channelId && !nestOffered(session.accountId))
                throw new Error(NEST_UNAVAILABLE);
            if (isDecisionsAction(action) && session.channelId && !decisionsOffered(session.accountId))
                throw new Error(DECISIONS_UNAVAILABLE);
            const request = folderRequest(session, params);
            if (!session.accountId)
                throw new Error(SEVERAL_ORGANIZATIONS);
            let answer;
            try {
                answer = await requestFolder(request, {
                    accountId: session.accountId, signal, assertHandoff: ctx.assertInvocationCurrent,
                });
            }
            catch (error) {
                if (error instanceof FolderRefusedError) {
                    if (error.reason === "invalid_request" && typeof request.project === "string")
                        throw new Error(NAMED_PROJECT_UNKNOWN);
                    throw new Error(refusalMessage(error.reason, error.frame, request.type));
                }
                throw error;
            }
            const result = folderToolResult(request, answer);
            const attached = attachedFileId(answer);
            if (attached && typeof request.event_id === "string" && typeof request.channel_id === "string") {
                rememberTurnAttachment({
                    accountId: normalizeAccountId(session.accountId), channelId: request.channel_id, eventId: request.event_id,
                }, attached);
            }
            return result;
        },
    };
}
