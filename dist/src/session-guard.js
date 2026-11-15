import { homedir } from "node:os";
import path from "node:path";
import { resolveAgentConfig, resolveAgentWorkspaceDir, resolveDefaultModelForAgent } from "openclaw/plugin-sdk/agent-runtime";
import { normalizeAgentId } from "openclaw/plugin-sdk/routing";
import { resolveStateDir } from "openclaw/plugin-sdk/state-paths";
import { agentAccountIds, normalizeAccountId } from "./accounts.js";
import { CHANNEL_HISTORY_TOOL } from "./channel-history.js";
import { OCTOPUS_CHANNEL_ID } from "./runtime-config.js";
export const GUARDED_RUNTIMES = new Set([
    "openclaw", "pi", "codex", "codex-app-server", "copilot", "claude-cli",
]);
export const OTHER_ORGANIZATION_LINE = "You work in more than one organization, so from here you can reach only this "
    + `organization's conversations. For this conversation's earlier messages, use ${CHANNEL_HISTORY_TOOL}.`;
export const KEPT_CONVERSATIONS_LINE = "You work in more than one organization, so the conversations kept on this "
    + "computer stay closed from here. Work with the files in your workspace.";
export const ONE_ORGANIZATION_LINE = "You're working in this organization right now. Use only this organization's "
    + "conversations and files.";
const SESSION_TOOLS = new Set([
    "sessions_list", "sessions_history", "sessions_search", "session_status", "sessions_send", "sessions_spawn",
    "memory_search",
]);
const FILE_TOOLS = new Set(["read", "write", "edit", "grep", "glob", "ls", "find"]);
const WALKING_TOOLS = new Set(["grep", "glob", "ls", "find"]);
const PATH_PARAMS = ["path", "file_path", "filePath", "file", "dir", "directory", "cwd"];
const OCTOPUS_KEY = /^agent:([^\s:]+):octopus-prime(?::([^\s:]+))?:channel:([^\s:]+)(?::\S*)?$/u;
let registered = false;
let resolver;
let loading;
export function markSessionGuardRegistered() {
    registered = true;
    void loadSessionGuard();
}
export function loadSessionGuard() {
    loading ??= import("openclaw/plugin-sdk/command-auth-native").then((sdk) => {
        const found = sdk.resolveEffectiveAgentRuntime;
        if (typeof found === "function")
            resolver ??= found;
    }, () => undefined);
    return loading;
}
export function setSessionGuardForTest(state) {
    registered = state.registered;
    resolver = state.resolver;
    loading = state.resolver ? Promise.resolve() : undefined;
}
function record(value) {
    return value && typeof value === "object" && !Array.isArray(value) ? value : undefined;
}
const text = (value) => (typeof value === "string" && value.trim() ? value.trim() : undefined);
function fallbackRefs(cfg, agentId) {
    const own = resolveAgentConfig(cfg, agentId)?.model;
    let list;
    if (typeof own === "string")
        list = [];
    else if (record(own) && Object.hasOwn(record(own), "fallbacks"))
        list = record(own).fallbacks;
    else if (record(own) && text(record(own).primary))
        list = [];
    else
        list = record(record(record(cfg.agents)?.defaults)?.model)?.fallbacks;
    return Array.isArray(list) ? list.map(text).filter((ref) => ref !== undefined) : [];
}
export function sessionGuardAvailable(cfg, agentId) {
    if (!registered || !resolver)
        return false;
    try {
        const agent = normalizeAgentId(agentId);
        const primary = resolveDefaultModelForAgent({ cfg, agentId: agent });
        const models = [{ provider: primary.provider, modelId: primary.model }];
        for (const ref of fallbackRefs(cfg, agent)) {
            const slash = ref.indexOf("/");
            if (slash <= 0 || slash === ref.length - 1)
                return false;
            models.push({ provider: ref.slice(0, slash), modelId: ref.slice(slash + 1) });
        }
        return models.every(({ provider, modelId }) => typeof provider === "string" && typeof modelId === "string"
            && GUARDED_RUNTIMES.has(String(resolver({ cfg, provider, modelId, agentId: agent })).trim().toLowerCase()));
    }
    catch {
        return false;
    }
}
export function accountOfSessionKey(sessionKey) {
    if (typeof sessionKey !== "string")
        return undefined;
    const key = OCTOPUS_KEY.exec(sessionKey.trim().toLowerCase());
    return key ? normalizeAccountId(key[2] ?? "default") : undefined;
}
export function turnAccount(ctx, homeAccount) {
    const home = homeAccount(ctx.sessionKey) ?? accountOfSessionKey(ctx.sessionKey);
    if (home)
        return normalizeAccountId(home);
    if (ctx.requester?.channel === OCTOPUS_CHANNEL_ID && text(ctx.requester.accountId)) {
        return normalizeAccountId(ctx.requester.accountId);
    }
    return undefined;
}
function sessionOfAccount(sessionKey, accountId, homeAccount) {
    if (typeof sessionKey !== "string" || !sessionKey.trim())
        return false;
    const account = homeAccount(sessionKey.trim()) ?? accountOfSessionKey(sessionKey);
    return account !== undefined && normalizeAccountId(account) === accountId;
}
function expandHome(value) {
    return value === "~" ? homedir() : value.startsWith("~/") ? path.join(homedir(), value.slice(2)) : value;
}
function inside(child, parent) {
    const relative = path.relative(parent, child);
    return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}
