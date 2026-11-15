import { sharedMap } from "./shared-state.js";
import { estimateTokens, TURN_BUDGETS } from "./turn-budget.js";
export const PROJECT_BRIEF_LABEL = "Octopus Prime project brief";
export const BRIEF_OPEN = "<project-brief>";
export const BRIEF_CLOSE = "</project-brief>";
export const BRIEF_MORE = "More is in the project's Decisions, Tasks and Project Log.";
export const BRIEF_REFERENCE = "Same project brief as earlier in this session; nothing in it changed.";
const TAGS = /<\/?\s*project-brief[^>]*>?/giu;
const HIDDEN = /\p{C}/gu;
const VERSION = /^[A-Za-z0-9_.-]{1,64}$/u;
const LABEL_MAX_CHARS = 120;
const TEXT_MAX_CHARS = 16_000;
const LINE_MAX_CHARS = 400;
export function parseProjectBrief(value) {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return undefined;
    const { version, label, text } = value;
    if (typeof version !== "string" || !VERSION.test(version) || typeof label !== "string"
        || typeof text !== "string" || !text.trim() || text.length > TEXT_MAX_CHARS)
        return undefined;
    const shown = oneLine(label).slice(0, LABEL_MAX_CHARS).trim();
    return shown ? { version, label: shown, text } : undefined;
}
const oneLine = (value) => value.replace(TAGS, " ").replace(HIDDEN, " ").replace(/\s+/gu, " ").trim();
export function briefLines(text) {
    const lines = text.split(/\r\n|\r|\n/u).map((line) => oneLine(line).slice(0, LINE_MAX_CHARS)).filter(Boolean);
    const fits = (inner) => estimateTokens([BRIEF_OPEN, ...inner, BRIEF_CLOSE].join("\n")) <= TURN_BUDGETS.projectBrief;
    if (fits(lines))
        return [BRIEF_OPEN, ...lines, BRIEF_CLOSE];
    const kept = lines.filter((line) => line !== BRIEF_MORE);
    while (kept.length > 1 && !fits([...kept, BRIEF_MORE]))
        kept.pop();
    return [BRIEF_OPEN, ...kept, BRIEF_MORE, BRIEF_CLOSE];
}
const givenWhole = sharedMap("projectBriefs");
const GIVEN_MAX = 1_000;
const keyOf = (sessionKey) => sessionKey.trim().toLowerCase();
export function projectBriefBlock(brief, sessionKey, session) {
    if (!brief)
        return undefined;
    const key = keyOf(sessionKey);
    const given = givenWhole.get(key);
    const label = `${PROJECT_BRIEF_LABEL} (${brief.label})`;
    if (!session.newSession && given?.version === brief.version
        && (given.sessionId === undefined || given.sessionId === session.sessionId)) {
        if (session.sessionId)
            givenWhole.set(key, { version: brief.version, sessionId: session.sessionId });
        return {
            label, source: "octopus-prime", type: "project_brief",
            payload: { version: brief.version, reference: BRIEF_REFERENCE },
        };
    }
    givenWhole.delete(key);
    givenWhole.set(key, { version: brief.version, ...(session.newSession || !session.sessionId ? {} : { sessionId: session.sessionId }) });
    while (givenWhole.size > GIVEN_MAX)
        givenWhole.delete(givenWhole.keys().next().value);
    return {
        label, source: "octopus-prime", type: "project_brief",
        payload: { version: brief.version, lines: briefLines(brief.text) },
    };
}
export function forgetProjectBriefs() {
    givenWhole.clear();
}
