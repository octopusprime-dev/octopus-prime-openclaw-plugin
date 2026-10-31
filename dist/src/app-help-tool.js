import { HELP_PARAMETERS, HELP_TOOL, HELP_TOOL_DESCRIPTION, helpPage, helpToolResult, refusedHelpResult, } from "./app-help.js";
import { conversationSessionFor } from "./channel-history.js";
import { traceToolFactory } from "./session-bindings.js";
import { HelpRefusedError, requestHelp } from "./transport.js";
const agentKey = (id) => id.trim().toLowerCase();
export function createHelpTool(ctx) {
    const session = conversationSessionFor(ctx.sessionKey);
    traceToolFactory(HELP_TOOL, ctx, session);
    if (!session || (typeof ctx.agentId === "string" && agentKey(ctx.agentId) !== agentKey(session.agentId)))
        return null;
    return {
        name: HELP_TOOL,
        label: "Octopus Prime help",
        description: HELP_TOOL_DESCRIPTION,
        parameters: HELP_PARAMETERS,
        async execute(_toolCallId, params, signal) {
            const checked = helpPage(params);
            if ("reason" in checked)
                return refusedHelpResult(checked.reason);
            let answer;
            try {
                answer = await requestHelp(checked.page, { accountId: session.accountId, signal });
            }
            catch (error) {
                if (error instanceof HelpRefusedError)
                    return refusedHelpResult(error.reason);
                throw error;
            }
            return helpToolResult(answer) ?? refusedHelpResult("unavailable");
        },
    };
}
