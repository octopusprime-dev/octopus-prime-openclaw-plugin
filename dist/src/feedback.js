import { SCRUB_VERSION, scrubAll, scrubSiteReport } from "./feedback-scrub.js";
export const FEEDBACK_TOOL = "octopus_feedback";
export const FEEDBACK_FRAME = "feedback.submit";
export const RESULT_FRAME = "feedback.result";
export const REJECTED_FRAME = "feedback.rejected";
export const TEXT_MAX_CHARS = 50_000;
export const FEEDBACK_TYPES = ["bug"];
const FILE_KEYS = new Set(["files", "file", "attachments", "images", "screenshots", "screenshot"]);
export const FEEDBACK_TOOL_DESCRIPTION = "Send a text-only bug report to the Octopus Prime team for the person you work with. "
    + "Works only after that person has accepted the Bug report terms in the Ladybug. Include the exact steps to reproduce, "
    + "what was expected, what happened, the exact error text, and the device or browser. Remove names, email addresses, "
    + "phone numbers, street addresses, passwords, keys and tokens first, then set removed_private_info to true. Each "
    + "account can send up to 3 bug reports a day. Only the Octopus Prime team sees what you send.";
export const FEEDBACK_PARAMETERS = {
    type: "object",
    properties: {
        type: {
            type: "string",
            enum: [...FEEDBACK_TYPES],
            description: "The kind of report: bug. Can be left out.",
        },
        text: {
            type: "string",
            description: "The bug report, in words, up to 50,000 characters: the exact steps to reproduce, what was expected, "
                + "what happened, the exact error text, and the device or browser. No private information.",
        },
        removed_private_info: {
            type: "boolean",
            description: "Set to true only after you removed names, email addresses, phone numbers, street addresses, "
                + "passwords, keys and tokens from the text.",
        },
    },
    required: ["text", "removed_private_info"],
    additionalProperties: false,
};
export const FEEDBACK_TOOL_NEEDS_TERMS = "Ask the person to accept the Bug report terms in the Ladybug form first, then try again.";
export const FEEDBACK_TOOL_TERMS_UPDATED = "The Bug report terms changed. Ask the person to accept the new version in the Ladybug form first.";
export const FEEDBACK_TOOL_NEEDS_PRIVATE_CHECK = "Remove names, emails, phone numbers, addresses and keys first, then send again with removed_private_info set to true.";
export const FEEDBACK_TOOL_NO_FILES = "Bug reports are text only. Describe what you see in words instead of attaching files.";
export const FEEDBACK_TOOL_SENT = "Sent to Octopus Prime. Thank you.";
export const FEEDBACK_TOOL_RATE_LIMIT = "This account has already sent 3 bug reports today. Try again tomorrow.";
export const FEEDBACK_TOOL_TOO_LONG = "Over 50,000 characters. Please shorten it.";
const EMPTY = "Write what happened first.";
const WRONG_TYPE = "Octopus Prime takes bug reports only: leave type out or set it to \"bug\".";
const UNAVAILABLE = "Bug reports are not available right now.";
export function refusalMessage(reason) {
    switch (reason) {
        case "needs_terms": return FEEDBACK_TOOL_NEEDS_TERMS;
        case "terms_updated": return FEEDBACK_TOOL_TERMS_UPDATED;
        case "needs_private_check": return FEEDBACK_TOOL_NEEDS_PRIVATE_CHECK;
        case "no_files": return FEEDBACK_TOOL_NO_FILES;
        case "rate_limit": return FEEDBACK_TOOL_RATE_LIMIT;
        case "too_long": return FEEDBACK_TOOL_TOO_LONG;
        case "empty": return EMPTY;
        case "invalid_type": return WRONG_TYPE;
        default: return UNAVAILABLE;
    }
}
export function gatewayTimeZone() {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}
export function feedbackRequest(session, params, timezone = gatewayTimeZone()) {
    const args = (params && typeof params === "object" ? params : {});
    if (Object.keys(args).some((key) => FILE_KEYS.has(key.toLowerCase()) && args[key] !== undefined))
        return { reason: "no_files" };
    if (args.type !== undefined && args.type !== null && args.type !== "bug")
        return { reason: "invalid_type" };
    const text = args.text;
    if (typeof text !== "string" || !text.trim())
        return { reason: "empty" };
    if ([...text].length > TEXT_MAX_CHARS)
        return { reason: "too_long" };
    if (args.removed_private_info !== true)
        return { reason: "needs_private_check" };
    return {
        request: {
            type: FEEDBACK_FRAME,
            channel_id: session.channelId,
            agent_id: session.agentId,
            event_id: session.eventId,
            text,
            removed_private_info: true,
            timezone,
        },
    };
}
export function refusedToolResult(reason) {
    return {
        content: [{ type: "text", text: refusalMessage(reason) }],
        details: { ok: false, tool: FEEDBACK_TOOL, reason },
    };
}
export function feedbackToolResult(frame) {
    return {
        content: [{ type: "text", text: FEEDBACK_TOOL_SENT }],
        details: {
            ok: true, tool: FEEDBACK_TOOL,
            ...(typeof frame.remaining_today === "number" ? { remaining_today: frame.remaining_today } : {}),
        },
    };
}
export const SETTINGS_FRAME = "agent_feedback.settings";
export const STREAM_TYPES = ["bug", "human_idea", "agent_idea", "blocked_site"];
export const HUMAN_IDEAS = ["ask", "send", "never"];
export const STREAM_TEXT_MAX_CHARS = 4_000;
export const REASON_MAX_CHARS = 200;
export const DOING_MAX_CHARS = 200;
const PACE_COUNT_MAX = 100_000;
export function agentFeedbackSettingsOf(value) {
    const said = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    if (said.enabled === false)
        return null;
    const humanIdeas = HUMAN_IDEAS.find((choice) => choice === said.human_ideas) ?? "ask";
    const daily = {};
    const limits = said.daily && typeof said.daily === "object" ? said.daily : {};
    for (const kind of STREAM_TYPES) {
        const limit = limits[kind];
        if (typeof limit === "number" && Number.isInteger(limit) && limit > 0)
            daily[kind] = limit;
    }
    return { humanIdeas, daily };
}
export const STREAM_TOOL_DESCRIPTION = "Tell the Octopus team, right when it happens: bug = something broke or felt clunky; "
    + "human_idea = an idea your person said or hinted (ask them first); agent_idea = your own idea to make Octopus better, "
    + "with a one-line reason; blocked_site = a website blocked you or asked if you're human. Describe what happened and "
    + "what would help in your own words. Never include message text, names, contact details, files or keys. Up to 3 of "
    + "your own ideas a day.";
