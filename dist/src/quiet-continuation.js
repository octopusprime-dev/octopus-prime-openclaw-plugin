import { CHANNEL_HISTORY_TOOL } from "./channel-history.js";
import { LOG_BOOK_TOOL } from "./log-book.js";
import { parseRecentMessages, recentForAgent } from "./session-reset.js";
export const QUIET_PROJECT_INSTRUCTION = "This turn carries earlier work over to a fresh session. Nobody sees it "
    + "or your answer. Read the Project Log (CONTEXT.md and MILESTONES.md) and the earlier session's last messages "
    + "below, then answer with one short line confirming you read them: no recap, no next steps, no questions.";
export const QUIET_SUMMARY_INSTRUCTION = "This turn carries earlier work over to a fresh session. Nobody sees it "
    + "or your answer. Read the summary in this message and the earlier session's last messages below, then answer "
    + "with one short line confirming you read them: no recap, no next steps, no questions.";
export const LOOK_IT_UP = "Later, when the person refers to something that is not in view, look it up before you "
    + "guess or ask them again: ask the Librarian if you have it (it checks the project first, then the nests), "
    + `otherwise read the Project Log with ${LOG_BOOK_TOOL} and this conversation with ${CHANNEL_HISTORY_TOOL}.`;
export function parseContinuationRecent(quiet, raw) {
    if (quiet !== true)
        return undefined;
    return parseRecentMessages(raw) ?? [];
}
export function quietContinuation(frame) {
    if (frame.session_continuation !== true || !frame.continuation_recent)
        return undefined;
    const instruction = frame.project_id ? QUIET_PROJECT_INSTRUCTION : QUIET_SUMMARY_INSTRUCTION;
    return {
        label: "Octopus Prime session continuation",
        source: "octopus-prime",
        type: "session_continuation",
        payload: {
            instruction: `${instruction} ${LOOK_IT_UP}`,
            quiet: true,
            recent_messages: recentForAgent(frame.continuation_recent),
        },
    };
}
