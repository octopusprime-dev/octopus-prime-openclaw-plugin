export const NEST_CAPABILITY = "ai-nesting";
export const NEST_ACTIONS = [
    "nest_list", "nest_read", "nest_search", "nest_make_folder", "nest_write", "nest_about", "nest_move", "nest_delete",
];
export const NEST_LIST_FRAME = "nest.list";
export const NEST_READ_FRAME = "nest.read";
export const NEST_SEARCH_FRAME = "nest.search";
export const NEST_MAKE_FOLDER_FRAME = "nest.make_folder";
export const NEST_WRITE_FRAME = "nest.write";
export const NEST_ABOUT_FRAME = "nest.about";
export const NEST_MOVE_FRAME = "nest.move";
export const NEST_DELETE_FRAME = "nest.delete";
const FRAME_OF = {
    nest_list: NEST_LIST_FRAME,
    nest_read: NEST_READ_FRAME,
    nest_search: NEST_SEARCH_FRAME,
    nest_make_folder: NEST_MAKE_FOLDER_FRAME,
    nest_write: NEST_WRITE_FRAME,
    nest_about: NEST_ABOUT_FRAME,
    nest_move: NEST_MOVE_FRAME,
    nest_delete: NEST_DELETE_FRAME,
};
export const NEST_FRAMES = Object.values(FRAME_OF);
export const isNestAction = (action) => typeof action === "string" && NEST_ACTIONS.includes(action);
export const isNestFrame = (type) => typeof type === "string" && NEST_FRAMES.includes(type);
export const NESTS = ["own", "team", "both"];
export const LEARNED_FROM = ["person", "agent", "web", "email", "file"];
export const NEST_UNAVAILABLE = "Your nest isn't available: this Octopus Prime server doesn't offer it.";
export const TITLE_MAX_CHARS = 200;
export const DESCRIPTION_MAX_CHARS = 20_000;
export const NOTE_MAX_BYTES = 1024 * 1024;
export const QUERY_MAX_CHARS = 200;
export const LIST_PAGE_MAX = 200;
export const READ_PAGE_MAX_CHARS = 60_000;
export const SEARCH_PAGE_MAX = 50;
export const SOURCE_URL_MAX_CHARS = 1_000;
const PATH_MAX_CHARS = 1_024;
const FIELD_MAX_CHARS = 128;
const PAGE_MAX = {
    nest_list: LIST_PAGE_MAX, nest_read: READ_PAGE_MAX_CHARS, nest_search: SEARCH_PAGE_MAX,
};
export const NEST_TOOL_DESCRIPTION = "Nest: your own notes; nest team: the Team nest, for what the whole team should know. Before "
    + "answering from memory about work, check your nest first (nest_search, nest_list); nest_read a note by path or file_id. "
    + "File every new learning with nest_write (path, text): a clear title, a description that says what is inside, and "
    + "learned_from; web, email and file notes stay unverified until a person confirms. nest_write with version replaces a "
    + "note's text. nest_make_folder when nothing fits; nest_move (to) when a folder grows messy; nest_about keeps titles "
    + "and descriptions accurate when content changes; nest_delete. Always confirm money or bank details with a person.";
