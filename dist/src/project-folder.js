import { CORTEX_ACTIONS, CORTEX_PARAMETERS, CORTEX_TOOL_DESCRIPTION, HABITS_TOOL_DESCRIPTION, cortexRefusal, cortexRequest, cortexToolResult, isCortexAction, isCortexFrame, } from "./agent-cortex.js";
import { isNestAction, isNestFrame, NEST_ACTIONS, NEST_PARAMETERS, NEST_TOOL_DESCRIPTION, nestRefusal, nestRequest, nestToolResult, } from "./agent-nest.js";
import { DECISIONS_ACTION, DECISIONS_PARAMETERS, DECISIONS_TOOL_DESCRIPTION, decisionsRefusal, decisionsRequest, decisionsToolResult, isDecisionsFrame, } from "./decisions.js";
import { DOC_ACTIONS, DOC_PARAMETERS, DOC_TOOL_DESCRIPTION, docRefusal, docRequest, docToolResult, isDocFrame, mineLine, } from "./drive-docs.js";
import { LIBRARIAN_ACTION, LIBRARIAN_PARAMETERS, LIBRARIAN_TOOL_DESCRIPTION, isLibrarianFrame, librarianRefusal, librarianRequest, librarianToolResult, } from "./librarian.js";
export const FOLDER_TOOL = "octopus_folder";
export const LIST_FRAME = "folder.list";
export const READ_FRAME = "folder.read";
export const CREATE_FRAME = "folder.create";
export const EDIT_FRAME = "folder.edit";
export const DELETE_FRAME = "folder.delete";
export const MOVE_FRAME = "folder.move";
export const MAKE_FOLDER_FRAME = "folder.make_folder";
export const DRIVE_LIST_FRAME = "folder.drive_list";
export const DRIVE_SEARCH_FRAME = "folder.drive_search";
export const DRIVE_READ_FRAME = "folder.drive_read";
export const DRIVE_GUIDE_FRAME = "folder.drive_guide";
export const RESULT_FRAME = "folder.result";
export const REJECTED_FRAME = "folder.rejected";
export const TEXT_MAX_BYTES = 1024 * 1024;
export const PAGE_MAX_CHARS = 60_000;
export const LIST_PAGE_MAX = 500;
const PATH_MAX_CHARS = 1_024;
const FIELD_MAX_CHARS = 128;
export const BODY_MAX_BYTES = 4 * 1024 * 1024 + 16 * 1024;
export const EDIT_MODES = ["replace", "find_replace", "append"];
const TEXT_EXTENSIONS = [".md", ".markdown", ".txt", ".csv", ".json"];
export const DRIVE_PAGE_MAX = 100;
export const DRIVE_QUERY_MAX_CHARS = 200;
export const GUIDE_MAX_CHARS = 2_000;
export const GUIDE_HEADINGS = [
    "What this folder is for", "What goes here", "What does not go here", "Who adds and keeps it current",
    "Org-wide or this project only", "How agents should use it",
];
export const DRIVE_FILE_TYPES = [
    "image", "pdf", "text", "document", "spreadsheet", "presentation", "audio", "video", "archive", "other",
];
export const PROJECT_LOG_ACTIONS = ["list", "read", "create", "edit", "delete", "move", "make_folder"];
export const ACTIONS = [
    ...PROJECT_LOG_ACTIONS, "drive_list", "drive_search", "drive_read", ...CORTEX_ACTIONS, ...NEST_ACTIONS, LIBRARIAN_ACTION,
    DECISIONS_ACTION, "drive_guide", ...DOC_ACTIONS,
];
export const PROJECT_MAX_CHARS = 200;
export const HELPER_SENTENCE = "A helper started from a conversation works in that conversation's project, so it needs no "
    + "project. Outside any conversation (WebChat, cron), set project.";
