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
