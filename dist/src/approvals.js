import { createChannelApprovalNativeRuntimeAdapter, } from "openclaw/plugin-sdk/approval-handler-runtime";
import { normalizeAgentId } from "openclaw/plugin-sdk/routing";
import { accountAgentIds, listConnectorAccountIds, normalizeAccountId } from "./accounts.js";
export const CHANNEL = "octopus-prime";
export const HELLO_FRAME = "approvals.hello";
export const CONFIG_FRAME = "approvals.config";
export const REQUEST_FRAME = "approval.request";
export const REQUEST_RESULT = "approval.request.result";
export const REQUEST_REJECTED = "approval.request.rejected";
export const DECIDE_FRAME = "approval.decide";
export const DECIDE_RESULT = "approval.decide.result";
export const RESOLVED_FRAME = "approval.resolved";
export const EXPIRED_FRAME = "approval.expired";
export const CHECK_FRAME = "approvals.check";
export const CHECK_RESULT = "approvals.check.result";
export const DECISIONS = ["allow-once", "allow-always", "deny"];
const KINDS = ["exec", "plugin"];
export const COMMAND_MAX = 4000;
const FOLDER_MAX = 1000;
const NAME_MAX = 128;
const TITLE_MAX = 80;
const TEXT_MAX = 512;
const ID_MAX = 128;
const UNSHOWABLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const REMEMBERED = 500;
const accounts = new Map();
function stateOf(accountId) {
    const id = normalizeAccountId(accountId);
    let state = accounts.get(id);
    if (!state) {
        state = { enabled: false, forwarded: new Map(), resolvedHere: new Set() };
        accounts.set(id, state);
    }
    return state;
}
export function setApprovalsEnabled(accountId, enabled) {
    const state = stateOf(accountId);
    state.enabled = enabled === true;
    if (!state.enabled)
        state.checks = undefined;
}
export function approvalsEnabled(accountId) {
    return stateOf(accountId).enabled;
}
export function bindApprovalGateway(accountId, gatewayRuntime) {
    stateOf(accountId).gatewayRuntime = gatewayRuntime ?? undefined;
}
export function forgetApprovalAccounts() {
    accounts.clear();
}
function remember(state, approvalId, forwarded) {
    state.forwarded.delete(approvalId);
    state.forwarded.set(approvalId, forwarded);
    while (state.forwarded.size > REMEMBERED)
        state.forwarded.delete(state.forwarded.keys().next().value);
}
export function forwardedCount(accountId) {
    return stateOf(accountId).forwarded.size;
}
const text = (value) => (typeof value === "string" ? value : undefined);
export function approvalConversation(request, accountId) {
    const payload = request?.request ?? {};
    const account = normalizeAccountId(accountId);
    const source = text(payload.turnSourceChannel)?.trim().toLowerCase();
    const to = text(payload.turnSourceTo)?.trim();
    if (source) {
        if (source !== CHANNEL || !to)
            return undefined;
        const sourceAccount = text(payload.turnSourceAccountId)?.trim();
        if (normalizeAccountId(sourceAccount || undefined) !== account)
            return undefined;
        return to;
    }
    const session = text(payload.sessionKey) ?? "";
    const prefix = account === "default" ? `:${CHANNEL}:channel:` : `:${CHANNEL}:${account}:channel:`;
    const at = session.indexOf(prefix);
    if (!session.startsWith("agent:") || at < 0)
        return undefined;
    const channelId = session.slice(at + prefix.length);
    return channelId && !channelId.includes(":") ? channelId : undefined;
}
function commandOf(request, view) {
    return text(view?.commandText) ?? text(request.request.command);
}
export function handlesApproval(request, approvalKind, accountId, now = Date.now()) {
    if (!approvalsEnabled(accountId) || !KINDS.includes(approvalKind))
        return false;
    if (!request || typeof request.id !== "string" || !request.id || request.id.length > ID_MAX)
        return false;
    if (typeof request.expiresAtMs !== "number" || request.expiresAtMs <= now)
        return false;
    if (!approvalConversation(request, accountId))
        return false;
    if (approvalKind === "exec") {
        const command = commandOf(request);
        if (!command || command.length > COMMAND_MAX || UNSHOWABLE.test(command))
            return false;
    }
    return true;
}
function bounded(value, max) {
    if (typeof value !== "string")
        return null;
    const cleaned = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ");
    if (!cleaned.trim())
        return null;
    return cleaned.length <= max ? cleaned : `${cleaned.slice(0, max - 1)}…`;
}
function oneOf(value, allowed) {
    return typeof value === "string" && allowed.includes(value) ? value : null;
}
export function offeredDecisions(request, view) {
    const fromView = Array.isArray(view?.actions)
        ? view.actions.map((action) => action?.decision)
        : undefined;
    const fromRequest = Array.isArray(request.request.allowedDecisions) ? request.request.allowedDecisions : undefined;
    const listed = fromView?.length ? fromView : fromRequest;
    if (!listed)
        return [...DECISIONS];
    return DECISIONS.filter((decision) => listed.includes(decision));
}
export function requestFrame(requestId, request, approvalKind, accountId, view = {}) {
    const payload = request.request;
    const frame = {
        type: REQUEST_FRAME,
        request_id: requestId,
        approval_id: request.id,
        kind: approvalKind,
        agent_id: bounded(text(view.agentId) ?? payload.agentId, ID_MAX),
        channel_id: approvalConversation(request, accountId) ?? null,
        allowed_decisions: offeredDecisions(request, view),
        created_at_ms: Math.floor(request.createdAtMs) || Date.now(),
        expires_at_ms: Math.floor(request.expiresAtMs),
    };
    if (approvalKind === "exec") {
        Object.assign(frame, {
            command: commandOf(request, view) ?? null,
            cwd: bounded(text(view.cwd) ?? payload.cwd, FOLDER_MAX),
            host: oneOf(text(view.host) ?? payload.host, ["gateway", "node", "sandbox"]),
            warning: bounded(text(view.warningText) ?? payload.warningText, TEXT_MAX),
        });
    }
    else {
        Object.assign(frame, {
            title: bounded(text(view.title) ?? payload.title, TITLE_MAX),
            description: bounded(text(view.description) ?? payload.description, TEXT_MAX),
            severity: oneOf(text(view.severity) ?? payload.severity, ["info", "warning", "critical"]),
            tool_name: bounded(text(view.toolName) ?? payload.toolName, NAME_MAX),
            plugin_id: bounded(text(view.pluginId) ?? payload.pluginId, NAME_MAX),
        });
    }
    return frame;
}
export async function decideApproval(frame, accountId, deps) {
    const requestId = typeof frame.request_id === "string" && frame.request_id.length <= ID_MAX ? frame.request_id : "";
    const approvalId = typeof frame.approval_id === "string" ? frame.approval_id : "";
    const answer = (status, decision) => ({
        type: DECIDE_RESULT, request_id: requestId, approval_id: approvalId, status,
        ...(typeof decision === "string" && DECISIONS.includes(decision) ? { decision } : {}),
    });
    const state = stateOf(accountId);
    const decision = oneOf(frame.decision, DECISIONS);
    const forwarded = approvalId ? state.forwarded.get(approvalId) : undefined;
    if (!requestId || !decision || !forwarded || !state.enabled || !forwarded.allowed.includes(decision)) {
        return answer("refused");
    }
    if (forwarded.expiresAtMs <= (deps.now ?? Date.now)())
        return answer("not_found");
    let result;
    try {
        result = (await deps.resolve({
            approvalId, decision, approvalKind: forwarded.kind,
            ...(state.gatewayRuntime ? { gatewayRuntime: state.gatewayRuntime } : {}),
        }) ?? {});
    }
    catch (error) {
        return answer(deps.isNotFound(error) ? "not_found" : "failed");
    }
    const status = result.approval?.status;
    const recorded = result.approval?.decision;
    if ((status === "allowed" || status === "denied") && typeof recorded === "string") {
        if (result.applied === true && recorded === decision) {
            state.resolvedHere.add(approvalId);
            return answer("resolved", recorded);
        }
        return answer("answered", recorded);
    }
    return answer("not_found");
}
const entryOf = (params) => normalizeAccountId(params.accountId);
export function approvalNativeRuntime(transport) {
    return createChannelApprovalNativeRuntimeAdapter({
        eventKinds: ["exec", "plugin"],
        availability: {
            isConfigured: (params) => Boolean(params.context),
            shouldHandle: (params) => handlesApproval(params.request, params.approvalKind, params.accountId),
        },
        presentation: {
            buildPendingPayload: (params) => requestFrame(transport.newRequestId(), params.request, params.approvalKind, params.accountId, params.view),
            buildResolvedResult: (params) => ({ kind: "update", payload: { decision: String(params.view.decision) } }),
            buildExpiredResult: () => ({ kind: "update", payload: { expired: true } }),
        },
        transport: {
            prepareTarget: (params) => {
                const channelId = params.plannedTarget.target.to;
                return channelId ? { dedupeKey: `${CHANNEL}:${entryOf(params)}:${channelId}`, target: { channelId } } : null;
            },
            deliverPending: async (params) => {
                const accountId = entryOf(params);
                const request = params.request;
                const shown = await transport.request(accountId, params.pendingPayload);
                if (!shown)
                    return null;
                remember(stateOf(accountId), request.id, {
                    kind: params.approvalKind,
                    allowed: params.pendingPayload.allowed_decisions ?? [],
                    expiresAtMs: request.expiresAtMs,
                });
                return { accountId, approvalId: request.id };
            },
            updateEntry: async (params) => {
                const state = stateOf(params.entry.accountId);
                const approvalId = params.entry.approvalId;
                state.forwarded.delete(approvalId);
                const here = state.resolvedHere.delete(approvalId);
                const payload = params.payload;
                transport.notify(params.entry.accountId, payload.expired || params.phase === "expired"
                    ? { type: EXPIRED_FRAME, approval_id: approvalId }
                    : { type: RESOLVED_FRAME, approval_id: approvalId, decision: payload.decision, by: here ? "octopus" : "openclaw" });
            },
        },
    });
}
export function octopusApprovalCapability(transport) {
    return {
        native: {
            describeDeliveryCapabilities: (params) => ({
                enabled: approvalsEnabled(params.accountId),
                preferredSurface: "origin",
                supportsOriginSurface: true,
                supportsApproverDmSurface: false,
            }),
            resolveOriginTarget: (params) => {
                const to = approvalConversation(params.request, params.accountId);
                return to ? { to } : null;
            },
        },
        nativeRuntime: approvalNativeRuntime(transport),
        delivery: {
            shouldSuppressForwardingFallback: (params) => params.target.channel === CHANNEL
                && approvalsEnabled(params.target.accountId),
        },
    };
}
export function configEnabled(frame) {
    return frame.enabled === true;
}
const WAIT_MAX_MS = 10_000;
const WAIT_DEFAULT_MS = 3_000;
const LIST_MAX = 500;
const PARAMS_JSON_MAX = 60_000;
export const ASK_DECISIONS = ["allow-once", "deny"];
export const ASK_TIMEOUT_MS = 600_000;
const FALLBACK_TITLE = "Approve this action";
const FALLBACK_LEAD = "This may spend money, sign in, delete something for good or send something outside your "
    + "organization.";
