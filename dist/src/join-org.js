import { createHash } from "node:crypto";
import { normalizeAgentId } from "openclaw/plugin-sdk/routing";
import { accountAgentIds, accountBinding, accountEntryKey, accountSection, DEFAULT_ACCOUNT_ID, listConnectorAccountIds, normalizeAccountId, } from "./accounts.js";
import { normalizeIngressBackendUrl } from "./ingress-origin.js";
import { channelSection, OCTOPUS_CHANNEL_ID, optionalString, validatePinnedIdentity } from "./runtime-config.js";
import { accountIdIssue } from "./setup.js";
export { JOIN_ORG_CAPABILITY, SESSION_GUARD_CAPABILITY } from "./protocol.js";
export const JOIN_ORG_FRAME = "connector.join_org";
export const JOIN_ORG_RESULT = "connector.join_org.result";
export const LEAVE_ORG_FRAME = "connector.leave_org";
export const LEAVE_ORG_RESULT = "connector.leave_org.result";
const AGENTS_MAX = 20;
const REQUEST_ID_MAX = 128;
const CREDENTIAL_MAX = 512;
const ISO_UTC = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
export class JoinRefusal extends Error {
    code;
    constructor(code) {
        super(`join refused: ${code}`);
        this.name = "JoinRefusal";
        this.code = code;
    }
}
function record(value) {
    return value && typeof value === "object" && !Array.isArray(value) ? value : undefined;
}
export function joinedAccountId(connectorId) {
    const id = connectorId.trim();
    if (id === connectorId && id !== DEFAULT_ACCOUNT_ID && !accountIdIssue(id))
        return id;
    return `link-${createHash("sha256").update(connectorId).digest("hex").slice(0, 16)}`;
}
export function isJoinedAccount(cfg, accountId) {
    const id = normalizeAccountId(accountId);
    const connectorId = optionalString(accountSection(cfg, id).connectorId);
    return id !== DEFAULT_ACCOUNT_ID && connectorId !== undefined && accountEntryKey(cfg, id) !== undefined
        && joinedAccountId(connectorId) === id;
}
export function joinedAccountOf(cfg, connectorId) {
    const id = joinedAccountId(connectorId);
    return isJoinedAccount(cfg, id) && accountSection(cfg, id).connectorId === connectorId ? id : undefined;
}
export function expiryMs(value) {
    if (typeof value !== "string" || value.length > 64)
        return undefined;
    const parts = ISO_UTC.exec(value.trim());
    if (!parts)
        return undefined;
    const ms = Date.parse(`${parts[1]}${parts[2] ? parts[2].slice(0, 4) : ""}${parts[3]}`);
    return Number.isFinite(ms) ? ms : undefined;
}
function sameBackend(left, right) {
    try {
        return typeof left === "string" && typeof right === "string"
            && normalizeIngressBackendUrl(left) === normalizeIngressBackendUrl(right);
    }
    catch {
        return false;
    }
}
const bindingFor = (agentId, accountId) => ({
    agentId, match: { channel: OCTOPUS_CHANNEL_ID, accountId },
});
const sameList = (left, right) => left.length === right.length && [...left].sort().every((item, index) => item === [...right].sort()[index]);
export function addJoinedAccount(draft, joined) {
    const existing = listConnectorAccountIds(draft);
    if (existing.includes(joined.accountId) || accountEntryKey(draft, joined.accountId) !== undefined) {
        throw new JoinRefusal("already_joined");
    }
    for (const id of existing) {
        const section = accountSection(draft, id);
        if (optionalString(section.orgId) !== joined.orgId)
            continue;
        if (joined.agents.some((agent) => accountAgentIds(draft, id).includes(agent)))
            throw new JoinRefusal("already_joined");
    }
    const before = new Map(existing.map((id) => [id, accountAgentIds(draft, id)]));
    const bindings = Array.isArray(draft.bindings) ? draft.bindings : [];
    const kept = bindings.filter((raw) => accountBinding(raw)?.accountId !== "*");
    const named = new Set(kept.map(accountBinding).filter((binding) => binding !== undefined)
        .map((binding) => `${binding.agentId}\u0000${binding.accountId}`));
    const added = [];
    for (const [id, agents] of before) {
        for (const agent of agents) {
            if (!named.has(`${agent}\u0000${id}`))
                added.push(bindingFor(agent, id));
        }
    }
    for (const agent of joined.agents)
        added.push(bindingFor(agent, joined.accountId));
    draft.bindings = [...kept, ...added];
    const section = channelSection(draft);
    const accounts = record(section.accounts) ?? {};
    draft.channels = {
        ...draft.channels,
        [OCTOPUS_CHANNEL_ID]: {
            ...section,
            accounts: {
                ...accounts,
                [joined.accountId]: {
                    enabled: true,
                    backendUrl: joined.backendUrl,
                    connectorToken: joined.connectorToken,
                    connectorId: joined.connectorId,
                    orgId: joined.orgId,
                },
            },
        },
    };
    for (const [id, agents] of before) {
        if (!sameList(accountAgentIds(draft, id), agents))
            throw new JoinRefusal("config_write_failed");
    }
    if (!sameList(accountAgentIds(draft, joined.accountId), joined.agents))
        throw new JoinRefusal("config_write_failed");
}
export function removeJoinedAccount(draft, accountId) {
    if (!isJoinedAccount(draft, accountId))
        return false;
    const key = accountEntryKey(draft, accountId);
    const section = channelSection(draft);
    const accounts = { ...record(section.accounts) };
    if (key === undefined)
        return false;
    delete accounts[key];
    const { accounts: _accounts, ...root } = section;
    draft.channels = {
        ...draft.channels,
        [OCTOPUS_CHANNEL_ID]: Object.keys(accounts).length ? { ...root, accounts } : root,
    };
    if (Array.isArray(draft.bindings)) {
        const id = normalizeAccountId(accountId);
        draft.bindings = draft.bindings.filter((raw) => accountBinding(raw)?.accountId !== id);
    }
    return true;
}
function refused(requestId, code) {
    return { type: JOIN_ORG_RESULT, request_id: requestId, ok: false, code };
}
function requestIdOf(frame) {
    const id = frame.request_id;
    return typeof id === "string" && id.length > 0 && id.length <= REQUEST_ID_MAX ? id : undefined;
}
function pinned(value, label) {
    try {
        return validatePinnedIdentity(value, label);
    }
    catch {
        return undefined;
    }
}
export async function answerJoinOrg(frame, deps) {
    const requestId = requestIdOf(frame);
    if (requestId === undefined)
        return undefined;
    if (Array.isArray(frame.org_id) || Array.isArray(frame.connector_id) || Array.isArray(frame.credential)
        || frame.accounts !== undefined) {
        return refused(requestId, "limit");
    }
    const expires = expiryMs(frame.expires_at);
    if (expires === undefined || expires <= (deps.now ?? Date.now)())
        return refused(requestId, "expired");
    const cfg = deps.config();
    const source = accountSection(cfg, deps.accountId);
    if (!sameBackend(frame.backend_url, source.backendUrl))
        return refused(requestId, "bad_backend");
    const backendUrl = normalizeIngressBackendUrl(source.backendUrl);
    const asked = Array.isArray(frame.agents) ? frame.agents : [];
    const offered = accountAgentIds(cfg, deps.accountId);
    if (asked.length === 0 || asked.length > AGENTS_MAX
        || asked.some((agent) => typeof agent !== "string" || !offered.includes(normalizeAgentId(agent)) || normalizeAgentId(agent) !== agent)) {
        return refused(requestId, "agent_not_offered");
    }
    const agents = [...new Set(asked)].sort();
    const orgId = pinned(frame.org_id, "organization identity");
    const connectorId = pinned(frame.connector_id, "connector identity");
    const credential = typeof frame.credential === "string" && frame.credential.trim() === frame.credential
        && frame.credential.length > 0 && frame.credential.length <= CREDENTIAL_MAX ? frame.credential : undefined;
    if (!orgId || !connectorId || !credential)
        return refused(requestId, "config_write_failed");
    const accountId = joinedAccountId(connectorId);
    const already = accountEntryKey(cfg, accountId) !== undefined || listConnectorAccountIds(cfg).includes(accountId);
    if (already) {
        const section = accountSection(cfg, accountId);
        const same = isJoinedAccount(cfg, accountId) && section.connectorId === connectorId && section.orgId === orgId
            && section.connectorToken === credential && sameBackend(section.backendUrl, backendUrl)
            && sameList(accountAgentIds(cfg, accountId), agents);
        return same ? { type: JOIN_ORG_RESULT, request_id: requestId, ok: true, agents } : refused(requestId, "already_joined");
    }
    if (optionalString(source.orgId) === orgId)
        return refused(requestId, "already_joined");
    if (agents.some((agent) => !deps.guarded(cfg, agent)))
        return refused(requestId, "guard_unavailable");
    try {
        await deps.writeConfig((draft) => {
            addJoinedAccount(draft, { accountId, backendUrl, connectorToken: credential, connectorId, orgId, agents });
        });
    }
    catch (error) {
        return refused(requestId, error instanceof JoinRefusal ? error.code : "config_write_failed");
    }
    return { type: JOIN_ORG_RESULT, request_id: requestId, ok: true, agents };
}
export async function answerLeaveOrg(frame, deps) {
    const requestId = requestIdOf(frame);
    if (requestId === undefined)
        return undefined;
    const unknown = { type: LEAVE_ORG_RESULT, request_id: requestId, ok: false, code: "unknown_connector" };
    const connectorId = pinned(frame.connector_id, "connector identity");
    const cfg = deps.config();
    const accountId = connectorId === undefined ? undefined : joinedAccountOf(cfg, connectorId);
    if (accountId === undefined
        || !sameBackend(accountSection(cfg, accountId).backendUrl, accountSection(cfg, deps.accountId).backendUrl)) {
        return unknown;
    }
    let removed = false;
    try {
        await deps.writeConfig((draft) => {
            removed = removeJoinedAccount(draft, accountId);
            if (!removed)
                throw new JoinRefusal("config_write_failed");
        });
    }
    catch {
        return removed ? { type: LEAVE_ORG_RESULT, request_id: requestId, ok: false, code: "config_write_failed" } : unknown;
    }
    return { type: LEAVE_ORG_RESULT, request_id: requestId, ok: true };
}
export async function forgetRefusedAccount(accountId, deps) {
    let removed = false;
    try {
        await deps.writeConfig((draft) => {
            removed = removeJoinedAccount(draft, accountId);
            if (!removed)
                throw new JoinRefusal("config_write_failed");
        });
    }
    catch {
        return false;
    }
    return removed;
}
