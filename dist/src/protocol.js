import { CORTEX_CAPABILITY, CORTEX_HABITS_CAPABILITY, CORTEX_TEACH_CAPABILITY, NOTES_LOAD_CAPABILITY } from "./agent-cortex.js";
import { DECISIONS_CAPABILITY } from "./decisions.js";
import { NEST_CAPABILITY } from "./agent-nest.js";
import { SILENT_FAILURES_CAPABILITY } from "./silent-failures.js";
export const CONNECTOR_PROTOCOL = "octopus-immutable-intents-v1";
export const CONNECTOR_PROTOCOL_HOST = "2026.9.7";
export const CONNECTOR_CAPABILITIES = ["outbound-receipt", "durable-ingress"];
export const SESSION_STATS_CAPABILITY = "session-stats";
export const LOG_BOOK_CAPABILITY = "log-book";
export const PROJECT_FOLDER_CAPABILITY = "project-folder";
export const CHANNEL_HISTORY_CAPABILITY = "channel-history";
export const TURN_SILENCE_CAPABILITY = "turn-silence";
export const SESSION_TITLE_CAPABILITY = "session-title";
export const GATEWAY_RESET_CAPABILITY = "gateway-reset";
export const SLASH_COMMANDS_CAPABILITY = "slash-commands";
export const MESSAGE_EDITED_CAPABILITY = "message-edited";
export const MACHINE_STATS_CAPABILITY = "machine-stats";
export const AGENT_WORK_CAPABILITY = "agent-work";
export const AGENT_USAGE_CAPABILITY = "agent-usage";
export const AGENT_APPROVALS_CAPABILITY = "agent-approvals";
export const RICH_PRESENTATION_CAPABILITY = "rich-presentation";
export const ASK_USER_CAPABILITY = "ask-user";
export const INBOUND_MEDIA_CAPABILITY = "inbound-media";
export const BACKUP_CAPABILITY = "agent-backup";
export const ANNOUNCEMENTS_CAPABILITY = "announcements";
export const FEEDBACK_CAPABILITY = "feedback";
export const SESSION_RESET_CAPABILITY = "session-reset";
export const CHANNEL_DIRECTORY_CAPABILITY = "channel-directory";
export { CORTEX_CAPABILITY };
export { CORTEX_TEACH_CAPABILITY };
export { NOTES_LOAD_CAPABILITY };
export { CORTEX_HABITS_CAPABILITY };
export const GATEWAY_STOP_CAPABILITY = "gateway-stop";
export const LIVE_CHECKLIST_CAPABILITY = "live_checklist";
export { NEST_CAPABILITY };
export const AGENT_UNAVAILABLE_CAPABILITY = "agent-unavailable";
export const GATEWAY_RESTART_DRAIN_CAPABILITY = "gateway-restart-drain";
export const MESSAGE_REACTION_CAPABILITY = "message-reaction";
export const AGENT_MODELS_CAPABILITY = "agent-models";
export const MESSAGE_CHECKLIST_CAPABILITY = "message-checklist";
export const MESSAGE_CHECKLIST_DONE_FRAME = "message.checklist.done";
export const MESSAGE_CHECKLIST_DONE_RESULT_FRAME = "message.checklist.done.result";
export const MESSAGE_COMPARE_CAPABILITY = "message-compare";
export const AGENT_FEEDBACK_CAPABILITY = "agent-feedback";
export const PLUGIN_UPDATE_NOTICE_CAPABILITY = "plugin_update_notice";
export const HELPER_CARDS_CAPABILITY = "helper_cards";
export { DECISIONS_CAPABILITY };
export const CLAIMS_CAPABILITY = "claims";
export const CLAIM_CHECK_FRAME = "claim.check";
export const CLAIM_STATUS_FRAME = "claim.status";
export const CLAIM_TAKE_FRAME = "claim.take";
export const CLAIM_TAKEN_FRAME = "claim.taken";
export const CLAIM_HELD_FRAME = "claim.held";
export const CLAIM_OUTSIDE_FRAME = "claim.outside";
export const PROMISE_REFUSED_FRAME = "promise.refused";
export { SILENT_FAILURES_CAPABILITY };
export const AGENT_ITEMS_CAPABILITY = "agent-items";
export const PROJECT_BRIEF_CAPABILITY = "project-brief";
export const LOG_SUMMARY_CAPABILITY = "log-summary";
export const AGENT_RESTARTS_CAPABILITY = "agent-restarts";
export const JOIN_ORG_CAPABILITY = "join_org_v1";
export const SESSION_GUARD_CAPABILITY = "session_guard_v1";
export const APPS_CAPABILITY = "apps";
export const OPTIONAL_CAPABILITIES = [
    LOG_BOOK_CAPABILITY, PROJECT_FOLDER_CAPABILITY, CHANNEL_HISTORY_CAPABILITY, TURN_SILENCE_CAPABILITY,
    SESSION_TITLE_CAPABILITY, GATEWAY_RESET_CAPABILITY, SLASH_COMMANDS_CAPABILITY, MESSAGE_EDITED_CAPABILITY,
    AGENT_WORK_CAPABILITY, RICH_PRESENTATION_CAPABILITY, ASK_USER_CAPABILITY,
    INBOUND_MEDIA_CAPABILITY, BACKUP_CAPABILITY, ANNOUNCEMENTS_CAPABILITY,
    FEEDBACK_CAPABILITY, SESSION_RESET_CAPABILITY, CHANNEL_DIRECTORY_CAPABILITY, CORTEX_CAPABILITY,
    CORTEX_TEACH_CAPABILITY, GATEWAY_STOP_CAPABILITY, LIVE_CHECKLIST_CAPABILITY, NEST_CAPABILITY,
    AGENT_UNAVAILABLE_CAPABILITY, GATEWAY_RESTART_DRAIN_CAPABILITY, MESSAGE_REACTION_CAPABILITY,
    AGENT_MODELS_CAPABILITY, MESSAGE_CHECKLIST_CAPABILITY, MESSAGE_COMPARE_CAPABILITY, AGENT_FEEDBACK_CAPABILITY,
    PLUGIN_UPDATE_NOTICE_CAPABILITY, HELPER_CARDS_CAPABILITY, NOTES_LOAD_CAPABILITY, CORTEX_HABITS_CAPABILITY,
    DECISIONS_CAPABILITY, CLAIMS_CAPABILITY, SILENT_FAILURES_CAPABILITY, AGENT_ITEMS_CAPABILITY, PROJECT_BRIEF_CAPABILITY,
    LOG_SUMMARY_CAPABILITY, JOIN_ORG_CAPABILITY, APPS_CAPABILITY,
];
export const PLUGIN_VERSION = "1.61.0";
export function negotiationFrame(openclawVersion) {
    return {
        type: "protocol.negotiate",
        protocol: CONNECTOR_PROTOCOL,
        host: CONNECTOR_PROTOCOL_HOST,
        capabilities: [...CONNECTOR_CAPABILITIES],
        optional_capabilities: [...OPTIONAL_CAPABILITIES],
        plugin_version: PLUGIN_VERSION,
        ...(openclawVersion ? { openclaw_version: openclawVersion } : {}),
    };
}
export function welcomeOffers(welcome, capability) {
    return welcome.capabilities.includes(capability);
}
export function assertProtocolWelcome(value) {
    if (!value || typeof value !== "object")
        throw new Error("Protocol welcome is not an object");
    const frame = value;
    const capabilities = Array.isArray(frame.capabilities) ? frame.capabilities : [];
    if (frame.type !== "welcome" ||
        frame.compatible !== true ||
        frame.protocol !== CONNECTOR_PROTOCOL ||
        frame.host !== CONNECTOR_PROTOCOL_HOST ||
        typeof frame.connector_id !== "string" ||
        !frame.connector_id ||
        !CONNECTOR_CAPABILITIES.every((capability) => capabilities.includes(capability))) {
        throw new Error("Backend did not return the exact negotiated connector contract");
    }
}
