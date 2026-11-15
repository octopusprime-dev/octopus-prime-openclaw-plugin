export const TASKS_TOOL = "octopus_tasks";
export const CALENDAR_TOOL = "octopus_calendar";
export const PROJECTS_TOOL = "octopus_projects";
export const REQUEST_FRAME = "work.request";
export const RESULT_FRAME = "work.result";
export const REJECTED_FRAME = "work.rejected";
const WHO = "A person or agent in this conversation, by name or ID: \"me\" is the person who asked you, "
    + "\"you\" is yourself.";
const PLACE = "conversation (default): this channel, or in a direct message only its people see it; project: "
    + "this conversation's project.";
const ZONE = "The IANA time zone the times are in (for example America/New_York, Europe/Madrid). Needed for a "
    + "wall time or a day; ask the person if you don't know theirs.";
const REMINDERS = { type: "array", items: { type: "integer", minimum: 1 }, maxItems: 5,
    description: "Reminders, in whole minutes before it (for example [10, 60])." };
const REPEAT_PROPERTIES = {
    frequency: { type: "string", enum: ["daily", "weekly", "monthly", "none"],
        description: "How often it repeats; none for no repeat." },
    weekdays: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 7,
        description: "weekly only: the days of the week it happens on, by name (monday or mon). The first time's day "
            + "is always one of them (for a task, it must be)." },
    until: { type: "string", description: "The last day it may happen on, YYYY-MM-DD. Not with count." },
    count: { type: "integer", minimum: 1, maximum: 1000, description: "How many times it happens in all. Not with until." },
};
const TASK_REPEAT = {
    type: ["object", "null"], properties: REPEAT_PROPERTIES, required: ["frequency"], additionalProperties: false,
    description: "create, update: how the task repeats from its due time (it needs a due time and timezone). For "
        + "update it is for this task and all future ones; null stops it.",
};
const EVENT_REPEAT = {
    type: ["object", "null"],
    properties: {
        ...REPEAT_PROPERTIES,
        every: { type: "integer", minimum: 1, maximum: 99, description: "Every so many days, weeks or months (1 by default)." },
    },
    required: ["frequency"], additionalProperties: false,
    description: "create, update: how the event repeats from its start, for example {\"frequency\": \"weekly\", "
        + "\"weekdays\": [\"tue\", \"thu\"], \"until\": \"2026-12-31\"}. For update, null stops it.",
};
const TASKS_OPENING = [
    "Use whenever a to-do comes up (\"remind me to\", \"we need to\", \"someone should\") or someone asks about tasks:",
    "create it and say its ID back; do not just agree in prose.",
    "create: a task for the person who asked (or someone else in this conversation, or yourself), with an optional",
    "due time, and repeating if asked; it shows as created by you.",
];
const TASKS_CHANGES = [
    "update: mark a task done, in progress, open again or cancelled, change its due time, assignee, title, notes,",
    "priority, category, reminders or how it repeats.",
    "assignees: who does it, up to 10; lead: the one who answers for it (the first when left out).",
    "Everyone assigned gets its reminders.",
    "comment: add a comment in the task's thread when its thread is in this conversation.",
];
const TASKS_CLOSING = "You act with the permissions of the person who asked you; tasks are never deleted, only cancelled.";
export const TASKS_TOOL_DESCRIPTION = [...TASKS_OPENING, ...TASKS_CHANGES, TASKS_CLOSING].join(" ");
export const TASKS_PARAMETERS = {
    type: "object",
    properties: {
        action: { type: "string", enum: ["create", "list", "update", "comment"],
            description: "create a task, list tasks, update one, or comment on one." },
        title: { type: "string", description: "create, update: the task's title (up to 200 characters)." },
        notes: { type: ["string", "null"], description: "create, update: more about the task. For update, null takes "
                + "the notes away." },
        due: { type: "string", description: "create, update: when it is due: YYYY-MM-DDTHH:MM in timezone, a day "
                + "YYYY-MM-DD (due at its end), or an instant with its UTC offset. Give the time whenever the person said "
                + "one; a day alone only when no time was meant. For update, null takes the due time away." },
        timezone: { type: "string", description: ZONE },
        assignee: { type: "string", description: `create, update: who does it. ${WHO} For create, "me" when left out.` },
        assignees: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 10,
            description: "create, update: names as for assignee, instead of it. For update, replaces the assignees." },
        lead: { type: "string", description: "create, update: one of the assignees. For update, alone, it changes only "
                + "the lead." },
        place: { type: "string", enum: ["conversation", "project"], description: `create: where it belongs. ${PLACE}` },
        priority: { type: "string", enum: ["low", "normal", "high"], description: "create, update: its priority." },
        category: { type: ["string", "null"], description: "create, update: one of the organization's task "
                + "categories, by name. For update, null takes it away." },
        reminders: { ...REMINDERS, description: "create, update: reminders, in whole minutes before it is due." },
        repeat: TASK_REPEAT,
        scope: { type: "string", enum: ["conversation", "project", "agent", "person"],
            description: "list: this conversation's tasks (default), its project's, those given to you, or those given "
                + "to the person who asked." },
        status: { type: "string", enum: ["active", "open", "in_progress", "done", "cancelled", "any"],
            description: "list: which to list (active, the default, is open and in progress). update: the new status "
                + "(open, in_progress, done or cancelled)." },
        limit: { type: "integer", minimum: 1, maximum: 50, description: "list: at most this many (20 by default)." },
        task_id: { type: "string", description: "update, comment: the task's ID (task_...)." },
        text: { type: "string", description: "comment: what to say in the task's thread." },
    },
    required: ["action"],
    additionalProperties: false,
};
const CALENDAR_OPENING = [
    "Use whenever a meeting, a call or anything else at a set time is agreed or asked for: put it on the calendar",
    "(list first to check for clashes); do not just confirm it in prose.",
    "create: an event organized by the person who asked, with people and agents of this conversation invited; it",
    "shows as created by you. Invite a person only when they must be there.",
];
const CALENDAR_CLOSING = [
    "update or cancel: only events you created. Events are never deleted, only cancelled.",
    "respond: answer an event the person who asked is invited to, for them.",
    "You act with the permissions of the person who asked you.",
];
export const CALENDAR_TOOL_DESCRIPTION = [...CALENDAR_OPENING, ...CALENDAR_CLOSING].join(" ");
export const CALENDAR_PARAMETERS = {
    type: "object",
    properties: {
        action: { type: "string", enum: ["create", "list", "update", "cancel", "respond"],
            description: "create an event, list events, update or cancel one you created, or respond to one for the "
                + "person who asked." },
        title: { type: "string", description: "create, update: the event's title." },
        start: { type: "string", description: "create, update: when it starts, YYYY-MM-DDTHH:MM in timezone (a day "
                + "YYYY-MM-DD when all_day). list: the first day (YYYY-MM-DD) or an instant with its UTC offset." },
        end: { type: "string", description: "create, update: when it ends, as start (the last day when all_day). "
                + "list: the last day, included, or an instant." },
        all_day: { type: "boolean", description: "create, update: an all-day event." },
        timezone: { type: "string", description: ZONE },
        description: { type: "string", description: "create, update: what it is about." },
        location: { type: "string", description: "create, update: where it is." },
        meeting_link: { type: ["string", "null"], description: "create, update: a web address to join it (https://...). "
                + "For update, null takes it away." },
        attendees: { type: "array", items: { type: "string" }, maxItems: 20,
            description: `create, update: who is invited. ${WHO} The person who asked organizes it.` },
        reminders: REMINDERS,
        repeat: EVENT_REPEAT,
        place: { type: "string", enum: ["conversation", "project"], description: `create: where it belongs. ${PLACE}` },
        scope: { type: "string", enum: ["conversation", "project", "person"],
            description: "list: this conversation's events (default), its project's, or the person who asked's." },
        event_id: { type: "string", description: "update, cancel, respond: the event's ID (cev_...)." },
        response: { type: "string", enum: ["going", "maybe", "no"],
            description: "respond: the answer of the person who asked." },
    },
    required: ["action"],
    additionalProperties: false,
};
export const PROJECTS_TOOL_DESCRIPTION = [
    "Create projects in Octopus Prime when someone asks, or list the projects you are in.",
    "create: a project with the person who asked and you in it, with its usual starter channels. Only an Owner,",
    "Admin or Manager of the organization may have one created; if the person who asked may not, tell them so.",
    "list: also says which projects are on hold.",
    "make_live: bring a project that is on hold back to Live projects. Do it only after the person who asked has",
    "said yes in this conversation: offer it, ask them, and act only on their yes.",
    "Nothing here can put a project on hold.",
    "add_member: add a person to this project (or the project you name), so they are in all its channels. You act",
    "with the rights of the person who asked: only an Owner, an Admin or the project's creator may. The person who",
    "asked confirms first.",
].join(" ");
export const PROJECTS_PARAMETERS = {
    type: "object",
    properties: {
        action: { type: "string", enum: ["create", "list", "make_live", "add_member"],
            description: "create a project, list yours, make one that is on hold live again (only after the person "
                + "who asked said yes), or add a person to one." },
        name: { type: "string", description: "create: the project's name (up to 80 characters)." },
        description: { type: "string", description: "create: what the project is (up to 500 characters)." },
        project_id: { type: "string", maxLength: 128, description: "make_live: the project's ID (prj_...)." },
        project: { type: "string", maxLength: 128, description: "add_member: its name or ID; left out, this one's." },
        person: { type: "string", maxLength: 200, description: "add_member: who, by name or ID." },
        role: { type: "string", enum: ["member", "owner"] },
    },
    required: ["action"],
    additionalProperties: false,
};
export const SHELF_SENTENCE = "Use status shelved for something with no date: it goes on the person's Shelf with no owner and no card, in a group chat too, and they pick an owner later.";
export const ASK_DESCRIPTION = "Ask the person first with a card they can edit and answer Yes, Shelf it (keep it for someday) or No: use it whenever you are not sure they want it, and always for money, messages to other people or someone else's things. Suggest the owners (you, them, or other people and agents here) and whether it is a task or an event; they can change both. Put everything in one card: the title, a short description, suggested owners and a date if there is one. Up to five cards show at once; the rest wait in line and appear as the person answers.";
export const CHECK_DESCRIPTION = "Check a task or event before you act on it or on a reminder: it tells you if it is already handled or decided and what to do next.";
export const CLOSE_ASK_DESCRIPTION = "When an ask you made is answered elsewhere, superseded, or no longer matters, close it with close_ask. Its card then says it is no longer needed.";
export const TASKS_ITEMS_TOOL_DESCRIPTION = [
    ...TASKS_OPENING, SHELF_SENTENCE, ...TASKS_CHANGES, `ask: ${ASK_DESCRIPTION}`, CLOSE_ASK_DESCRIPTION,
    `check: ${CHECK_DESCRIPTION}`, TASKS_CLOSING,
].join(" ");
const INVOLVES = { type: "array", items: { type: "string", enum: ["money", "message_others", "others_things"] },
    maxItems: 3 };
