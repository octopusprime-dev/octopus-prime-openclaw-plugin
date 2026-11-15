import { randomBytes } from "node:crypto";
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { normalizeAgentId } from "openclaw/plugin-sdk/routing";
import { resolveStateDir } from "openclaw/plugin-sdk/state-paths";
import { accountAgentIds, accountEnabled, listConnectorAccountIds, normalizeAccountId } from "./accounts.js";
import { auditedSessionFor, rememberAuditedSession } from "./audited-workspace.js";
import { conversationSessionFor, rememberConversationSession } from "./channel-history.js";
import { projectSessionFor, rememberProjectSession } from "./log-book.js";
import { OCTOPUS_CHANNEL_ID } from "./runtime-config.js";
import { rememberTitledSession, titledSessionFor } from "./session-title.js";
import { sharedMap } from "./shared-state.js";
export const SESSION_BINDINGS_FILE = "session-bindings.json";
export const SESSION_BINDINGS_MAX = 1_000;
const SAVE_DELAY_MS = 1_000;
const ID = /^[^\s\u0000-\u001f\u007f]{1,512}$/u;
const KEY = ID;
let logger;
let filePath;
const bindings = sharedMap("sessionBindings");
let timer;
let dirty = false;
const keyOf = (sessionKey) => sessionKey.trim().toLowerCase();
export function setSessionBindingsLogger(next) {
    logger = next;
}
export function sessionBindingsPath() {
    filePath ??= join(resolveStateDir(process.env), "plugins", "octopus-prime", SESSION_BINDINGS_FILE);
    return filePath;
}
export function recordSessionBinding(sessionKey, binding) {
    const key = keyOf(sessionKey);
    if (!KEY.test(key))
        return;
    const { accountId, channelId, agentId, eventId, projectId, audited, titled } = binding;
    const resetId = binding.resetId ?? bindings.get(key)?.resetId;
    bindings.delete(key);
    bindings.set(key, {
        accountId, channelId, agentId, eventId,
        ...(projectId ? { projectId } : {}),
        ...(audited ? { audited: true } : {}),
        ...(titled ? { titled: true } : {}),
        ...(resetId && ID.test(resetId) ? { resetId } : {}),
    });
    while (bindings.size > SESSION_BINDINGS_MAX)
        bindings.delete(bindings.keys().next().value);
    scheduleSave();
}
function scheduleSave() {
    dirty = true;
    if (timer !== undefined)
        return;
    timer = setTimeout(() => {
        timer = undefined;
        flushSessionBindings();
    }, SAVE_DELAY_MS);
    timer.unref?.();
}
export function flushSessionBindings() {
    if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
    }
    if (!dirty)
        return;
    dirty = false;
    const path = sessionBindingsPath();
    const temporary = `${path}.${process.pid}.tmp`;
    try {
        mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
        const sessions = [...bindings].map(([key, binding]) => ({ key, ...binding }));
        const now = Date.now();
        const kept = [...helpers].filter(([, helper]) => !helperExpired(helper, now)).map(([key, helper]) => ({ key, ...helper }));
        writeFileSync(temporary, JSON.stringify({ version: 1, sessions, ...(kept.length ? { helpers: kept } : {}) }), { mode: 0o600 });
        chmodSync(temporary, 0o600);
        renameSync(temporary, path);
    }
    catch (error) {
        dirty = true;
        try {
            rmSync(temporary, { force: true });
        }
        catch { }
        logger?.warn?.(`octopus-prime session list was not saved: ${error instanceof Error ? error.message : String(error)}`);
    }
}
function parseBinding(raw) {
    if (!raw || typeof raw !== "object")
        return undefined;
    const entry = raw;
    const text = (value, pattern) => (typeof value === "string" && pattern.test(value) ? value : undefined);
    const key = text(entry.key, KEY);
    const accountId = text(entry.accountId, ID);
    const channelId = text(entry.channelId, ID);
    const agentId = text(entry.agentId, ID);
    const eventId = text(entry.eventId, ID);
    if (!key || !accountId || !channelId || !agentId || !eventId)
        return undefined;
    const projectId = entry.projectId === undefined ? undefined : text(entry.projectId, ID);
    if (entry.projectId !== undefined && !projectId)
        return undefined;
    const resetId = text(entry.resetId, ID);
    return [keyOf(key), {
            accountId, channelId, agentId, eventId,
            ...(projectId ? { projectId } : {}),
            ...(entry.audited === true ? { audited: true } : {}),
            ...(entry.titled === true ? { titled: true } : {}),
            ...(resetId ? { resetId } : {}),
        }];
}
export function appliedSessionReset(sessionKey) {
    return bindings.get(keyOf(sessionKey))?.resetId;
}
export function restoreSessionBindings() {
    let parsed;
    try {
        parsed = JSON.parse(readFileSync(sessionBindingsPath(), "utf8"));
    }
    catch (error) {
        if (error?.code !== "ENOENT") {
            logger?.warn?.(`octopus-prime session list could not be read, starting empty: ${error instanceof Error ? error.message : String(error)}`);
        }
        return 0;
    }
    const sessions = parsed?.sessions;
    if (parsed?.version !== 1 || !Array.isArray(sessions)) {
        logger?.warn?.("octopus-prime session list is not in a form this version reads, starting empty");
        return 0;
    }
    let restored = 0;
    for (const raw of sessions.slice(-SESSION_BINDINGS_MAX)) {
        const parsedEntry = parseBinding(raw);
        if (!parsedEntry)
            continue;
        const [key, binding] = parsedEntry;
        if (bindings.has(key))
            continue;
        const { accountId, channelId, agentId, eventId, projectId } = binding;
        bindings.set(key, binding);
        if (!conversationSessionFor(key))
            rememberConversationSession(key, { accountId, channelId, agentId, eventId });
        if (projectId && !projectSessionFor(key))
            rememberProjectSession(key, { accountId, channelId, agentId, projectId, eventId });
        if (binding.audited && !auditedSessionFor(key))
            rememberAuditedSession(key, { accountId, agentId });
        if (binding.titled && !titledSessionFor(key))
            rememberTitledSession(key, { accountId, channelId, agentId, eventId });
        restored += 1;
    }
    const saved = parsed.helpers;
    const now = Date.now();
    for (const raw of Array.isArray(saved) ? saved.slice(-SESSION_BINDINGS_MAX) : []) {
        const parsedHelper = parseHelper(raw);
        if (!parsedHelper || helpers.has(parsedHelper[0]) || helperExpired(parsedHelper[1], now))
            continue;
        helpers.set(...parsedHelper);
    }
    return restored;
}
export function forgetSessionBindings() {
    if (timer !== undefined)
        clearTimeout(timer);
    timer = undefined;
    dirty = false;
    bindings.clear();
    helpers.clear();
    filePath = undefined;
}
export const HELPER_KEEP_MS = 24 * 3_600_000;
export const HELPER_ENDED_KEEP_MS = 3_600_000;
export const HELPER_DEPTH_MAX = 5;
const helpers = sharedMap("sessionBindings.helpers");
const agentOf = (agentId) => (typeof agentId === "string" && agentId.trim() ? agentId.trim().toLowerCase() : undefined);
function helperExpired(helper, now) {
    const ended = helper.endedAt === undefined ? -Infinity : helper.endedAt + HELPER_ENDED_KEEP_MS;
    return now > Math.max(helper.usedAt + HELPER_KEEP_MS, ended);
}
function keepHelper(key, helper) {
    helpers.delete(key);
    helpers.set(key, helper);
    while (helpers.size > SESSION_BINDINGS_MAX)
        helpers.delete(helpers.keys().next().value);
    scheduleSave();
}
function parseHelper(raw) {
    if (!raw || typeof raw !== "object")
        return undefined;
    const entry = raw;
    const time = (value) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
    const key = typeof entry.key === "string" && KEY.test(entry.key) ? keyOf(entry.key) : undefined;
    const parentKey = typeof entry.parentKey === "string" && KEY.test(entry.parentKey) ? keyOf(entry.parentKey) : undefined;
    const agentId = typeof entry.agentId === "string" && ID.test(entry.agentId) ? agentOf(entry.agentId) : undefined;
    const usedAt = time(entry.usedAt);
    const endedAt = time(entry.endedAt);
    if (!key || !parentKey || !agentId || usedAt === undefined || (entry.endedAt !== undefined && endedAt === undefined))
        return undefined;
    return [key, { parentKey, agentId, usedAt, ...(endedAt !== undefined ? { endedAt } : {}) }];
}
export function conversationOfRequester(ctx, requester) {
    const sessionKey = typeof ctx?.requesterSessionKey === "string" ? ctx.requesterSessionKey.trim() : "";
    if (sessionKey) {
        const known = conversationSessionFor(sessionKey);
        if (known)
            return { accountId: known.accountId, channelId: known.channelId, agentId: known.agentId };
        const named = OCTOPUS_KEY.exec(sessionKey);
        if (named)
            return { accountId: named[2] ?? "default", channelId: named[3], agentId: named[1] };
    }
    const head = sessionKey ? /^agent:([^\s:]+):/u.exec(sessionKey) : null;
    const to = typeof requester?.to === "string" && ID.test(requester.to) ? requester.to : undefined;
    if (!head || requester?.channel !== OCTOPUS_CHANNEL_ID || !to)
        return undefined;
    const accountId = typeof requester.accountId === "string" && ID.test(requester.accountId) ? requester.accountId : "default";
    return { accountId, channelId: to, agentId: head[1] };
}
function parentFor(requester, agentId, ctx, route) {
    const helper = helpers.get(requester);
    if (helper)
        return helper.agentId === agentId && !helperExpired(helper, Date.now()) ? requester : undefined;
    const own = bindings.get(requester);
    if (own)
        return agentOf(own.agentId) === agentId ? requester : undefined;
    const conversation = conversationOfRequester(ctx, route);
    if (!conversation || conversation.agentId.toLowerCase() !== agentId)
        return undefined;
    let found;
    for (const [key, binding] of bindings) {
        if (binding.accountId.trim().toLowerCase() !== conversation.accountId.toLowerCase())
            continue;
        if (binding.channelId.toLowerCase() !== conversation.channelId.toLowerCase() || agentOf(binding.agentId) !== agentId)
            continue;
        found = key;
    }
    return found;
}
export function rememberHelper(event, ctx) {
    const child = typeof event?.childSessionKey === "string" ? keyOf(event.childSessionKey) : "";
    const requester = typeof ctx?.requesterSessionKey === "string" ? keyOf(ctx.requesterSessionKey) : "";
    if (!KEY.test(child) || !KEY.test(requester) || child === requester || !ctx)
        return;
    const agentId = agentOf(event?.agentId) ?? /^agent:([^\s:]+):/u.exec(child)?.[1];
    if (!agentId)
        return;
    const parentKey = parentFor(requester, agentId, ctx, event?.requester);
    if (parentKey)
        keepHelper(child, { parentKey, agentId, usedAt: Date.now() });
}
export function helperEnded(event) {
    const key = typeof event?.targetSessionKey === "string" ? keyOf(event.targetSessionKey) : "";
    const helper = helpers.get(key);
    if (!helper)
        return;
    helpers.set(key, { ...helper, endedAt: Date.now() });
    scheduleSave();
}
function liveHelper(ctx, now) {
    if (typeof ctx.sessionKey !== "string")
        return undefined;
    const key = keyOf(ctx.sessionKey);
    const helper = helpers.get(key);
    if (!helper || helper.agentId !== agentOf(ctx.agentId))
        return undefined;
    if (!helperExpired(helper, now))
        return helper;
    helpers.delete(key);
    scheduleSave();
    return undefined;
}
export function helperParentKey(ctx) {
    const now = Date.now();
    if (!liveHelper(ctx, now))
        return undefined;
    const agent = agentOf(ctx.agentId);
    const path = [];
    let key = keyOf(ctx.sessionKey);
    for (let depth = 0; depth < HELPER_DEPTH_MAX; depth += 1) {
        const helper = helpers.get(key);
        if (!helper || helper.agentId !== agent || helperExpired(helper, now))
            return undefined;
        path.push(key);
        key = helper.parentKey;
        const binding = bindings.get(key);
        if (!binding)
            continue;
        if (agentOf(binding.agentId) !== agent)
            return undefined;
        const account = agentOf(ctx.agentAccountId);
        if (account && account !== binding.accountId.trim().toLowerCase())
            return undefined;
        for (const used of path.reverse())
            keepHelper(used, { ...helpers.get(used), usedAt: now });
        return key;
    }
    return undefined;
}
export function homeOfSession(sessionKey) {
    if (typeof sessionKey !== "string")
        return undefined;
    const own = keyOf(sessionKey);
    const now = Date.now();
    let key = own;
    for (let depth = 0; depth <= HELPER_DEPTH_MAX; depth += 1) {
        const binding = bindings.get(key);
        if (binding) {
            if (key !== own && agentOf(binding.agentId) !== helpers.get(own)?.agentId)
                return undefined;
            return { accountId: binding.accountId, agentId: binding.agentId, sessionKey: own, channelId: binding.channelId };
        }
        const helper = helpers.get(key);
        if (!helper || helperExpired(helper, now))
            return undefined;
        key = helper.parentKey;
    }
    return undefined;
}
export function sessionHomes(accountId) {
    const wanted = accountId.trim().toLowerCase();
    const found = [];
    for (const key of [...bindings.keys(), ...helpers.keys()]) {
        const home = homeOfSession(key);
        if (home && home.accountId.trim().toLowerCase() === wanted)
            found.push(home);
    }
    return found;
}
const OCTOPUS_KEY = /^agent:([^\s:]+):octopus-prime(?::([^\s:]+))?:channel:([^\s:]+)(?::\S*)?$/u;
export function bindingForContext(ctx) {
    if (typeof ctx.sessionKey === "string" && bindings.has(keyOf(ctx.sessionKey)))
        return undefined;
    if (typeof ctx.agentId !== "string" || !ctx.agentId.trim())
        return undefined;
    const agent = ctx.agentId.trim().toLowerCase();
    const contextAccount = typeof ctx.agentAccountId === "string" && ctx.agentAccountId.trim()
        ? ctx.agentAccountId.trim().toLowerCase() : undefined;
    let channelId;
    let account;
    const key = typeof ctx.sessionKey === "string" ? OCTOPUS_KEY.exec(keyOf(ctx.sessionKey)) : null;
    if (key) {
        if (key[1] !== agent)
            return undefined;
        channelId = key[3];
        account = key[2] ?? "default";
        if (contextAccount && contextAccount !== account)
            return undefined;
    }
    else {
        const to = ctx.deliveryContext?.to;
        if (ctx.messageChannel !== "octopus-prime" || typeof to !== "string" || !contextAccount)
            return undefined;
        channelId = to.trim().toLowerCase();
        account = contextAccount;
    }
    if (!ID.test(channelId))
        return undefined;
    let found;
    for (const binding of bindings.values()) {
        if (binding.channelId.toLowerCase() !== channelId || binding.agentId.trim().toLowerCase() !== agent)
            continue;
        if (binding.accountId.trim().toLowerCase() !== account)
            continue;
        found = binding;
    }
    return found;
}
export function sessionForContext(ctx, exact, fromBinding) {
    const stored = exact(ctx.sessionKey);
    if (stored)
        return { session: stored };
    if (liveHelper(ctx, Date.now())) {
        const parent = helperParentKey(ctx);
        const session = parent ? exact(parent) : undefined;
        return session ? { session, via: "helper" } : { session: undefined };
    }
    const binding = bindingForContext(ctx);
    const session = binding ? fromBinding(binding) : undefined;
    return session ? { session, via: "channel" } : { session: undefined };
}
export function namedProjectSession(ctx, offered) {
    if (typeof ctx.agentId !== "string" || !ctx.agentId.trim())
        return undefined;
    if (ctx.messageChannel === OCTOPUS_CHANNEL_ID)
        return undefined;
    if (typeof ctx.sessionKey === "string" && OCTOPUS_KEY.test(keyOf(ctx.sessionKey)))
        return undefined;
    if (liveHelper(ctx, Date.now()))
        return undefined;
    let config;
    try {
        config = ctx.getRuntimeConfig?.() ?? ctx.runtimeConfig ?? ctx.config;
    }
    catch {
        config = ctx.config;
    }
    if (!config)
        return undefined;
    const agentId = normalizeAgentId(ctx.agentId);
    let accounts;
    try {
        accounts = listConnectorAccountIds(config).filter((account) => accountEnabled(config, account)
            && accountAgentIds(config, account).includes(agentId) && offered(account));
    }
    catch {
        return undefined;
    }
    if (accounts.length === 0)
        return undefined;
    const named = typeof ctx.agentAccountId === "string" ? normalizeAccountId(ctx.agentAccountId) : undefined;
    const accountId = accounts.length === 1 ? accounts[0] : accounts.find((account) => account === named);
    return { accountId, agentId };
}
export const SEVERAL_ORGANIZATIONS = "This Gateway is connected to several Octopus Prime organizations, so the "
    + "Project Log can't be reached from outside a conversation here: work on it from one of the project's channels.";
