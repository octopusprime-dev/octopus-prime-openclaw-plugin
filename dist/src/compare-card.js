import { BACKEND_ID, given, labelProblem } from "./checklist-card.js";
import { COMPARE, COMPARE_LIMITS, COMPARE_OPTION_ID, has, isObject, PRESENTATION_LIMITS, presentationOf, presentationSize, } from "./presentation.js";
export { COMPARE_LIMITS, COMPARE_OPTION_ID };
export const COMPARE_TOOL = "octopus_compare";
export const COMPARE_FIELD = "compare";
export const COMPARE_TOOL_DESCRIPTION = "Use whenever someone must pick ONE of 2 to 4 real alternatives that have tradeoffs "
    + "(tools, plans, approaches, vendors, designs): send a compare card with short pros and cons for each, add a "
    + "middle-ground option when one exists, and mark the one you recommend. Their Choose tap comes back to you as their "
    + "answer. A plain yes/no, a quick pick without tradeoffs, or a date or time is not a compare card: use buttons or "
    + "ask_user. To go over several items, use octopus_checklist.";
const OPTION_SCHEMA = {
    type: "object",
    properties: {
        title: { type: "string", description: "Up to 60 characters." },
        summary: { type: "string", description: "Optional: one short line." },
        pros: { type: "array", items: { type: "string" }, description: "Up to 4 short points." },
        cons: { type: "array", items: { type: "string" }, description: "Up to 4 short points." },
        recommended: { type: "boolean", description: "true on the one you recommend." },
    },
    required: ["title"],
    additionalProperties: false,
};
export const COMPARE_PARAMETERS = {
    type: "object",
    properties: {
        title: { type: "string", description: "The question." },
        subtitle: { type: "string", description: "Optional: a line under the title." },
        options: { type: "array", description: "2 to 4 options in all, the middle ground counted.", items: OPTION_SCHEMA },
        middle_ground: { type: "object", description: "Optional: an option between the others, shaped like one; needs 2 others." },
        choose_label: { type: "string", description: "Optional: the button's words." },
    },
    required: ["title", "options"],
    additionalProperties: false,
};
export const SENT_LINE = "Sent. When the person taps Choose, their pick comes back to you as their answer.";
export const COUNT_REFUSAL = "A compare card holds 2 to 4 options; for more, narrow the list first or use a checklist card.";
export const TOO_FEW_REFUSAL = "A compare card holds 2 to 4 options; add another one.";
export const MIDDLE_REFUSAL = "A middle ground goes between at least 2 other options; add one or leave the middle ground out.";
export const RECOMMENDED_REFUSAL = "Mark exactly one option as recommended.";
export const POINTS_REFUSAL = "Give each option at least one pro or con.";
const C = COMPARE_LIMITS;
function pointsOf(name, kind, value) {
    if (value === null || value === undefined)
        return [];
    if (!Array.isArray(value))
        return `${name}'s ${kind} must be a list of short points.`;
    if (value.length > C.points)
        return `${name} has more than ${C.points} ${kind}; keep the ${C.points} that matter most.`;
    for (const [index, point] of value.entries()) {
        const problem = labelProblem(`${name}'s ${kind === "pros" ? "pro" : "con"} ${index + 1}`, point, C.point, true);
        if (problem)
            return problem;
    }
    return value;
}
function optionOf(name, raw) {
    if (!isObject(raw))
        return `${name} is not an option; give it a title and pros or cons.`;
    const titleProblem = labelProblem(`${name}'s title`, raw.title, C.title, true);
    if (titleProblem)
        return titleProblem;
    if (given(raw.summary)) {
        const problem = labelProblem(`${name}'s summary`, raw.summary, C.summary, true);
        if (problem)
            return problem;
    }
    const pros = pointsOf(name, "pros", raw.pros);
    if (typeof pros === "string")
        return pros;
    const cons = pointsOf(name, "cons", raw.cons);
    if (typeof cons === "string")
        return cons;
    if (pros.length === 0 && cons.length === 0)
        return POINTS_REFUSAL;
    return {
        title: raw.title, ...(given(raw.summary) ? { summary: raw.summary } : {}),
        pros, cons, recommended: raw.recommended === true,
    };
}
export function compareSend(params) {
    const args = isObject(params) ? params : {};
    const titleProblem = labelProblem("The title", args.title, PRESENTATION_LIMITS.title, false);
    if (titleProblem)
        return { refusal: given(args.title) ? titleProblem : "The card needs a title." };
    if (given(args.subtitle)) {
        const problem = labelProblem("The subtitle", args.subtitle, PRESENTATION_LIMITS.text, false);
        if (problem)
            return { refusal: problem };
    }
    const others = Array.isArray(args.options) ? args.options : [];
    const hasMiddle = has(args, "middle_ground");
    const count = others.length + (hasMiddle ? 1 : 0);
    if (count > C.options)
        return { refusal: COUNT_REFUSAL };
    if (count < C.minOptions)
        return { refusal: TOO_FEW_REFUSAL };
    if (hasMiddle && others.length < 2)
        return { refusal: MIDDLE_REFUSAL };
    const parsed = [];
    for (const [index, raw] of others.entries()) {
        const option = optionOf(`Option ${index + 1}`, raw);
        if (typeof option === "string")
            return { refusal: option };
        parsed.push(option);
    }
    const drawn = [...parsed];
    if (hasMiddle) {
        const middle = optionOf("The middle ground", args.middle_ground);
        if (typeof middle === "string")
            return { refusal: middle };
        drawn.splice(Math.ceil(parsed.length / 2), 0, { ...middle, middle: true });
    }
    if (drawn.filter((option) => option.recommended).length !== 1)
        return { refusal: RECOMMENDED_REFUSAL };
    const options = drawn.map((option, index) => ({
        id: `o${index + 1}`,
        title: option.title,
        ...(option.summary !== undefined ? { summary: option.summary } : {}),
        ...(option.middle ? { middle: true } : {}),
        pros: option.pros,
        cons: option.cons,
    }));
    const block = {
        type: COMPARE, options, recommended: options[drawn.findIndex((option) => option.recommended)].id,
    };
    if (given(args.choose_label)) {
        const problem = labelProblem("The button label", args.choose_label, C.chooseLabel, true);
        if (problem)
            return { refusal: problem };
        block.choose_label = args.choose_label;
    }
    const raw = {
        title: args.title,
        blocks: [...(given(args.subtitle) ? [{ type: "context", text: args.subtitle }] : []), block],
    };
    if (presentationSize(raw) > PRESENTATION_LIMITS.bytes) {
        return { refusal: "The card is too long to send; shorten the subtitle, summaries, pros and cons." };
    }
    const card = presentationOf(raw, false, true);
    if (!card)
        return { refusal: "The card could not be sent as it is; check its title and options." };
    return { card, body: compareFallbackText(card), options: options.map(({ id, title }) => ({ id, title })) };
}
export function compareFallbackText(card) {
    const lines = card.title ? [card.title] : [];
    for (const block of card.blocks) {
        if (block.type === "text" || block.type === "context")
            lines.push(block.text);
        else if (block.type === "divider")
            lines.push("");
        else if (block.type === COMPARE) {
            const options = block.options;
            for (const [index, option] of options.entries()) {
                const marks = (option.id === block.recommended ? " (recommended)" : "") + (option.middle ? " (middle ground)" : "");
                lines.push(`${index + 1}. ${option.title}${marks}`);
                if (option.summary)
                    lines.push(option.summary);
                if (option.pros.length > 0)
                    lines.push(`Pros: ${option.pros.join("; ")}`);
                if (option.cons.length > 0)
                    lines.push(`Cons: ${option.cons.join("; ")}`);
            }
        }
    }
    return lines.join("\n").trim();
}
export function sentToolResult(messageId, options) {
    const sent = { message_id: messageId, options };
    return {
        content: [{ type: "text", text: `${SENT_LINE}\n${JSON.stringify(sent)}` }],
        details: { ok: true, ...sent },
    };
}
export function refusedToolResult(text) {
    return { content: [{ type: "text", text }], details: { ok: false, reason: text } };
}
function optionRefOf(raw) {
    if (!isObject(raw) || typeof raw.id !== "string" || !COMPARE_OPTION_ID.test(raw.id))
        return undefined;
    if (labelProblem("", raw.title, C.title, true) !== undefined)
        return undefined;
    return { id: raw.id, title: raw.title };
}
export function parseInboundCompare(raw) {
    if (!isObject(raw) || typeof raw.message_id !== "string" || !BACKEND_ID.test(raw.message_id))
        return undefined;
    const option = optionRefOf(raw.option);
    const recommended = optionRefOf(raw.recommended);
    if (!option || !recommended || typeof raw.middle !== "boolean")
        return undefined;
    return { message_id: raw.message_id, option, recommended, middle: raw.middle };
}
export function answerLine(field) {
    const { option, recommended } = field;
    const chose = `The person chose "${option.title}" (${option.id}) on your compare card (message ${field.message_id}).`;
    if (option.id === recommended.id)
        return `${chose} That is the option you recommended. Go ahead with it now.`;
    return `${chose} You had recommended "${recommended.title}"; their choice stands, so go ahead with "${option.title}" `
        + "now and don't argue for yours again.";
}