const INVOLVES_SAYS = "say when it spends money, messages other people or touches someone else's things.";
export const TASKS_ITEMS_PARAMETERS = {
    ...TASKS_PARAMETERS,
    properties: {
        ...TASKS_PARAMETERS.properties,
        action: { type: "string", enum: ["create", "list", "update", "comment", "ask", "close_ask", "check"],
            description: "create a task, list tasks, update one, comment on one, ask the person first with a card, "
                + "close an ask you made, or check one before you act." },
        title: { type: "string", description: "create, update, ask: the title (up to 200 characters)." },
        notes: { type: ["string", "null"], description: "create, update: more about the task; ask: a short description "
                + "they can edit. For update, null takes the notes away." },
        status: { type: "string", enum: ["active", "open", "in_progress", "done", "cancelled", "any", "shelved"],
            description: "list: which to list (active, the default, is open and in progress). update: the new status "
                + "(open, in_progress, done or cancelled). create: shelved only." },
        mode: { type: "string", enum: ["quiet"], description: "create, update: quiet for your own task: you are its owner "
                + "and nobody is notified." },
        involves: { ...INVOLVES, description: `create, update, ask: ${INVOLVES_SAYS}` },
        note: { type: "string", description: "update: with done or cancelled, a short note on why (up to 300 characters)." },
        type: { type: "string", enum: ["task", "event"], description: "ask: a task or an event (an event needs at)." },
        at: { type: "string", description: "ask: when, as due: a task's due time or an event's start." },
        duration_min: { type: "integer", minimum: 5, maximum: 1440, description: "ask: an event's length in minutes "
                + "(30 by default)." },
        owners: { type: "array", items: { type: "string" }, maxItems: 10, description: "ask: your suggestion for who "
                + "should own it (you, them, or other people and agents here); they confirm or change it. \"me\" is you, "
                + "\"you\" is the person you are answering, else the ID of a person or agent here." },
        task_id: { type: "string", description: "update, comment, check: the task's ID (task_...)." },
        event_id: { type: "string", description: "check: an event's ID (cev_...), instead of task_id." },
        card_id: { type: "string", description: "close_ask: the ask card's ID, from its answer (pc_...)." },
    },
};
const CALENDAR_FOLLOW_UP_SENTENCES = "For your own follow-ups, create the event with mode quiet: it is yours and "
    + "shows on your calendar, not the person's, and nobody is told. Put \"me\" in attendees only when the person who "
    + "asked must be there; then it is on their calendar too and they get its reminders. Invite anyone else only when "
    + "they must be there.";
