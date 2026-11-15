import { defineChannelSetupContract } from "openclaw/plugin-sdk/channel-setup";
import { accountSection, listConnectorAccountIds, normalizeAccountId, withAccountConfig, } from "./accounts.js";
import { ALLOW_NOTE, remoteResetAllowed } from "./gateway-reset.js";
import { normalizeIngressBackendUrl } from "./ingress-origin.js";
import { optionalString, validatePinnedIdentity } from "./runtime-config.js";
import { CONNECTOR_PROTOCOL_HOST, PLUGIN_VERSION } from "./protocol.js";
function preparedSetup(input) {
    const value = input;
    if (!value.connectorToken || !value.connectorId || !value.orgId) {
        throw new Error("Octopus Prime setup must complete authenticated connector exchange before configuration is written");
    }
    return value;
}
const RESERVED_ACCOUNT_IDS = new Set(["channel", "group", "direct", "dm", "thread"]);
export function accountIdIssue(accountId) {
    if (RESERVED_ACCOUNT_IDS.has(accountId)) {
        return `Octopus Prime cannot use "${accountId}" as an account name: choose another name`;
    }
    return normalizeAccountId(accountId) === accountId && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(accountId)
        ? undefined
        : `Octopus Prime cannot use "${accountId}" as an account name: use letters, digits, "-" and "_"`;
}
function organizationIssue(cfg, accountId, orgId) {
    const pinned = optionalString(accountSection(cfg, accountId).orgId);
    if (pinned && pinned !== orgId) {
        return `This setup code is for organization ${orgId}, but the Octopus Prime account "${accountId}" is connected to `
            + `organization ${pinned}. To connect another organization, make a new setup code for this connector (New setup `
            + "code in OpenClaw agents) and run setup again with --account <name>.";
    }
    const other = listConnectorAccountIds(cfg)
        .find((id) => id !== accountId && optionalString(accountSection(cfg, id).orgId) === orgId);
    return other === undefined ? undefined
        : `Organization ${orgId} is already connected by the Octopus Prime account "${other}". Use that account, or `
            + "revoke this new connector in OpenClaw agents.";
}
const SETUP_AGAIN = "In Octopus Prime open Settings › AI agents, press New setup code on this Gateway's row, "
    + "and run the command again with the new code.";
const SETUP_UNREACHABLE = "Octopus Prime couldn't be reached. Try again in a minute.";
export function setupRefusal(status) {
    if (status === 410)
        return `This setup code expired (a code lasts 15 minutes). ${SETUP_AGAIN}`;
    if (status === 404)
        return `This setup code was already used or replaced, or it is not valid. ${SETUP_AGAIN}`;
    if (status === 429)
        return "Too many setup attempts from this network. Wait a minute, then run the command again.";
    if (status === 426) {
        return "This plugin version is too old for Octopus Prime. Run openclaw plugins update octopus-prime, "
            + "then run the command again with a new setup code.";
    }
    if (status >= 500)
        return SETUP_UNREACHABLE;
    return `Octopus Prime did not accept this setup (HTTP ${status}). Get a new setup code and try again.`;
}
const SETUP_CODE_MISSING = "The setup code is missing. In Octopus Prime open Settings › AI agents, press Connect OpenClaw "
    + "(or New setup code on this Gateway's row), copy the whole code that starts with OPC-, and run the command again "
    + "with --setup-code and that code.";
const BACKEND_ADDRESS_BAD = "The backend address must be a secure HTTPS address with no user name, query or #, for example "
    + "https://api.octopusprimeai.com. Use the address of your Octopus Prime server and run the command again.";
export function pastedSetupCode(value) {
    return value.replace(/[‐-―−]/g, "-").replace(/[\s ​-‏⁠﻿]/g, "");
}
const notTheServer = (backendUrl) => `${backendUrl} did not answer like the Octopus Prime server. Use the server's address, for example `
    + "https://api.octopusprimeai.com, with --backend-url, and run the command again.";