export const NEST_PARAMETERS = {
    nest: {
        type: "string",
        enum: [...NESTS],
        description: "own (default) or team; nest_search also both (its default).",
    },
    title: {
        type: "string",
        description: "One line of up to 200 characters.",
    },
    description: {
        type: "string",
        description: "What the note or folder holds.",
    },
    learned_from: {
        type: "string",
        enum: [...LEARNED_FROM],
        description: "For nest_write: where you learned it.",
    },
    source_url: {
        type: "string",
        description: "For learned_from web: the page's URL.",
    },
};
const given = (value) => value !== undefined && value !== null;
const charCount = (text) => [...text].length;
const count = (value) => value.toLocaleString("en-US");
const bytesOf = (text) => Buffer.byteLength(text, "utf8");
const megabytes = (bytes) => `${(Math.ceil((bytes * 10) / (1024 * 1024)) / 10).toLocaleString("en-US")} MB`;
const WEB_ADDRESS = /^https?:\/\/[^\s<>"]+$/i;
function textArgument(args, name, limit, what) {
    const value = args[name];
    if (!given(value))
        return undefined;
    if (typeof value !== "string" || !value.trim())
        throw new Error(`${name} must be ${what}`);
    if (charCount(value.trim()) > limit)
        throw new Error(`${name} can be up to ${count(limit)} characters`);
    return value.trim();
}
function countArgument(args, name, largest) {
    const value = args[name];
    if (!given(value))
        return undefined;
    const least = name === "limit" ? 1 : 0;
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < least || (name === "limit" && value > largest)) {
        throw new Error(`${name} must be a whole number from ${least}${name === "limit" ? ` to ${largest}` : " up"}`);
    }
    return value;
}
function nestOf(args, searching) {
    const value = args.nest;
    if (!given(value))
        return searching ? "both" : "own";
    if (value === "own" || value === "team" || (searching && value === "both"))
        return value;
    throw new Error(searching ? "nest must be own, team or both" : "nest must be own or team (both is for nest_search)");
}
function targetOf(args, action) {
    const path = textArgument(args, "path", PATH_MAX_CHARS, "a path in the nest, as nest_list shows it");
    const fileId = textArgument(args, "file_id", FIELD_MAX_CHARS, "a file_id from nest_list or nest_search");
    if (!path === !fileId)
        throw new Error(`${action} names a note or a folder by path or by file_id, not both`);
    return path ? { path } : { file_id: fileId };
}
function newPath(args, action, what) {
    if (given(args.file_id))
        throw new Error(`${action} takes a path, not a file_id`);
    const path = textArgument(args, "path", PATH_MAX_CHARS, what);
    if (!path)
        throw new Error(`${action} needs path: ${what}`);
    return path;
}
function titleOf(args) {
    const value = args.title;
    if (!given(value))
        return undefined;
    const title = typeof value === "string" && !/[\r\n]/.test(value.trim()) ? value.replace(/\s+/gu, " ").trim() : "";
    if (!title || charCount(title) > TITLE_MAX_CHARS)
        throw new Error(`title must be one line of up to ${TITLE_MAX_CHARS} characters`);
    return title;
}
function descriptionOf(args) {
    const value = args.description;
    if (!given(value))
        return undefined;
    const description = typeof value === "string" ? value.trim() : "";
    if (!description || charCount(description) > DESCRIPTION_MAX_CHARS) {
        throw new Error(`description must say what is inside, in up to ${count(DESCRIPTION_MAX_CHARS)} characters`);
    }
    return description;
}
function learnedFromOf(args) {
    const value = args.learned_from;
    if (!given(value))
        return undefined;
    if (typeof value !== "string" || !LEARNED_FROM.includes(value)) {
        throw new Error(`learned_from must be ${LEARNED_FROM.slice(0, -1).join(", ")} or ${LEARNED_FROM.at(-1)}`);
    }
    return value;
}
function sourceUrlOf(args) {
    const value = args.source_url;
    if (!given(value))
        return undefined;
    const url = typeof value === "string" ? value.trim() : "";
    if (!WEB_ADDRESS.test(url) || charCount(url) > SOURCE_URL_MAX_CHARS) {
        throw new Error(`source_url must be the page's http or https address, up to ${count(SOURCE_URL_MAX_CHARS)} characters`);
    }
    return url;
}
function noteText(args) {
    const value = args.text;
    if (!given(value))
        throw new Error("nest_write needs text: the note's text");
    if (typeof value !== "string")
        throw new Error("text must be the note's text");
    const size = bytesOf(value);
    if (size > NOTE_MAX_BYTES)
        throw new Error(`text is ${megabytes(size)}; a note's text goes up to 1 MB`);
    return value;
}
function versionOf(args) {
    const value = args.version;
    if (!given(value))
        return undefined;
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) {
        throw new Error("version must be the version of the note you read (nest_read names it)");
    }
    return value;
}
function queryOf(args) {
    const value = args.query;
    if (given(value) && typeof value !== "string")
        throw new Error("query must be the words to find");
    const query = typeof value === "string" ? value.replace(/\s+/gu, " ").trim() : "";
    if (!query)
        throw new Error("nest_search needs query: the words to find in a note's name, title, description or text");
    if (charCount(query) > QUERY_MAX_CHARS)
        throw new Error(`query can be up to ${QUERY_MAX_CHARS} characters; search for fewer words`);
    return query;
}
function folderOf(args) {
    const value = args.folder;
    if (!given(value) || (typeof value === "string" && !value.trim()))
        return undefined;
    return textArgument(args, "folder", PATH_MAX_CHARS, "a folder's path in the nest, as nest_list shows it");
}
const only = (name, value) => (value === undefined ? {} : { [name]: value });
export function nestRequest(session, args) {
    const action = args.action;
    if (!isNestAction(action))
        throw new Error(`action must be ${NEST_ACTIONS.join(", ")}`);
    const frame = {
        type: FRAME_OF[action],
        channel_id: session.channelId,
        agent_id: session.agentId,
        ...(session.eventId ? { event_id: session.eventId } : {}),
        nest: nestOf(args, action === "nest_search"),
    };
    const largest = PAGE_MAX[action];
    if (largest === undefined && (given(args.offset) || given(args.limit))) {
        throw new Error("offset and limit are for nest_list, nest_read and nest_search");
    }
    if (given(args.archived) && action !== "nest_search")
        throw new Error("archived is for nest_search");
    const paging = largest === undefined ? {}
        : { ...only("offset", countArgument(args, "offset", largest)), ...only("limit", countArgument(args, "limit", largest)) };
    switch (action) {
        case "nest_list":
            return { ...frame, ...only("folder", folderOf(args)), ...paging };
        case "nest_read":
            return { ...frame, ...targetOf(args, action), ...paging };
        case "nest_search": {
            const query = queryOf(args);
            if (given(args.archived) && typeof args.archived !== "boolean")
                throw new Error("archived must be true or false");
            return { ...frame, query, ...(args.archived === true ? { archived: true } : {}), ...paging };
        }
        case "nest_make_folder": {
            const path = newPath(args, action, "the new folder's path, its folders' names and its own joined by \"/\"");
            return { ...frame, path, ...only("title", titleOf(args)), ...only("description", descriptionOf(args)) };
        }
        case "nest_write": {
            const path = newPath(args, action, "the note's path, its folders' names and its name joined by \"/\" (e.g. \"Clients/Acme.md\")");
            const text = noteText(args);
            const version = versionOf(args);
            const title = titleOf(args);
            const description = descriptionOf(args);
            if (version === undefined && (title === undefined || description === undefined)) {
                throw new Error("A new note needs title (one line) and description (what is inside). To replace the text of a note you "
                    + "read, pass its version.");
            }
            return {
                ...frame, path, text, ...only("title", title), ...only("description", description), ...only("version", version),
                ...only("learned_from", learnedFromOf(args)), ...only("source_url", sourceUrlOf(args)),
            };
        }
        case "nest_about": {
            const target = targetOf(args, action);
            const title = titleOf(args);
            const description = descriptionOf(args);
            if (title === undefined && description === undefined)
                throw new Error("nest_about needs title or description, or both");
            return { ...frame, ...target, ...only("title", title), ...only("description", description) };
        }
        case "nest_move": {
            const target = targetOf(args, action);
            const to = textArgument(args, "to", PATH_MAX_CHARS, "the new path");
            if (!to)
                throw new Error("nest_move needs to: the new path, its folders' names and its name joined by \"/\"");
            return { ...frame, ...target, to };
        }
        case "nest_delete":
            return { ...frame, ...targetOf(args, action) };
    }
}
export function nestRefusal(reason, frame = {}) {
    switch (reason) {
        case "unavailable":
            return "Your nest can't be reached from this conversation: you may no longer be in it, or this workspace has no "
                + "storage for nests.";
        case "nest_off":
            return "AI Nesting is switched off in this organization, so your nest can't be used. An Owner or Admin can switch it "
                + "on in Octopus Prime.";
        case "invalid_request": {
            const field = typeof frame.field === "string" ? frame.field : "";
            if (field && typeof frame.limit === "number") {
                return `That nest request could not be used: ${field} can be ${field === "title" ? "one line of " : ""}up to `
                    + `${count(frame.limit)} characters.`;
            }
            return field ? `That nest request could not be used: check ${field}.` : "That nest request could not be used.";
        }
        case "not_found":
            return "Nothing has that path or file_id in that nest. Find it with nest_search or nest_list.";
        case "folder_not_found":
            return "That folder is not in that nest. List its folders with nest_list, or make it with nest_make_folder.";
        case "ambiguous":
            return "Several notes match that path. Name one by its file_id from nest_list.";
        case "name_taken":
            return "Something with that name is already in that folder. Read it and update it (nest_write with its version), or "
                + "choose another name.";
        case "invalid_name":
            return `That name can't be used.${typeof frame.detail === "string" && frame.detail ? ` ${frame.detail}` : ""}`;
        case "changed":
            return `That note changed since you read it — read it again.${typeof frame.version === "number" ? ` It is version ${frame.version} now.` : ""}`;
        case "is_folder":
            return "That is a folder, not a note. List what is in it with nest_list and folder set to its path.";
        case "not_text":
            return "A note is text: its name ends in .md or .txt (a name without an extension gets .md).";
        case "too_large":
            return `That is ${typeof frame.size === "number" ? megabytes(frame.size) : "too large"}; a note's text goes up to 1 MB.`;
        case "not_empty":
            return "Only an empty folder can be deleted: move or delete what is in it first.";
        case "folder_full":
            return "The workspace's storage is full, so nothing can be saved in your nest now.";
        case "subscription_inactive":
            return "The workspace's subscription is inactive, so nothing can be saved in your nest now.";
        case "busy":
            return "Your nest could not be read or saved just now. Try again in a moment.";
        default:
            return "Your nest refused the request.";
    }
}
const UNREADABLE = "Backend sent a nest answer that could not be read";
const isRecord = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const quoted = (value) => JSON.stringify(typeof value === "string" ? value : "");
const counted = (value, noun) => `${count(value)} ${noun}${value === 1 ? "" : "s"}`;
const nextOffset = (next) => (typeof next === "number" ? next : null);
const morePages = (total, next) => (typeof next === "number" ? [`${count(total - next)} more: call again with offset=${next}.`] : []);
const nestWords = (nest) => (nest === "team" ? "the Team nest" : "your nest");
function byWords(by) {
    if (typeof by === "string" && by)
        return ` by ${by}`;
    if (!isRecord(by) || typeof by.name !== "string" || !by.name)
        return "";
    return ` by ${by.name}${by.is_agent === true || by.kind === "agent" ? " (agent)" : ""}`;
}
function pageWords(text, offset, total, next) {
    return offset === 0 && typeof next !== "number" ? counted(total, "character")
        : `characters ${count(offset)} to ${count(offset + charCount(text))} of ${count(total)}`;
}
function listResult(frame, nest) {
    const { entries, total, offset, next_offset: next } = frame;
    if (!Array.isArray(entries) || typeof total !== "number" || typeof offset !== "number")
        throw new Error(UNREADABLE);
    const name = typeof frame.nest_name === "string" && frame.nest_name ? frame.nest_name : nest === "team" ? "Team nest" : "Your nest";
    const where = `${name}${typeof frame.folder === "string" && frame.folder ? `, folder ${quoted(frame.folder)}` : ""}`;
    const shown = entries.length === 0 ? `${where}: nothing here${offset ? ` from ${count(offset)}` : ""}.`
        : offset === 0 && typeof next !== "number" ? `${where}: ${count(total)} ${total === 1 ? "entry" : "entries"}.`
            : `${where}: entries ${count(offset + 1)} to ${count(offset + entries.length)} of ${count(total)}.`;
    const cortex = isRecord(frame.cortex) && typeof frame.cortex.title === "string" && frame.cortex.title ? frame.cortex.title : "";
    const undescribed = typeof frame.undescribed === "number" ? frame.undescribed : 0;
    const tip = typeof frame.tip === "string" && frame.tip ? frame.tip
        : undescribed > 0 ? `${counted(undescribed, "note")} without a description: add one with nest_about.` : "";
    const hint = entries.length === 0 ? "File what you learn with nest_write."
        : `Read a note with nest_read and its path${nest === "team" ? " (nest team)" : ""}.`;
    const lines = [
        `${shown} ${hint}`,
        ...morePages(total, next),
        ...(cortex ? [`Pinned first: ${cortex}, your Cortex (read it with cortex_read).`] : []),
        ...(tip ? [`Tip: ${tip}`] : []),
    ];
    return {
        content: [{ type: "text", text: `${lines.join("\n")}\n\n${JSON.stringify({ total, offset, entries })}` }],
        details: { ok: true, action: "nest_list", nest, total, offset, entries: entries.length, next_offset: nextOffset(next) },
    };
}
function readResult(frame, nest) {
    const { path, version, text, offset, chars, next_offset: next } = frame;
    if (typeof path !== "string" || typeof version !== "number" || typeof text !== "string" || typeof offset !== "number"
        || typeof chars !== "number") {
        throw new Error(UNREADABLE);
    }
    const unverified = frame.unverified === true;
    const source = isRecord(frame.source) && typeof frame.source.learned_from === "string"
        ? `learned from ${frame.source.learned_from}${typeof frame.source.at === "string" ? ` on ${frame.source.at}` : ""}` : "";
    const facts = [
        typeof frame.title === "string" && frame.title ? `title ${quoted(frame.title)}` : "",
        `version ${version}`,
        typeof frame.updated_at === "string" ? `changed ${frame.updated_at}${byWords(frame.by)}` : "",
        [typeof frame.status === "string" ? frame.status : "", unverified ? "unverified" : ""].filter(Boolean).join(", "),
        source,
        pageWords(text, offset, chars, next),
    ].filter(Boolean).join("; ");
    const lines = [
        `${path} in ${nestWords(nest)} (${facts}):`,
        ...(typeof frame.description === "string" && frame.description ? [`Description: ${frame.description}`] : []),
        ...(unverified ? ["Unverified: no person has confirmed it yet. Say so when you use it, and confirm money or bank details "
                + "with a person."] : []),
        `Cite it by its path, title and date. To replace its text, pass version ${version} to nest_write.`,
        ...(typeof next === "number" ? [`There is more: call again with offset=${next}.`] : []),
    ];
    return {
        content: [{ type: "text", text: `${lines.join("\n")}\n\n${text}` }],
        details: { ok: true, action: "nest_read", nest, path, file_id: frame.file_id, version, offset, chars,
            next_offset: nextOffset(next), unverified },
    };
}
function searchResult(request, frame) {
    const { results, total, offset, next_offset: next } = frame;
    if (!Array.isArray(results) || typeof total !== "number" || typeof offset !== "number")
        throw new Error(UNREADABLE);
    const searched = request.nest === "own" || request.nest === "team" ? nestWords(request.nest) : "your nest and the Team nest";
    const shown = results.length === 0
        ? `No notes found in ${searched}${offset ? ` from ${count(offset)}` : ""}. If you learn it now, file it with nest_write.`
        : `${offset === 0 && typeof next !== "number" ? counted(total, "note")
            : `Notes ${count(offset + 1)} to ${count(offset + results.length)} of ${count(total)}`} found in ${searched}`
            + `${request.nest === "own" || request.nest === "team" ? "" : ", yours first"}. Read the titles and descriptions, open only `
            + "the top 1 to 3 with nest_read (path or file_id, and nest team for a Team nest note), and cite each note you use "
            + "by its path, title and date (say when it is unverified).";
    return {
        content: [{ type: "text", text: `${[shown, ...morePages(total, next)].join("\n")}\n\n${JSON.stringify({ total, offset, results })}` }],
        details: { ok: true, action: "nest_search", nest: request.nest, total, offset, results: results.length,
            next_offset: nextOffset(next) },
    };
}
export function nestToolResult(request, frame) {
    const nest = frame.nest === "own" || frame.nest === "team" ? frame.nest : request.nest;
    const say = (text, details) => ({ content: [{ type: "text", text }],
        details: { ok: true, nest, ...details } });
    const where = nestWords(nest);
    switch (request.type) {
        case NEST_LIST_FRAME:
            return listResult(frame, nest);
        case NEST_READ_FRAME:
            return readResult(frame, nest);
        case NEST_SEARCH_FRAME:
            return searchResult(request, frame);
        case NEST_MAKE_FOLDER_FRAME: {
            const { path, folder_id: folderId } = frame;
            if (typeof path !== "string" || typeof folderId !== "string")
                throw new Error(UNREADABLE);
            return say(`Made the folder ${path} in ${where}.`, { action: "nest_make_folder", path, folder_id: folderId });
        }
        case NEST_WRITE_FRAME: {
            const { path, version, size } = frame;
            if (typeof path !== "string" || typeof version !== "number" || typeof size !== "number")
                throw new Error(UNREADABLE);
            const created = frame.created === true;
            return say(created ? `Saved the new note ${path} in ${where} (version ${version}).`
                : `Saved ${path} in ${where} as version ${version}. The version before stays in its history.`, { action: "nest_write", path, file_id: frame.file_id, version, size, created });
        }
        case NEST_ABOUT_FRAME: {
            const { path } = frame;
            if (typeof path !== "string")
                throw new Error(UNREADABLE);
            const title = typeof frame.title === "string" && frame.title ? ` Its title: ${frame.title}.` : "";
            return say(`Saved the title and description of ${path} in ${where}.${title}`, { action: "nest_about", path, file_id: frame.file_id });
        }
        case NEST_MOVE_FRAME: {
            const { path, from } = frame;
            if (typeof path !== "string" || typeof from !== "string")
                throw new Error(UNREADABLE);
            return say(`Moved ${from} to ${path} in ${where}.`, { action: "nest_move", from, path, file_id: frame.file_id });
        }
        case NEST_DELETE_FRAME: {
            const { path, deleted_at: deletedAt, purge_at: purgeAt } = frame;
            if (typeof path !== "string")
                throw new Error(UNREADABLE);
            if (deletedAt === null) {
                return say(`Removed the empty folder ${path} from ${where}.`, { action: "nest_delete", path, file_id: frame.file_id, deleted_at: null });
            }
            if (typeof deletedAt !== "string" || typeof purgeAt !== "string")
                throw new Error(UNREADABLE);
            const days = typeof frame.keep_days === "number" ? ` (${counted(frame.keep_days, "day")})` : "";
            return say(`Moved ${path} to the Deleted list of ${where}. An owner or admin can restore it until ${purgeAt}${days}; `
                + "then it is erased.", { action: "nest_delete", path, file_id: frame.file_id, deleted_at: deletedAt, purge_at: purgeAt });
        }
        default:
            throw new Error(UNREADABLE);
    }
}
