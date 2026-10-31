import { CALENDAR_PARAMETERS, CALENDAR_TOOL, CALENDAR_TOOL_DESCRIPTION, PROJECTS_PARAMETERS, PROJECTS_TOOL, PROJECTS_TOOL_DESCRIPTION, refusedToolResult, TASKS_PARAMETERS, TASKS_TOOL, TASKS_TOOL_DESCRIPTION, workRequest, workToolResult, } from "./agent-work.js";
import { conversationSessionFor } from "./channel-history.js";
import { conversationOf, sessionForContext, traceToolFactory } from "./session-bindings.js";
import { AgentWorkRefusedError, agentWorkOffered, requestAgentWork } from "./transport.js";
const agentKey = (id) => id.trim().toLowerCase();
const TOOLS = {
    tasks: { name: TASKS_TOOL, label: "Tasks", description: TASKS_TOOL_DESCRIPTION, parameters: TASKS_PARAMETERS },
    calendar: { name: CALENDAR_TOOL, label: "Calendar", description: CALENDAR_TOOL_DESCRIPTION, parameters: CALENDAR_PARAMETERS },
    projects: { name: PROJECTS_TOOL, label: "Projects", description: PROJECTS_TOOL_DESCRIPTION, parameters: PROJECTS_PARAMETERS },
};
export function createAgentWorkTool(tool, ctx) {
    const { session, via } = sessionForContext(ctx, conversationSessionFor, conversationOf);
    traceToolFactory(TOOLS[tool].name, ctx, session, { via });
    if (!session || (typeof ctx.agentId === "string" && agentKey(ctx.agentId) !== agentKey(session.agentId)))
        return null;
    if (!agentWorkOffered(session.accountId))
        return null;
    const { name, label, description, parameters } = TOOLS[tool];
    return {
        name,
        label,
        description,
        parameters: parameters,
        async execute(_toolCallId, params, signal) {
            const request = workRequest(session, tool, params);
            let answer;
            try {
                answer = await requestAgentWork(request, {
                    accountId: session.accountId, signal, assertHandoff: ctx.assertInvocationCurrent,
                });
            }
            catch (error) {
                if (error instanceof AgentWorkRefusedError) {
                    return refusedToolResult(request, error.reason, error.detail, error.code);
                }
                throw error;
            }
            return workToolResult(request, answer);
        },
    };
}
