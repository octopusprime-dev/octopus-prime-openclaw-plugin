import { textParts } from "./agent-cortex.js";
export const DECISIONS_CAPABILITY = "decisions";
export const ORGANIZATION_DECISIONS_LABEL = "Octopus Prime decisions";
export const ORGANIZATION_DECISIONS_TYPE = "organization_decisions";
export const PROJECT_DECISIONS_LABEL = "Octopus Prime project decisions";
export const PROJECT_DECISIONS_TYPE = "project_decisions";
export const DECISIONS_LIMIT_TOKENS = { organization: 2_000, project: 1_000 };
export const DECISIONS_TEXT_MAX_CHARS = 40_000;
const part = (value) => (typeof value === "string" && value.trim() && value.length <= DECISIONS_TEXT_MAX_CHARS ? value : undefined);
export function parseDecisions(value) {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return undefined;
    const system = part(value.system);
    const end = part(value.end);
    if (!system && !end)
        return undefined;
    return { ...(system ? { system } : {}), ...(end ? { end } : {}) };
}
const block = (label, type, text) => ({ label, source: "octopus-prime", type, payload: { text: textParts(text) } });
export function organizationDecisions(frame) {
    const text = frame.decisions?.system;
    return text ? block(ORGANIZATION_DECISIONS_LABEL, ORGANIZATION_DECISIONS_TYPE, text) : undefined;
}
export function projectDecisions(frame) {
    const text = frame.decisions?.end;
    return text ? block(PROJECT_DECISIONS_LABEL, PROJECT_DECISIONS_TYPE, text) : undefined;
}
export const DECISIONS_ACTION = "suggest_decision";
export const DECISIONS_FRAME = "folder.suggest_decision";
export const DECISION_TEXT_MAX_CHARS = 200;
export const DECISION_SUBJECT_MAX_CHARS = 80;
const DECISION_ID_MAX_CHARS = 16;
export const isDecisionsAction = (action) => action === DECISIONS_ACTION;
export const isDecisionsFrame = (type) => type === DECISIONS_FRAME;
export const DECISIONS_UNAVAILABLE = "Suggesting decisions isn't available on this Octopus Prime server.";
export const DECISIONS_TOOL_DESCRIPTION = "action \"suggest_decision\" (text; subject; replaces: the ID it replaces): "
    + "Suggest a decision or rule for this project (or the organization) when a person settles something; a person with "
    + "the right to approve confirms it.";
export const DECISIONS_PARAMETERS = {
    subject: { type: "string" },
    replaces: { type: "string" },
};
const NOT_TAKEN = ["path", "file_id", "folder", "to", "from", "query", "scope", "project_id", "conversation_id", "file_type",
    "person", "offset", "limit", "version", "mode", "find", "replace", "replace_all", "archived", "name", "for"];
const oneLine = (value) => value.replace(/\s+/gu, " ").trim();
export function decisionsRequest(session, args) {
    const extra = NOT_TAKEN.find((name) => args[name] !== undefined && args[name] !== null);
    if (extra)
        throw new Error(`${extra} is not for suggest_decision: it takes text, subject, replaces and asked`);
    const text = typeof args.text === "string" ? oneLine(args.text) : "";
    if (!text)
        throw new Error("suggest_decision needs the decision in text, as one short line");
    if ([...text].length > DECISION_TEXT_MAX_CHARS) {
        throw new Error(`A decision is one line of up to ${DECISION_TEXT_MAX_CHARS} characters; say it shorter`);
    }
    const frame = {
        type: DECISIONS_FRAME, channel_id: session.channelId, agent_id: session.agentId,
        ...(session.eventId ? { event_id: session.eventId } : {}), text,
    };
    if (args.subject !== undefined && args.subject !== null) {
        const subject = typeof args.subject === "string" ? oneLine(args.subject) : "";
        if (!subject || [...subject].length > DECISION_SUBJECT_MAX_CHARS) {
            throw new Error(`subject must be a few words, up to ${DECISION_SUBJECT_MAX_CHARS} characters`);
        }
        frame.subject = subject;
    }
    if (args.replaces !== undefined && args.replaces !== null) {
        const replaces = typeof args.replaces === "string" ? args.replaces.trim() : "";
        if (!replaces || replaces.length > DECISION_ID_MAX_CHARS || /\s/u.test(replaces)) {
            throw new Error("replaces must be the ID of an active decision, as the decisions show it (e.g. D4)");
        }
        frame.replaces = replaces;
    }
    if (args.asked !== undefined && args.asked !== null) {
        if (typeof args.asked !== "boolean")
            throw new Error("asked must be true or false");
        if (args.asked)
            frame.asked = true;
    }
    return frame;
}
export function decisionsRefusal(reason, frame = {}) {
    if (reason === "decision_refused") {
        return typeof frame.detail === "string" && frame.detail
            ? `Not suggested: ${frame.detail}` : "Octopus Prime did not take this decision.";
    }
    if (reason === "unavailable") {
        return "A decision can't be suggested here: you must be in this conversation of an active organization.";
    }
    if (reason === "invalid_request") {
        return "Octopus Prime did not understand the suggestion (or this server does not take suggested decisions yet).";
    }
    if (reason === "busy")
        return "The decision could not be saved just now. Try again in a moment.";
    return null;
}
const UNREADABLE = "Backend sent a decisions answer that could not be read";
const words = (value) => (typeof value === "string" ? value : "");
const APPROVERS = {
    organization: "an Owner or Admin",
    project: "one of the project's Owners, Admins or Managers",
};
export function decisionsToolResult(request, frame) {
    const text = words(frame.text) || words(request.text);
    const scope = words(frame.scope);
    if (frame.status === "added" && words(frame.id)) {
        return {
            content: [{ type: "text", text: `Added: ${[words(frame.id), words(frame.date), text].filter(Boolean).join(" · ")}` }],
            details: { ok: true, action: DECISIONS_ACTION, status: "added", id: frame.id, ...(scope ? { scope } : {}) },
        };
    }
    if (frame.status !== "suggested")
        throw new Error(UNREADABLE);
    const said = /[.!?]$/u.test(text) ? text : `${text}.`;
    return {
        content: [{ type: "text", text: `Suggested: ${said} It's active once ${APPROVERS[scope] ?? "a person with the right to approve"} approves.` }],
        details: { ok: true, action: DECISIONS_ACTION, status: "suggested",
            ...(typeof frame.suggestion_id === "string" ? { suggestion_id: frame.suggestion_id } : {}), ...(scope ? { scope } : {}) },
    };
}
