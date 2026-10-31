export const LIBRARIAN_ACTION = "ask_librarian";
export const LIBRARIAN_FRAME = "folder.librarian";
export const LIBRARIAN_QUESTION_MAX_CHARS = 1_000;
export const LIBRARIAN_SCOPES = ["project", "drive"];
const FIELD_MAX_CHARS = 128;
export const isLibrarianFrame = (type) => type === LIBRARIAN_FRAME;
export const LIBRARIAN_TOOL_DESCRIPTION = "action \"ask_librarian\": ask one question (query) about that Drive; get a "
    + "short answer, the passages that answer it with their files, and any conflict for the person to settle. Ask it "
    + "before opening many files; open one with drive_read only when you need more than its passages, and cite each "
    + "file by its path, title and date (say when unverified).";
export const LIBRARIAN_PARAMETERS = {
    scope: {
        type: "string",
        enum: [...LIBRARIAN_SCOPES],
        description: "For ask_librarian: project (the default) or drive (all of it).",
    },
};
export function librarianRequest(session, args) {
    if (!session.eventId) {
        throw new Error("The Librarian can't be asked for this message: Octopus Prime did not say who asked");
    }
    const extra = ["file_id", "path", "file_type", "conversation_id", "person", "from", "to", "min_size", "max_size", "offset",
        "limit"].find((name) => args[name] !== undefined && args[name] !== null);
    if (extra)
        throw new Error(`${extra} is not for ask_librarian: it takes query (your question), scope, project_id and archived`);
    const question = typeof args.query === "string" ? args.query.replace(/\s+/gu, " ").trim() : "";
    if (!question)
        throw new Error("ask_librarian needs your question in query");
    if ([...question].length > LIBRARIAN_QUESTION_MAX_CHARS) {
        throw new Error(`query can be up to ${LIBRARIAN_QUESTION_MAX_CHARS.toLocaleString("en-US")} characters for ask_librarian`);
    }
    const frame = {
        type: LIBRARIAN_FRAME, channel_id: session.channelId, agent_id: session.agentId, event_id: session.eventId, question,
    };
    if (args.scope !== undefined && args.scope !== null) {
        if (!LIBRARIAN_SCOPES.includes(args.scope)) {
            throw new Error(`scope must be ${LIBRARIAN_SCOPES.join(" or ")}`);
        }
        frame.scope = args.scope;
    }
    if (args.project_id !== undefined && args.project_id !== null) {
        if (typeof args.project_id !== "string" || !args.project_id.trim() || args.project_id.length > FIELD_MAX_CHARS) {
            throw new Error("project_id must be a project_id from drive_list");
        }
        frame.project_id = args.project_id.trim();
    }
    if (args.archived !== undefined && args.archived !== null) {
        if (typeof args.archived !== "boolean")
            throw new Error("archived must be true or false");
        if (args.archived)
            frame.archived = true;
    }
    return frame;
}
export function librarianRefusal(reason) {
    if (reason === "unavailable") {
        return "The Librarian can't be asked for this message: no person asked it (or the person who sent it is no longer "
            + "in the organization).";
    }
    if (reason === "not_found")
        return "That project is not in the Drive of the person who asked. Call drive_list to see what is there.";
    if (reason === "invalid_request") {
        return "The Librarian did not understand the question (or this Octopus Prime server does not offer it yet: use drive_search).";
    }
    return null;
}
const UNREADABLE = "Backend sent a Librarian answer that could not be read";
const isRecord = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const text = (value) => (typeof value === "string" ? value : "");
function cite(file) {
    const status = text(file.status) === "verified" && text(file.verified_until)
        ? `verified until ${text(file.verified_until)}` : text(file.status) || "active";
    const unverified = file.unverified === true ? `, unverified${text(file.source) ? ` (from ${text(file.source)})` : ""}` : "";
    const parts = [text(file.title) ? `title ${JSON.stringify(text(file.title))}` : "", text(file.from),
        text(file.date) ? `changed ${text(file.date)}` : "", `${status}${unverified}`].filter(Boolean);
    const opens = text(file.project_id) ? `project_id ${text(file.project_id)}` : `conversation_id ${text(file.conversation_id)}`;
    return `${text(file.path) || text(file.name)} (${parts.join("; ")}; file_id ${text(file.file_id)}, ${opens})`;
}
export function librarianToolResult(frame) {
    const { passages, conflicts, searched } = frame;
    if (!Array.isArray(passages) || !Array.isArray(conflicts) || !Array.isArray(searched))
        throw new Error(UNREADABLE);
    const results = Array.isArray(frame.results) ? frame.results.filter(isRecord) : [];
    const lines = [];
    if (frame.status === "index_only") {
        lines.push(`The Librarian found these files (no written answer this time${text(frame.note) ? `: ${text(frame.note)}` : ""}):`);
        results.forEach((file, index) => {
            lines.push(`${index + 1}. ${cite(file)}${text(file.excerpt) ? `: ${JSON.stringify(text(file.excerpt))}` : ""}`);
        });
        if (typeof frame.more_results === "number" && frame.more_results > 0) {
            lines.push(`${frame.more_results} more found: ask a narrower question, or use drive_search.`);
        }
        lines.push("Open a file with drive_read only when you need more than this.");
    }
    else {
        const confidence = text(frame.confidence) ? ` (${text(frame.confidence)} confidence)` : "";
        lines.push(`The Librarian${confidence}: ${text(frame.answer) || "no answer."}`);
        passages.filter(isRecord).forEach((passage, index) => {
            lines.push(`${index + 1}. ${JSON.stringify(text(passage.quote))} — ${cite(passage)}`);
        });
        for (const conflict of conflicts.filter(isRecord)) {
            lines.push(`Conflict${text(conflict.about) ? ` on ${text(conflict.about)}` : ""}: don't pick one; ask the person`
                + `${text(conflict.question) ? `: ${text(conflict.question)}` : " which is right"}, and log the answer as a decision.`);
            for (const side of (Array.isArray(conflict.sides) ? conflict.sides : []).filter(isRecord)) {
                lines.push(`- ${JSON.stringify(text(side.quote))} — ${cite(side)}`);
            }
        }
        if (frame.cut === true)
            lines.push("More passages were found than fit: ask a narrower question for the rest.");
        if (text(frame.note))
            lines.push(text(frame.note));
    }
    if (text(frame.not_found))
        lines.push(`Not found: ${text(frame.not_found)}`);
    lines.push(`Searched: ${searched.map(text).filter(Boolean).join(", ") || "nothing"}.`);
    return {
        content: [{ type: "text", text: lines.join("\n") }],
        details: { ok: true, action: LIBRARIAN_ACTION, status: frame.status, passages: passages.length,
            conflicts: conflicts.length, results: results.length },
    };
}
