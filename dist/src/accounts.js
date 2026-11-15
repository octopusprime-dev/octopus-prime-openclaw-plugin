import { createAccountListHelpers } from "openclaw/plugin-sdk/account-helpers";
import { DEFAULT_ACCOUNT_ID, normalizeAccountId } from "openclaw/plugin-sdk/account-id";
import { resolveAccountKey, resolveNormalizedAccountEntry } from "openclaw/plugin-sdk/account-resolution";
import { listAgentIds } from "openclaw/plugin-sdk/agent-runtime";
import { normalizeAgentId } from "openclaw/plugin-sdk/routing";
import { channelSection, OCTOPUS_CHANNEL_ID } from "./runtime-config.js";
export { DEFAULT_ACCOUNT_ID, normalizeAccountId };
const CONNECTOR_FIELDS = ["backendUrl", "connectorToken", "connectorId", "orgId"];
const listing = createAccountListHelpers(OCTOPUS_CHANNEL_ID, {
    normalizeAccountId,
    implicitDefaultAccount: { channelKeys: CONNECTOR_FIELDS },
});
function record(value) {
    return value && typeof value === "object" && !Array.isArray(value) ? value : undefined;
}
export function accountEntries(cfg) {
    return record(channelSection(cfg).accounts);
}
export function listConnectorAccountIds(cfg) {
    return listing.listAccountIds(cfg);
}
export function defaultConnectorAccountId(cfg) {
    return listing.resolveDefaultAccountId(cfg);
}
export function logPrefix(accountId) {
    const id = normalizeAccountId(accountId);
    return id === DEFAULT_ACCOUNT_ID ? OCTOPUS_CHANNEL_ID : `${OCTOPUS_CHANNEL_ID} account ${id}`;
}
export function accountEntryKey(cfg, accountId) {
    return resolveAccountKey(accountEntries(cfg), normalizeAccountId(accountId), normalizeAccountId);
}
export function accountSection(cfg, accountId) {
    const id = normalizeAccountId(accountId);
    const entry = record(resolveNormalizedAccountEntry(accountEntries(cfg), id, normalizeAccountId));
    if (id !== DEFAULT_ACCOUNT_ID)
        return { ...entry };
    const { accounts: _accounts, ...root } = channelSection(cfg);
    return { ...root, ...entry };
}
export function accountEnabled(cfg, accountId) {
    return channelSection(cfg).enabled !== false && accountSection(cfg, accountId).enabled !== false;
}
export function withAccountConfig(cfg, accountId, fields) {
    const id = normalizeAccountId(accountId);
    const section = channelSection(cfg);
    const accounts = accountEntries(cfg);
    const key = accountEntryKey(cfg, id);
    if (id === DEFAULT_ACCOUNT_ID && key === undefined) {
        return { ...cfg, channels: { ...cfg.channels, [OCTOPUS_CHANNEL_ID]: { ...section, ...fields } } };
    }
    const entry = key === undefined ? undefined : record(accounts?.[key]);
    return {
        ...cfg,
        channels: {
            ...cfg.channels,
            [OCTOPUS_CHANNEL_ID]: { ...section, accounts: { ...accounts, [key ?? id]: { ...entry, ...fields } } },
        },
    };
}
export function accountBinding(raw) {
    const binding = record(raw);
    const match = record(binding?.match);
    if (!binding || !match || binding.type === "acp")
        return undefined;
    if (typeof match.channel !== "string" || match.channel.trim().toLowerCase() !== OCTOPUS_CHANNEL_ID)
        return undefined;
    if (match.peer !== undefined || match.guildId !== undefined || match.teamId !== undefined || match.roles !== undefined)
        return undefined;
    const accountId = typeof match.accountId === "string" ? match.accountId.trim() : "";
    if (typeof binding.agentId !== "string" || !accountId)
        return undefined;
    return { agentId: normalizeAgentId(binding.agentId), accountId: accountId === "*" ? "*" : normalizeAccountId(accountId) };
}
function accountBindings(cfg) {
    const bindings = Array.isArray(cfg.bindings) ? cfg.bindings : [];
    return bindings.map(accountBinding).filter((binding) => binding !== undefined);
}
export function accountAgentIds(cfg, accountId) {
    const agents = listAgentIds(cfg);
    const bindings = accountBindings(cfg);
    if (bindings.length === 0 || listConnectorAccountIds(cfg).length < 2)
        return agents;
    const id = normalizeAccountId(accountId);
    const named = bindings.some((binding) => binding.accountId === id);
    const bound = new Set(bindings.map((binding) => binding.agentId));
    const offered = new Set(bindings.filter((binding) => binding.accountId === id || binding.accountId === "*")
        .map((binding) => binding.agentId));
    return agents.filter((agent) => offered.has(agent) || (!named && !bound.has(agent)));
}
export function agentAccountIds(cfg, agentId) {
    const agent = normalizeAgentId(agentId);
    return listConnectorAccountIds(cfg).filter((id) => accountEnabled(cfg, id) && accountAgentIds(cfg, id).includes(agent));
}