export const conversationOf = ({ accountId, channelId, agentId, eventId }) => ({ accountId, channelId, agentId, eventId });
export const projectOf = ({ accountId, channelId, agentId, projectId, eventId }) => (projectId ? { accountId, channelId, agentId, projectId, eventId } : undefined);
export const auditedOf = ({ accountId, agentId, audited }) => (audited ? { accountId, agentId } : undefined);
export const titledOf = ({ accountId, channelId, agentId, eventId, titled }) => (titled ? { accountId, channelId, agentId, eventId } : undefined);
export const TOOL_TRACE_ENV = "OCTOPUS_PRIME_TOOL_TRACE";
export const TOOL_TRACE_FLAG_FILE = "tool-trace.on";
export const TOOL_TRACE_LOG_FILE = "tool-trace.log";
export const TOOL_TRACE_LOG_MAX = 256 * 1024;
const INSTANCE = randomBytes(3).toString("hex");
function traceFileOn() {
    try {
        return existsSync(join(dirname(sessionBindingsPath()), TOOL_TRACE_FLAG_FILE));
    }
    catch {
        return false;
    }
}
function appendTraceLine(line) {
    try {
        const path = join(dirname(sessionBindingsPath()), TOOL_TRACE_LOG_FILE);
        mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
        let size = 0;
        try {
            size = statSync(path).size;
        }
        catch { }
        if (size > TOOL_TRACE_LOG_MAX)
            renameSync(path, `${path}.1`);
        appendFileSync(path, `${new Date().toISOString()} ${line}\n`, { mode: 0o600 });
    }
    catch {
    }
}
export function traceToolFactory(tool, ctx, stored, options = {}) {
    const on = process.env[TOOL_TRACE_ENV] === "1" || traceFileOn();
    const write = on ? logger?.info : logger?.debug;
    if (!write && !on)
        return;
    const asked = typeof ctx.sessionKey === "string" ? keyOf(ctx.sessionKey) : "none";
    const agent = typeof ctx.agentId === "string" ? ctx.agentId : "none";
    const origin = typeof ctx.conversationReadOrigin === "string" && ID.test(ctx.conversationReadOrigin) ? ctx.conversationReadOrigin : "none";
    const same = stored && (typeof ctx.agentId !== "string" || stored.agentId.trim().toLowerCase() === ctx.agentId.trim().toLowerCase());
    const id = (value) => (typeof value === "string" && ID.test(value) ? value : "none");
    let keys = "none";
    try {
        keys = Object.keys(ctx).filter((name) => ctx[name] !== undefined).sort().join(",") || "none";
    }
    catch { }
    const found = options.needsSession === false ? "n/a" : stored ? "yes" : "no";
    const line = `octopus-prime tool factory tool=${tool} sessionKey=${asked} agentId=${agent} origin=${origin}`
        + ` channel=${id(ctx.messageChannel)} account=${id(ctx.agentAccountId)} to=${id(ctx.deliveryContext?.to)} keys=${keys}`
        + ` found=${found}`
        + (stored ? ` storedAgentId=${stored.agentId} same=${same ? "yes" : "no"}` : "")
        + (options.via ? ` via=${options.via}` : "")
        + ` known=${bindings.size} instance=${INSTANCE}`;
    write?.call(logger, line);
    if (on)
        appendTraceLine(line);
}
