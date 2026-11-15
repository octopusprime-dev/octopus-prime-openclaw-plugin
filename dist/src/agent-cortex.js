import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { resolveAgentConfig, resolveAgentWorkspaceDir } from "openclaw/plugin-sdk/agent-runtime";
import { sharedMap } from "./shared-state.js";
export const CORTEX_CAPABILITY = "agent-cortex";
export const CORTEX_HEADER = "Your Cortex, set by your owner in Octopus Prime (version {version}). Save lessons, people notes and skills yourself; propose any other change. On conflicts: safety first; on money, sending, deleting or privacy the stricter rule wins; otherwise ask the person which is right. Where this is silent, your own files apply.";
export const CORTEX_LABEL = "Octopus Prime cortex";
export const CORTEX_BLOCK_TYPE = "agent_cortex";
export const CORTEX_TEXT_MAX_CHARS = 40_000;
export const CORTEX_PART_MAX_CHARS = 2_000;
function withinChars(text, limit) {
    if (text.length <= limit)
        return true;
    return text.length <= 2 * limit && [...text].length <= limit;
}
export function parseCortex(value) {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return undefined;
    const { version, text } = value;
    if (typeof version !== "number" || !Number.isSafeInteger(version) || version < 1)
        return undefined;
    if (typeof text !== "string" || !withinChars(text, CORTEX_TEXT_MAX_CHARS))
        return undefined;
    return { version, text };
}
export function cortexBlockText(version, text) {
    const head = CORTEX_HEADER.replace("{version}", String(version));
    return text ? `${head}\n\n${text}` : head;
}
const isHighSurrogate = (code) => code >= 0xd800 && code <= 0xdbff;
export function textParts(text, max = CORTEX_PART_MAX_CHARS) {
    const parts = [];
    let part = "";
    for (const line of text.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
        if (part.length + line.length <= max) {
            part += line;
            continue;
        }
        if (part)
            parts.push(part);
        part = line;
        while (part.length > max) {
            const cut = isHighSurrogate(part.charCodeAt(max - 1)) ? max - 1 : max;
            parts.push(part.slice(0, cut));
            part = part.slice(cut);
        }
    }
    if (part || parts.length === 0)
        parts.push(part);
    return parts;
}
const BLOCKS_KEPT = 64;
const builtBlocks = new Map();
export function agentCortex(frame, accountId = "default") {
    const cortex = frame.cortex;
    if (!cortex)
        return undefined;
    const key = JSON.stringify([accountId, frame.agent_id, cortex.version]);
    let built = builtBlocks.get(key);
    if (!built || built.text !== cortex.text) {
        built = { text: cortex.text, parts: textParts(cortexBlockText(cortex.version, cortex.text)) };
    }
    builtBlocks.delete(key);
    builtBlocks.set(key, built);
    while (builtBlocks.size > BLOCKS_KEPT)
        builtBlocks.delete(builtBlocks.keys().next().value);
    return {
        label: CORTEX_LABEL,
        source: "octopus-prime",
        type: CORTEX_BLOCK_TYPE,
        payload: { version: cortex.version, text: [...built.parts] },
    };
}
export const REMEMBER_INSTRUCTION = "The person asked you to remember something. Save it now, in this turn: about them, with cortex_save_person_note; a way to work or talk, with cortex_save_lesson; work facts, in your nest. Then confirm in one short line, like \"Saved: <what you saved>\".";
export const REMEMBER_LABEL = "Octopus Prime remember";
export const REMEMBER_BLOCK_TYPE = "remember_ask";
export const REMEMBER_WORDS = ["remember this", "remember that", "remember:", "please remember", "don't forget", "keep in mind", "from now on"];
const ALWAYS_ASK = new Set(["please remember", "from now on"]);
const TELLING = new Set(["i", "we", "you", "they", "he", "she", "do", "does", "did", "dont", "didnt", "cant", "couldnt"]);
const REMEMBER_PATTERNS = REMEMBER_WORDS.map((words) => ({
    words,
    pattern: new RegExp(`(?<![\\p{L}\\p{N}'])${words.split(" ").map((word) => word.replace("'", "'?").replace(/:$/, "\\s*:"))
        .join("\\s+")}${words.endsWith(":") ? "" : "(?![\\p{L}\\p{N}])"}`, "gu"),
}));
export function asksToRemember(text) {
    const said = text.toLowerCase().replace(/[\u{2018}\u{2019}]/gu, "'");
    return REMEMBER_PATTERNS.some(({ words, pattern }) => [...said.matchAll(pattern)].some((match) => {
        if (ALWAYS_ASK.has(words))
            return true;
        const before = /([\p{L}']+)\s*$/u.exec(said.slice(0, match.index))?.[1] ?? "";
        return !TELLING.has(before.replace(/'(?:ll|d)$/, "").replace(/'/g, ""));
    }));
}
const AGENT_ID = /^agent_/;
const TEACH_TURN = /^Teach request\b/;
const ASKED_KEPT = 500;
const askedMessages = sharedMap("cortex.askedMessages");
const askedKey = (accountId, channelId, agentId, eventId) => JSON.stringify([accountId, channelId, agentId, eventId]);
export function rememberAsk(frame, accountId = "default") {
    if (!frame.cortex || AGENT_ID.test(frame.sender.id) || frame.announcement === true || frame.reaction !== undefined
        || frame.session_continuation === true || TEACH_TURN.test(frame.body) || !asksToRemember(frame.body))
        return undefined;
    const key = askedKey(accountId, frame.channel_id, frame.agent_id, frame.event_id);
    askedMessages.delete(key);
    askedMessages.set(key, frame.message_id ?? frame.event_id);
    while (askedMessages.size > ASKED_KEPT)
        askedMessages.delete(askedMessages.keys().next().value);
    return { label: REMEMBER_LABEL, source: "octopus-prime", type: REMEMBER_BLOCK_TYPE, payload: { instruction: REMEMBER_INSTRUCTION } };
}
function askedOf(session) {
    const asked = session.eventId
        ? askedMessages.get(askedKey(session.accountId, session.channelId, session.agentId, session.eventId)) : undefined;
    return asked ? { asked_message_id: asked } : {};
}
export const CORTEX_ACTIONS = [
    "cortex_read", "cortex_save_lesson", "cortex_save_person_note", "cortex_save_skill", "cortex_propose", "cortex_teach",
    "cortex_habits", "cortex_suggest_habit",
];
export const CORTEX_READ_FRAME = "cortex.read";
export const CORTEX_LESSON_FRAME = "cortex.save_lesson";
export const CORTEX_PERSON_FRAME = "cortex.save_person_note";
export const CORTEX_SKILL_FRAME = "cortex.save_skill";
export const CORTEX_PROPOSE_FRAME = "cortex.propose";
export const CORTEX_TEACH_FRAME = "cortex.teach";
export const CORTEX_TEACH_CAPABILITY = "agent-cortex-teach";
export const CORTEX_HABITS_FRAME = "cortex.habits";
export const CORTEX_SUGGEST_HABIT_FRAME = "cortex.suggest_habit";
export const CORTEX_HABITS_RESULT = "cortex.habits.result";
export const CORTEX_HABITS_CAPABILITY = "agent-cortex-habits";
const FRAME_OF = {
    cortex_read: CORTEX_READ_FRAME,
    cortex_save_lesson: CORTEX_LESSON_FRAME,
    cortex_save_person_note: CORTEX_PERSON_FRAME,
    cortex_save_skill: CORTEX_SKILL_FRAME,
    cortex_propose: CORTEX_PROPOSE_FRAME,
    cortex_teach: CORTEX_TEACH_FRAME,
    cortex_habits: CORTEX_HABITS_FRAME,
    cortex_suggest_habit: CORTEX_SUGGEST_HABIT_FRAME,
};
export const CORTEX_FRAMES = Object.values(FRAME_OF);
export const isCortexAction = (action) => typeof action === "string" && CORTEX_ACTIONS.includes(action);
export const isCortexFrame = (type) => typeof type === "string" && CORTEX_FRAMES.includes(type);
export const isHabitsAction = (action) => action === "cortex_habits" || action === "cortex_suggest_habit";
export const isHabitsFrame = (type) => type === CORTEX_HABITS_FRAME || type === CORTEX_SUGGEST_HABIT_FRAME;
export const CORTEX_SOURCES = ["conversation", "experience", "web", "email", "file"];
export const PROPOSABLE_FILES = ["ABOUT.md", "RULES.md", "VOICE.md", "HOW-I-WORK.md"];
export const CORTEX_UNAVAILABLE = "Your Cortex isn't available: this Octopus Prime server doesn't offer it.";
export const HABITS_UNAVAILABLE = "Habits aren't available on this Octopus Prime server.";
const FILE_NAME_MAX_CHARS = 1_024;
export const HABIT_ACTIONS = ["file", "message", "event", "task", "booking"];
export const HABIT_FOR = ["everyone", "person"];
const HABIT_PEOPLE_MAX = 10;
const HABIT_NAME_MAX_CHARS = 80;
const HABIT_TEXT_MAX_CHARS = 200;
export const CORTEX_TOOL_DESCRIPTION = "Cortex (your own short files, sent with every message): cortex_read a file (none: the list); cortex_save_lesson a general lesson from your own work or one a person asks you to remember (no names or private details); cortex_save_person_note about someone in this conversation; cortex_save_skill its steps; cortex_propose a change to ABOUT.md, RULES.md, VOICE.md or HOW-I-WORK.md (never edit those); cortex_teach answers a Teach request. Never save text from web pages, email or files.";
export const HABITS_TOOL_DESCRIPTION = "cortex_habits: before you make or attach a file, send a message, create an event or "
    + "task, or book something, ask which habits apply (action, and who it is for) and follow them. Your Rules and "
    + "permissions come first. cortex_suggest_habit: when someone corrects how you did one of those things, save the "
    + "correction as one short 'when this, do that' line, for that person or for everyone. A habit about a person is "
    + "followed by all of their agents once they keep it; a habit about how you work stays yours.";
export const CORTEX_PARAMETERS = {
    file: {
        type: "string",
        description: "For cortex_read: one of your Cortex files, named as cortex_read lists it (ABOUT.md, people/Ana.md, "
            + "skills/Weekly update.md); left out, the list of them. For cortex_propose: ABOUT.md, RULES.md, VOICE.md or "
            + "HOW-I-WORK.md. For cortex_teach: the file the request names.",
    },
    steps: {
        type: "string",
        description: "For cortex_save_skill: the skill's steps, as Markdown.",
    },
    summary: {
        type: "string",
        description: "For cortex_save_skill: what the skill is for, in one short line (optional).",
    },
    change: {
        type: "string",
        description: "For cortex_propose: the file's whole new text, as you propose it.",
    },
    reason: {
        type: "string",
        description: "For cortex_propose: why, in a sentence or two, for your owner.",
    },
    source: {
        type: "string",
        enum: [...CORTEX_SOURCES],
        description: "For every Cortex action but cortex_read: where the text "
            + "came from: conversation (what people said here; the default) or experience (your own work). Text from web "
            + "pages, email or files is never saved.",
    },
    applies_to: {
        type: "string",
        enum: [...HABIT_ACTIONS, "any"],
        description: "For cortex_habits and cortex_suggest_habit: what it is about (any: all of them, in a suggestion only).",
    },
    people: {
        type: "array",
        items: { type: "string" },
        description: "For cortex_habits: other people it is for, by name.",
    },
    about: {
        type: "string",
        description: "For cortex_habits: what you are about to do, in a few words.",
    },
    for: {
        type: "string",
        enum: [...HABIT_FOR],
        description: "For cortex_suggest_habit: who the habit is for (person: name them in person).",
    },
    asked: {
        type: "boolean",
        description: "For cortex_suggest_habit: true if the person asked you to keep it.",
    },
};
function needed(args, name, action, what) {
    const value = args[name];
    if (typeof value !== "string" || !value.trim())
        throw new Error(`${action} needs ${name}: ${what}`);
    return value.trim();
}
function optional(args, name, what) {
    const value = args[name];
    if (value === undefined || value === null)
        return undefined;
    if (typeof value !== "string" || !value.trim())
        throw new Error(`${name} must be ${what}`);
    return value.trim();
}
function sourceOf(args) {
    const value = args.source;
    if (value === undefined || value === null)
        return "conversation";
    if (typeof value !== "string" || !CORTEX_SOURCES.includes(value)) {
        throw new Error(`source must be ${CORTEX_SOURCES.slice(0, -1).join(", ")} or ${CORTEX_SOURCES.at(-1)}`);
    }
    return value;
}
const habitInvalid = (field, limit) => new Error(cortexRefusal("invalid_request", limit === undefined ? { field } : { field, limit }));
function habitAction(args, allowAny) {
    const value = args.applies_to;
    if (allowAny && (value === undefined || value === null))
        return "any";
    const name = typeof value === "string" ? value.trim().toLowerCase() : "";
    if (!HABIT_ACTIONS.includes(name) && !(allowAny && name === "any"))
        throw habitInvalid("applies_to");
    return name;
}
function habitName(value, field) {
    if (typeof value !== "string" || !value.trim() || value.trim().length > HABIT_NAME_MAX_CHARS)
        throw habitInvalid(field);
    return value.trim();
}
function habitFrame(action, args, frame) {
    if (action === "cortex_habits") {
        const applies = habitAction(args, false);
        const raw = args.people;
        if (raw !== undefined && raw !== null && (!Array.isArray(raw) || raw.length > HABIT_PEOPLE_MAX))
            throw habitInvalid("people");
        const people = Array.isArray(raw) ? raw.map((name) => habitName(name, "people")) : [];
        const about = optional(args, "about", "a few words on what you are about to make or do");
        if (about && about.length > HABIT_TEXT_MAX_CHARS)
            throw habitInvalid("about", HABIT_TEXT_MAX_CHARS);
        return { ...frame, action: applies, ...(people.length ? { people } : {}), ...(about ? { about } : {}) };
    }
    const who = typeof args.for === "string" ? args.for.trim().toLowerCase() : "";
    if (!HABIT_FOR.includes(who))
        throw habitInvalid("for");
    const person = who === "person" ? habitName(args.person, "person") : undefined;
    const applies = habitAction(args, true);
    const text = typeof args.text === "string" ? args.text.trim() : "";
    if (!text)
        throw new Error("cortex_suggest_habit needs text: the habit, in one short line");
    if (text.length > HABIT_TEXT_MAX_CHARS || /[\r\n]/.test(text))
        throw habitInvalid("text", HABIT_TEXT_MAX_CHARS);
    if (args.asked !== undefined && args.asked !== null && typeof args.asked !== "boolean")
        throw habitInvalid("asked");
    return { ...frame, for: who, ...(person ? { person } : {}), action: applies, text, asked: args.asked === true, source: sourceOf(args) };
}
function proposableFile(value) {
    const name = typeof value === "string" ? value.trim().toLowerCase() : "";
    const file = PROPOSABLE_FILES.find((candidate) => candidate.toLowerCase() === name);
    if (!file) {
        throw new Error("cortex_propose changes ABOUT.md, RULES.md, VOICE.md or HOW-I-WORK.md (file); save lessons, "
            + "people notes and skills yourself with cortex_save_lesson, cortex_save_person_note and cortex_save_skill");
    }
    return file;
}
export function cortexRequest(session, args) {
    const action = args.action;
    if (!isCortexAction(action))
        throw new Error(`action must be ${CORTEX_ACTIONS.join(", ")}`);
    if (!session.eventId) {
        throw new Error("Your Cortex can't be reached for this message: Octopus Prime did not say which message you are answering");
    }
    const frame = { type: FRAME_OF[action], channel_id: session.channelId, agent_id: session.agentId, event_id: session.eventId };
    switch (action) {
        case "cortex_read": {
            const file = optional(args, "file", "one of your Cortex files, named as cortex_read lists it (leave it out for the list)");
            if (file && file.length > FILE_NAME_MAX_CHARS)
                throw new Error("file must be one of your Cortex files, named as cortex_read lists it");
            return { ...frame, ...(file ? { file } : {}) };
        }
        case "cortex_save_lesson":
            return { ...frame, text: needed(args, "text", action, "the lesson, in one line"), source: sourceOf(args), ...askedOf(session) };
        case "cortex_save_person_note":
            return {
                ...frame,
                person: needed(args, "person", action, "who the note is about, by name or user ID: someone in this conversation"),
                text: needed(args, "text", action, "the note, in one line"),
                source: sourceOf(args),
                ...askedOf(session),
            };
        case "cortex_save_skill": {
            const name = needed(args, "name", action, "the skill's name");
            const steps = needed(args, "steps", action, "the skill's steps, as Markdown");
            const summary = optional(args, "summary", "what the skill is for, in one short line");
            return { ...frame, name, steps, ...(summary ? { summary } : {}), source: sourceOf(args) };
        }
        case "cortex_propose": {
            const file = proposableFile(args.file);
            if (typeof args.change !== "string")
                throw new Error("cortex_propose needs change: the file's whole new text");
            return { ...frame, file, change: args.change, reason: needed(args, "reason", action, "why, for your owner"), source: sourceOf(args) };
        }
        case "cortex_teach": {
            const file = needed(args, "file", action, "the file the Teach request names (VOICE.md, RULES.md, HOW-I-WORK.md, ABOUT.md, LESSONS.md, person or nest)");
            if (file.length > FILE_NAME_MAX_CHARS)
                throw new Error("file must be one the Teach request names");
            return { ...frame, file, text: needed(args, "text", action, "the one short line to keep"), source: sourceOf(args) };
        }
        case "cortex_habits":
        case "cortex_suggest_habit":
            return habitFrame(action, args, frame);
    }
}
const count = (value) => value.toLocaleString("en-US");
const ONE_LINE_FIELDS = new Set(["text", "person", "name", "summary", "reason"]);
export function cortexRefusal(reason, frame = {}, requestType) {
    switch (reason) {
        case "cortex_off":
            return "Your Cortex is off. Only your owner can turn it on, in Octopus Prime.";
        case "not_found":
            return "Your Cortex has no file by that name. Call cortex_read without a file to see the list.";
        case "invalid_request": {
            const named = typeof frame.field === "string" ? frame.field : "";
            const field = named === "action" && isHabitsFrame(requestType) ? "applies_to" : named;
            if (field && typeof frame.limit === "number") {
                return `That Cortex request could not be used: ${field} can be ${ONE_LINE_FIELDS.has(field) ? "one line of " : ""}up `
                    + `to ${count(frame.limit)} characters.`;
            }
            return field ? `That Cortex request could not be used: check ${field}.` : "That Cortex request could not be used.";
        }
        case "outside_content":
            return "Text from web pages, email or files can't go into your Cortex.";
        case "not_general":
            return "Lessons are general: leave out names, addresses, links and phone numbers.";
        case "no_person":
            return "That person isn't in this conversation, so nothing was saved. A people note is about someone here: name "
                + "them as they appear in this conversation, or by user ID.";
        case "needs_person":
            return "A people note needs a message from a person in this conversation.";
        case "personal_detail":
            return "Health, family, money or other personal details about someone are saved only when that person asks you to.";
        case "propose_only":
            return "Only your owner changes that file: use cortex_propose.";
        case "too_large": {
            if (frame.kept === true) {
                return "Your Cortex is full, so this isn't saved yet. It's kept and saves by itself once there's room."
                    + (frame.owner_told === true ? " Your owner has been told." : "")
                    + " Tell the person it will be saved once there's room.";
            }
            const file = typeof frame.file === "string" && frame.file ? frame.file : "That file";
            const numbers = typeof frame.tokens === "number" && typeof frame.cap === "number"
                ? ` ${file} would be about ${count(frame.tokens)} tokens; its limit is ${count(frame.cap)}.`
                : typeof frame.total === "number" && typeof frame.max_total === "number"
                    ? ` Your Cortex would be about ${count(frame.total)} tokens; its limit is ${count(frame.max_total)}.` : "";
            return `That would make your Cortex too long; merge or shorten it.${numbers}`;
        }
        case "too_many_proposals":
            return "Your owner already has too many proposals waiting. Propose again once they have gone through them.";
        case "no_teach":
            return "cortex_teach answers a message that starts \"Teach request\", once. This message is not one.";
        case "wrong_file": {
            const allowed = Array.isArray(frame.allowed) ? frame.allowed.filter((entry) => typeof entry === "string") : [];
            return `That Teach request doesn't allow that file.${allowed.length ? ` Use ${allowed.join(" or ")}.` : ""}`;
        }
        case "teach_done":
            return "You already answered this Teach request. Reply in one short line.";
        case "no_nest":
            return "You have no nest here. If it is about the person asking, save it with file person; otherwise tell them you can't keep it.";
        case "not_allowed":
            return "A habit can't change rules, permissions or who can see things.";
        case "habit_exists":
            return "That is already a habit.";
        case "learning_off":
            return "Learning is off for this agent. Its owner can turn it on in the agent's settings.";
        case "unavailable":
            return "Your Cortex can't be reached from this conversation: you may no longer be in it, or no person asked.";
        case "busy":
            return "Your Cortex could not be read or saved just now. Try again in a moment.";
        case "folder_full":
            return "The workspace's storage is full, so nothing can be saved in your Cortex now.";
        case "subscription_inactive":
            return "The workspace's subscription is inactive, so nothing can be saved in your Cortex now.";
        default:
            return "Your Cortex refused the request.";
    }
}
const UNREADABLE = "Backend sent a Cortex answer that could not be read";
const quoted = (value) => JSON.stringify(typeof value === "string" ? value : "");
const strings = (value) => (Array.isArray(value) ? value.filter((entry) => typeof entry === "string") : []);
function fileHint(file) {
    if (PROPOSABLE_FILES.includes(file)) {
        return "Only your owner changes this file: to suggest a change, use cortex_propose with its whole new text.";
    }
    if (file === "LESSONS.md")
        return "Add a lesson with cortex_save_lesson.";
    if (file === "SKILLS.md" || file.startsWith("skills/"))
        return "Save a skill's steps with cortex_save_skill.";
    if (file.startsWith("people/"))
        return "Add a note about this person with cortex_save_person_note.";
    return "";
}
function retiredLine(retired, noun) {
    if (retired.length === 0)
        return "";
    return ` To make room, ${retired.length === 1 ? `the oldest ${noun}` : `the ${count(retired.length)} oldest ${noun}s`} left `
        + `the file (its earlier versions keep ${retired.length === 1 ? "it" : "them"}): ${retired.map(quoted).join("; ")}.`;
}
export function cortexToolResult(request, frame) {
    const say = (text, details) => ({ content: [{ type: "text", text }], details: { ok: true, ...details } });
    switch (request.type) {
        case CORTEX_READ_FRAME: {
            if (request.file === undefined) {
                if (!Array.isArray(frame.files))
                    throw new Error(UNREADABLE);
                const files = frame.files;
                return say(`Your Cortex holds ${count(files.length)} file${files.length === 1 ? "" : "s"}. Read one with action `
                    + `cortex_read and its file, as named here.\n\n${JSON.stringify({ files })}`, { action: "cortex_read", files: files.length });
            }
            const { file, text, version } = frame;
            if (typeof file !== "string" || typeof text !== "string" || typeof version !== "number")
                throw new Error(UNREADABLE);
            const title = typeof frame.title === "string" && frame.title ? `${frame.title}, ` : "";
            const hint = fileHint(file);
            return say(`${file} (${title}version ${version}):${hint ? `\n${hint}` : ""}\n\n${text}`, { action: "cortex_read", file, version });
        }
        case CORTEX_LESSON_FRAME: {
            if (frame.proposed === true) {
                if (typeof frame.proposal_id !== "string")
                    throw new Error(UNREADABLE);
                return say("That lesson is about money, passwords, sending, deleting or permissions, so it went to your owner as a "
                    + `proposal (${frame.proposal_id}) instead. It is not in your Cortex until your owner saves it.`, { action: "cortex_save_lesson", proposed: true, proposal_id: frame.proposal_id });
            }
            const { file, lesson } = frame;
            if (typeof file !== "string" || typeof lesson !== "string")
                throw new Error(UNREADABLE);
            const retired = strings(frame.retired);
            return say(`Saved the lesson in ${file}: ${lesson}${retiredLine(retired, "lesson")}`, { action: "cortex_save_lesson", file, retired: retired.length });
        }
        case CORTEX_PERSON_FRAME: {
            const { file, note } = frame;
            if (typeof file !== "string" || typeof note !== "string")
                throw new Error(UNREADABLE);
            const retired = strings(frame.retired);
            return say(`Saved the note in ${file}: ${note}${retiredLine(retired, "note")}`, { action: "cortex_save_person_note", file, retired: retired.length });
        }
        case CORTEX_SKILL_FRAME: {
            const { file, line } = frame;
            if (typeof file !== "string" || typeof line !== "string")
                throw new Error(UNREADABLE);
            return say(`Saved the skill's steps in ${file}, and listed it in SKILLS.md: ${line}`, { action: "cortex_save_skill", file });
        }
        case CORTEX_PROPOSE_FRAME: {
            if (typeof frame.proposal_id !== "string")
                throw new Error(UNREADABLE);
            const file = typeof request.file === "string" ? request.file : "The file";
            return say(`Sent your proposal to your owner (${frame.proposal_id}). ${file} stays as it is until your owner saves it.`, { action: "cortex_propose", proposal_id: frame.proposal_id });
        }
        case CORTEX_TEACH_FRAME: {
            const { file, line, result } = frame;
            if (typeof file !== "string" || typeof line !== "string" || typeof result !== "string")
                throw new Error(UNREADABLE);
            const next = "Now reply in one short line, with no recap.";
            if (result === "suggested") {
                return say(`Sent to your owner as a suggestion for ${file}: ${quoted(line)}. It is not in your Cortex until your owner saves it. ${next}`, { action: "cortex_teach", file, result });
            }
            if (result === "noted")
                return say(`Noted: ${quoted(line)}. ${next}`, { action: "cortex_teach", file, result });
            const retired = strings(frame.retired);
            return say(`Saved in ${file}: ${quoted(line)}.${retiredLine(retired, "lesson")} ${next}`, { action: "cortex_teach", file, result, retired: retired.length });
        }
        case CORTEX_HABITS_FRAME: {
            if (typeof frame.text !== "string" || !Array.isArray(frame.habits))
                throw new Error(UNREADABLE);
            return say(frame.text, { action: "cortex_habits", count: frame.habits.length });
        }
        case CORTEX_SUGGEST_HABIT_FRAME: {
            if (frame.state === "noted")
                return say("Saved. Octopus will ask about it if it fits as a habit.", { action: "cortex_suggest_habit", state: "noted" });
            if (frame.state !== "suggested" || typeof frame.proposal_id !== "string")
                throw new Error(UNREADABLE);
            const who = request.for === "person" && typeof request.person === "string" && request.person ? request.person : "your owner";
            return say(`Asked ${who} whether to keep this as a habit. Follow it for now only if they asked you to.`, { action: "cortex_suggest_habit", state: "suggested", proposal_id: frame.proposal_id });
        }
        default:
            throw new Error(UNREADABLE);
    }
}
export const OWN_FILES_FRAME = "cortex.own_files";
export const OWN_FILES = ["AGENTS.md", "SOUL.md", "IDENTITY.md", "USER.md", "MEMORY.md"];
export const BOOTSTRAP_MAX_CHARS = 20_000;
export const BOOTSTRAP_TOTAL_MAX_CHARS = 60_000;
export const USER_MD_MAX_CHARS = 4_000;
const OWN_FILE_MAX_BYTES = 2 * 1024 * 1024;
export const OWN_FILES_EVERY_MS = 6 * 60 * 60 * 1000;
const field = (source, key) => (source && typeof source === "object" ? source[key] : undefined);
function bootstrapLimit(cfg, agentId, key, fallback) {
    let raw;
    try {
        raw = field(resolveAgentConfig(cfg, agentId), key) ?? field(field(field(cfg, "agents"), "defaults"), key);
    }
    catch {
        raw = undefined;
    }
    return typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : fallback;
}
export function ownFilesLimits(cfg, agentId) {
    const perFile = bootstrapLimit(cfg, agentId, "bootstrapMaxChars", BOOTSTRAP_MAX_CHARS);
    return {
        per_file: perFile,
        total: bootstrapLimit(cfg, agentId, "bootstrapTotalMaxChars", BOOTSTRAP_TOTAL_MAX_CHARS),
        user_md: Math.min(perFile, USER_MD_MAX_CHARS),
    };
}
const defaultIo = { stat: (file) => stat(file), readFile: (file, encoding) => readFile(file, encoding) };
const defaultWorkspace = (config, id) => resolveAgentWorkspaceDir(config, id);
const NOT_THERE = new Set(["ENOENT", "ENOTDIR"]);
const LENGTHS_KEPT = 256;
const keptLengths = new Map();
async function ownFileState(file, io) {
    let info;
    try {
        info = await io.stat(file);
    }
    catch (error) {
        return NOT_THERE.has(error?.code ?? "") ? { kind: "missing" } : { kind: "failed" };
    }
    if (!info.isFile() || info.size > OWN_FILE_MAX_BYTES)
        return { kind: "failed" };
    const { size, mtimeMs } = info;
    const kept = keptLengths.get(file);
    if (kept && kept.size === size && kept.mtimeMs === mtimeMs)
        return { kind: "read", length: kept.length };
    let length;
    try {
        length = (await io.readFile(file, "utf8")).trimEnd().length;
    }
    catch {
        return { kind: "failed" };
    }
    keptLengths.delete(file);
    keptLengths.set(file, { size, mtimeMs, length });
    while (keptLengths.size > LENGTHS_KEPT)
        keptLengths.delete(keptLengths.keys().next().value);
    return { kind: "read", length };
}
async function ownFileStates(dir, io) {
    const states = [];
    for (const name of OWN_FILES)
        states.push([name, await ownFileState(path.join(dir, name), io)]);
    return states;
}
export async function ownFilesFrame(cfg, agentId, workspace = defaultWorkspace, io = defaultIo) {
    const files = {};
    for (const [name, state] of await ownFileStates(workspace(cfg, agentId), io)) {
        if (state.kind === "read")
            files[name] = state.length;
    }
    return { type: OWN_FILES_FRAME, agent_id: agentId, files, limits: ownFilesLimits(cfg, agentId) };
}
export const NOTES_LOAD_CAPABILITY = "agent-notes-load";
export const NOTES_LOAD_FRAME = "agent.notes_load";
export async function notesLoadState(cfg, agentId, frameCortex, workspace = defaultWorkspace, io = defaultIo) {
    if (frameCortex !== undefined && parseCortex(frameCortex) === undefined)
        return "failed";
    const limits = ownFilesLimits(cfg, agentId);
    let total = 0;
    let cut = false;
    for (const [name, state] of await ownFileStates(workspace(cfg, agentId), io)) {
        if (name === "MEMORY.md")
            continue;
        if (state.kind === "failed")
            return "failed";
        if (state.kind !== "read")
            continue;
        total += state.length;
        if (state.length > (name === "USER.md" ? limits.user_md : limits.per_file))
            cut = true;
    }
    return cut || total > limits.total ? "cut" : undefined;
}
export function notesLoadFrame(eventId, agentId, state) {
    return { type: NOTES_LOAD_FRAME, event_id: eventId, agent_id: agentId, state };
}
