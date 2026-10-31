import { renderMessagePresentationFallbackText } from "openclaw/plugin-sdk/interactive-runtime";
export const CHANNEL_DATA_KEY = "octopus-prime";
export const PRESENTATION_TONES = ["neutral", "info", "success", "warning", "danger"];
export const CHART_SERIES = ["bar", "line", "area"];
export const PRESENTATION_LIMITS = Object.freeze({
    blocks: 40,
    title: 200,
    text: 8000,
    caption: 200,
    headers: 12,
    header: 100,
    rows: 100,
    cell: 500,
    segments: 24,
    label: 100,
    categories: 60,
    series: 8,
    bytes: 16000,
});
export const CHECKLIST = "checklist";
export const CHECKLIST_LIMITS = Object.freeze({
    groups: 12,
    groupLabel: 60,
    rows: 100,
    rowLabel: 120,
    goLabel: 40,
});
export const CHECKLIST_ROW_ID = /^[a-z0-9][a-z0-9_-]{0,39}$/;
export const COMPARE = "compare";
export const COMPARE_LIMITS = Object.freeze({
    minOptions: 2,
    options: 4,
    title: 60,
    summary: 160,
    points: 4,
    point: 100,
    chooseLabel: 24,
});
export const COMPARE_OPTION_ID = CHECKLIST_ROW_ID;
const L = PRESENTATION_LIMITS;
export const control = (code) => (code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 127
    || (code >= 0xd800 && code < 0xe000);
export const BLANK = new Set([9, 10, 13, 32, 0x85, 0xa0, 0x1680, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff,
    0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a]);
export class Invalid extends Error {
}
export function fail() {
    throw new Invalid();
}
export const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
export const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key) && object[key] !== null && object[key] !== undefined;
export const codePoints = (value) => [...value].map((char) => char.codePointAt(0));
export function blank(value) {
    return codePoints(value).every((code) => BLANK.has(code));
}
export function text(value, limit) {
    if (typeof value !== "string")
        fail();
    const codes = codePoints(value);
    if (codes.length > limit || codes.every((code) => BLANK.has(code)) || codes.some(control))
        fail();
    return value;
}
function number(value) {
    if (typeof value !== "number" || !Number.isFinite(value))
        fail();
    if (Number.isInteger(value) && Math.abs(value) > Number.MAX_SAFE_INTEGER)
        fail();
    return value;
}
export function list(value, least, most) {
    if (!Array.isArray(value) || value.length < least || value.length > most)
        fail();
    return value;
}
export function unique(values) {
    if (new Set(values).size !== values.length)
        fail();
    return values;
}
function table(block) {
    const headers = unique(list(block.headers, 1, L.headers).map((header) => text(header, L.header)));
    const rows = list(block.rows, 1, L.rows).map((row) => {
        if (!Array.isArray(row) || row.length !== headers.length)
            fail();
        return row.map((cell) => (typeof cell === "string" ? text(cell, L.cell) : number(cell)));
    });
    const kept = { type: "table", caption: text(block.caption, L.caption), headers, rows };
    if (has(block, "rowHeaderColumnIndex")) {
        const index = block.rowHeaderColumnIndex;
        if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= headers.length)
            fail();
        kept.rowHeaderColumnIndex = index;
    }
    return kept;
}
function chart(block) {
    const kind = block.chartType;
    const title = text(block.title, L.title);
    if (kind === "pie") {
        const segments = list(block.segments, 1, L.segments).map((segment) => {
            if (!isObject(segment))
                fail();
            const value = number(segment.value);
            if (!(value > 0))
                fail();
            return { label: text(segment.label, L.label), value };
        });
        unique(segments.map((segment) => segment.label));
        return { type: "chart", chartType: "pie", title, segments };
    }
    if (typeof kind !== "string" || !CHART_SERIES.includes(kind))
        fail();
    const categories = unique(list(block.categories, 1, L.categories).map((category) => text(category, L.label)));
    const series = list(block.series, 1, L.series).map((line) => {
        if (!isObject(line))
            fail();
        const values = list(line.values, categories.length, categories.length).map(number);
        return { name: text(line.name, L.label), values };
    });
    unique(series.map((line) => line.name));
    const kept = { type: "chart", chartType: kind, title, categories, series };
    for (const axis of ["xLabel", "yLabel"]) {
        if (has(block, axis))
            kept[axis] = text(block[axis], L.label);
    }
    return kept;
}
export function line(value, limit) {
    const kept = text(value, limit);
    if (kept.includes("\n") || kept.includes("\r"))
        fail();
    return kept;
}
function checklist(block) {
    const C = CHECKLIST_LIMITS;
    const groups = list(block.groups, 1, C.groups);
    const ids = [];
    const kept = groups.map((group) => {
        if (!isObject(group))
            fail();
        const keptGroup = {};
        if (has(group, "label"))
            keptGroup.label = line(group.label, C.groupLabel);
        else if (groups.length > 1)
            fail();
        keptGroup.rows = list(group.rows, 1, C.rows).map((row) => {
            if (!isObject(row) || typeof row.id !== "string" || !CHECKLIST_ROW_ID.test(row.id))
                fail();
            ids.push(row.id);
            return { id: row.id, label: line(row.label, C.rowLabel) };
        });
        return keptGroup;
    });
    if (ids.length > C.rows)
        fail();
    unique(ids);
    const keptBlock = { type: CHECKLIST, groups: kept };
    if (has(block, "go_label"))
        keptBlock.go_label = line(block.go_label, C.goLabel);
    return keptBlock;
}
function points(value) {
    if (value === null || value === undefined)
        return [];
    return list(value, 0, COMPARE_LIMITS.points).map((point) => line(point, COMPARE_LIMITS.point));
}
function compare(block) {
    const C = COMPARE_LIMITS;
    const options = list(block.options, C.minOptions, C.options);
    const kept = options.map((option, index) => {
        if (!isObject(option) || typeof option.id !== "string" || !COMPARE_OPTION_ID.test(option.id))
            fail();
        const keptOption = { id: option.id, title: line(option.title, C.title) };
        if (has(option, "summary"))
            keptOption.summary = line(option.summary, C.summary);
        if (has(option, "middle") && typeof option.middle !== "boolean")
            fail();
        if (option.middle === true) {
            if (!(index > 0 && index < options.length - 1))
                fail();
            keptOption.middle = true;
        }
        const pros = points(option.pros);
        const cons = points(option.cons);
        if (pros.length === 0 && cons.length === 0)
            fail();
        keptOption.pros = pros;
        keptOption.cons = cons;
        return keptOption;
    });
    const ids = unique(kept.map((option) => option.id));
    if (kept.filter((option) => option.middle === true).length > 1)
        fail();
    if (typeof block.recommended !== "string" || !ids.includes(block.recommended))
        fail();
    const keptBlock = { type: COMPARE, options: kept, recommended: block.recommended };
    if (has(block, "choose_label"))
        keptBlock.choose_label = line(block.choose_label, C.chooseLabel);
    return keptBlock;
}
function block(raw, checklists, compares) {
    if (!isObject(raw))
        fail();
    if (raw.type === "text" || raw.type === "context")
        return { type: raw.type, text: text(raw.text, L.text) };
    if (raw.type === "divider")
        return { type: "divider" };
    if (raw.type === "table")
        return table(raw);
    if (raw.type === "chart")
        return chart(raw);
    if (raw.type === CHECKLIST && checklists)
        return checklist(raw);
    if (raw.type === COMPARE && compares)
        return compare(raw);
    return fail();
}
export function presentationSize(presentation) {
    let bytes = 0;
    for (const char of JSON.stringify(presentation)) {
        const code = char.codePointAt(0);
        bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
    }
    return bytes;
}
export function presentationOf(raw, checklist = false, compare = false) {
    try {
        if (!isObject(raw))
            fail();
        const kept = {};
        if (has(raw, "title"))
            kept.title = text(raw.title, L.title);
        if (has(raw, "tone")) {
            if (typeof raw.tone !== "string" || !PRESENTATION_TONES.includes(raw.tone))
                fail();
            kept.tone = raw.tone;
        }
        const blocks = list(raw.blocks, 1, L.blocks).map((entry) => block(entry, checklist, compare));
        kept.blocks = blocks;
        const lists = blocks.filter((entry) => entry.type === CHECKLIST);
        if (lists.length > 1 || (lists.length > 0 && !("title" in kept)))
            fail();
        const choices = blocks.filter((entry) => entry.type === COMPARE);
        if (choices.length > 1 || (choices.length > 0 && (!("title" in kept) || lists.length > 0)))
            fail();
        if (presentationSize(kept) > L.bytes)
            fail();
        return kept;
    }
    catch (error) {
        if (error instanceof Invalid)
            return undefined;
        throw error;
    }
}
export function presentationReply(params) {
    const { payload, presentation } = params;
    const words = typeof payload.text === "string" && !blank(payload.text) && payload.text !== presentation.title
        ? payload.text
        : undefined;
    const blocks = presentation.blocks;
    const card = presentationOf({
        ...presentation,
        blocks: Array.isArray(blocks) && words !== undefined ? [{ type: "text", text: words }, ...blocks] : blocks,
    });
    if (!card)
        return null;
    const { presentation: _presentation, presentationTextMode: _mode, ...rest } = payload;
    return {
        ...rest,
        text: renderMessagePresentationFallbackText({ text: payload.text, presentation: params.sourcePresentation ?? presentation }),
        channelData: { ...(isObject(payload.channelData) ? payload.channelData : {}), [CHANNEL_DATA_KEY]: { presentation: card } },
    };
}
export function channelDataPresentation(channelData) {
    const own = isObject(channelData) ? channelData[CHANNEL_DATA_KEY] : undefined;
    return isObject(own) && own.presentation !== undefined ? presentationOf(own.presentation) : undefined;
}