async function isServersOwnRefusal(res) {
    try {
        const body = await res.json();
        return typeof body?.detail === "string" && body.detail.trim() !== "" && body.detail.trim().toLowerCase() !== "not found";
    }
    catch {
        return false;
    }
}
export async function exchangeSetupCode(url, setupCode) {
    let backendUrl;
    try {
        backendUrl = normalizeIngressBackendUrl(url);
    }
    catch {
        throw new Error(BACKEND_ADDRESS_BAD);
    }
    const code = typeof setupCode === "string" ? pastedSetupCode(setupCode) : "";
    if (!code)
        throw new Error(SETUP_CODE_MISSING);
    let res;
    try {
        res = await fetch(`${backendUrl}/api/connector/bootstrap`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                code,
                plugin_version: PLUGIN_VERSION,
                host_api_version: CONNECTOR_PROTOCOL_HOST,
            }),
        });
    }
    catch {
        throw new Error(SETUP_UNREACHABLE);
    }
    if (!res.ok) {
        if (res.status === 404 && !(await isServersOwnRefusal(res)))
            throw new Error(notTheServer(backendUrl));
        await res.body?.cancel().catch(() => undefined);
        throw new Error(setupRefusal(res.status));
    }
    let data;
    try {
        data = await res.json();
        if (!data || typeof data !== "object")
            throw new Error("not an object");
    }
    catch {
        throw new Error(notTheServer(backendUrl));
    }
    const connectorToken = typeof data.connector_token === "string" && data.connector_token.trim()
        ? data.connector_token.trim()
        : undefined;
    if (!connectorToken)
        throw new Error("Octopus Prime bootstrap returned an incomplete connector credential");
    const connectorId = validatePinnedIdentity(data.connector_id, "authenticated connector identity");
    const orgId = validatePinnedIdentity(data.org_id, "authenticated organization identity");
    if (data.backend_url !== undefined) {
        if (typeof data.backend_url !== "string" || normalizeIngressBackendUrl(data.backend_url) !== backendUrl) {
            throw new Error("Octopus Prime bootstrap backend identity does not match the requested canonical backend");
        }
    }
    return Object.freeze({ backendUrl, connectorToken, connectorId, orgId });
}
export const octopusSetupContract = defineChannelSetupContract({
    fields: {
        backendUrl: {
            kind: "string",
            cli: { flags: "--backend-url <url>", description: "Canonical Octopus Prime HTTPS backend URL" },
        },
        setupCode: {
            kind: "string",
            sensitive: true,
            cli: { flags: "--setup-code <code>", description: "One-time Octopus Prime connector setup code" },
        },
        connectorToken: {
            kind: "string",
            sensitive: true,
            cli: { flags: "--connector-token <token>", description: "Authenticated connector credential returned by setup exchange" },
        },
        connectorId: {
            kind: "string",
            cli: { flags: "--connector-id <id>", description: "Authenticated connector identity returned by setup exchange" },
        },
        orgId: {
            kind: "string",
            cli: { flags: "--org-id <id>", description: "Authenticated organization identity returned by setup exchange" },
        },
    },
    adapter: {
        configPromotion: "preserve-root",
        resolveAccountId: ({ accountId }) => normalizeAccountId(accountId),
        async prepareAccountConfigInput({ accountId, input }) {
            const issue = accountIdIssue(accountId);
            if (issue)
                throw new Error(issue);
            const backendUrl = typeof input.backendUrl === "string" ? input.backendUrl : "";
            const setupCode = typeof input.setupCode === "string" ? input.setupCode : "";
            const exchanged = await exchangeSetupCode(backendUrl, setupCode);
            return { ...input, ...exchanged };
        },
        validateInput({ cfg, accountId, input }) {
            const issue = accountIdIssue(accountId);
            if (issue)
                return issue;
            let prepared;
            try {
                prepared = preparedSetup(input);
            }
            catch (error) {
                return error instanceof Error ? error.message : String(error);
            }
            return organizationIssue(cfg, accountId, prepared.orgId) ?? null;
        },
        applyAccountConfig({ cfg, accountId, input }) {
            const issue = accountIdIssue(accountId);
            if (issue)
                throw new Error(issue);
            const prepared = preparedSetup(input);
            return withAccountConfig(cfg, accountId, {
                enabled: true,
                backendUrl: prepared.backendUrl,
                connectorToken: prepared.connectorToken,
                connectorId: prepared.connectorId,
                orgId: prepared.orgId,
            });
        },
        afterAccountConfigWritten({ cfg, runtime }) {
            if (!remoteResetAllowed(cfg))
                runtime.log(ALLOW_NOTE);
        },
    },
});