export const CALENDAR_ITEMS_TOOL_DESCRIPTION = [...CALENDAR_OPENING, CALENDAR_FOLLOW_UP_SENTENCES, ...CALENDAR_CLOSING]
    .join(" ");
export const CALENDAR_ITEMS_PARAMETERS = {
    ...CALENDAR_PARAMETERS,
    properties: {
        ...CALENDAR_PARAMETERS.properties,
        attendees: { ...CALENDAR_PARAMETERS.properties.attendees,
            description: `${CALENDAR_PARAMETERS.properties.attendees.description} On your own (quiet) event they are on it `
                + "only when you name \"me\"." },
        scope: { type: "string", enum: ["conversation", "project", "person", "agent"],
            description: "list: this conversation's events (default), its project's, the person who asked's, or yours "
                + "(agent: your own events and those you are invited to)." },
        mode: { type: "string", enum: ["quiet"], description: "create, update: quiet for your own event, such as a "
                + "follow-up: you are its owner, it shows on your calendar and not the person's, and nobody is notified." },
        involves: { ...INVOLVES, description: `create, update: ${INVOLVES_SAYS}` },
    },
};
const ARGUMENTS = {
    tasks: ["title", "notes", "due", "timezone", "assignee", "assignees", "lead", "place", "priority", "category",
        "reminders", "repeat", "scope", "status", "limit", "task_id", "text"],
    calendar: ["title", "start", "end", "all_day", "timezone", "description", "location", "meeting_link", "attendees",
        "reminders", "repeat", "place", "scope", "event_id", "response"],
    projects: ["name", "description", "project_id", "project", "person", "role"],
};
const ACTIONS = {
    tasks: ["create", "list", "update", "comment"],
    calendar: ["create", "list", "update", "cancel", "respond"],
    projects: ["create", "list", "make_live", "add_member"],
};
const ITEM_ARGUMENTS = {
    tasks: ["mode", "involves", "note", "type", "at", "duration_min", "owners", "event_id"],
    calendar: ["mode", "involves"],
    projects: [],
};
const ITEM_ACTIONS = {
    tasks: ["ask", "close_ask", "check"], calendar: [], projects: [],
};
const CLOSE_ASK_ARGUMENTS = ["card_id"];
export function usesItems(request) {
    const { tool, action, args } = request;
    return ITEM_ACTIONS[tool].includes(action) || ITEM_ARGUMENTS[tool].some((key) => Object.hasOwn(args, key))
        || (tool === "tasks" && action === "create" && args.status === "shelved");
}
export function workRequest(session, tool, params, items = false) {
    const given = (params && typeof params === "object" ? params : {});
    const actions = items ? [...ACTIONS[tool], ...ITEM_ACTIONS[tool]] : ACTIONS[tool];
    if (typeof given.action !== "string" || !actions.includes(given.action)) {
        throw new Error(`action must be one of: ${actions.join(", ")}`);
    }
    if (tool === "projects" && given.action === "make_live"
        && (typeof given.project_id !== "string" || !given.project_id.trim())) {
        throw new Error("make_live needs the project's ID (project_id)");
    }
    const named = (value) => typeof value === "string" && value.trim() !== "";
    if (tool === "projects" && given.action === "add_member" && !named(given.person)) {
        throw new Error("add_member needs the person to add (person)");
    }
    if (tool === "tasks" && given.action === "check" && named(given.task_id) === named(given.event_id)) {
        throw new Error("check needs a task's ID (task_id) or an event's (event_id), one of them");
    }
    const closing = tool === "tasks" && given.action === "close_ask";
    if (closing && !named(given.card_id))
        throw new Error("close_ask needs the ask card's ID (card_id)");
    const args = {};
    const keys = closing ? CLOSE_ASK_ARGUMENTS : items ? [...ARGUMENTS[tool], ...ITEM_ARGUMENTS[tool]] : ARGUMENTS[tool];
    for (const key of keys) {
        if (Object.hasOwn(given, key) && given[key] !== undefined)
            args[key] = given[key];
    }
    return {
        type: REQUEST_FRAME, channel_id: session.channelId, agent_id: session.agentId, event_id: session.eventId,
        tool, action: given.action, args,
    };
}
const REFUSALS = {
    invalid_request: "Octopus Prime did not understand the request.",
    unavailable: "This is not available to you here: you must be an agent in this conversation, shared with the "
        + "person who asked you.",
    no_person: "Only a person's request can create or change tasks, events or projects.",
    stale_turn: "The message you are answering is too old to act on; ask the person to ask again.",
    not_allowed: "The person who asked you is not allowed to do that in Octopus Prime.",
    not_found: "There is no such task, event or project where you are.",
    not_own_event: "You can change or cancel only the events you created.",
    no_thread: "That task's thread is not in this conversation.",
    not_addressed: "You can comment in a thread only where you were @mentioned or replied to, or on a task that is yours.",
    refused: "Octopus Prime refused it.",
    rate_limited: "You created enough tasks, events and projects for now; try again later.",
    busy: "Octopus Prime could not do that just now. Try again in a moment.",
    already_declined: "They said no to this before. Don't ask again.",
    too_many: "Wait for an answer to your other questions first.",
};
export const ITEM_WORDS = {
    asked: "Sent. They'll see the card and answer.",
    queued: "Queued: it will show when the person has answered the others.",
    closed: "Closed. The card now says it's no longer needed.",
    merged: "Already on the Shelf; I added your words to it.",
    dated: "It has a date, so it's a normal task.",
    ownersLeftOff: "It has no owner yet: they pick one later.",
};
export const CHECK_WORDS = {
    close: "Already handled: close it with a short note and say nothing.",
    do: "Not handled yet: go ahead.",
    ask_librarian: "Not sure yet: read the related decisions, ask the Librarian if needed, then decide.",
};
export function refusalMessage(reason, detail) {
    const said = typeof detail === "string" && detail.trim() ? detail.trim() : "";
    if (said)
        return said;
    return Object.hasOwn(REFUSALS, reason) ? REFUSALS[reason] : "Octopus Prime refused the request.";
}
const isRecord = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const SPACES = /\s+/gu;
const oneLine = (value) => (typeof value === "string" ? value.replace(SPACES, " ").trim() : "");
const quoted = (value) => JSON.stringify(oneLine(value));
function utc(time) {
    const parsed = typeof time === "string" ? Date.parse(time) : Number.NaN;
    if (!Number.isFinite(parsed))
        return oneLine(time) || "no time";
    const iso = new Date(parsed).toISOString();
    return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function dayWords(day) {
    const match = typeof day === "string" ? /^\d{4}-(\d{2})-(\d{2})$/u.exec(day) : null;
    const month = match ? MONTHS[Number(match[1]) - 1] : undefined;
    return match && month ? `${month} ${Number(match[2])}` : undefined;
}
function requestZone(request) {
    const zone = typeof request.args?.timezone === "string" ? request.args.timezone.trim() : "";
    if (!zone)
        return undefined;
    try {
        new Intl.DateTimeFormat("en-US", { timeZone: zone });
        return zone;
    }
    catch {
        return undefined;
    }
}
function inZone(time, zone) {
    const parsed = typeof time === "string" ? Date.parse(time) : Number.NaN;
    if (!zone || !Number.isFinite(parsed))
        return utc(time);
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
        hourCycle: "h23",
    }).formatToParts(new Date(parsed));
    const part = (type) => parts.find((one) => one.type === type)?.value ?? "";
    return `${part("year")}-${part("month")}-${part("day")} ${part("hour")}:${part("minute")} (${zone})`;
}
function dueWords(task, zone) {
    if (task.due_has_time === false) {
        const day = dayWords(task.due_day) ?? dayWords(typeof task.due_at === "string" ? task.due_at.slice(0, 10) : "");
        if (day)
            return `${day} (no time)`;
    }
    return inZone(task.due_at, zone);
}
function where(request, item) {
    if (item.channel_id)
        return item.channel_id === request.channel_id ? "it is in this conversation" : "it is in a channel";
    if (item.project_id)
        return "it is in the project, not in one of its channels";
    return "only the people on it see it";
}
function taskLine(task, zone) {
    const assignee = isRecord(task.assignee) ? task.assignee : {};
    const parts = [`${quoted(task.title)} (ID ${oneLine(task.task_id)})`, oneLine(task.status) || "open"];
    const others = Array.isArray(task.assignees) ? task.assignees.filter(isRecord) : [];
    if (others.length > 1) {
        const said = others.map((one) => `${oneLine(one.name)}${one.type === "agent" ? " (agent)" : ""}`);
        parts.push(`for ${said.join(", ")}, led by ${said[0]}`);
    }
    else if (assignee.name)
        parts.push(`for ${oneLine(assignee.name)}${assignee.type === "agent" ? " (agent)" : ""}`);
    if (task.due_at)
        parts.push(`due ${dueWords(task, zone)}${task.overdue ? ", overdue" : ""}`);
    if (task.priority && task.priority !== "normal")
        parts.push(`${oneLine(task.priority)} priority`);
    if (task.category)
        parts.push(`category ${quoted(task.category)}`);
    if (task.repeats)
        parts.push(`repeats ${oneLine(task.repeats)}`);
    const made = isRecord(task.created_by_agent) ? task.created_by_agent : undefined;
    if (made?.name)
        parts.push(`created by ${oneLine(made.name)}`);
    return parts.join(", ");
}
function eventLine(event) {
    const when = event.all_day
        ? `${oneLine(event.start_local)} to ${oneLine(event.end_local)}, all day (${oneLine(event.timezone)})`
        : `${oneLine(event.start_local)} to ${oneLine(event.end_local)} ${oneLine(event.timezone)} (${utc(event.start)} `
            + `to ${utc(event.end)})`;
    const parts = [`${quoted(event.title)} (ID ${oneLine(event.event_id)})`, when];
    if (event.repeats)
        parts.push(`repeats ${oneLine(event.repeats)}`);
    if (event.location)
        parts.push(`at ${quoted(event.location)}`);
    if (event.meeting_link)
        parts.push(`link ${quoted(event.meeting_link)}`);
    const people = Array.isArray(event.people) ? event.people.filter(isRecord) : [];
    if (people.length)
        parts.push(`people: ${people.map((p) => `${oneLine(p.name) || "Member"} (${oneLine(p.response)})`).join(", ")}`);
    const agents = Array.isArray(event.agents) ? event.agents.map(oneLine).filter(Boolean) : [];
    if (agents.length)
        parts.push(`agents: ${agents.join(", ")}`);
    if (event.cancelled === true)
        parts.push("CANCELLED");
    return parts.join(", ");
}
function projectLine(project) {
    const channels = Array.isArray(project.channels)
        ? project.channels.filter(isRecord).map((channel) => `#${oneLine(channel.name)}`).join(", ") : "";
    return `${quoted(project.name)} (ID ${oneLine(project.project_id)})${channels ? `, channels ${channels}` : ""}`;
}
const listedProjectLine = (project) => `${projectLine(project)}${project.on_hold === true ? " — on hold" : ""}`;
const UNREADABLE = "Backend sent an answer to the request that could not be read";
const NOT_SET = " Octopus Prime did not set the repeat: this server does not offer repeats yet. Tell the person.";
function notSet(request, item) {
    const asked = request.args.repeat;
    const wanted = isRecord(asked) && asked.frequency !== "none";
    return wanted && !Object.hasOwn(item, "repeats") ? NOT_SET : "";
}
function checkText(check) {
    if (!isRecord(check))
        throw new Error(UNREADABLE);
    const next = typeof check.next === "string" && Object.hasOwn(CHECK_WORDS, check.next)
        ? CHECK_WORDS[check.next] : oneLine(check.what_to_do);
    if (!next)
        throw new Error(UNREADABLE);
    const lines = [next];
    const linked = Array.isArray(check.linked) ? check.linked.filter(isRecord) : [];
    if (linked.length) {
        lines.push(`Linked: ${linked.map((card) => `${quoted(card.title)} (${oneLine(card.kind)}, ${oneLine(card.state)})`).join("; ")}`);
    }
    const decisions = Array.isArray(check.decisions) ? check.decisions.filter(isRecord) : [];
    for (const decision of decisions)
        lines.push(`Decision ${oneLine(decision.id)}: ${quoted(decision.text)}`);
    return lines.join("\n");
}
function createdTaskText(request, frame, task) {
    if (typeof frame.merged_into === "string" && frame.merged_into)
        return `${ITEM_WORDS.merged} ${taskLine(task, requestZone(request))}.`;
    return `Created task ${taskLine(task, requestZone(request))}; ${where(request, task)}.`
        + (frame.became_dated === true ? ` ${ITEM_WORDS.dated}` : "")
        + (frame.owners_left_off === true ? ` ${ITEM_WORDS.ownersLeftOff}` : "");
}
const cardNamed = (frame) => (typeof frame.card_id === "string" && frame.card_id ? ` Card ID: ${oneLine(frame.card_id)}.` : "");
export function workToolResult(request, frame) {
    const { tool, action } = request;
    let text;
    if ((tool === "tasks" || tool === "calendar") && frame.converted_to_ask === true) {
        text = (oneLine(frame.detail) || ITEM_WORDS.asked) + cardNamed(frame);
    }
    else if (tool === "tasks" && action === "ask") {
        if (typeof frame.card_id !== "string" || !frame.card_id)
            throw new Error(UNREADABLE);
        text = (frame.state === "queued" ? oneLine(frame.detail) || ITEM_WORDS.queued : ITEM_WORDS.asked) + cardNamed(frame);
    }
    else if (tool === "tasks" && action === "close_ask") {
        if (typeof frame.card_id !== "string" || !frame.card_id)
            throw new Error(UNREADABLE);
        text = ITEM_WORDS.closed;
    }
    else if (tool === "tasks" && action === "check") {
        text = checkText(frame.check);
    }
    else if (tool === "tasks") {
        if (action === "list") {
            if (!Array.isArray(frame.tasks))
                throw new Error(UNREADABLE);
            const tasks = frame.tasks.filter(isRecord);
            text = tasks.length
                ? [`${tasks.length} task${tasks.length === 1 ? "" : "s"}:`, ...tasks.map((task) => `- ${taskLine(task, requestZone(request))}`)].join("\n")
                : "No tasks matched.";
            if (frame.truncated === true)
                text += "\nThere are more; narrow the list.";
        }
        else if (action === "comment") {
            if (typeof frame.message_id !== "string")
                throw new Error(UNREADABLE);
            text = `Commented in the thread of task ${oneLine(frame.task_id)}.`;
        }
        else {
            if (!isRecord(frame.task))
                throw new Error(UNREADABLE);
            text = (action === "create" ? createdTaskText(request, frame, frame.task)
                : `Updated task ${taskLine(frame.task, requestZone(request))}; ${where(request, frame.task)}.`) + notSet(request, frame.task);
        }
    }
    else if (tool === "calendar") {
        if (action === "list") {
            if (!Array.isArray(frame.events))
                throw new Error(UNREADABLE);
            const events = frame.events.filter(isRecord);
            text = events.length
                ? [`${events.length} event${events.length === 1 ? "" : "s"} from ${utc(frame.start)} to ${utc(frame.end)}:`,
                    ...events.map((event) => `- ${eventLine(event)}`)].join("\n")
                : `No events from ${utc(frame.start)} to ${utc(frame.end)}.`;
            if (frame.truncated === true)
                text += "\nThere are more; ask for a shorter range.";
        }
        else {
            if (!isRecord(frame.event))
                throw new Error(UNREADABLE);
            if (action === "respond") {
                text = `Answered ${quoted(frame.response)} for the person who asked to event ${eventLine(frame.event)}.`;
            }
            else {
                const done = { create: "Created event", update: "Updated event", cancel: "Cancelled event" }[action] ?? "Event";
                text = `${done} ${eventLine(frame.event)}; ${where(request, frame.event)}.` + notSet(request, frame.event);
            }
        }
    }
    else if (action === "list") {
        if (!Array.isArray(frame.projects))
            throw new Error(UNREADABLE);
        const projects = frame.projects.filter(isRecord);
        text = projects.length
            ? [`${projects.length} project${projects.length === 1 ? "" : "s"} you are in:`,
                ...projects.map((project) => `- ${listedProjectLine(project)}`)].join("\n")
            : "You are in no project of this organization that the person who asked is in too.";
    }
    else if (action === "make_live") {
        if (!isRecord(frame.project))
            throw new Error(UNREADABLE);
        const project = frame.project;
        const named = `${quoted(project.name)} (ID ${oneLine(project.project_id)})`;
        text = project.was_on_hold === false
            ? `Project ${named} was already live.`
            : `Made project ${named} live again; it is back in Live projects.`;
    }
    else if (action === "add_member") {
        if (typeof frame.card_id !== "string" || !frame.card_id)
            throw new Error(UNREADABLE);
        text = ITEM_WORDS.asked;
    }
    else {
        if (!isRecord(frame.project))
            throw new Error(UNREADABLE);
        text = `Created project ${projectLine(frame.project)}, with the person who asked`
            + (frame.project.agent_added === false ? "; you could not be added to all of its channels." : " and you in it.");
    }
    const { type: _type, outbound_id: _outbound, ...answer } = frame;
    return { content: [{ type: "text", text }], details: { ok: true, ...answer, tool, action } };
}
export function refusedToolResult(request, reason, detail, code) {
    return {
        content: [{ type: "text", text: refusalMessage(reason, detail) }],
        details: {
            ok: false, tool: request.tool, action: request.action, reason,
            ...(typeof code === "string" && code ? { code } : {}),
        },
    };
}
