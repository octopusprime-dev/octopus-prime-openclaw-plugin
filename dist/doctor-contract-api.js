export const PLUGIN_ID = "octopus-prime";
export const PLUGIN_TOOLS = [
    "octopus_log_book", "octopus_audit", "octopus_folder", "octopus_channel_history", "octopus_session_title",
    "octopus_tasks", "octopus_calendar", "octopus_projects", "octopus_backup", "octopus_feedback", "octopus_help",
    "octopus_channels", "octopus_checklist", "octopus_compare", "octopus_helper_card", "octopus_promise_card",
    "octopus_gateway_restart", "octopus_apps",
];
const MANIFEST_PROFILES = new Set(["coding", "messaging"]);
const record = (value) => value !== null && typeof value === "object" && !Array.isArray(value) ? value : undefined;
const strings = (value) => Array.isArray(value) ? value.filter((entry) => typeof entry === "string") : undefined;
const profileOf = (tools) => typeof tools?.profile === "string" && tools.profile.trim() ? tools.profile.trim().toLowerCase() : undefined;
export function admitsPluginTools(list) {
    const patterns = (list ?? []).map((entry) => entry.trim().toLowerCase()).filter(Boolean);
    if (patterns.some((entry) => entry === "*" || entry === "group:plugins" || entry === PLUGIN_ID))
        return true;
    const matchers = patterns.map((entry) => new RegExp(`^${entry.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`, "u"));
    return PLUGIN_TOOLS.every((tool) => matchers.some((matcher) => matcher.test(tool)));
}
function agentLevels(cfg, write) {
    const agents = record(cfg.agents);
    const entries = agents && Object.hasOwn(agents, "entries") && agents.entries !== undefined ? record(agents.entries) : undefined;
    const list = agents && !entries && Object.hasOwn(agents, "list") && agents.list !== undefined ? agents.list : undefined;
    const nextAgents = () => (write.agents ??= { ...agents });
    if (entries) {
        return Object.entries(entries).flatMap(([key, value]) => {
            const entry = record(value);
            if (!entry)
                return [];
            return [{
                    path: `agents.entries.${key}.tools`,
                    tools: record(entry.tools),
                    set: (tools) => {
                        const next = nextAgents();
                        next.entries = { ...(record(next.entries) ?? entries), [key]: { ...entry, tools } };
                    },
                }];
        });
    }
    if (Array.isArray(list)) {
        return list.flatMap((value, index) => {
            const entry = record(value);
            if (!entry)
                return [];
            return [{
                    path: `agents.list[${index}].tools`,
                    tools: record(entry.tools),
                    set: (tools) => {
                        const next = nextAgents();
                        const items = Array.isArray(next.list) ? [...next.list] : [...list];
                        items[index] = { ...entry, tools };
                        next.list = items;
                    },
                }];
        });
    }
    if (agents && (Object.hasOwn(agents, "entries") || Object.hasOwn(agents, "list")))
        return [];
    const defaults = record(agents?.defaults);
    return [{
            path: "agents.defaults.tools",
            tools: record(defaults?.tools),
            set: (tools) => {
                const next = nextAgents();
                next.defaults = { ...record(next.defaults), tools };
            },
        }];
}
function planToolAccess(cfg) {
    const write = {};
    const global = record(cfg.tools);
    const globalProfile = profileOf(global);
    const globalAlso = strings(global?.alsoAllow);
    const excluded = (tools) => Array.isArray(tools?.allow) && !admitsPluginTools(strings(tools.allow));
    const hidden = [];
    const fixGlobal = globalProfile !== undefined && MANIFEST_PROFILES.has(globalProfile)
        && !admitsPluginTools(globalAlso) && !excluded(global);
    if (fixGlobal)
        hidden.push({ path: "tools.profile", profile: globalProfile, alsoAllowPath: "tools.alsoAllow", repairable: true });
    const inherited = fixGlobal ? [...(globalAlso ?? []), PLUGIN_ID] : globalAlso;
    const agentFixes = [];
    const levels = agentLevels(cfg, write);
    for (const level of levels) {
        const own = level.tools;
        const ownProfile = profileOf(own);
        const profile = ownProfile ?? globalProfile;
        if (!profile || !MANIFEST_PROFILES.has(profile) || excluded(global) || excluded(own))
            continue;
        const ownAlso = strings(own?.alsoAllow);
        if (admitsPluginTools(ownAlso ?? inherited))
            continue;
        const profilePath = ownProfile ? `${level.path}.profile` : "tools.profile";
        hidden.push({ path: profilePath, profile, alsoAllowPath: `${level.path}.alsoAllow`, repairable: true });
        agentFixes.push({ level, alsoAllow: [...(ownAlso ?? inherited ?? []), PLUGIN_ID], profilePath, profile });
    }
    const pins = fixGlobal
        ? levels.filter((level) => {
            const ownProfile = profileOf(level.tools);
            return ownProfile !== undefined && !MANIFEST_PROFILES.has(ownProfile) && ownProfile !== "full"
                && strings(level.tools?.alsoAllow) === undefined;
        })
        : [];
    return { write, global, globalProfile, globalAlso, hidden, agentFixes, fixGlobal, pins };
}
export function hiddenToolPolicies(cfg) {
    const root = record(cfg);
    if (!root)
        return [];
    const { hidden } = planToolAccess(root);
    const providers = (path, tools) => Object.entries(record(tools?.byProvider) ?? {}).flatMap(([key, value]) => {
        const entry = record(value);
        const profile = profileOf(entry);
        return profile && MANIFEST_PROFILES.has(profile) && !admitsPluginTools(strings(entry?.alsoAllow))
            ? [{ path: `${path}.byProvider.${key}.profile`, profile, alsoAllowPath: `${path}.byProvider.${key}.alsoAllow`, repairable: false }]
            : [];
    });
    const all = [
        ...hidden,
        ...providers("tools", record(root.tools)),
        ...agentLevels(root, {}).flatMap((level) => providers(level.path, level.tools)),
    ];
    return [...new Map(all.map((entry) => [`${entry.path} ${entry.alsoAllowPath}`, entry])).values()];
}
export function normalizeCompatibilityConfig({ cfg }) {
    const root = record(cfg);
    if (!root)
        return { config: cfg, changes: [] };
    const { write, global, globalProfile, globalAlso, agentFixes, fixGlobal, pins } = planToolAccess(root);
    if (!fixGlobal && agentFixes.length === 0)
        return { config: cfg, changes: [] };
    const why = (path, profile) => `the ${profile} tool profile (${path}) hid the Octopus Prime tools from agents that use the Gateway's tool bridge, such as claude-cli`;
    const changes = [];
    const next = { ...root };
    if (fixGlobal) {
        next.tools = { ...global, alsoAllow: [...(globalAlso ?? []), PLUGIN_ID] };
        changes.push(`tools.alsoAllow: added "${PLUGIN_ID}"; ${why("tools.profile", globalProfile ?? "")}`);
    }
    for (const level of pins) {
        level.set({ ...level.tools, alsoAllow: [...(globalAlso ?? [])] });
        changes.push(`${level.path}.alsoAllow: set to what it inherited before, so its own profile still leaves the Octopus Prime tools out`);
    }
    for (const { level, alsoAllow, profilePath, profile } of agentFixes) {
        level.set({ ...level.tools, alsoAllow });
        changes.push(`${level.path}.alsoAllow: added "${PLUGIN_ID}"; ${why(profilePath, profile)}`);
    }
    if (write.agents)
        next.agents = write.agents;
    return { config: next, changes };
}
export const stateMigrations = [];