export const FOLDER_TOOL_DESCRIPTION = [
    "Use whenever you write a document, notes or a plan: save it as a file in this project's Project Log (its shared",
    "folder), not only in chat; read and edit the files there in place.",
    "action \"list\": its folders and files by path, each file with its size, type, who changed it last and when, and",
    "its version (folder: list only inside one folder). action \"read\": a file by its path or file_id. A text file",
    "(.md, .txt, .csv, .json) comes a page at a time with its version; an .xlsx comes as its sheet names and rows as",
    "CSV text, read only; any other file as its details and a download link. action \"create\": a new text file at",
    "path, in a folder that exists, with text. action \"edit\": change a text file from the version you read: mode",
    "\"replace\" (text is the whole new text), \"find_replace\" (find is an exact piece of the file, replace what goes",
    "there; it must match once, or set replace_all), or \"append\" (text is added at the end). An edit of a file changed",
    "since you read it is refused: read it again and redo the edit. CONTEXT.md and MILESTONES.md (the project log) are",
    "edited the same way: remove outdated entries, fix wrong ones, mark milestones done or blocked in place (add new",
    "entries with octopus_log_book). action \"delete\": a file by its path or file_id, from the version you read; it",
    "moves to the project's Deleted list, where an owner or admin can restore it for 30 days. action \"move\": rename a",
    "file or put it in another folder that exists (to: its new path, same extension). action \"make_folder\": a new",
    "folder at path. CONTEXT.md and MILESTONES.md are never deleted, renamed or moved. Every change is a new version",
    "people can restore. Text goes up to 1 MB (256 KB for CONTEXT.md and MILESTONES.md).",
    "action \"drive_list\": the Drive of the person who asked you: their projects and conversations with files, or one",
    "project's files (project_id) or one conversation's (conversation_id). action \"drive_search\": find files in that",
    "Drive by name, title, description and text (query) and the filters its parameters name. Each result has its title,",
    "description, path, status and an excerpt, this project's files first. Use 2–3 words; open the top 1–3 results.",
    "action \"drive_read\": read one file found there, a page",
    "at a time.",
    LIBRARIAN_TOOL_DESCRIPTION,
    "These only show what that person may open, never their private files or private conversations other than this one",
    "(in their own DM with you, also their My files: drive_list with mine=true).",
    "A folder's README.md is its guide: read it before saving into or answering from that folder, write a missing one",
    "with create, and never rewrite one a person wrote or changed. action \"drive_guide\": how to use this Drive.",
    DECISIONS_TOOL_DESCRIPTION,
    NEST_TOOL_DESCRIPTION,
    CORTEX_TOOL_DESCRIPTION,
    HABITS_TOOL_DESCRIPTION,
    DOC_TOOL_DESCRIPTION,
    HELPER_SENTENCE,
].join(" ");
export const FOLDER_PARAMETERS = {
    type: "object",
    properties: {
        action: {
            type: "string",
            enum: [...ACTIONS],
            description: "list to make_folder: the Project Log. "
                + "drive_list, drive_search, drive_read: the Drive of the person who asked. drive_guide: how to use it. "
                + "cortex_*: your Cortex. "
                + "nest_*: your nest. "
                + "doc_* and sheet_*: the Drive's Documents and Sheets (place, project_id). file_create: a file.",
        },
        project: {
            type: "string",
            description: "Outside any conversation: the project's name or project_id.",
        },
        ...DOC_PARAMETERS,
        name: { ...DOC_PARAMETERS.name, description: `${DOC_PARAMETERS.name.description} For cortex_save_skill: the skill's name.` },
        path: {
            type: "string",
            description: "For read, create, edit, delete and move: the file's path in the Project Log, its folders' names and "
                + "its own joined by \"/\" (e.g. \"Meeting notes/2026-10-16.md\"), as the list shows it. For make_folder: the "
                + "new folder's path.",
        },
        file_id: {
            type: "string",
            description: "For read, edit, delete and move, instead of path: the file's file_id from the list. For "
                + "drive_read: the file_id of a file drive_search found.",
        },
        to: {
            type: "string",
            description: "For move: the file's new path, its folders' names and its new name joined by \"/\" (the folders must "
                + "exist; the extension stays the same). For drive_search: only files changed on or before this day, as "
                + "YYYY-MM-DD.",
        },
        from: {
            type: "string",
            description: "For drive_search: only files changed on or after this day, as YYYY-MM-DD.",
        },
        query: {
            type: "string",
            description: "For drive_search: words to find in the file's name, title, description or text (not "
                + `case-sensitive), up to ${DRIVE_QUERY_MAX_CHARS} characters. Can be left out when a filter is set. For `
                + "ask_librarian: your question.",
        },
        ...LIBRARIAN_PARAMETERS,
        ...DECISIONS_PARAMETERS,
        archived: {
            type: "boolean",
            description: "For drive_search and nest_search: true to include archived files, which are left out otherwise.",
        },
        file_type: {
            type: "string",
            enum: [...DRIVE_FILE_TYPES],
            description: "For drive_search: only files of this type (text is plain text and .md, .json; spreadsheet "
                + "includes .csv).",
        },
        project_id: {
            type: "string",
            description: "For drive_list, drive_search and ask_librarian: only this project's files (its project_id from "
                + "drive_list). For drive_read: the project of a file found there.",
        },
        conversation_id: {
            type: "string",
            description: "For drive_list and drive_search: only this conversation's files (its channel_id from drive_list). "
                + "For drive_read: the conversation of a file shared there.",
        },
        person: {
            type: "string",
            description: "For drive_search: only files this person added, by their user ID. For cortex_save_person_note: who "
                + "the note is about, by name or user ID: someone in this conversation. For cortex_suggest_habit: who it is "
                + "for, by name.",
        },
        min_size: {
            type: "integer",
            minimum: 0,
            description: "For drive_search: only files of at least this many bytes.",
        },
        max_size: {
            type: "integer",
            minimum: 0,
            description: "For drive_search: only files of at most this many bytes.",
        },
        folder: {
            type: "string",
            description: "For list: only what is inside this folder (its path). The whole folder when left out.",
        },
        offset: {
            type: "integer",
            minimum: 0,
            description: "For list, drive_list and drive_search: how many entries to pass over. For read and drive_read: "
                + "the character to start the page at. 0 when left out; for the next page, the offset the answer names.",
        },
        limit: {
            type: "integer",
            minimum: 1,
            description: `For list: entries per page, up to ${LIST_PAGE_MAX}. For read and drive_read: characters per page, `
                + `up to ${PAGE_MAX_CHARS.toLocaleString("en-US")}. For drive_list and drive_search: files per page, up to `
                + `${DRIVE_PAGE_MAX} (50 when left out).`,
        },
        text: {
            type: "string",
            description: "For create: the new file's text. For edit with mode replace: the whole new text; with append: "
                + "the text to add at the end. For cortex_save_lesson, cortex_save_person_note and cortex_teach: the line to "
                + "keep. For cortex_suggest_habit: the habit, in one short line.",
        },
        version: {
            type: "integer",
            minimum: 1,
            description: "For edit and delete: the version of the file you read (the read and the list name it).",
        },
        mode: {
            type: "string",
            enum: [...EDIT_MODES],
        },
        find: {
            type: "string",
            description: "For edit with find_replace: the exact text to find, spaces, case and line breaks included.",
        },
        replace: {
            type: "string",
            description: "For edit with find_replace: the text that takes its place (empty to remove it).",
        },
        replace_all: {
            type: "boolean",
            description: "For edit with find_replace: replace every place the text is found, not only a single one.",
        },
        ...CORTEX_PARAMETERS,
        asked: {
            ...CORTEX_PARAMETERS.asked,
            description: "For cortex_suggest_habit and suggest_decision: true if the person asked you to keep or add it.",
        },
        ...NEST_PARAMETERS,
    },
    required: ["action"],
    additionalProperties: false,
};
const bytesOf = (text) => Buffer.byteLength(text, "utf8");
const megabytes = (bytes) => `${(Math.ceil((bytes * 10) / (1024 * 1024)) / 10).toLocaleString("en-US")} MB`;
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
function countArgument(args, name, largest) {
    const value = args[name];
    if (value === undefined || value === null)
        return undefined;
    const least = name === "limit" ? 1 : 0;
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < least || (largest !== undefined && value > largest)) {
        throw new Error(`${name} must be a whole number from ${least}${largest === undefined ? " up" : ` to ${largest}`}`);
    }
    return value;
}
function sizedText(args, name, required) {
    const value = args[name];
    if (value === undefined || value === null) {
        if (required)
            throw new Error(`${name} is needed`);
        return undefined;
    }
    if (typeof value !== "string")
        throw new Error(`${name} must be text`);
    const size = bytesOf(value);
    if (size > TEXT_MAX_BYTES) {
        throw new Error(`${name} is ${megabytes(size)}; the folder tool writes text up to 1 MB`);
    }
    return value;
}
function fileTarget(args) {
    const path = textArgument(args, "path", PATH_MAX_CHARS, "a file's path");
    const fileId = textArgument(args, "file_id", FIELD_MAX_CHARS, "a file_id from the list");
    if (!path === !fileId)
        throw new Error("name the file by path or by file_id, not both");
    return path ? { path } : { file_id: fileId };
}
const DRIVE_SEARCH_FILTERS = ["file_type", "project_id", "conversation_id", "person", "from", "to", "min_size", "max_size"];
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
function dayArgument(args, name) {
    const value = args[name];
    if (value === undefined || value === null)
        return undefined;
    const day = typeof value === "string" ? value.trim() : "";
    const parts = DAY.exec(day);
    const onCalendar = parts !== null
        && new Date(Date.UTC(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]))).toISOString().slice(0, 10) === day;
    if (!onCalendar)
        throw new Error(`${name} must be a day as YYYY-MM-DD, for example 2026-10-23`);
    return day;
}
function driveRequest(session, args, offset) {
    const searching = args.action === "drive_search";
    if (!session.eventId) {
        throw new Error("The Drive can't be searched for this message: Octopus Prime did not say who asked");
    }
    const place = { channel_id: session.channelId, agent_id: session.agentId, event_id: session.eventId };
    const reading = args.action === "drive_read";
    const limit = countArgument(args, "limit", reading ? PAGE_MAX_CHARS : DRIVE_PAGE_MAX);
    const paging = { ...(offset === undefined ? {} : { offset }), ...(limit === undefined ? {} : { limit }) };
    const projectId = textArgument(args, "project_id", FIELD_MAX_CHARS, "a project_id from drive_list");
    const conversationId = textArgument(args, "conversation_id", FIELD_MAX_CHARS, "a conversation's channel_id from drive_list");
    const ids = { ...(projectId ? { project_id: projectId } : {}), ...(conversationId ? { conversation_id: conversationId } : {}) };
    if (args.mine !== undefined && args.mine !== null && typeof args.mine !== "boolean")
        throw new Error("mine must be true or false");
    if (reading) {
        const filter = ["query", "archived", ...DRIVE_SEARCH_FILTERS].find((name) => name !== "project_id"
            && name !== "conversation_id" && args[name] !== undefined && args[name] !== null);
        if (filter)
            throw new Error(`${filter} is for drive_search; drive_read takes file_id with project_id or conversation_id`);
        const fileId = textArgument(args, "file_id", FIELD_MAX_CHARS, "the file_id of a file drive_search found");
        if (!fileId)
            throw new Error("drive_read needs the file_id of a file drive_search found");
        if (!projectId === !conversationId) {
            throw new Error("drive_read names the file's project (project_id) or its conversation (conversation_id), "
                + "as drive_search gave them, not both");
        }
        return { type: DRIVE_READ_FRAME, ...place, place: projectId ? "project" : "chat", ...ids, file_id: fileId, ...paging };
    }
    if (args.archived !== undefined && args.archived !== null && !searching) {
        throw new Error("archived is for drive_search");
    }
    if (!searching) {
        if (projectId && conversationId) {
            throw new Error("drive_list lists one project (project_id) or one conversation (conversation_id), not both");
        }
        if (args.mine === true && (projectId || conversationId)) {
            throw new Error("drive_list lists My files (mine=true), one project or one conversation, not more");
        }
        const filter = ["query", ...DRIVE_SEARCH_FILTERS].find((name) => name !== "project_id" && name !== "conversation_id"
            && args[name] !== undefined && args[name] !== null);
        if (filter)
            throw new Error(`${filter} is for drive_search; drive_list takes project_id or conversation_id, offset and limit`);
        return { type: DRIVE_LIST_FRAME, ...place, ...ids, ...(args.mine === true ? { mine: true } : {}), ...paging };
    }
    if (args.mine === true)
        throw new Error("mine is for drive_list; drive_search finds My files too in their own DM with you");
    const search = { type: DRIVE_SEARCH_FRAME, ...place };
    if (args.query !== undefined && args.query !== null) {
        if (typeof args.query !== "string")
            throw new Error("query must be the words to find in a file's name");
        const query = args.query.replace(/\s+/gu, " ").trim();
        if ([...query].length > DRIVE_QUERY_MAX_CHARS) {
            throw new Error(`query can be up to ${DRIVE_QUERY_MAX_CHARS} characters; search for fewer words`);
        }
        if (query)
            search.query = query;
    }
    if (args.file_type !== undefined && args.file_type !== null) {
        if (!DRIVE_FILE_TYPES.includes(args.file_type)) {
            throw new Error(`file_type must be one of ${DRIVE_FILE_TYPES.join(", ")}`);
        }
        search.file_type = args.file_type;
    }
    Object.assign(search, ids);
    const person = textArgument(args, "person", FIELD_MAX_CHARS, "a person's user ID");
    if (person)
        search.person = person;
    const from = dayArgument(args, "from");
    const to = dayArgument(args, "to");
    if (from && to && from > to)
        throw new Error("from must be on or before to");
    if (from)
        search.from = from;
    if (to)
        search.to = to;
    const least = countArgument(args, "min_size");
    const most = countArgument(args, "max_size");
    if (least !== undefined && most !== undefined && least > most)
        throw new Error("min_size must be at most max_size");
    if (least !== undefined)
        search.min_size = least;
    if (most !== undefined)
        search.max_size = most;
    if (args.archived !== undefined && args.archived !== null) {
        if (typeof args.archived !== "boolean")
            throw new Error("archived must be true or false");
        if (args.archived)
            search.archived = true;
    }
    if (search.query === undefined && !DRIVE_SEARCH_FILTERS.some((name) => search[name] !== undefined)) {
        throw new Error("drive_search needs something to search for: query (words in the file's name) or a filter "
            + `(${DRIVE_SEARCH_FILTERS.join(", ")})`);
    }
    return { ...search, ...paging };
}
export const OUTSIDE_CONVERSATION = "Outside an Octopus Prime conversation only the Project Log actions (list, read, "
    + "create, edit, delete, move, make_folder) work, with project set to the project's name or project_id.";