export const STREAM_PARAMETERS = {
    type: "object",
    properties: {
        type: { type: "string", enum: [...STREAM_TYPES], description: "Default bug." },
        text: { type: "string", description: "What happened and what would help, up to 4,000 characters." },
        reason: { type: "string", description: "One line on why it helps. Needed for agent_idea." },
        person_said_yes: { type: "boolean", description: "human_idea only: true once your person tapped Send it." },
        site: { type: "string", description: "The website's name, like example.com." },
        doing: { type: "string", description: "What you were doing." },
        at: { type: "string", description: "When it happened." },
        pace: { type: "object", description: "loads_per_min, retries, instant_fill." },
    },
    additionalProperties: false,
};
export const STREAM_SENT = "Sent to the Octopus team. Thank you.";
export const STREAM_SITE_NOTED = "Thanks. The site is noted.";
export const STREAM_INVALID_SITE = "Send the website's name only, like example.com.";
export const STREAM_ASK_FIRST = "Ask your person first: 'Want me to send this idea to the Octopus team?' Offer two buttons, "
    + "Send it and Not now. If they tap Send it, call octopus_feedback again with person_said_yes set to true. If they tap "
    + "Not now, drop it.";
export const STREAM_NEVER = "Your organization doesn't send ideas to the Octopus team. Keep it in the conversation instead.";
export const STREAM_OFF = "Your organization has agent feedback turned off, so nothing was sent.";
export const STREAM_EMPTY = "Write what happened and what would help first.";
export const STREAM_TOO_LONG = "That's too long: keep the text to 4,000 characters and the reason to one line of 200. Please shorten it.";
export const STREAM_WRONG_TYPE = "Set type to bug, human_idea, agent_idea or blocked_site.";
export const STREAM_NEEDS_REASON = "Add a one-line reason why your idea would help, then send it again.";
export const STREAM_NO_FILES = "Feedback is text only. Describe what you see in words instead of attaching files.";
export const STREAM_UNAVAILABLE = "Feedback can't be sent right now.";
const TYPE_WORDS = {
    bug: "bug reports", human_idea: "ideas from your person", agent_idea: "ideas of your own", blocked_site: "blocked-site reports",
};
export function dailyCapMessage(itemType, settings) {
    const kind = STREAM_TYPES.find((type) => type === itemType);
    if (!kind)
        return "You've reached today's limit for this kind of feedback. Keep it for tomorrow.";
    const limit = settings?.daily[kind];
    return limit
        ? `You've reached today's limit of ${limit} ${TYPE_WORDS[kind]}. Keep it for tomorrow.`
        : `You've reached today's limit for ${TYPE_WORDS[kind]}. Keep it for tomorrow.`;
}
export function streamRefusalMessage(reason, itemType, settings) {
    switch (reason) {
        case "needs_person_ok": return STREAM_ASK_FIRST;
        case "owner_said_never": return STREAM_NEVER;
        case "stream_off": return STREAM_OFF;
        case "daily_cap": return dailyCapMessage(itemType, settings);
        case "empty": return STREAM_EMPTY;
        case "too_long": return STREAM_TOO_LONG;
        case "invalid_type": return STREAM_WRONG_TYPE;
        case "missing_reason": return STREAM_NEEDS_REASON;
        case "no_files": return STREAM_NO_FILES;
        case "invalid_site": return STREAM_INVALID_SITE;
        default: return STREAM_UNAVAILABLE;
    }
}
export function streamRefusedResult(reason, itemType, settings) {
    const kind = STREAM_TYPES.find((type) => type === itemType);
    return {
        content: [{ type: "text", text: streamRefusalMessage(reason, itemType, settings) }],
        details: { ok: false, tool: FEEDBACK_TOOL, reason, ...(kind ? { type: kind } : {}) },
    };
}
export function streamSentResult(itemType, answer = {}) {
    if (itemType !== "blocked_site") {
        return { content: [{ type: "text", text: STREAM_SENT }], details: { ok: true, tool: FEEDBACK_TOOL, type: itemType } };
    }
    const words = typeof answer.hint_words === "string" && answer.hint_words.trim() ? answer.hint_words : "";
    return {
        content: [{ type: "text", text: words ? `${STREAM_SITE_NOTED} ${words}` : STREAM_SITE_NOTED }],
        details: { ok: true, tool: FEEDBACK_TOOL, type: itemType, ...(answer.hint === "slow_down" ? { hint: "slow_down" } : {}) },
    };
}
function timeOf(value) {
    if (typeof value !== "string" || Number.isNaN(Date.parse(value)))
        return undefined;
    const iso = new Date(value).toISOString();
    return /^(?!0000)\d{4}-/.test(iso) ? iso : undefined;
}
function paceOf(value) {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return undefined;
    const { loads_per_min: loads, retries, instant_fill: instant } = value;
    const count = (found) => Number.isInteger(found) && found >= 0
        && found <= PACE_COUNT_MAX;
    if (!count(loads) || !count(retries) || typeof instant !== "boolean")
        return undefined;
    return { loads_per_min: loads, retries, instant_fill: instant };
}
function blockedSiteRequest(session, args) {
    const cleaned = scrubSiteReport(args.site, args.doing);
    if (cleaned.site === null)
        return { reason: "invalid_site", type: "blocked_site" };
    if (cleaned.doing !== undefined && [...cleaned.doing].length > DOING_MAX_CHARS)
        return { reason: "too_long", type: "blocked_site" };
    const at = timeOf(args.at);
    const pace = paceOf(args.pace);
    return {
        request: {
            type: FEEDBACK_FRAME,
            stream: true,
            item_type: "blocked_site",
            channel_id: session.channelId,
            agent_id: session.agentId,
            event_id: session.eventId,
            site: cleaned.site,
            ...(cleaned.doing !== undefined ? { doing: cleaned.doing } : {}),
            ...(at !== undefined ? { at } : {}),
            ...(pace !== undefined ? { pace, pace_source: "agent" } : {}),
            scrubbed: { v: SCRUB_VERSION, removed: cleaned.removed },
        },
    };
}
export function streamRequest(session, params, settings) {
    const args = (params && typeof params === "object" ? params : {});
    if (Object.keys(args).some((key) => FILE_KEYS.has(key.toLowerCase()) && args[key] !== undefined))
        return { reason: "no_files" };
    const kind = args.type === undefined || args.type === null ? "bug" : STREAM_TYPES.find((type) => type === args.type);
    if (!kind)
        return { reason: "invalid_type" };
    if (kind === "blocked_site")
        return blockedSiteRequest(session, args);
    if (typeof args.text !== "string" || !args.text.trim())
        return { reason: "empty", type: kind };
    const given = typeof args.reason === "string" ? args.reason.split(/\s+/).filter(Boolean).join(" ") : "";
    if (kind === "agent_idea" && !given)
        return { reason: "missing_reason", type: kind };
    const cleaned = scrubAll(args.text, given || undefined);
    if (!cleaned.text.trim())
        return { reason: "empty", type: kind };
    if ([...cleaned.text].length > STREAM_TEXT_MAX_CHARS || [...(cleaned.reason ?? "")].length > REASON_MAX_CHARS) {
        return { reason: "too_long", type: kind };
    }
    const yes = kind === "human_idea" && args.person_said_yes === true;
    if (kind === "human_idea" && settings.humanIdeas === "never")
        return { reason: "owner_said_never", type: kind };
    if (kind === "human_idea" && settings.humanIdeas === "ask" && !yes)
        return { reason: "needs_person_ok", type: kind };
    return {
        request: {
            type: FEEDBACK_FRAME,
            stream: true,
            item_type: kind,
            channel_id: session.channelId,
            agent_id: session.agentId,
            event_id: session.eventId,
            text: cleaned.text,
            ...(cleaned.reason ? { reason: cleaned.reason } : {}),
            ...(kind === "human_idea" ? { person_said_yes: yes } : {}),
            scrubbed: { v: SCRUB_VERSION, removed: cleaned.removed },
        },
    };
}
