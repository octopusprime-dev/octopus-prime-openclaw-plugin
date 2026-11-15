import { randomUUID } from "node:crypto";
import { conversationSessionFor } from "./channel-history.js";
import { cleanLine, DESCRIPTION_MAX, liveChecklist, NEEDS_YOU_MAX, NOTE_MAX, STEP_TEXT_MAX, STEPS_MAX, } from "./live-checklist.js";
import { CLAIM_STATUS_FRAME, CLAIM_TAKEN_FRAME } from "./protocol.js";
import { bindingForContext, conversationOf, conversationOfRequester, sessionForContext, traceToolFactory, } from "./session-bindings.js";
import { readSessionEntry } from "./session-stats.js";
import { claimsOffered, helperCardsOffered, requestClaim, requestClaimCheck } from "./transport.js";
export const HELPER_CARD_TOOL = "octopus_helper_card";
export const HELPER_CARD_TOOL_DESCRIPTION = "Keep your helper card current for the people watching: a one-line description, "
    + "your steps, a note on what a finished step did, and, when only a person can unblock you, what you need from them and "
    + "what happens after.";
export const STEP_STATUSES = ["done", "working", "next"];
export const HELPER_CARD_PARAMETERS = {
    type: "object",
    additionalProperties: false,
    properties: {
        description: { type: "string" },
        steps: {
            type: "array",
            items: {
                type: "object",
                additionalProperties: false,
                required: ["text", "status"],
                properties: { text: { type: "string" }, status: { type: "string", enum: STEP_STATUSES } },
            },
        },
        needs_you: { type: ["string", "null"], description: "null once done." },
        note: {
            type: "object",
            additionalProperties: false,
            required: ["step", "text"],
            properties: { step: { type: "string" }, text: { type: "string" } },
        },
    },
};
const answer = (ok, text) => ({ content: [{ type: "text", text }], details: { ok, ...(ok ? {} : { reason: text }) } });
export const TOO_LONG = {
    description: `The description is longer than ${DESCRIPTION_MAX} characters. Make it one short line.`,
    needs_you: `What you need is longer than ${NEEDS_YOU_MAX} characters. Say it in fewer words.`,
    note: `The note is longer than ${NOTE_MAX} characters. Make it one short line.`,
    step: `A step is longer than ${STEP_TEXT_MAX} characters. Make each step one short line.`,
};
export const TOO_MANY_STEPS = `Give at most ${STEPS_MAX} steps. Put small ones together.`;
export const BAD_STEP = "Give each step its text and its status: done, working or next.";
export const NOTHING_GIVEN = "Give a description, your steps, what you need (needs_you), or a note on a finished step.";
export const NO_STEP = "Your card has no step by that name. Name the step as your card shows it.";
export const UPDATED = "Your card is updated.";
export const WAITING = "Your card shows what you need. Wait for them to answer before you go on.";
const NOT_A_HELPER = "This card is only for a helper's own run.";
function line(value, max, refusal) {
    const kept = cleanLine(value, Number.MAX_SAFE_INTEGER);
    return [...kept].length > max ? { refusal } : kept;
}
function givenSteps(value) {
    if (!Array.isArray(value))
        return { refusal: BAD_STEP };
    if (value.length > STEPS_MAX)
        return { refusal: TOO_MANY_STEPS };
    const steps = [];
    for (const raw of value) {
        const step = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
        const text = line(step.text, STEP_TEXT_MAX, TOO_LONG.step);
        if (typeof text !== "string")
            return text;
        const status = STEP_STATUSES.find((known) => known === step.status);
        if (!text || !status)
            return { refusal: BAD_STEP };
        steps.push({ text, status });
    }
    return steps;
}
export function helperCardChange(params) {
    const args = params && typeof params === "object" && !Array.isArray(params) ? params : {};
    const change = {};
    if (typeof args.description === "string") {
        const description = line(args.description, DESCRIPTION_MAX, TOO_LONG.description);
        if (typeof description !== "string")
            return description;
        change.description = description;
    }
    if (args.steps !== undefined) {
        const steps = givenSteps(args.steps);
        if (!Array.isArray(steps))
            return steps;
        change.steps = steps;
    }
    if (args.needs_you === null)
        change.needs_you = null;
    else if (typeof args.needs_you === "string") {
        const needs = line(args.needs_you, NEEDS_YOU_MAX, TOO_LONG.needs_you);
        if (typeof needs !== "string")
            return needs;
        change.needs_you = needs || null;
    }
    const note = args.note && typeof args.note === "object" ? args.note : undefined;
    if (note) {
        const step = cleanLine(note.step, Number.MAX_SAFE_INTEGER);
        const text = line(note.text, NOTE_MAX, TOO_LONG.note);
        if (typeof text !== "string")
            return text;
        if (!step || !text)
            return { refusal: NOTHING_GIVEN };
        change.note = { step, text };
    }
    return Object.keys(change).length ? change : { refusal: NOTHING_GIVEN };
}
const agentKey = (id) => id.trim().toLowerCase();
const HELPER_KEY = /^agent:([^\s:]+):subagent:\S+$/u;
let readEntry = readSessionEntry;
export function setHelperSessionReader(reader) {
    readEntry = reader ?? readSessionEntry;
}
export function helperRun(ctx) {
    const sessionKey = typeof ctx?.sessionKey === "string" ? ctx.sessionKey.trim() : "";
    if (!ctx || !sessionKey)
        return {};
    const ownAgent = (found) => (typeof ctx.agentId === "string" && ctx.agentId.trim() && agentKey(ctx.agentId) !== agentKey(found.conversation.agentId) ? {} : found);
    const known = liveChecklist()?.helperConversation(sessionKey);
    if (known)
        return ownAgent({ conversation: known, via: "checklist" });
    const helper = HELPER_KEY.exec(sessionKey.toLowerCase());
    if (!helper)
        return {};
    const agentId = typeof ctx.agentId === "string" && ctx.agentId.trim() ? ctx.agentId.trim() : helper[1];
    let spawnedBy;
    try {
        spawnedBy = readEntry({ agentId, sessionKey })?.spawnedBy;
    }
    catch {
        spawnedBy = undefined;
    }
    const spawned = typeof spawnedBy === "string" ? conversationOfRequester({ requesterSessionKey: spawnedBy }) : undefined;
    if (spawned)
        return ownAgent({ conversation: spawned, via: "spawned" });
    const binding = bindingForContext({ ...ctx, agentId });
    return binding
        ? ownAgent({ conversation: { accountId: binding.accountId, channelId: binding.channelId, agentId: binding.agentId }, via: "channel" })
        : {};
}
export function createHelperCardTool(ctx) {
    const sessionKey = typeof ctx.sessionKey === "string" ? ctx.sessionKey : undefined;
    const { conversation, via } = helperRun(ctx);
    traceToolFactory(HELPER_CARD_TOOL, ctx, conversation, via ? { via } : {});
    if (!sessionKey || !conversation)
        return null;
    if (typeof ctx.agentId === "string" && agentKey(ctx.agentId) !== agentKey(conversation.agentId))
        return null;
    if (!helperCardsOffered(conversation.accountId))
        return null;
    return {
        name: HELPER_CARD_TOOL,
        label: "Helper card",
        description: HELPER_CARD_TOOL_DESCRIPTION,
        parameters: HELPER_CARD_PARAMETERS,
        async execute(_toolCallId, params) {
            const change = helperCardChange(params);
            if ("refusal" in change)
                return answer(false, change.refusal);
            const changed = liveChecklist()?.changeCard(sessionKey, change);
            if (changed === "no_step")
                return answer(false, NO_STEP);
            if (changed !== "changed")
                return answer(false, NOT_A_HELPER);
            return answer(true, typeof change.needs_you === "string" ? WAITING : UPDATED);
        },
    };
}
export const PROMISE_CARD_TOOL = "octopus_promise_card";
export const PROMISE_CARD_TOOL_DESCRIPTION = "Inside a project, before you start shared work (a task, a fix, a settings, mail or DNS change, a helper job), claim it with action \"claim\"; you'll be told if another agent in the project is already on it, so you can wait, help, or pick something else. Use action \"check\" to see who is on something. Your claim ends when you report.";
export const PROMISE_CARD_ACTIONS = ["claim", "check"];
export const PROMISE_CARD_PARAMETERS = {
    type: "object",
    additionalProperties: false,
    required: ["action", "work"],
    properties: {
        action: { type: "string", enum: PROMISE_CARD_ACTIONS },
        work: { type: "string" },
        text: { type: "string" },
        due: { type: "string", description: "When you'll report, as an ISO time." },
        link: {
            type: "object",
            additionalProperties: false,
            required: ["kind", "id"],
            properties: { kind: { type: "string", enum: ["task", "helper"] }, id: { type: "string" } },
        },
        promise_id: { type: "string" },
    },
};
export const NO_WORDS = "Octopus Prime did not say. Try again in a moment.";
const argsOf = (params) => params && typeof params === "object" && !Array.isArray(params) ? params : {};
export function claimFields(params) {
    const args = argsOf(params);
    const link = args.link && typeof args.link === "object" && !Array.isArray(args.link) ? args.link : undefined;
    return {
        ...(typeof args.text === "string" ? { text: args.text } : {}),
        ...(typeof args.due === "string" ? { due_at: args.due } : {}),
        ...(link ? { link } : {}),
        ...(typeof args.promise_id === "string" ? { promise_id: args.promise_id } : {}),
    };
}
export function claimAnswer(frame) {
    const words = typeof frame.words === "string" && frame.words.trim() ? frame.words : NO_WORDS;
    const type = typeof frame.type === "string" ? frame.type : "";
    return { content: [{ type: "text", text: words }], details: { ok: type === CLAIM_TAKEN_FRAME || type === CLAIM_STATUS_FRAME, answer: type } };
}
export function createPromiseCardTool(ctx) {
    const { session, via } = sessionForContext(ctx, conversationSessionFor, conversationOf);
    traceToolFactory(PROMISE_CARD_TOOL, ctx, session, { via });
    if (!session || (typeof ctx.agentId === "string" && agentKey(ctx.agentId) !== agentKey(session.agentId)))
        return null;
    if (!claimsOffered(session.accountId))
        return null;
    return {
        name: PROMISE_CARD_TOOL,
        label: "Promise card",
        description: PROMISE_CARD_TOOL_DESCRIPTION,
        parameters: PROMISE_CARD_PARAMETERS,
        async execute(_toolCallId, params, signal) {
            const args = argsOf(params);
            const work = typeof args.work === "string" ? args.work : "";
            const place = { channel_id: session.channelId, agent_id: session.agentId, work };
            const options = { accountId: session.accountId, signal, assertHandoff: ctx.assertInvocationCurrent };
            if (args.action === "check")
                return claimAnswer(await requestClaimCheck(place, options));
            if (args.action !== "claim")
                return answer(false, `Give action "claim" or "check".`);
            return claimAnswer(await requestClaim({ ...place, client_id: randomUUID(), event_id: session.eventId, ...claimFields(params) }, options));
        },
    };
}