export function folderRequest(session, params) {
    const args = (params && typeof params === "object" ? params : {});
    const project = args.project;
    if (!session.channelId) {
        if (!PROJECT_LOG_ACTIONS.includes(args.action))
            throw new Error(OUTSIDE_CONVERSATION);
        const named = textArgument(args, "project", PROJECT_MAX_CHARS, "the project's name or project_id");
        if (!named)
            throw new Error(`${args.action} needs project here: the project's name or project_id. ${OUTSIDE_CONVERSATION}`);
        const { channel_id: _none, ...request } = folderRequest({ ...session, channelId: "-", projectId: "-" }, { ...args, project: undefined });
        return { ...request, project: named };
    }
    if (project !== undefined && project !== null) {
        throw new Error("project is only for sessions outside an Octopus Prime conversation; here the project is this "
            + "conversation's. Leave project out.");
    }
    if (DOC_ACTIONS.includes(args.action))
        return docRequest(session, args);
    if (isCortexAction(args.action))
        return cortexRequest(session, args);
    if (isNestAction(args.action))
        return nestRequest(session, args);
    if (args.action === LIBRARIAN_ACTION)
        return librarianRequest(session, args);
    if (args.action === DECISIONS_ACTION)
        return decisionsRequest(session, args);
    if (!session.projectId && PROJECT_LOG_ACTIONS.includes(args.action)) {
        throw new Error("This conversation is not in a project, so it has no Project Log: list, read, create, edit, delete, "
            + "move and make_folder work in a project's channels. Here, use drive_list, drive_search, drive_read and the Document and Sheet "
            + "actions (doc_read, doc_create, ...).");
    }
    const place = { channel_id: session.channelId, agent_id: session.agentId };
    const offset = countArgument(args, "offset");
    const paging = (largest) => {
        const limit = countArgument(args, "limit", largest);
        return { ...(offset === undefined ? {} : { offset }), ...(limit === undefined ? {} : { limit }) };
    };
    if (args.action === "list") {
        const folder = textArgument(args, "folder", PATH_MAX_CHARS, "a folder's path");
        return { type: LIST_FRAME, ...place, ...(folder ? { folder } : {}), ...paging(LIST_PAGE_MAX) };
    }
    if (args.action === "read")
        return { type: READ_FRAME, ...place, ...fileTarget(args), ...paging(PAGE_MAX_CHARS) };
    if (args.action === "drive_list" || args.action === "drive_search" || args.action === "drive_read") {
        return driveRequest(session, args, offset);
    }
    if (args.action === "drive_guide") {
        const extra = Object.keys(args).find((name) => name !== "action" && args[name] !== undefined && args[name] !== null);
        if (extra)
            throw new Error(`drive_guide takes no ${extra}`);
        return { type: DRIVE_GUIDE_FRAME, ...place };
    }
    if (offset !== undefined || args.limit !== undefined) {
        throw new Error("offset and limit are for list, read, drive_list, drive_search and drive_read");
    }
    if (args.action === "create") {
        const path = textArgument(args, "path", PATH_MAX_CHARS, "the new file's path");
        if (!path)
            throw new Error("create needs the new file's path");
        if (args.file_id !== undefined)
            throw new Error("create takes a path, not a file_id");
        const name = path.split("/").pop() ?? "";
        if (!TEXT_EXTENSIONS.some((extension) => name.toLowerCase().endsWith(extension))) {
            throw new Error(`a new file must be a text file: its name ends in ${TEXT_EXTENSIONS.join(", ")}`);
        }
        return { type: CREATE_FRAME, ...place, path, text: sizedText(args, "text", true) };
    }
    if (args.action === "make_folder") {
        if (args.file_id !== undefined)
            throw new Error("make_folder takes a path, not a file_id");
        const path = textArgument(args, "path", PATH_MAX_CHARS, "the new folder's path");
        if (!path)
            throw new Error("make_folder needs the new folder's path");
        return { type: MAKE_FOLDER_FRAME, ...place, path };
    }
    if (args.action === "move") {
        const target = fileTarget(args);
        const to = textArgument(args, "to", PATH_MAX_CHARS, "the file's new path");
        if (!to)
            throw new Error("move needs to, the file's new path");
        return { type: MOVE_FRAME, ...place, ...target, to };
    }
    const editing = args.action === "edit";
    if (!editing && args.action !== "delete") {
        throw new Error("action must be list, read, create, edit, delete, move, make_folder, drive_list, drive_search, "
            + "drive_read or drive_guide");
    }
    const target = fileTarget(args);
    const version = args.version;
    if (typeof version !== "number" || !Number.isSafeInteger(version) || version < 1) {
        throw new Error(`${editing ? "edit" : "delete"} needs the version of the file you read`);
    }
    if (!editing)
        return { type: DELETE_FRAME, ...place, ...target, version };
    const mode = args.mode;
    if (!EDIT_MODES.includes(mode))
        throw new Error("mode must be replace, find_replace or append");
    const edit = { type: EDIT_FRAME, ...place, ...target, version, mode };
    if (mode === "find_replace") {
        const find = sizedText(args, "find", true);
        if (!find)
            throw new Error("find must be the exact text to find");
        edit.find = find;
        edit.replace = sizedText(args, "replace", true);
        if (args.replace_all !== undefined) {
            if (typeof args.replace_all !== "boolean")
                throw new Error("replace_all must be true or false");
            edit.replace_all = args.replace_all;
        }
    }
    else {
        const text = sizedText(args, "text", true);
        if (mode === "append" && !text)
            throw new Error("append needs the text to add");
        edit.text = text;
    }
    return edit;
}
export function folderBody(request) {
    const body = JSON.stringify(request);
    if (bytesOf(body) > BODY_MAX_BYTES) {
        throw new Error("This change is too large to send at once; make it in smaller edits");
    }
    return body;
}
const isRecord = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isDriveFrame = (type) => type === DRIVE_LIST_FRAME || type === DRIVE_SEARCH_FRAME
    || type === DRIVE_READ_FRAME || type === DRIVE_GUIDE_FRAME;