function reachesStores(tool, params, stores, workspace) {
    const paths = PATH_PARAMS.map((key) => params[key]).filter((value) => typeof value === "string" && value.trim() !== "");
    if (tool === "glob" && typeof params.pattern === "string" && path.isAbsolute(expandHome(params.pattern)))
        paths.push(params.pattern);
    return paths.some((raw) => {
        const resolved = path.resolve(workspace, expandHome(raw.trim()));
        return inside(resolved, stores) || (WALKING_TOOLS.has(tool) && inside(stores, resolved));
    });
}
const blocked = (blockReason) => ({ block: true, blockReason });
export function guardSessionTool(event, ctx, deps) {
    const tool = typeof event?.toolName === "string" ? event.toolName.trim().toLowerCase() : "";
    if (!SESSION_TOOLS.has(tool) && !FILE_TOOLS.has(tool))
        return undefined;
    const turn = ctx ?? {};
    const account = turnAccount(turn, deps.homeAccount);
    const agentId = text(turn.agentId) ?? (typeof turn.sessionKey === "string" ? OCTOPUS_KEY.exec(turn.sessionKey.trim().toLowerCase())?.[1] : undefined);
    if (!account || !agentId)
        return undefined;
    let cfg;
    try {
        cfg = deps.config();
    }
    catch {
        cfg = undefined;
    }
    if (!cfg)
        return undefined;
    let accounts;
    try {
        accounts = agentAccountIds(cfg, agentId);
    }
    catch {
        return undefined;
    }
    if (accounts.length < 2)
        return undefined;
    const params = record(event?.params) ?? {};
    const ofAccount = (key) => sessionOfAccount(key, account, deps.homeAccount);
    if (FILE_TOOLS.has(tool)) {
        let stores;
        let workspace;
        try {
            stores = path.resolve(deps.stateDir?.() ?? resolveStateDir(process.env), "agents");
            workspace = resolveAgentWorkspaceDir(cfg, normalizeAgentId(agentId));
        }
        catch {
            return blocked(KEPT_CONVERSATIONS_LINE);
        }
        return reachesStores(tool, params, stores, workspace) ? blocked(KEPT_CONVERSATIONS_LINE) : undefined;
    }
    switch (tool) {
        case "sessions_list":
            return blocked(OTHER_ORGANIZATION_LINE);
        case "sessions_history":
            return params.sessionId === undefined && ofAccount(params.sessionKey) ? undefined : blocked(OTHER_ORGANIZATION_LINE);
        case "sessions_search":
            return ofAccount(params.sessionKey) ? undefined : blocked(OTHER_ORGANIZATION_LINE);
        case "session_status":
            return params.sessionKey === undefined || ofAccount(params.sessionKey) ? undefined : blocked(OTHER_ORGANIZATION_LINE);
        case "sessions_send":
            return params.label === undefined && params.agentId === undefined && ofAccount(params.sessionKey)
                ? undefined : blocked(OTHER_ORGANIZATION_LINE);
        case "sessions_spawn":
            return params.context !== "fork" || ofAccount(turn.sessionKey) ? undefined : blocked(OTHER_ORGANIZATION_LINE);
        case "memory_search": {
            const corpus = typeof params.corpus === "string" ? params.corpus.trim().toLowerCase() : undefined;
            if (corpus === undefined || corpus === "")
                return { params: { ...params, corpus: "memory" } };
            return corpus === "memory" || corpus === "wiki" ? undefined : blocked(OTHER_ORGANIZATION_LINE);
        }
        default:
            return undefined;
    }
}
export function oneOrganizationRule(on, also) {
    if (!on)
        return also;
    return { appendSystemContext: also ? `${ONE_ORGANIZATION_LINE}\n\n${also.appendSystemContext}` : ONE_ORGANIZATION_LINE };
}
export function guardedTurn(ctx, deps) {
    const turn = ctx ?? {};
    if (!turnAccount(turn, deps.homeAccount))
        return false;
    const agentId = text(turn.agentId) ?? (typeof turn.sessionKey === "string" ? OCTOPUS_KEY.exec(turn.sessionKey.trim().toLowerCase())?.[1] : undefined);
    if (!agentId)
        return false;
    try {
        const cfg = deps.config();
        return cfg !== undefined && agentAccountIds(cfg, agentId).length >= 2;
    }
    catch {
        return false;
    }
}
