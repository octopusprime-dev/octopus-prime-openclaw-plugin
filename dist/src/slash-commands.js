export const OWNER_ONLY_COMMANDS = [
    "bash", "config", "exec", "elevated", "restart", "update", "plugins", "mcp", "debug", "approve",
];
export const OWNER_ONLY_ALIASES = {
    elev: "elevated",
    plugin: "plugins",
};
const COMMAND_TOKEN = /(?:^|[^A-Za-z0-9_-])\/([A-Za-z0-9_-]+)(?![A-Za-z0-9_-])/g;
export function ownerOnlyCommandIn(body) {
    if (body.trimStart().startsWith("!"))
        return "bash";
    for (const match of body.matchAll(COMMAND_TOKEN)) {
        const name = match[1].toLowerCase();
        const command = OWNER_ONLY_COMMANDS.includes(name)
            ? name
            : OWNER_ONLY_ALIASES[name];
        if (command)
            return command;
    }
    return undefined;
}
export function commandsAuthorized(frame) {
    const access = frame.sender.command_access;
    if (access === "owner")
        return true;
    if (access === "manager")
        return ownerOnlyCommandIn(frame.body) === undefined;
    return false;
}
export const COMMANDS_PER_AGENT_MAX = 300;
export const AGENTS_PER_REPORT_MAX = 50;
const ALIASES_MAX = 8;
const NAME = /^[a-z0-9_-]{1,64}$/;
let registry = null;
function loadRegistry() {
    registry ??= import("openclaw/plugin-sdk/command-auth-native").then((sdk) => sdk, () => null);
    return registry;
}
function enabledByConfig(cfg, key) {
    const flags = cfg.commands;
    const flag = flags && typeof flags === "object" && Object.hasOwn(flags, key) ? flags[key] : undefined;
    if (["config", "mcp", "plugins", "debug", "bash"].includes(key))
        return flag === true;
    if (key === "restart" || key === "update") {
        const restart = flags && typeof flags === "object" && Object.hasOwn(flags, "restart") ? flags.restart : undefined;
        return restart !== false;
    }
    return true;
}
export function agentCommandList(sdk, cfg, agentId) {
    let skills = [];
    try {
        skills = sdk.listSkillCommandsForAgents({ cfg, agentIds: [agentId] });
    }
    catch { }
    const listed = new Map();
    for (const command of sdk.listChatCommands({ skillCommands: skills })) {
        if (command.scope === "native" || !enabledByConfig(cfg, command.key))
            continue;
        const names = (command.textAliases ?? [])
            .map((alias) => (alias.startsWith("/") ? alias.slice(1).toLowerCase() : ""))
            .filter((name) => NAME.test(name));
        const [name, ...aliases] = names;
        if (!name || listed.has(name))
            continue;
        listed.set(name, {
            name,
            description: typeof command.description === "string" ? command.description : "",
            owner_only: OWNER_ONLY_COMMANDS.includes(command.key),
            aliases: aliases.filter((alias) => alias !== name).slice(0, ALIASES_MAX),
        });
    }
    return [...listed.values()].sort((a, b) => a.name.localeCompare(b.name)).slice(0, COMMANDS_PER_AGENT_MAX);
}
export async function commandsReport(cfg, agentIds, load = loadRegistry) {
    const sdk = await load();
    if (!sdk)
        return undefined;
    try {
        return agentIds.slice(0, AGENTS_PER_REPORT_MAX).map((id) => ({ id, commands: agentCommandList(sdk, cfg, id) }));
    }
    catch {
        return undefined;
    }
}
