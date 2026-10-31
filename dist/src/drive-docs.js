export const DOC_CREATE_FRAME = "folder.doc_create";
export const DOC_READ_FRAME = "folder.doc_read";
export const DOC_APPEND_FRAME = "folder.doc_append";
export const DOC_REPLACE_SECTION_FRAME = "folder.doc_replace_section";
export const SHEET_SET_RANGE_FRAME = "folder.sheet_set_range";
export const SHEET_ADD_TAB_FRAME = "folder.sheet_add_tab";
export const DOC_RENAME_FRAME = "folder.doc_rename";
export const DOC_MOVE_FRAME = "folder.doc_move";
export const DOC_DELETE_FRAME = "folder.doc_delete";
export const DOC_RESTORE_FRAME = "folder.doc_restore";
export const DOC_ACTIONS = [
    "doc_create", "doc_read", "doc_append", "doc_replace_section", "sheet_set_range", "sheet_add_tab", "doc_rename",
    "doc_move", "doc_delete", "doc_restore",
];
export const DOC_FRAMES = DOC_ACTIONS.map((action) => `folder.${action}`);
export const isDocFrame = (type) => typeof type === "string" && DOC_FRAMES.includes(type);
export const DOC_KINDS = ["doc", "sheet"];
export const DOC_PLACES = ["project", "mine"];
export const SET_CELLS_MAX = 10_000;
export const DOC_PAGE_MAX_CHARS = 60_000;
const NAME_MAX_CHARS = 255;
const CELL_TEXT_MAX = 32_767;
const FIELD_MAX_CHARS = 128;
const PATH_MAX_CHARS = 1_024;
const TEXT_MAX_BYTES = 1024 * 1024;
export const DOC_TOOL_DESCRIPTION = [
    "Documents and Sheets made in Octopus Prime's Drive, in the Drive of the person who asked you, as they may:",
    "place \"project\" (with project_id, a project they are in) or place \"mine\" (their My files, only in their own DM",
    "with you). action \"doc_create\": a new Document (kind doc, its first text as Markdown in text) or Sheet (kind",
    "sheet, its first cells from A1 in values) named name, in folder (a folder's path; the top when left out).",
    "action \"doc_read\": a Document as Markdown, or a Sheet's tabs and one tab's values and formulas (tab, range like",
    "A1:C10; the filled range when left out). Change them only with: \"doc_append\" (text, Markdown added at the end),",
    "\"doc_replace_section\" (heading, the section's heading text; text, its new body as Markdown), \"sheet_set_range\"",
    "(range, values: a list of rows of cells; a cell starting with = is a formula, null empties it; tab), \"sheet_add_tab\"",
    "(tab, the new tab's name), each from the version you read. \"doc_rename\" (name), \"doc_move\" (folder; \"\" for",
    "the top), \"doc_delete\" (version; to the Deleted list, restorable), \"doc_restore\" (file_id from the Deleted",
    "list). Every change is a new version people can restore. While someone is editing the file, changes are refused.",
].join(" ");
export const DOC_PARAMETERS = {
    place: {
        type: "string",
        enum: [...DOC_PLACES],
        description: "For the Document and Sheet actions: \"project\" (a project the person who asked is in, with "
            + "project_id) or \"mine\" (their My files: only in their own DM with you).",
    },
    kind: {
        type: "string",
        enum: [...DOC_KINDS],
        description: "For doc_create: \"doc\" for a Document, \"sheet\" for a Sheet.",
    },
    name: {
        type: "string",
        description: "For doc_create: the new file's name (no extension needed). For doc_rename: its new name.",
    },
    heading: {
        type: "string",
        description: "For doc_replace_section: the text of the heading whose section (up to the next heading of its "
            + "level or higher) gets text as its body; the heading stays.",
    },
    tab: {
        type: "string",
        description: "For doc_read and sheet_set_range: the tab's name (the first tab when left out). For sheet_add_tab: "
            + "the new tab's name.",
    },
    range: {
        type: "string",
        description: "For doc_read on a Sheet: the cells to read, like A1:C10 (the filled range when left out). For "
            + "sheet_set_range: where values go, its top-left cell like B2, or a range they fill exactly.",
    },
    values: {
        type: "array",
        items: { type: "array", items: {} },
        description: `For sheet_set_range and doc_create of a Sheet: a list of rows, each a list of cells (text, a number, `
            + `true or false, null to empty one; text starting with = is a formula). Up to ${SET_CELLS_MAX.toLocaleString("en-US")} cells.`,
    },
    mine: {
        type: "boolean",
        description: "For drive_list: list the files of the My files of the person who asked (only in their own DM with you).",
    },
};
const isRecord = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const bytesOf = (text) => Buffer.byteLength(text, "utf8");
const quoted = (value) => JSON.stringify(typeof value === "string" ? value : "");
function textArgument(args, name, limit, what) {
    const value = args[name];
    if (value === undefined || value === null)
        return undefined;
    if (typeof value !== "string" || !value.trim())
        throw new Error(`${name} must be ${what}`);
    if ([...value].length > limit)
        throw new Error(`${name} can be up to ${limit.toLocaleString("en-US")} characters`);
    return value.trim();
}
function markdownArgument(args, name, required) {
    const value = args[name];
    if (value === undefined || value === null) {
        if (required)
            throw new Error(`${name} is needed`);
        return undefined;
    }
    if (typeof value !== "string")
        throw new Error(`${name} must be Markdown text`);
    if (bytesOf(value) > TEXT_MAX_BYTES)
        throw new Error(`${name} is more than 1 MB; add it in smaller sections`);
    return value;
}
function versionArgument(args, action) {
    const version = args.version;
    if (typeof version !== "number" || !Number.isSafeInteger(version) || version < 1) {
        throw new Error(`${action} needs the version of the file you read (doc_read names it)`);
    }
    return version;
}
function targetArgument(args) {
    const path = textArgument(args, "path", PATH_MAX_CHARS, "a file's path");
    const fileId = textArgument(args, "file_id", FIELD_MAX_CHARS, "a file_id from drive_list or drive_search");
    if (!path === !fileId)
        throw new Error("name the file by path or by file_id, not both");
    return path ? { path } : { file_id: fileId };
}
export function cellValues(value) {
    if (!Array.isArray(value) || value.length === 0 || !value.every(Array.isArray)) {
        throw new Error("values must be a list of rows, each a list of cells");
    }
    const rows = value;
    const width = Math.max(...rows.map((row) => row.length));
    if (width === 0)
        throw new Error("values must hold at least one cell");
    if (rows.length * width > SET_CELLS_MAX)
        throw new Error(`set at most ${SET_CELLS_MAX.toLocaleString("en-US")} cells at once`);
    for (const row of rows) {
        for (const cell of row) {
            const ok = cell === null || typeof cell === "boolean" || (typeof cell === "number" && Number.isFinite(cell))
                || (typeof cell === "string" && [...cell].length <= CELL_TEXT_MAX);
            if (!ok)
                throw new Error("each cell must be text, a number, true or false, or null");
        }
    }
    return rows;
}
export function docRequest(session, args) {
    const action = args.action;
    if (!session.eventId) {
        throw new Error("Documents and Sheets can't be reached for this message: Octopus Prime did not say who asked");
    }
    const type = `folder.${action}`;
    const frame = { type, channel_id: session.channelId, agent_id: session.agentId, event_id: session.eventId };
    if (!DOC_PLACES.includes(args.place)) {
        throw new Error("place must be \"project\" (with project_id) or \"mine\" (their My files, in their own DM with you)");
    }
    frame.place = args.place;
    const projectId = textArgument(args, "project_id", FIELD_MAX_CHARS, "a project_id from drive_list");
    if (args.place === "project" && !projectId)
        throw new Error("place \"project\" needs project_id (drive_list names them)");
    if (args.place === "mine" && projectId)
        throw new Error("place \"mine\" takes no project_id");
    if (projectId)
        frame.project_id = projectId;
    const folder = () => {
        const value = args.folder;
        if (value === undefined || value === null)
            return undefined;
        if (typeof value !== "string" || [...value].length > PATH_MAX_CHARS)
            throw new Error("folder must be a folder's path");
        return value.trim();
    };
    switch (action) {
        case "doc_create": {
            if (!DOC_KINDS.includes(args.kind))
                throw new Error("kind must be doc or sheet");
            const name = textArgument(args, "name", NAME_MAX_CHARS, "the new file's name");
            if (!name)
                throw new Error("doc_create needs the new file's name");
            Object.assign(frame, { kind: args.kind, name });
            const where = folder();
            if (where)
                frame.folder = where;
            if (args.kind === "doc") {
                if (args.values !== undefined)
                    throw new Error("a Document takes its first text as Markdown in text, not values");
                const text = markdownArgument(args, "text", false);
                if (text !== undefined)
                    frame.text = text;
            }
            else {
                if (args.text !== undefined)
                    throw new Error("a Sheet takes its first cells in values, not text");
                if (args.values !== undefined)
                    frame.values = cellValues(args.values);
            }
            return frame;
        }
        case "doc_restore": {
            const fileId = textArgument(args, "file_id", FIELD_MAX_CHARS, "the file_id of a file in the Deleted list");
            if (!fileId)
                throw new Error("doc_restore needs the file_id of the deleted file");
            frame.file_id = fileId;
            return frame;
        }
        default:
            break;
    }
    Object.assign(frame, targetArgument(args));
    if (action === "doc_read") {
        for (const name of ["offset", "limit"]) {
            const value = args[name];
            if (value === undefined || value === null)
                continue;
            const least = name === "limit" ? 1 : 0;
            if (typeof value !== "number" || !Number.isSafeInteger(value) || value < least
                || (name === "limit" && value > DOC_PAGE_MAX_CHARS)) {
                throw new Error(`${name} must be a whole number from ${least}${name === "limit" ? ` to ${DOC_PAGE_MAX_CHARS}` : " up"}`);
            }
            frame[name] = value;
        }
        const tab = textArgument(args, "tab", FIELD_MAX_CHARS, "a tab's name");
        const range = textArgument(args, "range", 32, "a range like A1:C10");
        if (tab)
            frame.tab = tab;
        if (range)
            frame.range = range;
        return frame;
    }
    if (action === "doc_rename") {
        const name = textArgument(args, "name", NAME_MAX_CHARS, "the file's new name");
        if (!name)
            throw new Error("doc_rename needs the file's new name");
        frame.name = name;
        return frame;
    }
    if (action === "doc_move") {
        const where = folder();
        if (where === undefined)
            throw new Error("doc_move needs folder, the folder's path (\"\" for the top)");
        frame.folder = where;
        return frame;
    }
    frame.version = versionArgument(args, action);
    if (action === "doc_append")
        frame.text = markdownArgument(args, "text", true);
    if (action === "doc_replace_section") {
        const heading = textArgument(args, "heading", PATH_MAX_CHARS, "the heading's text");
        if (!heading)
            throw new Error("doc_replace_section needs heading, the text of the section's heading");
        frame.heading = heading;
        frame.text = markdownArgument(args, "text", true);
    }
    if (action === "sheet_set_range") {
        const range = textArgument(args, "range", 32, "a cell like B2 or a range like A1:C10");
        if (!range)
            throw new Error("sheet_set_range needs range, its top-left cell like B2");
        const tab = textArgument(args, "tab", FIELD_MAX_CHARS, "a tab's name");
        Object.assign(frame, { range, values: cellValues(args.values), ...(tab ? { tab } : {}) });
    }
    if (action === "sheet_add_tab") {
        const tab = textArgument(args, "tab", 31, "the new tab's name");
        if (!tab)
            throw new Error("sheet_add_tab needs tab, the new tab's name");
        frame.tab = tab;
    }
    return frame;
}
export function docRefusal(reason, frame) {
    const detail = typeof frame.detail === "string" ? ` ${frame.detail}` : "";
    switch (reason) {
        case "unavailable":
            return "Documents and Sheets can't be reached for this message: no person asked it (or the person who sent it is "
                + "no longer in the organization), or you are not in this conversation any more.";
        case "not_found":
            return `No Document or Sheet has that path or file_id there, or that project is not one the person who asked is in.${detail}`
                + " Call drive_list to see what is there.";
        case "not_allowed":
            if (frame.scope === "mine") {
                return "Their My files can be reached only in their own DM with you. Here, work in a project they are in (place "
                    + "\"project\").";
            }
            return "The person who asked can't do that to this file: only whoever made it, or an owner, admin or manager in "
                + "the project, renames, moves or deletes it, and only an owner or admin restores from a project's Deleted list.";
        case "editing":
            return `${typeof frame.editor_name === "string" ? frame.editor_name : "Someone"} is editing this file now, so nothing `
                + "was changed. Try again after they finish (in a few minutes).";
        case "not_document":
            return "That file is not a Document or a Sheet, or not the kind this action changes (doc_append and "
                + "doc_replace_section change a Document; sheet_set_range and sheet_add_tab a Sheet).";
        case "changed":
            return `The file changed since you read it — read it again.${typeof frame.version === "number" ? ` It is version ${frame.version} now.` : ""}`;
        case "no_match":
            return "No heading has that text. Read the Document again and name a heading exactly as it is.";
        case "many_matches":
            return `${typeof frame.matches === "number" ? frame.matches : "Several"} headings have that text; rename one or `
                + "change the section another way.";
        case "name_taken":
            return `That name is already taken there.${detail}`;
        case "invalid_request":
            return detail ? `That request could not be used:${detail}` : "That request could not be used. If this Octopus Prime "
                + "server is older, it may not offer Documents and Sheets yet.";
        default:
            return null;
    }
}
const UNREADABLE = "Backend sent a Document or Sheet answer that could not be read";
function where(frame) {
    return frame.place === "mine" ? "their My files" : `the project ${quoted(frame.project_name)}'s Project Log`;
}
function label(frame) {
    return frame.kind === "sheet" ? "Sheet" : "Document";
}
export function docToolResult(type, frame) {
    const action = type.slice("folder.".length);
    const { file_id: fileId, name, version, path } = frame;
    if (typeof fileId !== "string" || typeof name !== "string")
        throw new Error(UNREADABLE);
    const details = { ok: true, action, file_id: fileId, name, kind: frame.kind, place: frame.place,
        ...(typeof version === "number" ? { version } : {}) };
    const say = (text, extra = {}) => ({ content: [{ type: "text", text }],
        details: { ...details, ...extra } });
    if (action === "doc_read") {
        if (typeof version !== "number")
            throw new Error(UNREADABLE);
        const editing = typeof frame.editing === "string" ? ` ${frame.editing} is editing it now, so changes wait.` : "";
        if (frame.format === "markdown") {
            const { text, offset, chars, next_offset: next } = frame;
            if (typeof text !== "string" || typeof offset !== "number" || typeof chars !== "number")
                throw new Error(UNREADABLE);
            const more = typeof next === "number" ? `\nThere is more: call again with offset=${next}.` : "";
            return say(`${quoted(name)} (a Document in ${where(frame)}, version ${version}, as Markdown).${editing} To change `
                + `it, pass version ${version} to doc_append or doc_replace_section.${more}\n\n${text}`, { offset, chars, next_offset: typeof next === "number" ? next : null });
        }
        if (frame.format !== "cells" || !Array.isArray(frame.values))
            throw new Error(UNREADABLE);
        const shown = { tabs: frame.tabs, tab: frame.tab, range: frame.range, values: frame.values,
            ...(frame.formulas ? { formulas: frame.formulas } : {}), ...(frame.cut ? { cut: true } : {}) };
        const cut = frame.cut ? " Only part of the range is shown: read a smaller range for the rest." : "";
        return say(`${quoted(name)} (a Sheet in ${where(frame)}, version ${version}): tab ${quoted(frame.tab)}, `
            + `${frame.range ? `cells ${frame.range}` : "no cells filled"}.${cut}${editing} A formula an agent wrote has no `
            + `value until the sheet is next opened on the web. To change it, pass version ${version} to sheet_set_range or `
            + `sheet_add_tab.\n\n${JSON.stringify(shown)}`, { tab: frame.tab, range: frame.range ?? null });
    }
    if (action === "doc_create") {
        return say(`Created the ${label(frame)} ${quoted(name)} in ${where(frame)}${typeof path === "string" ? ` (${path})` : ""}, `
            + "version 1.");
    }
    if (action === "doc_rename" || action === "doc_move") {
        if (typeof path !== "string" || typeof frame.from !== "string")
            throw new Error(UNREADABLE);
        return say(`${action === "doc_rename" ? "Renamed" : "Moved"} ${frame.from} to ${path} in ${where(frame)}.`, { path });
    }
    if (action === "doc_delete") {
        if (typeof frame.purge_at !== "string")
            throw new Error(UNREADABLE);
        return say(`Moved ${quoted(name)} to the Deleted list of ${where(frame)}, with its versions. It can be restored (doc_restore `
            + `with file_id ${fileId}) until ${frame.purge_at}; then it is erased.`, { purge_at: frame.purge_at });
    }
    if (action === "doc_restore") {
        return say(`Restored ${quoted(name)} to ${where(frame)}${typeof path === "string" ? ` (${path})` : ""}, version `
            + `${typeof version === "number" ? version : "kept"}.`);
    }
    if (typeof version !== "number")
        throw new Error(UNREADABLE);
    const said = action === "sheet_set_range" ? ` (cells ${frame.range} of tab ${quoted(frame.tab)})`
        : action === "sheet_add_tab" ? ` (new tab ${quoted(frame.tab)})`
            : action === "doc_replace_section" ? ` (the section under ${quoted(frame.heading)})` : " (a section at the end)";
    return say(`Saved ${quoted(name)} as version ${version}${said}, by you. The version before stays in its history.`);
}
export function mineLine(frame) {
    if (!isRecord(frame.mine) || typeof frame.mine.file_count !== "number")
        return "";
    return ` Their My files hold ${frame.mine.file_count.toLocaleString("en-US")} file${frame.mine.file_count === 1 ? "" : "s"}: `
        + "list them with drive_list and mine=true.";
}
