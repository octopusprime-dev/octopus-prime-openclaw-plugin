import { refusalMessage as workRefusal } from "./agent-work.js";
import { RESTART_LINE } from "./octopus-training.js";
export const RESTART_TOOL = "octopus_gateway_restart";
export const REQUEST_FRAME = "gateway.restart_request";
export const RESULT_FRAME = "gateway.restart_result";
export const LINE_MAX = 200;
const GATEWAY_ID = /^[!-~]{1,128}$/u;
export const RESTART_TOOL_DESCRIPTION = "Restart a computer's Gateway safely. Use when a restart is needed to finish your work, for example after a setting or plugin change. It runs after your reply is sent, and you get a short note when it's back so you can check. Say why in one line and what to check after. Then finish your reply normally; don't restart it any other way.";
export const RESTART_PARAMETERS = {
    type: "object",
    properties: {
        why: { type: "string", description: "One line, up to 200 characters." },
        check: { type: "string", description: "What to check once it's back; one line, up to 200 characters." },
        gateway: { type: "string", description: "Another Gateway's ID; leave it out for your own." },
    },
    required: ["why", "check"],
    additionalProperties: false,
};
export const BOOKED_LINE = "Restart booked. It runs after this reply. Finish your reply now.";
export const ASKED_LINE = "I asked them first. If they say Restart, it runs and you'll get a note when it's back.";
const REFUSALS = {
    not_allowed: "The person you're answering can't restart that computer.",
    off: "Agent restarts are off here.",
    already_booked: "A restart is already booked for that computer.",
    rate_limited: "That computer was restarted enough for now; try later.",
    busy: "That computer is stopping or updating; try later.",
    offline: "That computer isn't connected.",
};
const REFUSED = "Octopus Prime did not book the restart.";
const UNREADABLE = "Octopus Prime sent an answer to the restart request that could not be read";
const isRecord = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const SPACES = /\s+/gu;
const oneLine = (value) => value.replace(SPACES, " ").trim();
function lineOf(name, value) {
    const line = typeof value === "string" ? oneLine(value) : "";
    if (!line)
        throw new Error(`${name} is needed: say it in one line`);
    if ([...line].length > LINE_MAX)
        throw new Error(`${name} is longer than ${LINE_MAX} characters: say it in one shorter line`);
    return line;
}
export function restartBooking(session, params) {
    const given = isRecord(params) ? params : {};
    const why = lineOf("why", given.why);
    const check = lineOf("check", given.check);
    let gateway;
    if (given.gateway !== undefined) {
        gateway = typeof given.gateway === "string" ? given.gateway.trim() : "";
        if (!GATEWAY_ID.test(gateway))
            throw new Error("gateway must be a Gateway's ID; leave it out for your own");
    }
    return {
        type: REQUEST_FRAME, channel_id: session.channelId, agent_id: session.agentId, event_id: session.eventId,
        why, check, ...(gateway ? { connector_id: gateway } : {}),
    };
}
const said = (text, details) => ({ content: [{ type: "text", text }], details });
export function refusalWords(reason, detail) {
    const sentence = typeof detail === "string" ? oneLine(detail) : "";
    if (sentence)
        return sentence;
    return Object.hasOwn(REFUSALS, reason) ? REFUSALS[reason] : REFUSED;
}
export function restartToolResult(frame) {
    const { status } = frame;
    if (status === "booked")
        return said(BOOKED_LINE, { ok: true, status });
    if (status === "asked")
        return said(ASKED_LINE, { ok: true, status });
    if (status !== "refused")
        throw new Error(UNREADABLE);
    const reason = typeof frame.reason === "string" && frame.reason ? frame.reason : "refused";
    return said(refusalWords(reason, frame.detail), { ok: false, status, reason });
}
export function unansweredToolResult() {
    return said(workRefusal("busy"), { ok: false, status: "unanswered" });
}
export function restartRule(restartsOffered, also) {
    const parts = [...(restartsOffered ? [RESTART_LINE] : []), ...(also ? [also.appendSystemContext] : [])];
    return parts.length ? { appendSystemContext: parts.join("\n\n") } : undefined;
}
