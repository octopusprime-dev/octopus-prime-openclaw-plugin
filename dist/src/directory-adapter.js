import { CONVERSATION_ID } from "./actions.js";
import { DirectoryRefusedError } from "./channel-directory.js";
import { requestChannelDirectory, requestChannelMembers } from "./transport.js";
export function directoryEntry(channel) {
    return {
        kind: "group",
        id: channel.id,
        name: channel.name,
        ...(channel.project ? { handle: `${channel.project} / ${channel.name}` } : {}),
        raw: { kind: channel.kind, project: channel.project ?? null, project_id: channel.projectId ?? null },
    };
}
const bounded = (items, limit) => typeof limit === "number" && Number.isInteger(limit) && limit > 0 ? items.slice(0, limit) : items;
function refusal(error) {
    if (error instanceof DirectoryRefusedError) {
        return new Error(error.reason === "unavailable"
            ? "This Octopus Prime server does not offer the channel directory yet."
            : error.message);
    }
    return error instanceof Error ? error : new Error(String(error));
}
const groups = async ({ cfg, accountId, query, limit }) => {
    const words = typeof query === "string" ? query.trim() : "";
    let answer;
    try {
        answer = await requestChannelDirectory(words ? { name: words, query: words } : {}, { accountId, cfg });
    }
    catch (error) {
        throw refusal(error);
    }
    if (words && answer.resolved)
        return [directoryEntry(answer.resolved)];
    if (words && answer.candidates.length > 1)
        return bounded(answer.candidates.map(directoryEntry), limit);
    return bounded(answer.channels.map(directoryEntry), limit);
};
export const octopusDirectory = {
    listGroups: groups,
    listGroupsLive: groups,
    listPeers: async () => [],
    listPeersLive: async () => [],
    listGroupMembers: async ({ cfg, accountId, groupId, limit }) => {
        let answer;
        try {
            answer = await requestChannelMembers(groupId.trim(), undefined, { accountId, cfg });
        }
        catch (error) {
            throw refusal(error);
        }
        return bounded([
            ...answer.people.map((person) => ({ kind: "user", id: person.id, name: person.name })),
            ...answer.agents.map((agent) => ({
                kind: "user", id: agent.id, name: agent.name, handle: "agent", raw: { agent: true },
            })),
        ], limit);
    },
};
export async function resolveChannelName(params) {
    if (params.preferredKind === "user")
        return null;
    const name = params.input.trim();
    if (!name || CONVERSATION_ID.test(name))
        return null;
    let answer;
    try {
        answer = await requestChannelDirectory({ name }, { accountId: params.accountId, cfg: params.cfg });
    }
    catch (error) {
        throw refusal(error);
    }
    if (answer.resolved) {
        return { to: answer.resolved.id, kind: "group", display: answer.resolved.name, source: "directory" };
    }
    if (answer.candidates.length > 1) {
        throw new Error(`More than one of your channels is called ${JSON.stringify(name)}; use an id (ch_...) or "Project / Channel": ${answer.candidates.slice(0, 8).map((channel) => `${channel.project ? `${channel.project} / ` : ""}${channel.name} = ${channel.id}`)
            .join("; ")}`);
    }
    return null;
}
