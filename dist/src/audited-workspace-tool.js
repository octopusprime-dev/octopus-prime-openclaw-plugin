import { AUDIT_PARAMETERS, AUDIT_TOOL, AUDIT_TOOL_DESCRIPTION, auditCall, auditedSessionFor, auditToolResult, refusalMessage, } from "./audited-workspace.js";
import { auditedOf, sessionForContext, traceToolFactory } from "./session-bindings.js";
import { AuditRefusedError, requestAudit } from "./transport.js";
const agentKey = (id) => id.trim().toLowerCase();
export function createAuditTool(ctx) {
    const { session, via } = sessionForContext(ctx, auditedSessionFor, auditedOf);
    traceToolFactory(AUDIT_TOOL, ctx, session, { via });
    if (!session || (typeof ctx.agentId === "string" && agentKey(ctx.agentId) !== agentKey(session.agentId)))
        return null;
    return {
        name: AUDIT_TOOL,
        label: "Audited workspace",
        description: AUDIT_TOOL_DESCRIPTION,
        parameters: AUDIT_PARAMETERS,
        async execute(_toolCallId, params, signal) {
            const call = auditCall(session, params);
            let answer;
            try {
                answer = await requestAudit(call.request, {
                    accountId: session.accountId, signal, assertHandoff: ctx.assertInvocationCurrent,
                });
            }
            catch (error) {
                if (error instanceof AuditRefusedError)
                    throw new Error(refusalMessage(error.reason, call));
                throw error;
            }
            return auditToolResult(call, answer);
        },
    };
}