const names = (list) => (Array.isArray(list)
    ? list.filter((item) => typeof item === "string" && item.length > 0 && item.length <= NAME_MAX)
        .map((item) => item.toLowerCase()).slice(0, LIST_MAX)
    : []);
export function setApprovalChecks(accountId, frame) {
    const state = stateOf(accountId);
    const raw = frame.checks;
    if (!configEnabled(frame) || !raw || typeof raw !== "object" || Array.isArray(raw)) {
        state.checks = undefined;
        return;
    }
    const pushed = raw;
    const wait = typeof pushed.wait_ms === "number" && Number.isFinite(pushed.wait_ms) ? Math.floor(pushed.wait_ms) : WAIT_DEFAULT_MS;
    state.checks = {
        waitMs: Math.min(Math.max(wait, 0), WAIT_MAX_MS),
        goTools: new Set(names(pushed.go_tools)),
        goPrefixes: names(pushed.go_prefixes),
        askTools: new Set(names(pushed.ask_tools)),
        askPrograms: new Set(names(pushed.ask_programs)),
    };
}
export function approvalChecks(accountId) {
    return stateOf(accountId).checks;
}
export function sentParams(value) {
    const cut = (item, depth) => {
        if (typeof item === "string")
            return item.length > COMMAND_MAX ? item.slice(0, COMMAND_MAX) : item;
        if (typeof item === "number" || typeof item === "boolean" || item === null)
            return item;
        if (depth >= 4 || typeof item !== "object")
            return null;
        if (Array.isArray(item))
            return item.slice(0, 50).map((entry) => cut(entry, depth + 1));
        return Object.fromEntries(Object.entries(item).slice(0, 50)
            .map(([key, entry]) => [key.slice(0, NAME_MAX), cut(entry, depth + 1)]));
    };
    const params = value && typeof value === "object" && !Array.isArray(value)
        ? cut(value, 0) : {};
    if (JSON.stringify(params).length <= PARAMS_JSON_MAX)
        return params;
    return Object.fromEntries(["command", "action", "channel"].filter((key) => typeof params[key] === "string")
        .map((key) => [key, params[key]]));
}
function commandText(params) {
    const command = params.command;
    if (typeof command === "string")
        return command;
    return Array.isArray(command) && command.every((part) => typeof part === "string") ? command.join(" ") : undefined;
}
function onShortList(checks, tool, params) {
    if (checks.askTools.has(tool))
        return true;
    const first = commandText(params)?.trim().split(/\s+/, 1)[0] ?? "";
    return Boolean(first) && checks.askPrograms.has(first.slice(first.lastIndexOf("/") + 1).toLowerCase());
}
function askOf(answer, tool, params) {
    const command = commandText(params);
    const shown = (command ? `Command: ${command}` : `Tool: ${tool}`).replace(/\s+/g, " ");
    return {
        requireApproval: {
            title: bounded(answer?.title, TITLE_MAX) ?? FALLBACK_TITLE,
            description: bounded(answer?.description, TEXT_MAX) ?? bounded(`${FALLBACK_LEAD} ${shown}`, 480) ?? FALLBACK_LEAD,
            severity: oneOf(answer?.severity, ["info", "warning", "critical"]) ?? "warning",
            allowedDecisions: [...ASK_DECISIONS],
            timeoutMs: ASK_TIMEOUT_MS,
        },
    };
}
export function accountForCall(ctx, homeAccount, cfg) {
    const home = homeAccount(ctx.sessionKey);
    if (home)
        return normalizeAccountId(home);
    if (ctx.requester?.channel === CHANNEL)
        return normalizeAccountId(ctx.requester.accountId);
    if (!cfg || typeof ctx.agentId !== "string" || !ctx.agentId.trim())
        return undefined;
    const agent = normalizeAgentId(ctx.agentId);
    return listConnectorAccountIds(cfg).find((id) => approvalsEnabled(id) && accountAgentIds(cfg, id).includes(agent));
}
export async function askFirst(event, ctx, deps) {
    const tool = typeof event?.toolName === "string" ? event.toolName.trim() : "";
    if (!tool || tool.length > NAME_MAX)
        return undefined;
    const accountId = deps.accountFor(ctx ?? {});
    if (!accountId || !approvalsEnabled(accountId))
        return undefined;
    const checks = stateOf(accountId).checks;
    const name = tool.toLowerCase();
    if (!checks || checks.goTools.has(name) || checks.goPrefixes.some((prefix) => name.startsWith(prefix)))
        return undefined;
    const params = sentParams(event?.params);
    const frame = { type: CHECK_FRAME, request_id: deps.newRequestId(), tool, params };
    let answer;
    try {
        answer = await deps.check(accountId, frame, checks.waitMs, ctx?.abortSignal);
    }
    catch {
        answer = undefined;
    }
    if (answer?.type === CHECK_RESULT && answer.request_id === frame.request_id
        && (answer.verdict === "ask" || answer.verdict === "go")) {
        return answer.verdict === "ask" ? askOf(answer, tool, params) : undefined;
    }
    return onShortList(checks, name, params) ? askOf(undefined, tool, params) : undefined;
}