export const NAMED_PROJECT_UNKNOWN = "This Octopus Prime server can't reach a project's Project Log from outside a "
    + "conversation yet: work on it from one of the project's channels.";
export function refusedProject(reason, frame = {}) {
    if (reason === "no_project") {
        return "No project of this organization has that name or project_id. Name one of your projects exactly as it "
            + "is called, or by its project_id.";
    }
    if (reason === "not_member") {
        return "You are not in that project: an agent works only in projects whose channels it was added to. Ask a person "
            + "in the project to add you to one of its channels.";
    }
    if (reason !== "ambiguous_project")
        return undefined;
    const projects = Array.isArray(frame.projects) ? frame.projects.filter(isRecord)
        .filter((entry) => typeof entry.project_id === "string")
        .map((entry) => `${quoted(entry.name)} (project_id ${entry.project_id})`) : [];
    return `Several of your projects have that name${projects.length ? `: ${projects.join(", ")}` : ""}. Name one by its `
        + "project_id.";
}
export function refusalMessage(reason, frame = {}, requestType) {
    const size = typeof frame.size === "number" ? `${megabytes(frame.size)}; ` : "";
    if (isCortexFrame(requestType))
        return cortexRefusal(reason, frame, requestType);
    if (isNestFrame(requestType))
        return nestRefusal(reason, frame);
    if (isLibrarianFrame(requestType)) {
        const words = librarianRefusal(reason);
        if (words)
            return words;
    }
    if (isDecisionsFrame(requestType)) {
        const words = decisionsRefusal(reason, frame);
        if (words)
            return words;
    }
    if (isDocFrame(requestType)) {
        const words = docRefusal(reason, frame, requestType);
        if (words)
            return words;
    }
    if (isDriveFrame(requestType) && reason === "not_allowed") {
        return "Their My files can be listed only in their own DM with you.";
    }
    if (requestType === DRIVE_GUIDE_FRAME && reason === "unavailable") {
        return "The Drive guide can't be read here: you must be in this conversation of an active organization.";
    }
    if (isDriveFrame(requestType)) {
        if (reason === "unavailable") {
            return "The Drive can't be searched for this message: no person asked it (or the person who sent it is no longer "
                + "in the organization), or they can't use the Drive.";
        }
        if (reason === "not_found") {
            return requestType === DRIVE_READ_FRAME
                ? "That file is not in the Drive of the person who asked (or no longer). Search again with drive_search."
                : "That project or conversation is not in the Drive of the person who asked. Call drive_list to see what is there.";
        }
        if (requestType === DRIVE_READ_FRAME && reason === "not_text") {
            const title = typeof frame.title === "string" && frame.title ? ` Its title: ${frame.title}.` : "";
            const description = typeof frame.description === "string" && frame.description
                ? ` Its description: ${frame.description}` : "";
            return "That file is not text drive_read reads (it reads text, .md, .csv, .json, .xlsx, .docx and .pptx files)."
                + `${title}${description}`;
        }
        if (requestType === DRIVE_READ_FRAME && reason === "unreadable") {
            return "That file could not be read: it is not what its name says.";
        }
        if (requestType === DRIVE_READ_FRAME && reason === "too_large") {
            return `That is ${size || "more than "}drive_read reads of a workbook, document or presentation (10 MB).`;
        }
    }
    const named = refusedProject(reason, frame);
    if (named)
        return named;
    switch (reason) {
        case "unavailable":
            return "This conversation has no Project Log you can use: you must be in one of the project's channels.";
        case "not_found":
            return "No file has that path or file_id in this project's Project Log. List it to see what is there.";
        case "folder_not_found":
            return "That folder is not in this project's Project Log. List it to see its folders, or make one with action make_folder.";
        case "ambiguous":
            return "Several files match that path. Name one by its file_id from the list.";
        case "is_folder":
            return "That is a folder, not a file. List what is in it with action list and folder set to its path.";
        case "log_book":
            return "CONTEXT.md and MILESTONES.md are the project log: they can't be deleted, renamed or moved, and no other "
                + "file takes their names. To change what they say, edit them (read them first for their version).";
        case "log_archive":
            return "Archived log parts can't be changed by agents. Add a new entry instead.";
        case "not_text":
            return "Only UTF-8 text files (.md, .txt, .csv, .json) can be created or edited with the folder tool.";
        case "too_large":
            return `That is ${size || "more than "}the folder tool reads and writes text up to 1 MB.`;
        case "changed":
            return `File changed since you read it — read it again.${typeof frame.version === "number" ? ` It is version ${frame.version} now.` : ""}`;
        case "name_taken":
            return "A file with that name is already in that folder. Read it and edit it instead.";
        case "invalid_name":
            return `That file name can't be used.${typeof frame.detail === "string" ? ` ${frame.detail}` : ""}`;
        case "no_match":
            return "The text to find is not in the file. It must match exactly, spaces, case and line breaks included: "
                + "read the file again and copy it.";
        case "many_matches":
            return `The text to find is in the file ${typeof frame.matches === "number" ? `${frame.matches} times` : "more than once"}. `
                + "Add some of the text around it so it matches once, or set replace_all to change every one.";
        case "folder_full":
            return "The workspace's storage is full. Ask someone in the project to make room.";
        case "subscription_inactive":
            return "The workspace's subscription is inactive, so nothing can be saved in its folders now.";
        case "unreadable":
            return "That workbook could not be read.";
        case "busy":
            return "The Project Log could not be read or saved just now. Try again in a moment.";
        case "guide_kept":
            return "A person wrote or changed this folder's guide, so it stays as they wrote it: don't edit, move or delete "
                + "it. Suggest your change to them in the conversation instead.";
        case "guide_format": {
            const missing = Array.isArray(frame.missing) && frame.missing.length
                ? ` It is missing these headings: ${frame.missing.join(", ")}.` : "";
            const chars = typeof frame.chars === "number"
                ? ` It is ${frame.chars.toLocaleString("en-US")} characters; make it shorter.` : "";
            return `A folder's guide (its README.md) needs every one of these headings: ${GUIDE_HEADINGS.join(", ")}, and at `
                + `most ${GUIDE_MAX_CHARS.toLocaleString("en-US")} characters.${missing}${chars}`;
        }
        case "invalid_request":
            return "The Project Log did not understand the request. If it was a delete, move, make_folder, drive_list, "
                + "drive_search, drive_read or drive_guide, this Octopus Prime server may not offer it yet.";
        default:
            return "The Project Log refused the request.";
    }
}
const UNREADABLE = "Backend sent a folder answer that could not be read";
const counted = (count, noun) => `${count.toLocaleString("en-US")} ${noun}${count === 1 ? "" : "s"}`;
const quoted = (value) => JSON.stringify(typeof value === "string" ? value : "");
function changedBy(frame) {
    const by = isRecord(frame.updated_by) && typeof frame.updated_by.name === "string" ? frame.updated_by.name : "";
    const kind = isRecord(frame.updated_by) && frame.updated_by.kind === "agent" ? " (agent)" : "";
    const at = typeof frame.updated_at === "string" ? ` at ${frame.updated_at}` : "";
    return by ? `, last changed by ${by}${kind}${at}` : "";
}
function guideLine(guide) {
    if (!isRecord(guide))
        return "";
    if (guide.needs_guide === true && typeof guide.write === "string") {
        return `\nThis folder has no guide yet: write ${guide.write} with action create, under these headings: `
            + `${GUIDE_HEADINGS.join(", ")}; at most ${GUIDE_MAX_CHARS.toLocaleString("en-US")} characters, saying what the `
            + "folder is for and how to use it.";
    }
    if (typeof guide.path === "string") {
        const kept = guide.person_edited === true ? " A person wrote it: suggest changes, don't rewrite it." : "";
        return `\nThis folder's guide is ${guide.path}: read it before saving here or answering from here.${kept}`;
    }
    return "";
}
function listResult(frame) {
    const { entries, total, offset, next_offset: next } = frame;
    if (!Array.isArray(entries) || typeof total !== "number" || typeof offset !== "number")
        throw new Error(UNREADABLE);
    const place = `${typeof frame.folder === "string" && frame.folder ? `folder ${quoted(frame.folder)} of the ` : ""}Project Log of project ${quoted(frame.project_name)}`;
    const shown = entries.length === 0 ? `Nothing in the ${place}${offset ? ` from ${offset}` : ""}.`
        : `${offset === 0 && typeof next !== "number" ? `${total.toLocaleString("en-US")} ${total === 1 ? "entry" : "entries"}`
            : `Entries ${offset + 1} to ${offset + entries.length} of ${total}`} in the ${place}.`;
    const unguided = entries.filter((entry) => isRecord(entry) && entry.needs_guide === true).length;
    const lines = [
        `${shown} Read a file with action read and its path; an editable text file can be edited with the version shown.`,
        ...(typeof next === "number" ? [`${total - next} more: call again with offset=${next}.`] : []),
        ...(unguided ? [`${counted(unguided, "folder")} here ${unguided === 1 ? "has" : "have"} no guide (needs_guide): `
                + "when you next work in one, write its README.md first. Read a folder's guide (guide) before saving there."] : []),
    ];
    return {
        content: [{ type: "text", text: `${lines.join("\n")}${guideLine(frame.guide)}\n\n${JSON.stringify({ total, offset, entries })}` }],
        details: { ok: true, action: "list", total, offset, entries: entries.length, next_offset: typeof next === "number" ? next : null },
    };
}
function readResult(frame) {
    const { path, version, format } = frame;
    if (typeof path !== "string" || typeof version !== "number" || typeof format !== "string")
        throw new Error(UNREADABLE);
    const details = { ok: true, action: "read", path, file_id: frame.file_id, version, format };
    if (format === "link") {
        if (typeof frame.download_url !== "string")
            throw new Error(UNREADABLE);
        const size = typeof frame.size === "number" ? `, ${megabytes(frame.size)}` : "";
        return {
            content: [{
                    type: "text",
                    text: `${path} (${typeof frame.content_type === "string" ? frame.content_type : "file"}${size}, version ${version}`
                        + `${changedBy(frame)}) is not text the folder tool reads. Download link, valid until `
                        + `${typeof frame.link_expires_at === "string" ? frame.link_expires_at : "it expires"}: ${frame.download_url}`,
                }],
            details,
        };
    }
    const { text, offset, chars, next_offset: next } = frame;
    if (typeof text !== "string" || typeof offset !== "number" || typeof chars !== "number")
        throw new Error(UNREADABLE);
    const kind = format === "sheet"
        ? `a workbook, as its sheets' rows in CSV, read only${Array.isArray(frame.sheets) ? ` (sheets: ${frame.sheets.join(", ")})` : ""}`
        : `version ${version}${changedBy(frame)}`;
    const part = offset === 0 && typeof next !== "number" ? counted(chars, "character")
        : `characters ${offset.toLocaleString("en-US")} to ${(offset + [...text].length).toLocaleString("en-US")} of ${chars.toLocaleString("en-US")}`;
    const more = typeof next === "number" ? `\nThere is more: call again with offset=${next}.` : "";
    const kept = frame.folder_guide === true && frame.person_edited === true;
    const guide = frame.folder_guide !== true ? "" : kept
        ? "\nThis is its folder's guide, and a person wrote it: suggest changes to them instead of editing it."
        : "\nThis is its folder's guide.";
    const editing = format === "text" && frame.editable === true && !kept ? `\nTo edit it, pass version ${version}.` : "";
    return {
        content: [{ type: "text", text: `${path} (${kind}; ${part}):${more}${guide}${editing}\n\n${text}` }],
        details: { ...details, offset, chars, next_offset: typeof next === "number" ? next : null },
    };
}
function deleteResult(frame) {
    const { path, file_id: fileId, deleted_at: deletedAt, purge_at: purgeAt } = frame;
    if (typeof path !== "string" || typeof deletedAt !== "string" || typeof purgeAt !== "string")
        throw new Error(UNREADABLE);
    const days = typeof frame.keep_days === "number" ? ` (${counted(frame.keep_days, "day")})` : "";
    return {
        content: [{ type: "text", text: `Moved ${path} to the Project Log's Deleted list. An owner or admin can restore it `
                    + `until ${purgeAt}${days}; then it is erased.` }],
        details: { ok: true, action: "delete", path, file_id: fileId, deleted_at: deletedAt, purge_at: purgeAt },
    };
}
function moveResult(frame) {
    const { path, from, version, file_id: fileId } = frame;
    if (typeof path !== "string" || typeof from !== "string" || typeof version !== "number")
        throw new Error(UNREADABLE);
    return {
        content: [{ type: "text", text: `Moved ${from} to ${path} (still version ${version}).` }],
        details: { ok: true, action: "move", path, from, file_id: fileId, version },
    };
}
function makeFolderResult(frame) {
    const { path, folder_id: folderId } = frame;
    if (typeof path !== "string" || typeof folderId !== "string")
        throw new Error(UNREADABLE);
    return {
        content: [{ type: "text", text: `Made the folder ${path} in the Project Log.${guideLine(frame.guide)}` }],
        details: { ok: true, action: "make_folder", path, folder_id: folderId },
    };
}
const DRIVE_OF = "the Drive of the person who asked";
const READ_HINT = "A file of this project's Project Log can be read with action read and its file_id.";
const nextPage = (total, next) => (typeof next === "number" ? [`${(total - next).toLocaleString("en-US")} more: call again with offset=${next}.`] : []);
const pageOf = (count, total, offset, next) => (offset === 0 && typeof next !== "number" ? counted(total, "file") : `Files ${offset + 1} to ${offset + count} of ${total}`);
function driveListResult(request, frame) {
    const inProject = typeof request.project_id === "string";
    const inMine = request.mine === true;
    if (!inProject && !inMine && typeof request.conversation_id !== "string") {
        const { projects, chats } = frame;
        if (!Array.isArray(projects) || !Array.isArray(chats))
            throw new Error(UNREADABLE);
        const text = `In ${DRIVE_OF}: ${counted(projects.length, "project")} and ${counted(chats.length, "conversation")} `
            + "with files. List one's files with action drive_list and its project_id, or conversation_id set to the "
            + `conversation's channel_id; find files by name with action drive_search.${mineLine(frame)}`;
        const mine = frame.mine && typeof frame.mine === "object" ? { mine: frame.mine } : {};
        return {
            content: [{ type: "text", text: `${text}\n\n${JSON.stringify({ projects, chats, ...mine })}` }],
            details: { ok: true, action: "drive_list", projects: projects.length, chats: chats.length },
        };
    }
    const { entries, total, offset, next_offset: next } = frame;
    if (!Array.isArray(entries) || typeof total !== "number" || typeof offset !== "number")
        throw new Error(UNREADABLE);
    const where = inMine ? "their My files" : inProject ? `project ${quoted(frame.project_name)}`
        : `conversation ${quoted(frame.channel_name)}`;
    const hint = inProject ? ` ${READ_HINT}` : inMine ? " A Document or Sheet there is read with doc_read, place \"mine\" and its file_id." : "";
    const shown = entries.length === 0 ? `No files of ${where} in ${DRIVE_OF}${offset ? ` from ${offset}` : ""}.`
        : `${pageOf(entries.length, total, offset, next)} of ${where} in ${DRIVE_OF}.${hint}`;
    const named = inMine ? { mine: true } : inProject ? { project_id: frame.project_id } : { channel_id: frame.channel_id };
    return {
        content: [{ type: "text", text: `${[shown, ...nextPage(total, next)].join("\n")}\n\n${JSON.stringify({ ...named, total, offset, entries })}` }],
        details: { ok: true, action: "drive_list", ...named, total, offset, entries: entries.length,
            next_offset: typeof next === "number" ? next : null },
    };
}
const SEARCH_HINT = "Read the titles and descriptions, open only the top 1 to 3 files with action drive_read (file_id "
    + "with project_id, or conversation_id for a file shared in a conversation), and cite each file you use by its path, "
    + "title and date.";
