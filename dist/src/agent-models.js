import { buildChannelInboundEventContext } from "openclaw/plugin-sdk/channel-inbound";
export const MODELS_FRAME = "agent.models";
export const MODEL_GET_FRAME = "agent.model.get";
export const MODEL_SET_FRAME = "agent.model.set";
export const MODEL_STATE_FRAME = "agent.model.state";
export const MODEL_RESULT_FRAME = "agent.model.result";
export const MODELS_AGENTS_MAX = 50;
export const MODELS_PER_AGENT_MAX = 500;
export const MODEL_ID_MAX = 200;
export const MODEL_LABEL_MAX = 80;
const FALLBACKS_MAX = 20;
export const MODEL_ANSWER_MS = 3_000;
export const MODEL_WAITING_MAX = 3;
export const THINKING_LEVELS = ["off", "low", "medium", "high"];
const importSdk = (specifier) => import(specifier);
const MODELS_SUBPATHS = [
    "openclaw/plugin-sdk/models-provider-runtime",
    "openclaw/plugin-sdk/command-auth",
];
async function findModelsBuilder(importer) {
    for (const specifier of MODELS_SUBPATHS) {
        const entry = await importer(specifier).catch(() => null);
        const build = entry?.buildModelsProviderData;
        if (typeof build === "function")
            return build;
    }
    return null;
}
let modelsSdk = null;
export function loadModelsSdk(importer) {
    if (importer)
        return readModelsSdk(importer);
    modelsSdk ??= readModelsSdk(importSdk);
    return modelsSdk;
}
function readModelsSdk(importer) {
    return Promise.all([
        findModelsBuilder(importer),
        importer("openclaw/plugin-sdk/agent-runtime").catch(() => null),
    ]).then(([build, agents]) => {
        if (typeof build !== "function")
            return null;
        const scope = (agents ?? {});
        return {
            buildModelsProviderData: build,
            ...(typeof scope.resolveAgentConfig === "function"
                ? { resolveAgentConfig: scope.resolveAgentConfig } : {}),
            ...(typeof scope.resolveAgentEffectiveModelPrimary === "function"
                ? { resolveAgentEffectiveModelPrimary: scope.resolveAgentEffectiveModelPrimary }
                : {}),
        };
    }, () => null);
}
const record = (value) => value && typeof value === "object" && !Array.isArray(value) ? value : undefined;
const text = (value) => (typeof value === "string" && value.trim() ? value.trim() : undefined);
function defaultsOf(cfg) {
    return record(record(cfg.agents)?.defaults);
}
function agentConfigOf(sdk, cfg, agentId) {
    try {
        return sdk?.resolveAgentConfig?.(cfg, agentId) ?? undefined;
    }
    catch {
        return undefined;
    }
}
function modelKey(raw) {
    const slash = raw.indexOf("/");
    return slash > 0 ? `${raw.slice(0, slash).toLowerCase()}${raw.slice(slash)}` : raw;
}
function aliasesOf(cfg, agent) {
    const aliases = new Map();
    for (const models of [record(defaultsOf(cfg)?.models), record(agent?.models)]) {
        for (const [key, value] of Object.entries(models ?? {})) {
            const alias = text(record(value)?.alias);
            if (alias && key.includes("/"))
                aliases.set(alias.toLowerCase(), modelKey(key));
        }
    }
    return aliases;
}
function allowListOf(cfg, agent) {
    const own = agent?.modelPolicy?.allow;
    const shared = record(defaultsOf(cfg)?.modelPolicy)?.allow;
    const list = (Array.isArray(own) && own.some((entry) => text(entry))) ? own
        : (Array.isArray(shared) && shared.some((entry) => text(entry))) ? shared : undefined;
    if (!list)
        return undefined;
    const aliases = aliasesOf(cfg, agent);
    const keys = new Set();
    for (const entry of list) {
        const value = text(entry);
        if (!value)
            continue;
        keys.add(value.includes("/") ? modelKey(value) : aliases.get(value.toLowerCase()) ?? value);
    }
    return keys;
}
export function allowedBy(keys, id) {
    if (!keys || keys.has(id))
        return true;
    for (let slash = id.indexOf("/"); slash > 0; slash = id.indexOf("/", slash + 1)) {
        if (keys.has(`${id.slice(0, slash + 1)}*`))
            return true;
    }
    return false;
}
function label(name) {
    return Array.from(name.replace(/\s+/gu, " ").trim()).slice(0, MODEL_LABEL_MAX).join("");
}
function fallbacksOf(cfg, agent) {
    const own = agent?.model;
    let list;
    if (typeof own === "string")
        list = [];
    else if (record(own) && Object.hasOwn(record(own), "fallbacks"))
        list = record(own).fallbacks;
    else if (record(own) && text(record(own).primary))
        list = [];
    else
        list = record(defaultsOf(cfg)?.model)?.fallbacks;
    if (!Array.isArray(list))
        return [];
    return list.map(text).filter((id) => !!id && id.length <= MODEL_ID_MAX).slice(0, FALLBACKS_MAX);
}
export async function agentModels(sdk, cfg, agentId) {
    const data = await sdk.buildModelsProviderData(cfg, agentId);
    const agent = agentConfigOf(sdk, cfg, agentId);
    const allow = allowListOf(cfg, agent);
    const catalog = Array.isArray(data.modelCatalog) ? data.modelCatalog : [];
    const models = [];
    for (const [provider, names] of data.byProvider) {
        for (const model of names) {
            const id = `${provider.toLowerCase()}/${model}`;
            if (!provider || !model || id.length > MODEL_ID_MAX || !allowedBy(allow, id))
                continue;
            const entry = catalog.find((row) => modelKey(`${row.provider ?? ""}/${row.id ?? ""}`) === id);
            models.push({
                id,
                label: label(data.modelNames?.get(id) || model) || id.slice(0, MODEL_LABEL_MAX),
                provider: provider.toLowerCase(),
                reasoning: entry?.reasoning === true,
            });
        }
    }
    models.sort((a, b) => a.id.localeCompare(b.id));
    const { provider, model } = data.resolvedDefault ?? {};
    const primary = provider && model ? `${provider.toLowerCase()}/${model}` : null;
    return {
        id: agentId,
        models: models.slice(0, MODELS_PER_AGENT_MAX),
        default: { primary: primary && primary.length <= MODEL_ID_MAX ? primary : null, fallbacks: fallbacksOf(cfg, agent) },
        backup_settable: false,
    };
}
export async function modelsReport(cfg, agentIds, load = loadModelsSdk) {
    const sdk = await load();
    if (!sdk)
        return undefined;
    try {
        const report = [];
        for (const id of agentIds.slice(0, MODELS_AGENTS_MAX))
            report.push(await agentModels(sdk, cfg, id));
        return report;
    }
    catch {
        return undefined;
    }
}
function chatModel(entry) {
    const model = text(entry?.modelOverride);
    if (!model || entry?.modelOverrideSource === "auto" || entry?.modelOverrideSource === "default")
        return undefined;
    const provider = text(entry?.providerOverride);
    return provider && !model.includes("/") ? `${provider.toLowerCase()}/${model}` : modelKey(model);
}
function thinkingParam(models, model) {
    if (!model)
        return undefined;
    return text(record(record(record(models)?.[model])?.params)?.thinking);
}
export function modelStateOf(entry, cfg, agent, agentDefault) {
    const chat = chatModel(entry);
    const model = chat ?? agentDefault;
    const session = text(entry?.thinkingLevel);
    const configured = text(agent?.thinkingDefault) ?? thinkingParam(agent?.models, model)
        ?? thinkingParam(defaultsOf(cfg)?.models, model) ?? text(defaultsOf(cfg)?.thinkingDefault);
    return {
        model,
        model_source: chat ? "chat" : "agent",
        thinking: session ?? configured ?? null,
        thinking_source: session ? "chat" : configured ? "agent" : "default",
    };
}
const CHANNEL = "octopus-prime";
export async function runModelCommand(api, command) {
    const cfg = api.runtime.config.current();
    const ctx = buildChannelInboundEventContext({
        channel: CHANNEL,
        accountId: command.accountId,
        provider: CHANNEL,
        surface: CHANNEL,
        messageId: `model-${command.requestId}`,
        timestamp: Date.now(),
        from: `${CHANNEL}:${command.senderId}`,
        sender: { id: command.senderId },
        conversation: { kind: "channel", id: command.conversationId, routePeer: { kind: "channel", id: command.conversationId } },
        route: {
            agentId: command.agentId,
            accountId: command.accountId,
            routeSessionKey: command.sessionKey,
            dispatchSessionKey: command.sessionKey,
            createIfMissing: true,
        },
        reply: { to: command.conversationId },
        message: { body: command.body, rawBody: command.body, bodyForAgent: command.body, commandBody: command.body },
        access: { commands: { authorized: true } },
        channelIngress: "unsupported",
    });
    await api.runtime.channel.reply.dispatchReplyWithBufferedBlockDispatcher({
        ctx,
        cfg,
        dispatcherOptions: { deliver: async () => { } },
    });
}
const SAFE_ID = /^[^\s"'@]+$/u;
const REQUEST_ID = /^[A-Za-z0-9_.:-]{1,200}$/u;
export function createModelRequests(deps) {
    const load = deps.loadSdk ?? loadModelsSdk;
    const reported = new Map();
    const sessions = new Map();
    const release = (key) => {
        const slot = sessions.get(key);
        const next = slot?.waiting.shift();
        if (next)
            next();
        else
            sessions.delete(key);
    };
    const enqueue = (key, work) => {
        const start = () => { void work().catch(() => undefined).finally(() => release(key)); };
        const slot = sessions.get(key);
        if (!slot) {
            sessions.set(key, { waiting: [] });
            start();
            return { cancel() { } };
        }
        if (slot.waiting.length >= MODEL_WAITING_MAX)
            return null;
        slot.waiting.push(start);
        return {
            cancel() {
                const at = slot.waiting.indexOf(start);
                if (at >= 0)
                    slot.waiting.splice(at, 1);
            },
        };
    };
    const stateNow = async (agentId, sessionKey) => {
        const cfg = deps.config();
        const sdk = await load().catch(() => null);
        let agentDefault = reported.get(agentId)?.default.primary ?? null;
        if (!agentDefault) {
            try {
                agentDefault = text(sdk?.resolveAgentEffectiveModelPrimary?.(cfg, agentId)) ?? null;
            }
            catch { }
        }
        return modelStateOf(deps.readEntry({ agentId, sessionKey }), cfg, agentConfigOf(sdk, cfg, agentId), agentDefault);
    };
    function handle(frame) {
        const isGet = frame.type === MODEL_GET_FRAME;
        if (!isGet && frame.type !== MODEL_SET_FRAME)
            return false;
        const requestId = typeof frame.request_id === "string" && REQUEST_ID.test(frame.request_id) ? frame.request_id : undefined;
        if (!requestId)
            return true;
        let answered = false;
        let ticket = null;
        let last;
        const answer = (body) => {
            if (answered)
                return;
            answered = true;
            clearTimeout(timer);
            try {
                deps.send({ type: isGet ? MODEL_STATE_FRAME : MODEL_RESULT_FRAME, request_id: requestId, ...body });
            }
            catch { }
        };
        const refuse = (code) => answer(isGet
            ? { code }
            : { ok: false, model: last?.model ?? null, thinking: last?.thinking ?? null, code });
        const timer = setTimeout(() => {
            ticket?.cancel();
            refuse("failed");
        }, MODEL_ANSWER_MS);
        const agentId = typeof frame.agent_id === "string" ? frame.agent_id : "";
        const conversationId = typeof frame.conversation_id === "string" ? frame.conversation_id.trim() : "";
        if (!agentId || !conversationId || !deps.isAgentAllowed(agentId)) {
            refuse("failed");
            return true;
        }
        let sessionKey;
        try {
            sessionKey = deps.sessionKey(agentId, conversationId);
        }
        catch {
            refuse("failed");
            return true;
        }
        const work = isGet
            ? async () => {
                if (answered)
                    return;
                answer({ ...(await stateNow(agentId, sessionKey)) });
            }
            : async () => {
                if (answered)
                    return;
                last = await stateNow(agentId, sessionKey).catch(() => undefined);
                const outcome = await applySet(frame, agentId, conversationId, sessionKey, requestId, () => answered);
                if (outcome !== "ok") {
                    refuse(outcome);
                    return;
                }
                const now = await stateNow(agentId, sessionKey);
                answer({ ok: true, model: now.model, thinking: now.thinking });
            };
        ticket = enqueue(sessionKey, async () => {
            try {
                await work();
            }
            catch {
                refuse("failed");
            }
        });
        if (!ticket)
            refuse("failed");
        return true;
    }
    async function applySet(frame, agentId, conversationId, sessionKey, requestId, timedOut) {
        const scope = frame.scope;
        if (scope !== "chat" && scope !== "agent")
            return "failed";
        const sender = record(frame.sender);
        const senderId = text(sender?.user_id);
        if (!senderId)
            return "failed";
        if (scope === "agent" && sender?.command_access !== "owner" && sender?.command_access !== "manager")
            return "not_allowed";
        if (Object.hasOwn(frame, "backup"))
            return "failed";
        const model = frame.model;
        const thinking = frame.thinking;
        if (model === undefined && thinking === undefined)
            return "failed";
        if (thinking !== undefined && !THINKING_LEVELS.includes(thinking))
            return "failed";
        if (model !== undefined) {
            if (typeof model !== "string")
                return "failed";
            if (model === "default") {
                if (scope === "agent")
                    return "failed";
            }
            else {
                const offered = reported.get(agentId)?.models.some((row) => row.id === modelKey(model));
                if (!offered)
                    return "not_offered";
                if (!SAFE_ID.test(model))
                    return "failed";
            }
        }
        const run = (body) => deps.runCommand({ agentId, conversationId, sessionKey, senderId, requestId, body });
        if (typeof model === "string") {
            await run(model === "default" ? "/model default -s" : `/model ${modelKey(model)} ${scope === "agent" ? "-a" : "-s"}`);
            if (timedOut())
                return "failed";
            const after = await stateNow(agentId, sessionKey);
            const wanted = model === "default" ? null : modelKey(model);
            const took = wanted === null
                ? after.model_source === "agent"
                : after.model === wanted;
            if (!took)
                return "failed";
            if (scope === "agent")
                deps.onAgentDefaultChanged?.();
        }
        if (typeof thinking === "string") {
            const before = await stateNow(agentId, sessionKey);
            await run(`/think ${thinking}`);
            if (timedOut())
                return "failed";
            const after = await stateNow(agentId, sessionKey);
            const took = after.thinking_source === "chat"
                && (after.thinking === thinking || (before.thinking_source !== "chat" || after.thinking !== before.thinking));
            if (!took)
                return "failed";
        }
        return "ok";
    }
    return {
        handle,
        noteReport(agents) {
            reported.clear();
            for (const agent of agents)
                reported.set(agent.id, agent);
        },
    };
}
