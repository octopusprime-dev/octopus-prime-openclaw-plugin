import { BLANK, CHECKLIST, CHECKLIST_LIMITS, CHECKLIST_ROW_ID, codePoints, control, isObject, PRESENTATION_LIMITS, presentationOf, presentationSize, } from "./presentation.js";
import { MESSAGE_CHECKLIST_DONE_FRAME } from "./protocol.js";
export { CHECKLIST_LIMITS, CHECKLIST_ROW_ID };
export const CHECKLIST_TOOL = "octopus_checklist";
export const CHECKLIST_FIELD = "checklist";
export const WALK_ROWS_SHOWN = 25;
export const WALK_LINE_MAX = 2_000;
export const BACKEND_ID = /^[A-Za-z0-9_-]{1,128}$/;
export const CHECKLIST_TOOL_DESCRIPTION = "Use whenever someone should pick several items from a list to go over, review or try "
    + "(features, files, steps, options): send a checklist card. When they tap Go over these, cover the picked rows one at a "
    + "time, in order, and call done with each row id right after you cover it. A single yes/no or one choice is not a "
    + "checklist: use buttons or ask_user.";
export const CHECKLIST_PARAMETERS = {
    type: "object",
    properties: {
        action: { type: "string", enum: ["send", "done"], description: "send: a new card. done: a picked row is covered." },
        title: { type: "string", description: "For send: the card's title." },
        subtitle: { type: "string", description: "For send, optional: a line under the title." },
        groups: {
            type: "array",
            description: "For send: 1 to 12 groups, 100 rows in all.",
            items: {
                type: "object",
                properties: {
                    label: { type: "string", description: "Needed with several groups." },
                    rows: { type: "array", items: { type: "string" }, description: "Row labels, one line each." },
                },
                required: ["rows"],
                additionalProperties: false,
            },
        },
        go_label: { type: "string", description: "For send, optional: the button's words." },
        message_id: { type: "string", description: "For done: the card's message id." },
        row_id: { type: "string", description: "For done: the row you just covered, such as r3." },
    },
    required: ["action"],
    additionalProperties: false,
};
export const SENT_LINE = "Sent. When the person taps Go over these, you'll get the rows they picked.";
export const ALL_COVERED_LINE = "All picked rows are covered.";
export const UNREACHABLE_LINE = "Couldn't reach Octopus Prime; try once more.";
const DONE_REFUSALS = {
    not_found: "That checklist card is not one of yours in this organization, or it was removed.",
    not_going: "Nobody has tapped Go over these on that card yet; wait for the rows they pick.",
    not_selected: "That row was not picked; cover only the rows the person picked.",
};
export function doneRefusal(code) {
    return Object.hasOwn(DONE_REFUSALS, code) ? DONE_REFUSALS[code] : "Octopus Prime did not mark that row done.";
}
const L = PRESENTATION_LIMITS;
const C = CHECKLIST_LIMITS;
const lengthOf = (value) => codePoints(value).length;
const isBlank = (value) => codePoints(value).every((code) => BLANK.has(code));
const unshowable = (value) => codePoints(value).some(control);
const multiline = (value) => value.includes("\n") || value.includes("\r");
export const given = (value) => typeof value === "string" && !isBlank(value);
export function labelProblem(what, value, limit, oneLine) {
    if (typeof value !== "string" || isBlank(value))
        return `${what} is empty; give it some words.`;
    if (lengthOf(value) > limit)
        return `${what} is longer than ${limit} characters; shorten it.`;
    if (oneLine && multiline(value))
        return `${what} is on more than one line; keep it to one.`;
    if (unshowable(value))
        return `${what} has a character that can't be shown; remove it.`;
    return undefined;
}
export function checklistSend(params) {
    const args = isObject(params) ? params : {};
    const titleProblem = labelProblem("The title", args.title, L.title, false);
    if (titleProblem)
        return { refusal: typeof args.title === "string" && !isBlank(args.title) ? titleProblem : "The card needs a title." };
    if (given(args.subtitle)) {
        const problem = labelProblem("The subtitle", args.subtitle, L.text, false);
        if (problem)
            return { refusal: problem };
    }
    const groups = args.groups;
    if (!Array.isArray(groups) || groups.length === 0)
        return { refusal: "Add at least one group of rows." };
    if (groups.length > C.groups)
        return { refusal: `Too many groups: ${C.groups} at most; merge some.` };
    let total = 0;
    for (const [index, group] of groups.entries()) {
        const rows = isObject(group) ? group.rows : undefined;
        if (!Array.isArray(rows) || rows.length === 0)
            return { refusal: `Group ${index + 1} has no rows; add some or leave it out.` };
        total += rows.length;
    }
    if (total > C.rows)
        return { refusal: `Too many rows: ${C.rows} at most; split the list into two cards.` };
    const rows = [];
    const keptGroups = [];
    for (const [index, group] of groups.entries()) {
        const kept = {};
        if (given(group.label) || groups.length > 1) {
            if (!given(group.label))
                return { refusal: `Group ${index + 1} needs a label: with several groups, every group has one.` };
            const problem = labelProblem(`Group ${index + 1}'s label`, group.label, C.groupLabel, true);
            if (problem)
                return { refusal: problem };
            kept.label = group.label;
        }
        const keptRows = [];
        for (const label of group.rows) {
            const problem = labelProblem(`Row ${rows.length + 1}`, label, C.rowLabel, true);
            if (problem)
                return { refusal: problem };
            const row = { id: `r${rows.length + 1}`, label: label };
            rows.push(row);
            keptRows.push(row);
        }
        kept.rows = keptRows;
        keptGroups.push(kept);
    }
    const block = { type: CHECKLIST, groups: keptGroups };
    if (given(args.go_label)) {
        const problem = labelProblem("The button label", args.go_label, C.goLabel, true);
        if (problem)
            return { refusal: problem };
        block.go_label = args.go_label;
    }
    const raw = {
        title: args.title,
        blocks: [...(given(args.subtitle) ? [{ type: "context", text: args.subtitle }] : []), block],
    };
    if (presentationSize(raw) > L.bytes) {
        return { refusal: "The card is too long to send; shorten the rows or split the list into two cards." };
    }
    const card = presentationOf(raw, true);
    if (!card)
        return { refusal: "The card could not be sent as it is; check its title, groups and rows." };
    return { card, body: cardFallbackText(card), rows };
}
export function cardFallbackText(card) {
    const lines = card.title ? [card.title] : [];
    for (const block of card.blocks) {
        if (block.type === "text" || block.type === "context")
            lines.push(block.text);
        else if (block.type === "divider")
            lines.push("");
        else if (block.type === CHECKLIST) {
            for (const group of block.groups) {
                if (group.label)
                    lines.push(group.label);
                lines.push(...group.rows.map((row) => `- ${row.label}`));
            }
        }
    }
    return lines.join("\n").trim();
}
export function sentToolResult(messageId, rows) {
    const sent = { message_id: messageId, rows };
    return {
        content: [{ type: "text", text: `${SENT_LINE}\n${JSON.stringify(sent)}` }],
        details: { ok: true, action: "send", ...sent },
    };
}
export function refusedToolResult(action, text) {
    return { content: [{ type: "text", text }], details: { ok: false, ...(action ? { action } : {}), reason: text } };
}
export function doneRequest(params) {
    const args = isObject(params) ? params : {};
    const messageId = typeof args.message_id === "string" ? args.message_id.trim() : "";
    const rowId = typeof args.row_id === "string" ? args.row_id.trim() : "";
    if (!BACKEND_ID.test(messageId) || !CHECKLIST_ROW_ID.test(rowId)) {
        return { refusal: "done needs the card's message_id and the row_id you just covered, such as r3." };
    }
    return { type: MESSAGE_CHECKLIST_DONE_FRAME, message_id: messageId, row_id: rowId };
}
function rowsOf(value) {
    if (!Array.isArray(value))
        return [];
    return value.filter((row) => isObject(row) && typeof row.id === "string" && typeof row.label === "string")
        .map((row) => ({ id: row.id, label: row.label }));
}
export function doneToolResult(frame) {
    if (frame.ok !== true)
        return refusedToolResult("done", doneRefusal(typeof frame.code === "string" ? frame.code : ""));
    const status = typeof frame.status === "string" ? frame.status : "going";
    const remaining = rowsOf(frame.remaining);
    const next = remaining[0];
    return {
        content: [{ type: "text", text: next ? `Next: ${next.id} '${next.label}'.` : ALL_COVERED_LINE }],
        details: { ok: true, action: "done", status, remaining },
    };
}
export function parseInboundChecklist(raw) {
    if (!isObject(raw) || typeof raw.message_id !== "string" || !BACKEND_ID.test(raw.message_id))
        return undefined;
    const rows = raw.rows;
    if (!Array.isArray(rows) || rows.length === 0 || rows.length > C.rows)
        return undefined;
    const kept = [];
    for (const row of rows) {
        if (!isObject(row) || typeof row.id !== "string" || !CHECKLIST_ROW_ID.test(row.id))
            return undefined;
        if (typeof row.label !== "string" || isBlank(row.label) || lengthOf(row.label) > C.rowLabel || multiline(row.label))
            return undefined;
        kept.push({ id: row.id, label: row.label });
    }
    if (new Set(kept.map((row) => row.id)).size !== kept.length)
        return undefined;
    return { message_id: raw.message_id, rows: kept };
}
export function walkLine(field) {
    const listed = field.rows.slice(0, WALK_ROWS_SHOWN).map((row) => `${row.id} ${JSON.stringify(row.label)}`);
    for (let count = listed.length;; count -= 1) {
        const more = field.rows.length - count;
        const named = more > 0 ? [...listed.slice(0, count), `and ${more} more (call done to get the rest)`] : listed;
        const line = `The person picked these rows from your checklist card (message ${field.message_id}) to go over now, `
            + `in this order: ${named.join("; ")}. Cover them one at a time in this chat. After you finish each one, call `
            + `${CHECKLIST_TOOL} with action done and that row id, then go to the next.`;
        if (line.length <= WALK_LINE_MAX || count <= 1)
            return line;
    }
}