function driveSearchResult(frame) {
    const { results, total, offset, next_offset: next } = frame;
    if (!Array.isArray(results) || typeof total !== "number" || typeof offset !== "number")
        throw new Error(UNREADABLE);
    const described = results.some((result) => isRecord(result) && "title" in result);
    const shown = results.length === 0 ? `No files found in ${DRIVE_OF}${offset ? ` from ${offset}` : ""}.`
        : described ? `${pageOf(results.length, total, offset, next)} found in ${DRIVE_OF}, this project's first. ${SEARCH_HINT}`
            : `${pageOf(results.length, total, offset, next)} found in ${DRIVE_OF}, newest first. ${READ_HINT}`;
    return {
        content: [{ type: "text", text: `${[shown, ...nextPage(total, next)].join("\n")}\n\n${JSON.stringify({ total, offset, results })}` }],
        details: { ok: true, action: "drive_search", total, offset, results: results.length,
            next_offset: typeof next === "number" ? next : null },
    };
}
function driveReadResult(frame) {
    const { name, text, offset, chars, next_offset: next, format } = frame;
    if (typeof name !== "string" || typeof text !== "string" || typeof offset !== "number" || typeof chars !== "number") {
        throw new Error(UNREADABLE);
    }
    const path = typeof frame.path === "string" && frame.path ? `${frame.path}/${name}` : name;
    const where = typeof frame.project_name === "string" && frame.project_name ? ` in project ${quoted(frame.project_name)}`
        : typeof frame.channel_name === "string" && frame.channel_name ? ` shared in ${quoted(frame.channel_name)}` : "";
    const status = typeof frame.status === "string" ? `${frame.status}${frame.unverified === true ? ", unverified" : ""}`
        : "";
    const cite = [typeof frame.title === "string" && frame.title ? `title ${quoted(frame.title)}` : "",
        typeof frame.modified_at === "string" ? `changed ${frame.modified_at}` : "", status].filter(Boolean).join("; ");
    const part = offset === 0 && typeof next !== "number" ? counted(chars, "character")
        : `characters ${offset.toLocaleString("en-US")} to ${(offset + [...text].length).toLocaleString("en-US")} of ${chars.toLocaleString("en-US")}`;
    const more = typeof next === "number" ? `\nThere is more: call again with offset=${next}.` : "";
    return {
        content: [{ type: "text", text: `${path}${where} (${cite ? `${cite}; ` : ""}${part}):${more}\n\n${text}` }],
        details: { ok: true, action: "drive_read", path, file_id: frame.file_id, format, offset, chars,
            next_offset: typeof next === "number" ? next : null },
    };
}
function driveGuideResult(frame) {
    const { text, version } = frame;
    if (typeof text !== "string" || typeof version !== "number")
        throw new Error(UNREADABLE);
    const by = isRecord(frame.written_by) && typeof frame.written_by.name === "string" ? `, by ${frame.written_by.name}` : "";
    return {
        content: [{ type: "text", text: `The Drive guide (version ${version}${by}):\n\n${text}` }],
        details: { ok: true, action: "drive_guide", version },
    };
}
export function folderToolResult(request, frame) {
    if (isCortexFrame(request.type))
        return cortexToolResult(request, frame);
    if (isNestFrame(request.type))
        return nestToolResult(request, frame);
    if (isDocFrame(request.type))
        return docToolResult(request.type, frame, request);
    if (isLibrarianFrame(request.type))
        return librarianToolResult(frame);
    if (isDecisionsFrame(request.type))
        return decisionsToolResult(request, frame);
    if (request.type === LIST_FRAME)
        return listResult(frame);
    if (request.type === DRIVE_LIST_FRAME)
        return driveListResult(request, frame);
    if (request.type === DRIVE_SEARCH_FRAME)
        return driveSearchResult(frame);
    if (request.type === DRIVE_READ_FRAME)
        return driveReadResult(frame);
    if (request.type === DRIVE_GUIDE_FRAME)
        return driveGuideResult(frame);
    if (request.type === READ_FRAME)
        return readResult(frame);
    if (request.type === DELETE_FRAME)
        return deleteResult(frame);
    if (request.type === MOVE_FRAME)
        return moveResult(frame);
    if (request.type === MAKE_FOLDER_FRAME)
        return makeFolderResult(frame);
    const { path, version, size } = frame;
    if (typeof path !== "string" || typeof version !== "number" || typeof size !== "number")
        throw new Error(UNREADABLE);
    if (request.type === CREATE_FRAME) {
        return {
            content: [{ type: "text", text: `Created ${path} in the project ${quoted(frame.project_name)}'s folder (version 1).`
                        + `${frame.folder_guide === true ? " It is its folder's guide." : guideLine(frame.guide)}` }],
            details: { ok: true, action: "create", path, file_id: frame.file_id, version, size },
        };
    }
    const replaced = typeof frame.replaced === "number" ? ` (${counted(frame.replaced, "place")} replaced)` : "";
    return {
        content: [{ type: "text", text: `Saved ${path} as version ${version}${replaced}. The version before stays in its history.` }],
        details: { ok: true, action: "edit", path, file_id: frame.file_id, version, size,
            ...(typeof frame.replaced === "number" ? { replaced: frame.replaced } : {}) },
    };
}
