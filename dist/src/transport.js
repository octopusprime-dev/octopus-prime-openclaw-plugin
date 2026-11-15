import { createHash, randomUUID } from "node:crypto";
import WebSocket from "ws";
import { createIngressOrigin } from "./ingress-origin.js";
import { accountAgentIds, accountEnabled, accountSection, DEFAULT_ACCOUNT_ID, listConnectorAccountIds, logPrefix, normalizeAccountId, } from "./accounts.js";
import { resolvePinnedRuntimeConfig, sameRuntimeBinding, } from "./runtime-config.js";
import { resolveAgentIdentity } from "openclaw/plugin-sdk/agent-runtime";
import { resolveApprovalOverGateway } from "openclaw/plugin-sdk/approval-gateway-runtime";
import { isApprovalNotFoundError, PlatformMessageNotDispatchedError } from "openclaw/plugin-sdk/error-runtime";
import { questionGatewayRuntime } from "openclaw/plugin-sdk/question-gateway-runtime";
import { CORTEX_HABITS_FRAME, CORTEX_HABITS_RESULT, CORTEX_UNAVAILABLE, HABITS_UNAVAILABLE, isCortexFrame, isHabitsFrame, notesLoadFrame, notesLoadState, OWN_FILES_EVERY_MS, ownFilesFrame, } from "./agent-cortex.js";
import { isNestFrame, NEST_UNAVAILABLE } from "./agent-nest.js";
import { DECISIONS_CAPABILITY, DECISIONS_UNAVAILABLE, isDecisionsFrame } from "./decisions.js";
import { REJECTED_FRAME as WORK_REJECTED, RESULT_FRAME as WORK_RESULT, usesItems, } from "./agent-work.js";
import { CHECK_RESULT as APPROVAL_CHECK_RESULT, CONFIG_FRAME as APPROVALS_CONFIG, DECIDE_FRAME as APPROVAL_DECIDE, HELLO_FRAME as APPROVALS_HELLO, REQUEST_REJECTED as APPROVAL_REJECTED, REQUEST_RESULT as APPROVAL_RESULT, configEnabled, decideApproval, setApprovalChecks, setApprovalsEnabled, } from "./approvals.js";
import { postBackupFrame, RUN_FRAME as BACKUP_RUN_FRAME } from "./backup.js";
import { createGatewayBackup } from "./backup-gateway.js";
import { REJECTED_FRAME as HISTORY_REJECTED, RESULT_FRAME as HISTORY_RESULT, } from "./channel-history.js";
import { FLUSH_WAIT_MS, REJECTED_FRAME as RESET_REJECTED, RESET_FRAME, RESULT_FRAME as RESET_RESULT, ALLOW_COMMAND, STATUS_FRAME as RESET_STATUS, STATUS_GIVE_UP_MS, STATUS_LOOK_MS, STATUS_REPEAT_MS, markResetPending, pendingResetId, requestGatewayRestart, requestGatewayRestartNow, resetRequestId, takeReset, takeResetNow, DRAIN_DEBOUNCE_MS, DRAIN_LOOK_MS, GatewayRestartingError, SESSIONS_MAX, activityLabel, beginDrain, currentDrain, drainAdmits, drainWaitMs, endDrain, resetMode, takeForcedRestart, } from "./gateway-reset.js";
import { RESULT_FRAME as RESTART_RESULT } from "./gateway-restart.js";
import { ANSWER_WAIT_MS as APPS_ANSWER_WAIT_MS, REJECTED_FRAME as APPS_REJECTED, RESULT_FRAME as APPS_RESULT, answerOutcome as appsOutcome, requestLogLine as appsLogLine, waitForApps, } from "./octopus-apps.js";
import { CLOSE_CODE as STOP_CLOSE_CODE, GatewayStoppedError, RESULT_FRAME as STOP_RESULT, RESUMED_FRAME, STOP_FLUSH_WAIT_MS, STOPPED_FRAME, isStopStateFrame, isWakeFrame, leftRunningReason, requestGatewayStop, stopRequestId, stopsProgram, } from "./gateway-stop.js";
import { dispatchOctopusInbound, octopusSessionKey } from "./host-dispatch.js";
import { loadInboundPictures } from "./inbound-media.js";
import { answerJoinOrg, answerLeaveOrg, forgetRefusedAccount, isJoinedAccount, JOIN_ORG_FRAME, LEAVE_ORG_FRAME, } from "./join-org.js";
import { loadSessionGuard, sessionGuardAvailable } from "./session-guard.js";
import { createOctopusIngress } from "./ingress.js";
import { CHECKLIST_RECONCILE_FRAME, CHECKLIST_REFRESH_FRAME, CHECKLIST_UNPACK_FRAME, liveChecklist, } from "./live-checklist.js";
import { UPDATE_NOTICE_FRAME, createUpdateNoticeLog } from "./update-notice.js";
import { RETRIES_GIVEN_UP_TYPE, SILENT_FAILURES_REJECTED_FRAME, SILENT_FAILURES_RESULT_FRAME, createSilentFailureReporter, failureTypeOf, } from "./silent-failures.js";
import { logBookAnswer, parseSummaryRequest, projectSessionOf, READ_FRAME, rememberSummaryRequest, SUMMARY_REQUEST_FRAME, summaryTurnMessage, } from "./log-book.js";
import { MESSAGE_EDITED_FRAME, noteMessageEdited, parseMessageEdited } from "./message-edited.js";
import { MESSAGE_REACTION_FRAME, noteMessageReaction, parseMessageReaction, reactionAckFrame, } from "./message-reaction.js";
import { BUSY_SAMPLE_EVERY_MS, hostCommandRunner, loadProtectionOf, machineSampler, machineStatsShared, } from "./machine-stats.js";
import { REJECTED_FRAME as FEEDBACK_REJECTED, RESULT_FRAME as FEEDBACK_RESULT, SETTINGS_FRAME as AGENT_FEEDBACK_SETTINGS, agentFeedbackSettingsOf, } from "./feedback.js";
import { HELP_PATH, UNKNOWN_PAGE_DETAIL } from "./app-help.js";
import { fetchChannelDirectory, fetchChannelMembers, } from "./channel-directory.js";
import { folderBody, REJECTED_FRAME as FOLDER_REJECTED, RESULT_FRAME as FOLDER_RESULT } from "./project-folder.js";
import { ANSWER_FRAME, answerResultFrame, closedFrame, parseQuestionAnswer, resolveAnswer, } from "./questions.js";
import { ANNOUNCEMENT_REPLY_DROPPED, announcementAckFrame, } from "./announcement.js";
import { AGENT_APPROVALS_CAPABILITY, AGENT_ITEMS_CAPABILITY, AGENT_MODELS_CAPABILITY, AGENT_RESTARTS_CAPABILITY, AGENT_UNAVAILABLE_CAPABILITY, AGENT_USAGE_CAPABILITY, ANNOUNCEMENTS_CAPABILITY, AGENT_WORK_CAPABILITY, APPS_CAPABILITY, ASK_USER_CAPABILITY, assertProtocolWelcome, BACKUP_CAPABILITY, CHANNEL_HISTORY_CAPABILITY, CORTEX_CAPABILITY, CORTEX_HABITS_CAPABILITY, NOTES_LOAD_CAPABILITY, FEEDBACK_CAPABILITY, AGENT_FEEDBACK_CAPABILITY, INBOUND_MEDIA_CAPABILITY, LIVE_CHECKLIST_CAPABILITY, HELPER_CARDS_CAPABILITY, CLAIMS_CAPABILITY, CLAIM_CHECK_FRAME, CLAIM_HELD_FRAME, CLAIM_OUTSIDE_FRAME, CLAIM_STATUS_FRAME, CLAIM_TAKE_FRAME, CLAIM_TAKEN_FRAME, PROMISE_REFUSED_FRAME, LOG_BOOK_CAPABILITY, MACHINE_STATS_CAPABILITY, MESSAGE_CHECKLIST_CAPABILITY, MESSAGE_CHECKLIST_DONE_RESULT_FRAME, MESSAGE_COMPARE_CAPABILITY, MESSAGE_REACTION_CAPABILITY, NEST_CAPABILITY, negotiationFrame, PLUGIN_VERSION, PROJECT_FOLDER_CAPABILITY, SILENT_FAILURES_CAPABILITY, RICH_PRESENTATION_CAPABILITY, SESSION_GUARD_CAPABILITY, SESSION_STATS_CAPABILITY, SESSION_TITLE_CAPABILITY, SLASH_COMMANDS_CAPABILITY, TURN_SILENCE_CAPABILITY, welcomeOffers, } from "./protocol.js";
import { homeOfSession, sessionHomes } from "./session-bindings.js";
import { sessionHomeFrame } from "./session-home.js";
import { readSessionEntry, readSessionStats, sessionStatsFrame } from "./session-stats.js";
import { deleteOctopusSession } from "./session-reset.js";
import { commandsReport } from "./slash-commands.js";
import { createModelRequests, MODEL_GET_FRAME, MODEL_SET_FRAME, MODELS_FRAME, modelsReport, runModelCommand, } from "./agent-models.js";
import { turnUsage, usageFrame, UsageMemory } from "./usage.js";
import { REJECTED_FRAME as TITLE_REJECTED, RESULT_FRAME as TITLE_RESULT, } from "./session-title.js";
import { loadReplyFile, MAX_REPLY_FILE_BYTES, MAX_REPLY_FILES, } from "./reply-media.js";
import { OUTBOUND_FRAME_MAX_BYTES, OUTBOUND_ID_MAX_LENGTH, REPLY_PART_MAX_CHARS, replyPartOutboundId, splitReply, splitReplyFrom, wholeReplySave, } from "./reply-parts.js";
import { publishSharedValue, sharedValue } from "./shared-state.js";
import { agentAvailableFrame, agentUnavailableFrame, HELD_FOR_REVIEW, HELD_REPLY_NOTICE, HELD_REPLY_RESULT, heldNoticeOutboundId, TURN_FAILED_NOTICE, turnSilentFrame, UNAVAILABLE_CAUSES, } from "./turn-failure.js";
import { forgetTurnAttachments } from "./turn-attachments.js";
const CLAIM_CHECK_KEY = "current";
const OUTBOUND_READY_WAIT_MS = 30_000;
const OUTBOUND_RECEIPT_TIMEOUT_MS = 20_000;
const MAX_OUTBOUND_WRITES = 3;
const HEARTBEAT_INTERVAL_MS = 25_000;
const CONNECTOR_SILENCE_LIMIT_MS = 2 * HEARTBEAT_INTERVAL_MS;
const COMMANDS_CHECK_HEARTBEATS = 4;
const WORKING_KEEPALIVE_MS = 60_000;
const MAX_RECONCILED_PARTS = 1_000;
const SESSION_LOG_BOOK_WAIT_MS = 10_000;
const REPLY_FILE_UPLOAD_TIMEOUT_MS = 30_000;
const FOLDER_REQUEST_TIMEOUT_MS = 30_000;
const FEEDBACK_REQUEST_TIMEOUT_MS = 30_000;
const HELP_REQUEST_TIMEOUT_MS = 20_000;
const ONE_FILE_REFUSALS = new Set([400, 413, 415, 422, 502]);
const ONE_FILE_CODES = new Set(["upload_conflict"]);
const UPLOAD_INDEX_MAX = 999;
const FILE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const FILE_REFUSALS = new Set(["too_many_attachments", "invalid_attachments", "attachments_unavailable"]);
const REMEMBERED_UPLOADS = 1_000;
class ConnectorSocketClosedError extends Error {
}
class OutboundTimeoutError extends Error {
}
const REFUSED_RETRY_MAX_MS = 300_000;
function upgradeRefusalStatus(error) {
    const match = /^Unexpected server response: (401|403)$/.exec(error?.message ?? "");
    return match ? Number(match[1]) : undefined;
}
function refusalReason(status) {
    return `refused by the backend (HTTP ${status}): its saved credential is no longer accepted (the connector was `
        + "revoked or replaced by a newer setup code, or the organization was closed) or this plugin is older than "
        + "the backend supports. Press New setup code on this Gateway in OpenClaw agents and run setup again, or "
        + "run openclaw plugins update octopus-prime";
}
const ANNOUNCED_NAME_MAX = 256;
const ROSTER_REFUSAL_WINDOW_MS = 10_000;
function rosterRefusedReason() {
    return "socket closed (code 1002) right after this Gateway sent its list of agents, which the backend takes whole or "
        + "not at all: an agent's name over 256 characters or too many agents makes it refuse the list. Check this Gateway "
        + "in the Octopus app (OpenClaw agents) for the exact reason, then fix it in OpenClaw";
}
const UNREADABLE_FRAME_REASON = "socket closed by this Gateway (code 1002) because a frame from the backend was not readable";
const UNHANDLED_FRAME_REASON = "socket closed by this Gateway (code 1002) because it could not take a frame from the backend "
    + "(the inbound error line above says why; a message offered with it is not acknowledged and is offered again)";
function refusedEventId(frame) {
    const id = typeof frame.event_id === "string" ? Array.from(frame.event_id).slice(0, 64).join("") : "";
    return id || "unknown";
}
function refusedMessageLine(refusal) {
    if (refusal.kind === "agent") {
        const agent = JSON.stringify(Array.from(refusal.detail).slice(0, 64).join(""));
        return `refused message ${refusal.eventId}: it is for agent ${agent}, which this Gateway is not offering to this organization. `
            + "The message is marked failed in Octopus Prime and is not offered again. Check that the agent is in OpenClaw's list of "
            + "agents and enabled for this account, then send the message again";
    }
    return `refused message ${refusal.eventId}: this plugin could not read it (${refusal.detail}). The message is marked failed `
        + "in Octopus Prime and is not offered again. If this repeats, run openclaw plugins update octopus-prime";
}
function announcedName(name) {
    const characters = Array.from(name);
    return characters.length > ANNOUNCED_NAME_MAX ? characters.slice(0, ANNOUNCED_NAME_MAX).join("").trimEnd() : name;
}
function replyFileReason(error) {
    if (error instanceof ReplyFileRefusedError) {
        const { status, code } = error;
        if (status === 0)
            return "Octopus Prime couldn't be reached to upload it";
        if (code === "file_type_not_allowed")
            return "Octopus Prime doesn't take this kind of file";
        if (code === "file_too_large" || status === 413)
            return "it is too large for Octopus Prime";
        if (code === "image_unreadable")
            return "Octopus Prime couldn't read the picture";
        if (code === "storage_full" || code === "audit_storage_full")
            return "this organization's file storage in Octopus Prime is full";
        if (code === "subscription_inactive")
            return "this organization's Octopus Prime subscription is inactive";
        if (code === "attachments_unavailable")
            return "file attachments aren't available on this Octopus Prime server";
        if (code === "rate_limited" || status === 429)
            return "too many files were uploaded at once, try again shortly";
        if (code === "upload_conflict")
            return "another file was already uploaded for this place in the reply";
        if (status === 401 || code === "connector_unauthorized")
            return "Octopus Prime no longer accepts this Gateway's saved credential";
        if (status === 404 || status === 403)
            return "this Octopus Prime server doesn't take files from agents yet";
        if (status >= 500)
            return "Octopus Prime had a problem keeping it";
        return "Octopus Prime did not accept it";
    }
    const message = error instanceof Error ? error.message : "";
    if (/larger than|too large|exceeds/i.test(message))
        return "it is larger than 5 MB";
    return "this Gateway couldn't read it (it is gone, outside the folders the agent may send from, or couldn't be fetched)";
}
class ReplyFileRefusedError extends Error {
    status;
    code;
    stopsReply;
    constructor(status, code) {
        super(status ? `the backend refused it (${status}${code ? ` ${code}` : ""})` : "the backend could not be reached");
        this.status = status;
        this.code = code;
        this.stopsReply = !(ONE_FILE_REFUSALS.has(status) || ONE_FILE_CODES.has(code));
    }
}
export class LogBookRefusedError extends Error {
    reason;
    frame;
    constructor(reason, frame = {}) {
        super(`Backend refused the log book request: ${reason}`);
        this.reason = reason;
        this.frame = frame;
    }
}
export class FolderRefusedError extends Error {
    reason;
    frame;
    constructor(reason, frame) {
        super(`Backend refused the project folder request: ${reason}`);
        this.reason = reason;
        this.frame = frame;
    }
}
export class FeedbackRefusedError extends Error {
    reason;
    frame;
    constructor(reason, frame = {}) {
        super(`Backend refused the bug report: ${reason}`);
        this.reason = reason;
        this.frame = frame;
    }
}
export class HelpRefusedError extends Error {
    reason;
    constructor(reason) {
        super(`The Octopus Prime help could not be read: ${reason}`);
        this.reason = reason;
    }
}
export class ChannelHistoryRefusedError extends Error {
    reason;
    constructor(reason) {
        super(`Backend refused the channel history request: ${reason}`);
        this.reason = reason;
    }
}
export class SessionTitleRefusedError extends Error {
    reason;
    constructor(reason) {
        super(`Backend refused the session title request: ${reason}`);
        this.reason = reason;
    }
}
export class AgentWorkRefusedError extends Error {
    reason;
    detail;
    code;
    constructor(reason, detail, code) {
        super(`Backend refused the request: ${reason}`);
        this.reason = reason;
        this.detail = detail;
        this.code = code;
    }
}
export class RestartUnansweredError extends Error {
    constructor() {
        super("Octopus Prime did not answer the restart booking");
    }
}
export class AppsUnansweredError extends Error {
    constructor() {
        super("Octopus Prime did not answer the app request");
    }
}
export class AuditRefusedError extends Error {
    reason;
    constructor(reason) {
        super(`Backend refused the audit request: ${reason}`);
        this.reason = reason;
    }
}
class OutboundRejectedError extends Error {
    reason;
    constructor(reason) {
        super(`Octopus Prime did not save the reply: ${OUTBOUND_REFUSALS[reason] ?? "the backend refused it"} (${reason})`);
        this.reason = reason;
    }
}
const NOT_HOME = "not_home";
const POST_REFUSALS = {
    invalid_post: "the message was empty or malformed",
    organization_unavailable: "the organization is closed",
    channel_unavailable: "that conversation is closed, in another organization, or not open to this agent",
    unknown_agent: "that agent is not one of this connector's agents",
    not_participant: "this agent is not in that conversation",
    ambiguous_agent: "more than one agent of this connector is in that conversation",
    agent_posting_closed: "agents do not post in that conversation",
    session_archived: "that session was archived and is read only",
    conversation_blocked: "the person blocked this agent",
    identity_conflict: "another message was already posted under this id",
    too_many_attachments: "it named more files than a message holds",
    invalid_attachments: "its files were not named as file ids",
    attachments_unavailable: "a file it named was not uploaded for it or is no longer kept",
    [HELD_FOR_REVIEW]: "it was held for review",
    [NOT_HOME]: "this work started in another conversation: post it there instead, where people see a ✋. "
        + "Post elsewhere only when someone @mentions you there or asks you to post there",
};
const OUTBOUND_REFUSALS = {
    ...POST_REFUSALS,
    delivery_unknown: "Octopus Prime has no record of the message it answers for this Gateway",
    agent_unavailable: "the agent is no longer in that conversation, is not active, or the conversation was closed",
    invalid_reply: "the agent's reply had no text",
    source_expired: "the message it answers is no longer kept",
    source_retention_expired: "the thread it answers is past the days Octopus Prime keeps messages",
};
export class PostRefusedError extends Error {
    reason;
    detail;
    constructor(reason, detail) {
        const said = reason === NOT_HOME ? refusalDetail(detail) : undefined;
        super(`Octopus Prime did not post the message: ${postRefusalWords(reason, said)} (${reason})`);
        this.reason = reason;
        if (said)
            this.detail = said;
    }
}
function refusalDetail(detail) {
    if (typeof detail !== "string")
        return undefined;
    const line = detail.replace(/[\u0000-\u001f\u007f\s]+/gu, " ").trim().slice(0, 400).replace(/\.$/u, "").trim();
    return line || undefined;
}
const FINAL_REFUSALS = {
    [HELD_FOR_REVIEW]: "it was held for review, so it was not posted",
    invalid_post: "the message was empty or malformed, so there was nothing to post",
    conversation_blocked: "the person blocked this agent, so nothing can be saved in that conversation",
    delivery_unknown: "Octopus Prime has no record of the message it answers for this Gateway, so the reply cannot be saved",
    channel_unavailable: "that conversation is gone, closed, or not open to this agent, so nothing can be saved in it",
    session_archived: "that session was archived and is read only (session_archived)",
    invalid_reply: "the agent's reply had no text, so there was nothing to show. If the agent sends no other answer, the person sees that it didn't respond",
    source_expired: "the message it answers is no longer kept in Octopus Prime",
    agent_posting_closed: "agents do not post in that conversation, so nothing can be saved in it",
    source_retention_expired: "the thread it answers is past the days Octopus Prime keeps messages, so the reply cannot be saved",
    organization_unavailable: "the organization was closed or archived, so nothing can be saved in it",
    [NOT_HOME]: "this work started in another conversation, so nothing was posted here. Post it in its home conversation instead, where people see a ✋",
};
function finalRefusal(error) {
    const homeWords = error instanceof PostRefusedError && error.reason === NOT_HOME ? error.detail : undefined;
    const message = error.reason === HELD_FOR_REVIEW
        ? HELD_REPLY_RESULT
        : `Octopus Prime did not send the message: ${homeWords ?? FINAL_REFUSALS[error.reason]}`;
    return new PlatformMessageNotDispatchedError(message, { cause: error, retryable: false });
}
const isFinalRefusal = (reason) => Object.prototype.hasOwnProperty.call(FINAL_REFUSALS, reason);
const COUNTED_REFUSAL_CODES = new Set(Object.keys(POST_REFUSALS));
const sessionStatsSockets = new WeakSet();
const logBookSockets = new WeakSet();
const folderSockets = new WeakSet();
const historySockets = new WeakSet();
const silenceSockets = new WeakSet();
const titleSockets = new WeakSet();
const machineSockets = new WeakSet();
const silentFailureSockets = new WeakSet();
const workSockets = new WeakSet();
const itemSockets = new WeakSet();
const restartSockets = new WeakSet();
const appsSockets = new WeakSet();
const usageSockets = new WeakSet();
const approvalSockets = new WeakSet();
const presentationSockets = new WeakSet();
const askSockets = new WeakSet();
const mediaSockets = new WeakSet();
const backupSockets = new WeakSet();
const announcementSockets = new WeakSet();
const feedbackSockets = new WeakSet();
const agentFeedbackOn = new WeakMap();
const checklistSockets = new WeakSet();
const helperCardSockets = new WeakSet();
const claimsSockets = new WeakSet();
const cortexSockets = new WeakSet();
const notesLoadSockets = new WeakSet();
const habitsSockets = new WeakSet();
const nestSockets = new WeakSet();
const decisionsSockets = new WeakSet();
const unavailableSockets = new WeakSet();
const reactionSockets = new WeakSet();
const messageChecklistSockets = new WeakSet();
const messageCompareSockets = new WeakSet();
const hasExtras = (params) => params.presentation !== undefined || params.ask !== undefined;
const REMEMBERED_SILENT_TURNS = 1_000;
const REMEMBERED_ANNOUNCEMENTS = 1_000;
const REMEMBERED_REACTION_ACKS = 1_000;
const REMEMBERED_UNAVAILABLE = 1_000;
const REMEMBERED_HELD_NOTICES = 1_000;
const REMEMBERED_NOTES_CHECKS = 1_000;
function httpBase(url) {
    return url.replace(/\/+$/, "");
}
function wsBase(url) {
    return httpBase(url).replace(/^http/, "ws");
}
export function createTransportInboundHandler(options) {
    return async (data) => {
        if (!data || typeof data !== "object")
            throw new Error("Connector frame is not an object");
        const frame = data;
        if (frame.type === "pong") {
            options.onPong?.(frame);
            return;
        }
        if (frame.type === "welcome") {
            assertProtocolWelcome(frame);
            await options.onWelcome(frame);
            return;
        }
        if (!options.isNegotiated())
            throw new Error("Backend sent application data before protocol negotiation completed");
        if (await options.onControlFrame?.(frame))
            return;
        if (frame.type !== "message.inbound")
            return;
        const agentId = typeof frame.agent_id === "string" ? frame.agent_id : "";
        if (!agentId || !options.isAgentAllowed(agentId)) {
            options.onRefused?.({ kind: "agent", eventId: refusedEventId(frame), detail: agentId });
            options.send({
                type: "message.rejected",
                event_id: typeof frame.event_id === "string" ? frame.event_id : "",
                reason: "Agent is not currently announced by this connector",
            });
            return;
        }
        if (typeof frame.event_id === "string")
            options.onOffered?.(frame.event_id);
        const result = await options.admission.receive(frame);
        if (result.kind === "invalid") {
            options.onRefused?.({ kind: "frame", eventId: refusedEventId(frame), detail: result.message });
            options.send({
                type: "message.rejected",
                event_id: typeof frame.event_id === "string" ? frame.event_id : "",
                reason: result.message,
            });
            return;
        }
        if (result.kind !== "durable")
            return;
        options.send({ type: "ack", event_id: frame.event_id });
        options.onAdmitted?.(frame);
    };
}
const PIN_MISMATCH_STATUS = "Octopus Prime welcomed a different connector than this account is set up for, so it stays stopped. Run the setup steps again for this account, or check its connector id";
const transports = new Map();
const uploadedFiles = new Map();
const LIVE_TRANSPORTS = "liveTransports";
function transportFor(accountId) {
    const id = normalizeAccountId(accountId);
    const own = transports.get(id);
    if (own)
        return own;
    const live = sharedValue(LIVE_TRANSPORTS);
    return (live && live !== transports ? live.get(id) : undefined) ?? createAccountTransport(id);
}
const SETTLE_CHECK_MS = 100;
async function outboundSettled(ms) {
    const deadline = Date.now() + ms;
    const waiting = () => [...transports.values()].reduce((count, transport) => count + transport.pendingCount(), 0);
    while (waiting() > 0 && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, SETTLE_CHECK_MS));
    }
}
function gatewayDrainSessions() {
    const rows = [...transports.values()].flatMap((transport) => transport.drainSessions());
    rows.sort((a, b) => a.startedAt - b.startedAt || a.agent_id.localeCompare(b.agent_id));
    return { runs: rows.length, sessions: rows.slice(0, SESSIONS_MAX) };
}
export async function startTransport(api, cfg, deps = {}) {
    const accountId = normalizeAccountId(cfg.accountId);
    if (transports.has(accountId))
        throw new Error("Octopus Prime transport is already started");
    const transport = createAccountTransport(accountId);
    transports.set(accountId, transport);
    publishSharedValue(LIVE_TRANSPORTS, transports);
    try {
        transport.start(api, cfg, deps);
    }
    catch (error) {
        if (transports.get(accountId) === transport)
            transports.delete(accountId);
        throw error;
    }
}
export async function stopTransport(accountId) {
    const ids = accountId === undefined ? [...transports.keys()] : [normalizeAccountId(accountId)];
    await Promise.all(ids.map(async (id) => {
        const transport = transports.get(id);
        if (!transport)
            return;
        transports.delete(id);
        await transport.stop();
    }));
    if (transports.size === 0)
        endDrain();
}
export function getTransportLifecycleStatus(cfg, accountId) {
    const transport = transports.get(normalizeAccountId(accountId));
    return transport ? transport.status(cfg) : { state: "stopped", restartPending: false };
}
export function admitOutboundDelivery(params) {
    const accountId = normalizeAccountId(params.accountId);
    if (params.channel !== "octopus-prime"
        || (accountId !== DEFAULT_ACCOUNT_ID && !listConnectorAccountIds(params.cfg).includes(accountId))) {
        return {
            status: "permanent_rejection",
            reason: "Octopus Prime outbound has no such connector account",
        };
    }
    if (!params.to.trim()) {
        return { status: "permanent_rejection", reason: "Build 10 pilot outbound requires a channel target" };
    }
    return { status: "allowed" };
}
export function sendOutboundReply(params) {
    return transportFor(params.accountId).sendOutboundReply(params);
}
export function sendAgentPost(params) {
    return transportFor(params.accountId).sendAgentPost(params);
}
export function uploadReplyFiles(params) {
    return transportFor(params.accountId).uploadReplyFiles(params);
}
export function reconcileOutboundReply(outboundId, accountId) {
    return transportFor(accountId).reconcileOutboundReply(outboundId);
}
export function sendReaction(params) {
    return transportFor(params.accountId).sendReaction(params);
}
export function requestLogBook(request, options = {}) {
    return transportFor(options.accountId).requestLogBook(request, options);
}
export function requestFolder(request, options = {}) {
    return transportFor(options.accountId).requestFolder(request, options);
}
export function logBookOffered(accountId) {
    return transportFor(accountId).logBookOffered();
}
export function projectFolderOffered(accountId) {
    return transportFor(accountId).folderOffered();
}
export function cortexOffered(accountId) {
    return transportFor(accountId).cortexOffered();
}
export function habitsOffered(accountId) {
    return transportFor(accountId).habitsOffered();
}
export function countGivenUpDelivery(accountId, queueId) {
    const id = normalizeAccountId(accountId);
    const live = sharedValue(LIVE_TRANSPORTS);
    try {
        (transports.get(id) ?? live?.get(id))?.countGivenUp(queueId);
    }
    catch { }
}
export function nestOffered(accountId) {
    return transportFor(accountId).nestOffered();
}
export function decisionsOffered(accountId) {
    return transportFor(accountId).decisionsOffered();
}
export function requestFeedback(request, options = {}) {
    return transportFor(options.accountId).requestFeedback(request, options);
}
export function requestHelp(page, options = {}) {
    return transportFor(options.accountId).requestHelp(page, options);
}
export function requestChannelDirectory(request, options = {}) {
    return directoryCall(options, (call) => fetchChannelDirectory({ ...call, request, signal: options.signal }));
}
export function requestChannelMembers(channelId, agentId, options = {}) {
    return directoryCall(options, (call) => fetchChannelMembers({ ...call, channelId, agentId, signal: options.signal }));
}
async function directoryCall(options, call) {
    const accountId = normalizeAccountId(options.accountId);
    const running = transports.get(accountId);
    if (running)
        return running.directoryCall(call, options);
    if (!options.cfg)
        throw new Error("The Octopus Prime connector for this account is not running");
    const section = accountSection(options.cfg, accountId);
    if (section.connectorToken !== undefined && typeof section.connectorToken !== "string") {
        throw new Error("This account's connector credential is kept as a secret reference, which this command can't read "
            + "outside the running Gateway. Run it where the Gateway runs, or ask an agent to list its channels.");
    }
    let binding;
    try {
        binding = resolvePinnedRuntimeConfig(section);
    }
    catch {
        throw new Error("This Gateway isn't connected to Octopus Prime for that account yet. Pair it first (openclaw channels add).");
    }
    return call({ fetch: (input, init) => fetch(input, init), backendUrl: binding.backendUrl, connectorToken: binding.connectorToken });
}
export function feedbackOffered(accountId) {
    return transportFor(accountId).feedbackOffered();
}
export function agentFeedbackSettings(accountId) {
    return transportFor(accountId).agentFeedbackSettings();
}
export function requestChannelHistory(request, options = {}) {
    return transportFor(options.accountId).requestChannelHistory(request, options);
}
export function channelHistoryOffered(accountId) {
    return transportFor(accountId).historyOffered();
}
export function requestSessionTitle(request, options = {}) {
    return transportFor(options.accountId).requestSessionTitle(request, options);
}
export function sessionTitleOffered(accountId) {
    return transportFor(accountId).titleOffered();
}
export function requestAgentWork(request, options = {}) {
    return transportFor(options.accountId).requestAgentWork(request, options);
}
export function agentWorkOffered(accountId) {
    return transportFor(accountId).workOffered();
}
export function agentItemsOffered(accountId) {
    return transportFor(accountId).itemsOffered();
}
export function requestAgentRestart(request, options = {}) {
    return transportFor(options.accountId).requestRestartBooking(request, options);
}
export function requestApps(request, options = {}) {
    return transportFor(options.accountId).requestApps(request, options);
}
export function appsOffered(accountId) {
    return transportFor(accountId).appsOffered();
}
export function agentRestartsOffered(accountId) {
    return transportFor(accountId).restartsOffered();
}
export function requestApproval(accountId, frame) {
    return transportFor(accountId).requestApproval(frame);
}
export function notifyApproval(accountId, frame) {
    transportFor(accountId).notifyApproval(frame);
}
export function checkApprovalCall(accountId, frame, waitMs, signal) {
    return transportFor(accountId).checkCall(frame, waitMs, signal);
}
export function presentationOffered(accountId) {
    return transportFor(accountId).presentationOffered();
}
export function askOffered(accountId) {
    return transportFor(accountId).askOffered();
}
export function checklistOffered(accountId) {
    return transportFor(accountId).checklistOffered();
}
export function helperCardsOffered(accountId) {
    return transportFor(accountId).helperCardsOffered();
}
export function claimsOffered(accountId) {
    return transportFor(accountId).claimsOffered();
}
export function requestClaim(request, options = {}) {
    return transportFor(options.accountId).requestClaim(request, options);
}
export function requestClaimCheck(request, options = {}) {
    return transportFor(options.accountId).requestClaimCheck(request, options);
}
export function messageChecklistOffered(accountId) {
    return transportFor(accountId).messageChecklistOffered();
}
export function postChecklistCard(params) {
    return transportFor(params.accountId).postChecklistCard(params);
}
export function requestChecklistDone(request, options = {}) {
    return transportFor(options.accountId).requestChecklistDone(request, options);
}
export function messageCompareOffered(accountId) {
    return transportFor(accountId).messageCompareOffered();
}
export function postCompareCard(params) {
    return transportFor(params.accountId).postCompareCard(params);
}
export function reportSessionHome(sessionKey) {
    if (typeof sessionKey !== "string")
        return;
    const home = homeOfSession(sessionKey);
    if (home)
        transportFor(home.accountId).sendSessionHome(home);
}
export function postRefusalWords(reason, detail) {
    if (reason === NOT_HOME && detail)
        return detail;
    return POST_REFUSALS[reason] ?? "the backend refused it";
}
export function sendChecklistFrame(accountId, frame) {
    return transportFor(accountId).sendChecklist(frame);
}
export function watchQuestion(params) {
    transportFor(params.accountId).watchQuestion(params.questionId, params.messageId);
}
export function requestBackup(frame, options = {}) {
    return transportFor(options.accountId).requestBackup(frame, options);
}
export function backupOffered(accountId) {
    return transportFor(accountId).backupOffered();
}
export function requestAudit(request, options = {}) {
    return transportFor(options.accountId).requestAudit(request, options);
}
function outboundKey(kind, outboundId) {
    return `${kind}:${outboundId}`;
}
function outboundFrame(target, body, place, notice, progress, attachments, extras) {
    return {
        type: "message.outbound",
        outbound_id: target.outboundId,
        event_id: target.eventId,
        channel_id: target.channelId,
        body,
        ...(target.agentOnly ? { agent_only: true } : {}),
        ...(place ? { reply_id: place.replyId, part: place.part, parts: place.parts } : {}),
        ...(notice ? { notice: TURN_FAILED_NOTICE, cause: notice } : {}),
        ...(progress ? { progress: true } : {}),
        ...(attachments?.length ? { attachments: [...attachments] } : {}),
        ...(extras?.presentation ? { presentation: extras.presentation } : {}),
        ...(extras?.ask ? { ask: extras.ask } : {}),
    };
}
function postFrame(target, body, place, attachments, extras) {
    return {
        type: "message.post",
        post_id: target.postId,
        channel_id: target.channelId,
        ...(target.sessionRef ? { session_ref: target.sessionRef } : {}),
        body,
        ...(target.agentOnly ? { agent_only: true } : {}),
        ...(place ? { reply_id: place.replyId, part: place.part, parts: place.parts } : {}),
        ...(attachments?.length ? { attachments: [...attachments] } : {}),
        ...(extras?.presentation ? { presentation: extras.presentation } : {}),
        ...(extras?.ask ? { ask: extras.ask } : {}),
    };
}
function frameExtras(bodies, extras, frame) {
    if (bodies.length !== 1)
        return {};
    const fits = (candidate) => Buffer.byteLength(JSON.stringify(frame(bodies[0], candidate))) <= OUTBOUND_FRAME_MAX_BYTES;
    const { presentation, ask } = extras;
    for (const candidate of [{ presentation, ask }, { ask }, { presentation }]) {
        const kept = {
            ...(candidate.presentation ? { presentation: candidate.presentation } : {}),
            ...(candidate.ask ? { ask: candidate.ask } : {}),
        };
        if ((kept.presentation || kept.ask) && fits(kept))
            return kept;
    }
    return {};
}
const LONGEST_ATTACHMENTS = Array.from({ length: MAX_REPLY_FILES }, () => "f".repeat(OUTBOUND_ID_MAX_LENGTH));
const longestAttachments = (files) => (files === undefined ? undefined
    : files.length > MAX_REPLY_FILES ? files.map(() => "f".repeat(OUTBOUND_ID_MAX_LENGTH)) : LONGEST_ATTACHMENTS);
function partsWithoutFiles(bodies, index, text, limits) {
    if (text === undefined)
        return bodies;
    const again = splitReply(text, limits);
    return again.length > index && bodies.slice(0, index).every((body, at) => body === again[at]) ? again : bodies;
}
function unwrittenFailure(kind, error, lastClose) {
    if (lastClose) {
        return new Error(`${lastClose.message}; ${error instanceof Error ? error.message : String(error)}`, { cause: lastClose });
    }
    if (kind === "send" || kind === "post")
        return notDispatched(error);
    return error instanceof Error ? error : new Error(String(error));
}
function partLimits(id, frame) {
    const longest = id.padEnd(OUTBOUND_ID_MAX_LENGTH, "0");
    const empty = frame(longest, { replyId: longest, part: MAX_RECONCILED_PARTS, parts: MAX_RECONCILED_PARTS });
    return { maxChars: REPLY_PART_MAX_CHARS, maxBytes: OUTBOUND_FRAME_MAX_BYTES - Buffer.byteLength(JSON.stringify(empty)) };
}
function replyPartLimits(target, progress = false, files) {
    return partLimits(target.outboundId, (longest, place) => outboundFrame({ ...target, outboundId: longest }, "", place, undefined, progress, longestAttachments(files)));
}
function notDispatched(error) {
    if (error instanceof PlatformMessageNotDispatchedError)
        return error;
    const cause = error instanceof Error ? error : new Error(String(error));
    return new PlatformMessageNotDispatchedError(cause.message, { cause, retryable: true });
}
function createAccountTransport(accountId) {
    const log = logPrefix(accountId);
    let ws = null;
    let createSocket = (url, options) => new WebSocket(url, options);
    let hostApi = null;
    let reportStatus = () => undefined;
    let backendUrl = "";
    let token = "";
    let heartbeat = null;
    let machineTimer = null;
    let loadProtection = true;
    let ownFilesTimer = null;
    let silenceTimer = null;
    let reconnectTimer = null;
    let retry = 0;
    let stopped = false;
    let negotiated = false;
    let ingress = null;
    let transportGeneration = null;
    let activeOrigin = null;
    let ingressStarted = false;
    let activeRuntimeBinding = null;
    let runtimeBindingRestartRequired = false;
    let fatalTransportError;
    let initializeIngress = null;
    let connectorUnavailableSince = null;
    let refusalNote;
    let readEntry = readSessionEntry;
    let deleteEntry = deleteOctopusSession;
    let fetchFile = (input, init) => fetch(input, init);
    let loadFile = loadReplyFile;
    let restartGateway = requestGatewayRestart;
    let restartGatewayNow = requestGatewayRestartNow;
    let stopGatewayProgram = requestGatewayStop;
    let forceStopped = false;
    let loadCommandRegistry;
    let loadModelsSdk;
    let sampler;
    let resolveApproval = (params) => resolveApprovalOverGateway({
        cfg: params.cfg, approvalId: params.approvalId, decision: params.decision, approvalKind: params.approvalKind,
        ...(params.gatewayRuntime
            ? { gatewayRuntime: params.gatewayRuntime }
            : {}),
    });
    let resolveQuestion = questionGatewayRuntime.resolveOption;
    let registerQuestion = questionGatewayRuntime.registerChannelDelivery;
    let backupDeps;
    let backupScheduler = null;
    const pendingOutbound = new Map();
    const activeOutboundRequests = new Map();
    const readinessWaiters = new Set();
    const activeTurns = new Map();
    const silentFailures = createSilentFailureReporter({
        version: PLUGIN_VERSION,
        offered: () => Boolean(ws && negotiated && ws.readyState === WebSocket.OPEN && silentFailureSockets.has(ws)),
        send: (frame) => {
            if (!ws || !negotiated || ws.readyState !== WebSocket.OPEN)
                throw new Error("Connector socket is not active");
            ws.send(JSON.stringify(frame));
        },
    });
    function handleSilentFailureAnswer(frame, socket) {
        if (ws !== socket)
            return true;
        if (frame.type === SILENT_FAILURES_RESULT_FRAME)
            silentFailures.result(frame);
        else
            silentFailures.rejected();
        return true;
    }
    function countRefusal(error, replyKey, eventId) {
        try {
            silentFailures.record({
                type: failureTypeOf(error.reason, COUNTED_REFUSAL_CODES), replyKey, agentId: eventId ? activeTurns.get(eventId)?.agentId : undefined,
            });
        }
        catch { }
    }
    function countGivenUp(queueId) {
        try {
            if (typeof queueId === "string" && queueId)
                silentFailures.record({ type: RETRIES_GIVEN_UP_TYPE, replyKey: queueId });
        }
        catch { }
    }
    const silentTurns = new Map();
    const announcementAcks = new Map();
    const reactionAcks = new Map();
    const unavailableSent = new Set();
    const notesChecked = new Set();
    const unavailableAgents = new Set();
    const usageMemory = new UsageMemory();
    function start(api, cfg, deps) {
        if (ingress || ws || initializeIngress)
            throw new Error("Octopus Prime transport is already started");
        const pinned = resolvePinnedRuntimeConfig(cfg);
        createSocket = deps.createSocket ?? ((url, options) => new WebSocket(url, options));
        const createIngress = deps.createIngress ?? createOctopusIngress;
        readEntry = deps.readSessionEntry ?? readSessionEntry;
        deleteEntry = deps.deleteSessionEntry ?? deleteOctopusSession;
        fetchFile = deps.fetch ?? ((input, init) => fetch(input, init));
        loadFile = deps.loadReplyFile ?? loadReplyFile;
        restartGateway = deps.requestRestart ?? requestGatewayRestart;
        restartGatewayNow = deps.requestRestartNow ?? requestGatewayRestartNow;
        stopGatewayProgram = deps.requestStop ?? requestGatewayStop;
        loadCommandRegistry = deps.loadCommandRegistry;
        loadModelsSdk = deps.loadModelsSdk;
        if (deps.resolveApproval)
            resolveApproval = deps.resolveApproval;
        resolveQuestion = deps.resolveQuestion ?? questionGatewayRuntime.resolveOption;
        registerQuestion = deps.registerQuestionDelivery ?? questionGatewayRuntime.registerChannelDelivery;
        backupDeps = deps.backup;
        const machine = deps.machineSampler ?? machineSampler(hostCommandRunner(api.runtime?.system));
        sampler = machine;
        hostApi = api;
        reportStatus = (status) => { try {
            cfg.reportStatus?.(status);
        }
        catch { } };
        const generation = {};
        transportGeneration = generation;
        activeRuntimeBinding = pinned;
        runtimeBindingRestartRequired = false;
        backendUrl = pinned.backendUrl;
        fatalTransportError = undefined;
        activeOrigin = null;
        ingressStarted = false;
        token = pinned.connectorToken;
        stopped = false;
        negotiated = false;
        connectorUnavailableSince = Date.now();
        refusalNote = undefined;
        initializeIngress = (origin) => createIngress({
            api,
            accountId,
            origin,
            onDuplicate: (eventId) => api.logger.info?.(`${log} event ${eventId} is a message already queued, running or answered; not run again`),
            dispatch: async (frame, lifecycle, _claim, messageTurn) => {
                assertCurrentIngressScope(origin, generation);
                if (forceStopped)
                    throw new GatewayStoppedError();
                if (!drainAdmits())
                    throw new GatewayRestartingError();
                const working = workingStatus(frame.event_id, generation);
                const startedAt = Date.now();
                sendSessionHome({
                    agentId: frame.agent_id, sessionKey: octopusSessionKey(frame.agent_id, frame.channel_id, accountId), channelId: frame.channel_id,
                });
                let failed;
                let silent = false;
                const announced = frame.announcement === true;
                const reacted = frame.reaction !== undefined;
                const stopTurn = new AbortController();
                const turnLifecycle = {
                    ...lifecycle,
                    abortSignal: lifecycle.abortSignal ? AbortSignal.any([lifecycle.abortSignal, stopTurn.signal]) : stopTurn.signal,
                };
                const turn = {
                    replying: false, replied: false, ...(announced ? { announcement: true } : {}),
                    abort: () => stopTurn.abort(),
                    agentId: frame.agent_id, startedAt,
                };
                activeTurns.set(frame.event_id, turn);
                let completed = false;
                try {
                    liveChecklist()?.turnStarted({ accountId, channelId: frame.channel_id, agentId: frame.agent_id });
                }
                catch { }
                try {
                    if (appsOffered()) {
                        try {
                            await waitForApps({ accountId, channelId: frame.channel_id, agentId: frame.agent_id, eventId: frame.event_id }, (request) => requestApps(request), turnLifecycle.abortSignal);
                        }
                        catch { }
                    }
                    await dispatchOctopusInbound({
                        api,
                        accountId,
                        frame,
                        lifecycle: turnLifecycle,
                        validateOrigin: (currentCfg) => assertCurrentIngressScope(origin, generation, false, currentCfg),
                        onWorking: () => {
                            turn.started = true;
                            working.start();
                        },
                        deliver: async () => {
                            throw new Error("Octopus Prime replies require durable core-managed delivery");
                        },
                        logBook: { readSessionEntry: (params) => readEntry(params), sessionContext: sessionLogBook },
                        sessionReset: { readSessionEntry: (params) => readEntry(params), deleteSessionEntry: (params) => deleteEntry(params) },
                        onTurnFailed: (notice) => { failed = notice; },
                        onTurnSilent: () => { silent = true; },
                        onReply: (phase) => {
                            if (phase === "sending")
                                turn.replying = true;
                            else
                                turn.replied = true;
                        },
                        progressSent: () => turn.lastProgress,
                        machineLoad: () => (loadProtection ? machine.warnFor(frame.agent_id) : undefined),
                        inboundMedia: (current, signal) => framePictures(api, current, signal),
                        checklist: checklistOffered(),
                        guidance: {
                            cards: presentationOffered(), asks: askOffered(), reactions: reactionOffered(),
                            checklistCards: messageChecklistOffered(), compareCards: messageCompareOffered(),
                            agentFeedback: agentFeedbackSettings() !== undefined,
                        },
                        onFreshStart: () => {
                            try {
                                liveChecklist()?.freshStart({ accountId, channelId: frame.channel_id, agentId: frame.agent_id });
                            }
                            catch { }
                        },
                    });
                    completed = true;
                }
                finally {
                    if (activeTurns.get(frame.event_id) === turn)
                        activeTurns.delete(frame.event_id);
                    forgetTurnAttachments({ accountId, channelId: frame.channel_id, eventId: frame.event_id });
                    working.stop();
                    if (announced)
                        sendAnnouncementAck(frame, generation);
                    else if (turn.stopped) { }
                    else if (reacted && (failed || (!turn.replied && !turn.lastProgress)))
                        sendReactionAck(frame, generation);
                    else if (turn.held && !turn.replied) { }
                    else if (failed)
                        sendTurnFailure(frame, failed, generation);
                    else if (!turn.replied && turn.lastProgress)
                        endTurnOnProgress(turn.lastProgress, generation);
                    else if (silent && !turn.replied)
                        sendTurnSilent(frame, generation);
                    if (!turn.stopped && !failed && (turn.replied || turn.lastProgress))
                        messageTurn?.answered();
                    if (completed && !announced && !turn.stopped && !failed && (turn.replied || turn.lastProgress || silent)) {
                        sendAgentAvailable(frame.agent_id, generation);
                    }
                    if (completed && !turn.stopped && !failed) {
                        try {
                            liveChecklist()?.turnEnded({ accountId, channelId: frame.channel_id, agentId: frame.agent_id });
                        }
                        catch { }
                    }
                }
                reportSessionStats(frame, generation);
                reportTurnUsage(frame, generation, startedAt);
            },
            onError: (error) => api.logger.error(`${log} ingress error: ${String(error)}`),
        });
        connect();
    }
    async function stop() {
        stopped = true;
        transportGeneration = null;
        activeRuntimeBinding = null;
        runtimeBindingRestartRequired = false;
        initializeIngress = null;
        activeOrigin = null;
        ingressStarted = false;
        negotiated = false;
        fatalTransportError = undefined;
        if (heartbeat)
            clearInterval(heartbeat);
        heartbeat = null;
        stopResetStatus();
        stopDrainStatus();
        if (machineTimer)
            clearInterval(machineTimer);
        machineTimer = null;
        if (ownFilesTimer)
            clearInterval(ownFilesTimer);
        ownFilesTimer = null;
        if (silenceTimer)
            clearTimeout(silenceTimer);
        silenceTimer = null;
        if (reconnectTimer)
            clearTimeout(reconnectTimer);
        reconnectTimer = null;
        stopBackup();
        silentFailures.close();
        try {
            ws?.close();
        }
        catch { }
        ws = null;
        rejectPendingOutbound(new ConnectorSocketClosedError("Connector transport stopped before backend receipt"));
        wakeReadinessWaiters();
        const activeIngress = ingress;
        ingress = null;
        if (activeIngress)
            await activeIngress.close();
        hostApi = null;
    }
    function workingStatus(eventId, generation) {
        let keepalive = null;
        let finished = false;
        const send = () => {
            const socket = ws;
            if (transportGeneration !== generation || stopped || !negotiated || !socket || socket.readyState !== WebSocket.OPEN)
                return;
            socket.send(JSON.stringify({ type: "status", event_id: eventId, state: "working" }));
        };
        return {
            start: () => {
                if (!finished && !keepalive) {
                    keepalive = setInterval(() => {
                        try {
                            send();
                        }
                        catch { }
                    }, WORKING_KEEPALIVE_MS);
                }
                send();
            },
            stop: () => {
                finished = true;
                if (keepalive)
                    clearInterval(keepalive);
                keepalive = null;
            },
        };
    }
    function sendTurnFailedNotice(frame, notice, generation) {
        if (transportGeneration !== generation || stopped)
            return;
        sendOutbound({
            outboundId: notice.outboundId,
            eventId: frame.event_id,
            channelId: frame.channel_id,
            body: notice.body,
            notice: notice.cause,
        }).catch(() => {
            hostApi?.logger.warn(`${log} the failed-turn notice for event ${frame.event_id} was not sent`);
        });
    }
    function sendTurnFailure(frame, notice, generation) {
        if (transportGeneration !== generation || stopped)
            return;
        if (UNAVAILABLE_CAUSES.has(notice.cause) && sendAgentUnavailable(frame, notice))
            return;
        sendTurnFailedNotice(frame, notice, generation);
    }
    function sendAgentUnavailable(frame, notice) {
        const socket = ws;
        if (!socket || !negotiated || socket.readyState !== WebSocket.OPEN || !unavailableSockets.has(socket))
            return false;
        const sent = JSON.stringify([frame.event_id, frame.attempt ?? 1]);
        if (unavailableSent.has(sent))
            return true;
        try {
            socket.send(JSON.stringify(agentUnavailableFrame(frame, notice)));
        }
        catch {
            hostApi?.logger.warn(`${log} the unavailable agent for event ${frame.event_id} was not reported`);
            return false;
        }
        unavailableSent.add(sent);
        while (unavailableSent.size > REMEMBERED_UNAVAILABLE)
            unavailableSent.delete(unavailableSent.values().next().value);
        unavailableAgents.add(frame.agent_id);
        return true;
    }
    function sendAgentAvailable(agentId, generation) {
        if (transportGeneration !== generation || stopped || !unavailableAgents.has(agentId))
            return;
        const socket = ws;
        if (!socket || !negotiated || socket.readyState !== WebSocket.OPEN || !unavailableSockets.has(socket))
            return;
        try {
            socket.send(JSON.stringify(agentAvailableFrame(agentId)));
            unavailableAgents.delete(agentId);
        }
        catch {
            hostApi?.logger.warn(`${log} an agent's return was not reported`);
        }
    }
    function endTurnOnProgress(last, generation) {
        if (transportGeneration !== generation || stopped)
            return;
        sendOutbound(last).catch(() => {
            hostApi?.logger.warn(`${log} the progress message ending the turn of event ${last.eventId} was not confirmed as its answer`);
        });
    }
    function sendTurnSilent(frame, generation) {
        if (transportGeneration !== generation || stopped)
            return;
        const settled = { event_id: frame.event_id, channel_id: frame.channel_id, agent_id: frame.agent_id };
        silentTurns.delete(frame.event_id);
        silentTurns.set(frame.event_id, settled);
        while (silentTurns.size > REMEMBERED_SILENT_TURNS)
            silentTurns.delete(silentTurns.keys().next().value);
        writeTurnSilent(ws, settled);
    }
    function writeTurnSilent(socket, settled) {
        if (!socket || !negotiated || socket.readyState !== WebSocket.OPEN || !silenceSockets.has(socket))
            return;
        try {
            socket.send(JSON.stringify(turnSilentFrame(settled)));
        }
        catch {
            hostApi?.logger.warn(`${log} the silent turn of event ${settled.event_id} was not reported`);
        }
    }
    function settleSilentTurn(socket, eventId) {
        if (ws !== socket || stopped)
            return;
        const settled = silentTurns.get(eventId);
        if (settled)
            writeTurnSilent(socket, settled);
        const ack = announcementAcks.get(eventId);
        if (ack)
            writeAnnouncementAck(socket, ack);
        const reactionAck = reactionAcks.get(eventId);
        if (reactionAck)
            writeReactionAck(socket, reactionAck);
    }
    function sendReactionAck(frame, generation) {
        if (transportGeneration !== generation || stopped)
            return;
        const ack = { event_id: frame.event_id, channel_id: frame.channel_id, agent_id: frame.agent_id };
        reactionAcks.delete(frame.event_id);
        reactionAcks.set(frame.event_id, ack);
        while (reactionAcks.size > REMEMBERED_REACTION_ACKS)
            reactionAcks.delete(reactionAcks.keys().next().value);
        writeReactionAck(ws, ack);
    }
    function writeReactionAck(socket, ack) {
        if (!socket || !negotiated || socket.readyState !== WebSocket.OPEN || !reactionSockets.has(socket))
            return;
        try {
            socket.send(JSON.stringify(reactionAckFrame(ack)));
        }
        catch {
            hostApi?.logger.warn(`${log} the reaction turn of event ${ack.event_id} was not confirmed`);
        }
    }
    function sendAnnouncementAck(frame, generation) {
        if (transportGeneration !== generation || stopped)
            return;
        const ack = { event_id: frame.event_id, channel_id: frame.channel_id, agent_id: frame.agent_id };
        announcementAcks.delete(frame.event_id);
        announcementAcks.set(frame.event_id, ack);
        while (announcementAcks.size > REMEMBERED_ANNOUNCEMENTS)
            announcementAcks.delete(announcementAcks.keys().next().value);
        writeAnnouncementAck(ws, ack);
    }
    function writeAnnouncementAck(socket, ack) {
        if (!socket || !negotiated || socket.readyState !== WebSocket.OPEN || !announcementSockets.has(socket))
            return;
        try {
            socket.send(JSON.stringify(announcementAckFrame(ack)));
        }
        catch {
            hostApi?.logger.warn(`${log} the announcement of event ${ack.event_id} was not confirmed`);
        }
    }
    function reportSessionStats(frame, generation) {
        const socket = ws;
        if (transportGeneration !== generation || stopped || !negotiated || !socket
            || socket.readyState !== WebSocket.OPEN || !sessionStatsSockets.has(socket))
            return;
        try {
            const stats = readSessionStats(readEntry, frame.agent_id, octopusSessionKey(frame.agent_id, frame.channel_id, accountId));
            if (stats)
                socket.send(JSON.stringify(sessionStatsFrame(frame.event_id, frame.agent_id, stats)));
        }
        catch (error) {
            hostApi?.logger.warn(`${log} session stats were not reported: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
    function reportTurnUsage(frame, generation, startedAt) {
        const socket = ws;
        if (transportGeneration !== generation || stopped || !negotiated || !socket
            || socket.readyState !== WebSocket.OPEN || !usageSockets.has(socket))
            return;
        try {
            const sessionKey = octopusSessionKey(frame.agent_id, frame.channel_id, accountId);
            const usage = turnUsage(readEntry({ agentId: frame.agent_id, sessionKey }), startedAt, sessionKey, usageMemory);
            if (usage)
                socket.send(JSON.stringify(usageFrame(frame.event_id, frame.agent_id, usage)));
        }
        catch (error) {
            hostApi?.logger.warn(`${log} turn usage was not reported: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
    function scheduleReconnect(reason, refused = false) {
        if (stopped)
            return;
        retry += 1;
        refusalNote = refused ? reason : undefined;
        const delay = Math.min(1_000 * 2 ** retry, refused ? REFUSED_RETRY_MAX_MS : 15_000);
        hostApi?.logger.warn(`${log} connector ${reason}; reconnecting in ${delay / 1_000} seconds`);
        reportStatus({ connected: undefined, lastError: `connector ${reason}` });
        reconnectTimer = setTimeout(connect, delay);
    }
    function connect() {
        if (!hostApi || stopped || !initializeIngress)
            return;
        const url = `${wsBase(backendUrl)}/api/connector/ws`;
        let socket;
        try {
            socket = createSocket(url, { headers: { Authorization: `Bearer ${token}` } });
        }
        catch {
            scheduleReconnect("socket could not be created");
            return;
        }
        ws = socket;
        negotiated = false;
        let announcedAgentIds = new Set();
        let announcedAgentSnapshot = "";
        let rosterSentAt;
        let reportsCommands = false;
        let reportedCommands = "";
        let reportingCommands = false;
        let commandHeartbeats = 0;
        const reportCommands = async () => {
            if (!reportsCommands || reportingCommands)
                return;
            reportingCommands = true;
            try {
                const report = await commandsReport(currentAgentConfig(), currentAgentAnnouncement().map((agent) => agent.id), loadCommandRegistry);
                if (!report || ws !== socket || stopped)
                    return;
                const snapshot = JSON.stringify(report);
                if (snapshot === reportedCommands)
                    return;
                sendOnSocket({ type: "agent.commands", agents: report });
                reportedCommands = snapshot;
            }
            catch {
            }
            finally {
                reportingCommands = false;
            }
        };
        let reportsModels = false;
        let reportedModels = "";
        let reportingModels = false;
        const modelRequests = createModelRequests({
            send: (frame) => sendOnSocket(frame),
            isAgentAllowed: (agentId) => announcedAgentIds.has(agentId) && currentAgentAnnouncement().some((agent) => agent.id === agentId),
            sessionKey: (agentId, conversationId) => octopusSessionKey(agentId, conversationId, accountId),
            readEntry: (params) => readEntry(params),
            config: () => currentAgentConfig(),
            runCommand: (command) => {
                if (!hostApi)
                    throw new Error("Octopus Prime host runtime is unavailable");
                return runModelCommand(hostApi, { ...command, accountId });
            },
            ...(loadModelsSdk ? { loadSdk: loadModelsSdk } : {}),
            onAgentDefaultChanged: () => { void reportModels(); },
        });
        const reportModels = async () => {
            if (!reportsModels || reportingModels)
                return;
            reportingModels = true;
            try {
                const report = await modelsReport(currentAgentConfig(), currentAgentAnnouncement().map((agent) => agent.id), loadModelsSdk);
                if (!report || ws !== socket || stopped)
                    return;
                modelRequests.noteReport(report);
                const snapshot = JSON.stringify(report);
                if (snapshot === reportedModels)
                    return;
                sendOnSocket({ type: MODELS_FRAME, agents: report });
                reportedModels = snapshot;
            }
            catch {
            }
            finally {
                reportingModels = false;
            }
        };
        const releaseSocket = (reason, refused = false) => {
            if (ws !== socket)
                return;
            announcedAgentIds.clear();
            negotiated = false;
            setApprovalsEnabled(accountId, false);
            connectorUnavailableSince ??= Date.now();
            if (heartbeat)
                clearInterval(heartbeat);
            heartbeat = null;
            if (machineTimer)
                clearInterval(machineTimer);
            machineTimer = null;
            if (ownFilesTimer)
                clearInterval(ownFilesTimer);
            ownFilesTimer = null;
            if (silenceTimer)
                clearTimeout(silenceTimer);
            silenceTimer = null;
            stopBackup();
            silentFailures.disconnected();
            ws = null;
            rejectPendingOutbound(new ConnectorSocketClosedError("Connector socket closed before backend receipt"));
            wakeReadinessWaiters();
            if (refused)
                forgetIfJoined();
            scheduleReconnect(reason, refused);
        };
        const watchSilence = () => {
            if (silenceTimer)
                clearTimeout(silenceTimer);
            silenceTimer = setTimeout(() => {
                if (ws !== socket || stopped)
                    return;
                releaseSocket(`socket was silent for ${CONNECTOR_SILENCE_LIMIT_MS / 1_000} seconds`);
                try {
                    socket.terminate();
                }
                catch { }
            }, CONNECTOR_SILENCE_LIMIT_MS);
        };
        watchSilence();
        const sendOnSocket = (frame) => {
            if (ws !== socket || stopped || socket.readyState !== WebSocket.OPEN)
                throw new Error("Connector socket is not active");
            socket.send(JSON.stringify(frame));
        };
        const handleInbound = createTransportInboundHandler({
            admission: {
                receive(frame) {
                    if (!ingress || !activeOrigin)
                        throw new Error("Ingress origin is not authenticated");
                    return ingress.receive(frame);
                },
            },
            send: sendOnSocket,
            isNegotiated: () => ws === socket && !stopped && negotiated,
            isAgentAllowed: (agentId) => announcedAgentIds.has(agentId) && currentAgentAnnouncement().some((agent) => agent.id === agentId),
            onPong: (pong) => {
                const said = loadProtectionOf(pong);
                if (said !== undefined && ws === socket && !stopped)
                    loadProtection = said;
            },
            onWelcome: async (welcome) => {
                const generation = transportGeneration;
                if (!generation || ws !== socket || stopped)
                    return;
                const origin = createIngressOrigin({ backendUrl, connectorId: welcome.connector_id, accountId });
                if (activeRuntimeBinding?.connectorId !== origin.connectorId) {
                    fatalTransportError = "Authenticated connector does not match the configured connector identity pin";
                    stopped = true;
                    reportStatus({ connected: undefined, lastError: PIN_MISMATCH_STATUS });
                    throw new Error(fatalTransportError);
                }
                if (activeOrigin && activeOrigin.key !== origin.key) {
                    throw new Error("Authenticated connector changed within an active ingress generation");
                }
                assertCurrentIngressScope(origin, generation, true);
                if (!ingress) {
                    if (!initializeIngress)
                        throw new Error("Ingress generation is no longer active");
                    ingress = initializeIngress(origin);
                    activeOrigin = origin;
                }
                const agents = currentAgentAnnouncement();
                rosterSentAt = Date.now();
                const announced = await announceAgents(sendOnSocket, agents);
                if (ws !== socket || stopped)
                    return;
                announcedAgentIds = announced;
                announcedAgentSnapshot = JSON.stringify(agents);
                if (welcomeOffers(welcome, SESSION_STATS_CAPABILITY))
                    sessionStatsSockets.add(socket);
                if (welcomeOffers(welcome, LOG_BOOK_CAPABILITY))
                    logBookSockets.add(socket);
                if (welcomeOffers(welcome, PROJECT_FOLDER_CAPABILITY))
                    folderSockets.add(socket);
                if (welcomeOffers(welcome, CHANNEL_HISTORY_CAPABILITY))
                    historySockets.add(socket);
                if (welcomeOffers(welcome, TURN_SILENCE_CAPABILITY))
                    silenceSockets.add(socket);
                if (welcomeOffers(welcome, SESSION_TITLE_CAPABILITY))
                    titleSockets.add(socket);
                if (welcomeOffers(welcome, MACHINE_STATS_CAPABILITY))
                    machineSockets.add(socket);
                if (welcomeOffers(welcome, SILENT_FAILURES_CAPABILITY))
                    silentFailureSockets.add(socket);
                if (welcomeOffers(welcome, AGENT_WORK_CAPABILITY))
                    workSockets.add(socket);
                if (welcomeOffers(welcome, AGENT_WORK_CAPABILITY) && welcomeOffers(welcome, AGENT_ITEMS_CAPABILITY))
                    itemSockets.add(socket);
                if (welcomeOffers(welcome, AGENT_RESTARTS_CAPABILITY))
                    restartSockets.add(socket);
                if (welcomeOffers(welcome, APPS_CAPABILITY))
                    appsSockets.add(socket);
                if (welcomeOffers(welcome, AGENT_USAGE_CAPABILITY))
                    usageSockets.add(socket);
                setApprovalsEnabled(accountId, false);
                if (welcomeOffers(welcome, AGENT_APPROVALS_CAPABILITY)) {
                    approvalSockets.add(socket);
                    sendOnSocket({ type: APPROVALS_HELLO });
                }
                if (welcomeOffers(welcome, RICH_PRESENTATION_CAPABILITY))
                    presentationSockets.add(socket);
                if (welcomeOffers(welcome, ASK_USER_CAPABILITY))
                    askSockets.add(socket);
                if (welcomeOffers(welcome, INBOUND_MEDIA_CAPABILITY))
                    mediaSockets.add(socket);
                if (welcomeOffers(welcome, ANNOUNCEMENTS_CAPABILITY))
                    announcementSockets.add(socket);
                if (welcomeOffers(welcome, FEEDBACK_CAPABILITY))
                    feedbackSockets.add(socket);
                if (welcomeOffers(welcome, AGENT_FEEDBACK_CAPABILITY)) {
                    const said = agentFeedbackSettingsOf(welcome.agent_feedback);
                    if (said)
                        agentFeedbackOn.set(socket, said);
                }
                if (welcomeOffers(welcome, LIVE_CHECKLIST_CAPABILITY))
                    checklistSockets.add(socket);
                if (welcomeOffers(welcome, LIVE_CHECKLIST_CAPABILITY) && welcomeOffers(welcome, HELPER_CARDS_CAPABILITY))
                    helperCardSockets.add(socket);
                if (welcomeOffers(welcome, CLAIMS_CAPABILITY))
                    claimsSockets.add(socket);
                if (welcomeOffers(welcome, CORTEX_CAPABILITY))
                    cortexSockets.add(socket);
                if (welcomeOffers(welcome, CORTEX_CAPABILITY) && welcomeOffers(welcome, NOTES_LOAD_CAPABILITY))
                    notesLoadSockets.add(socket);
                if (welcomeOffers(welcome, CORTEX_CAPABILITY) && welcomeOffers(welcome, CORTEX_HABITS_CAPABILITY))
                    habitsSockets.add(socket);
                if (welcomeOffers(welcome, NEST_CAPABILITY))
                    nestSockets.add(socket);
                if (welcomeOffers(welcome, DECISIONS_CAPABILITY))
                    decisionsSockets.add(socket);
                if (welcomeOffers(welcome, AGENT_UNAVAILABLE_CAPABILITY))
                    unavailableSockets.add(socket);
                if (welcomeOffers(welcome, MESSAGE_REACTION_CAPABILITY))
                    reactionSockets.add(socket);
                if (welcomeOffers(welcome, MESSAGE_CHECKLIST_CAPABILITY))
                    messageChecklistSockets.add(socket);
                if (welcomeOffers(welcome, MESSAGE_COMPARE_CAPABILITY))
                    messageCompareSockets.add(socket);
                if (welcomeOffers(welcome, BACKUP_CAPABILITY)) {
                    backupSockets.add(socket);
                    startBackup();
                }
                reportsCommands = welcomeOffers(welcome, SLASH_COMMANDS_CAPABILITY);
                reportsModels = welcomeOffers(welcome, AGENT_MODELS_CAPABILITY);
                loadProtection = loadProtectionOf(welcome) ?? true;
                void sampler?.refresh();
                if (machineTimer)
                    clearInterval(machineTimer);
                machineTimer = setInterval(() => { void sampler?.refresh(); }, BUSY_SAMPLE_EVERY_MS);
                negotiated = true;
                connectorUnavailableSince = null;
                refusalNote = undefined;
                retry = 0;
                reportStatus({ connected: true, lastConnectedAt: Date.now(), lastError: null });
                if (!ingressStarted) {
                    ingress.start();
                    ingressStarted = true;
                }
                if (heartbeat)
                    clearInterval(heartbeat);
                heartbeat = setInterval(() => {
                    try {
                        const current = currentAgentAnnouncement();
                        const snapshot = JSON.stringify(current);
                        if (snapshot !== announcedAgentSnapshot) {
                            rosterSentAt = Date.now();
                            sendOnSocket({ type: "agents.announce", agents: current });
                            announcedAgentIds = new Set(current.map((agent) => agent.id));
                            announcedAgentSnapshot = snapshot;
                            commandHeartbeats = 0;
                        }
                        if (commandHeartbeats++ % COMMANDS_CHECK_HEARTBEATS === 0) {
                            void reportCommands();
                            void reportModels();
                        }
                        const version = hostOpenClawVersion();
                        const machine = machineSockets.has(socket) ? sharedMachineStats() : undefined;
                        sendOnSocket({
                            type: "ping",
                            ...(version ? { openclaw_version: version } : {}),
                            ...(machine ? { machine } : {}),
                        });
                        void sampler?.refresh();
                    }
                    catch {
                        socket.close();
                    }
                }, HEARTBEAT_INTERVAL_MS);
                if (reportsCommands || reportsModels) {
                    commandHeartbeats = 1;
                    void reportCommands();
                    void reportModels();
                }
                try {
                    sendKnownSessionHomes();
                }
                catch { }
                if (checklistSockets.has(socket)) {
                    try {
                        liveChecklist()?.connected(accountId);
                    }
                    catch { }
                }
                if (ownFilesTimer)
                    clearInterval(ownFilesTimer);
                ownFilesTimer = null;
                if (cortexSockets.has(socket)) {
                    void reportOwnFiles(socket, sendOnSocket);
                    ownFilesTimer = setInterval(() => { void reportOwnFiles(socket, sendOnSocket); }, OWN_FILES_EVERY_MS);
                }
                wakeReadinessWaiters();
            },
            onControlFrame: (frame) => (isStopStateFrame(frame.type) ? handleForceStopFrame(frame, sendOnSocket)
                : forceStopped && isWakeFrame(frame.type) ? true
                    : frame.type === "message.inbound" && !drainAdmits() ? true
                        : frame.type === RESET_FRAME ? handleGatewayReset(frame, sendOnSocket)
                            : frame.type === MESSAGE_EDITED_FRAME ? handleMessageEdited(frame, (agentId) => announcedAgentIds.has(agentId)
                                && currentAgentAnnouncement().some((agent) => agent.id === agentId))
                                : frame.type === MESSAGE_REACTION_FRAME ? handleMessageReaction(frame, (agentId) => announcedAgentIds.has(agentId)
                                    && currentAgentAnnouncement().some((agent) => agent.id === agentId))
                                    : frame.type === APPROVALS_CONFIG || frame.type === APPROVAL_DECIDE
                                        ? handleApprovalFrame(frame, socket, sendOnSocket)
                                        : frame.type === ANSWER_FRAME ? handleQuestionAnswer(frame, (agentId) => announcedAgentIds.has(agentId)
                                            && currentAgentAnnouncement().some((agent) => agent.id === agentId))
                                            : frame.type === SUMMARY_REQUEST_FRAME ? handleSummaryRequest(frame, (agentId) => announcedAgentIds.has(agentId)
                                                && currentAgentAnnouncement().some((agent) => agent.id === agentId))
                                                : frame.type === BACKUP_RUN_FRAME ? handleBackupRun(socket)
                                                    : frame.type === CHECKLIST_REFRESH_FRAME ? handleChecklistRefresh(frame, socket)
                                                        : frame.type === CHECKLIST_RECONCILE_FRAME ? handleChecklistReconcile(frame, socket)
                                                            : frame.type === CHECKLIST_UNPACK_FRAME ? handleChecklistUnpack(frame, socket)
                                                                : frame.type === AGENT_FEEDBACK_SETTINGS ? handleAgentFeedbackSettings(frame, socket)
                                                                    : frame.type === UPDATE_NOTICE_FRAME ? handleUpdateNotice(frame, socket)
                                                                        : frame.type === JOIN_ORG_FRAME || frame.type === LEAVE_ORG_FRAME ? handleOrgFrame(frame, socket, sendOnSocket)
                                                                            : frame.type === SILENT_FAILURES_RESULT_FRAME || frame.type === SILENT_FAILURES_REJECTED_FRAME
                                                                                ? handleSilentFailureAnswer(frame, socket)
                                                                                : frame.type === MODEL_GET_FRAME || frame.type === MODEL_SET_FRAME
                                                                                    ? (reportsModels ? modelRequests.handle(frame) : true)
                                                                                    : handleOutboundControlFrame(frame)),
            onOffered: (eventId) => settleSilentTurn(socket, eventId),
            onAdmitted: (frame) => { void reportNotesLoad(socket, frame, sendOnSocket); },
            onRefused: (refusal) => {
                try {
                    hostApi?.logger.warn(`${log} ${refusedMessageLine(refusal)}`);
                }
                catch { }
            },
        });
        socket.on("open", () => {
            if (ws !== socket || stopped)
                return;
            watchSilence();
            sendOnSocket(negotiationFrame(hostOpenClawVersion()));
        });
        let closedHere;
        let welcoming;
        const closeUnusable = (closeReason, why) => {
            if (socket.readyState === WebSocket.OPEN)
                closedHere ??= why;
            try {
                socket.close(1002, closeReason);
            }
            catch { }
        };
        socket.on("message", (raw) => {
            if (ws !== socket || stopped)
                return;
            watchSilence();
            let data;
            try {
                data = JSON.parse(raw.toString());
            }
            catch {
                closeUnusable("invalid-json", UNREADABLE_FRAME_REASON);
                return;
            }
            const frameType = data && typeof data === "object" ? data.type : undefined;
            const turn = frameType === "welcome" ? undefined : welcoming;
            const handled = turn ? turn.then((taken) => (!taken || ws !== socket || stopped ? undefined : handleInbound(data))) : handleInbound(data);
            if (frameType === "welcome")
                welcoming = handled.then(() => true, () => false);
            handled.catch((error) => {
                hostApi?.logger.error(`${log} inbound error: ${String(error)}`);
                closeUnusable("protocol-error", UNHANDLED_FRAME_REASON);
            });
        });
        let refusedStatus;
        socket.on("close", (code) => releaseSocket(refusedStatus !== undefined ? refusalReason(refusedStatus)
            : closedHere !== undefined ? closedHere
                : code === 1002 && rosterSentAt !== undefined && Date.now() - rosterSentAt <= ROSTER_REFUSAL_WINDOW_MS
                    ? rosterRefusedReason()
                    : code === STOP_CLOSE_CODE ? `socket closed by Octopus Prime after a force stop (code ${code})`
                        : `socket closed (code ${code})`, refusedStatus !== undefined));
        socket.on("error", (error) => {
            if (ws !== socket)
                return;
            refusedStatus ??= upgradeRefusalStatus(error);
            try {
                socket.close();
            }
            catch { }
        });
    }
    function assertCurrentIngressScope(origin, generation, beforeOpen = false, currentCfg) {
        if (transportGeneration !== generation || stopped || (!beforeOpen && activeOrigin?.key !== origin.key)) {
            throw new Error("Ingress origin generation is no longer active");
        }
        const cfg = currentCfg ?? currentAgentConfig();
        const binding = activeRuntimeBinding;
        let current = null;
        try {
            current = resolvePinnedRuntimeConfig(accountSection(cfg, accountId));
        }
        catch { }
        if (!accountEnabled(cfg, accountId) || !binding || !current
            || !sameRuntimeBinding(current, binding)
            || binding.backendUrl !== origin.backendUrl
            || binding.connectorId !== origin.connectorId) {
            runtimeBindingRestartRequired = true;
            throw new Error("Current configuration does not match the authenticated ingress origin");
        }
    }
    function status(cfg) {
        if (fatalTransportError)
            return { state: "error", restartPending: false, error: fatalTransportError };
        if (!transportGeneration)
            return { state: "stopped", restartPending: false };
        let current;
        try {
            current = resolvePinnedRuntimeConfig(accountSection(cfg, accountId));
        }
        catch (error) {
            return { state: "restart-required", restartPending: true, error: error instanceof Error ? error.message : String(error) };
        }
        if (!activeRuntimeBinding || !sameRuntimeBinding(current, activeRuntimeBinding)) {
            runtimeBindingRestartRequired = true;
        }
        if (runtimeBindingRestartRequired) {
            return {
                state: "restart-required",
                restartPending: true,
                error: "Connector pin changed; restart the Octopus Prime channel account to activate the new identity generation",
            };
        }
        return { state: negotiated ? "ready" : "starting", restartPending: false };
    }
    function hostOpenClawVersion() {
        try {
            const version = hostApi?.runtime.version;
            return typeof version === "string" && version.length > 0 && version.length <= 64 ? version : undefined;
        }
        catch {
            return undefined;
        }
    }
    function sharedMachineStats() {
        try {
            return machineStatsShared(currentAgentConfig()) ? sampler?.report() : undefined;
        }
        catch {
            return undefined;
        }
    }
    function currentAgentConfig() {
        if (!hostApi)
            throw new Error("Octopus Prime host runtime is unavailable");
        return hostApi.runtime.config.current();
    }
    function configuredOutboundBinding(cfg) {
        if (!accountEnabled(cfg, accountId))
            return null;
        try {
            return resolvePinnedRuntimeConfig(accountSection(cfg, accountId));
        }
        catch {
            return null;
        }
    }
    function captureOutboundReadiness(cfg) {
        const generation = transportGeneration;
        const binding = activeRuntimeBinding;
        const origin = activeOrigin;
        const socket = ws;
        if (!generation || !binding || !origin || !socket || stopped || !negotiated || socket.readyState !== WebSocket.OPEN)
            return null;
        const supplied = configuredOutboundBinding(cfg);
        let current;
        try {
            current = configuredOutboundBinding(currentAgentConfig());
        }
        catch {
            return null;
        }
        if (runtimeBindingRestartRequired)
            return null;
        if (!current || !sameRuntimeBinding(current, binding)
            || binding.backendUrl !== origin.backendUrl
            || binding.connectorId !== origin.connectorId
            || accountId !== origin.accountId) {
            runtimeBindingRestartRequired = true;
            return null;
        }
        if (!supplied || !sameRuntimeBinding(supplied, binding))
            return null;
        return Object.freeze({ generation, binding, origin, socket });
    }
    function assertCurrentOutboundReadiness(snapshot) {
        if (transportGeneration !== snapshot.generation || activeRuntimeBinding !== snapshot.binding
            || activeOrigin?.key !== snapshot.origin.key
            || ws !== snapshot.socket || stopped || !negotiated || snapshot.socket.readyState !== WebSocket.OPEN) {
            throw new Error("Connector outbound readiness generation is no longer current");
        }
        const current = configuredOutboundBinding(currentAgentConfig());
        if (runtimeBindingRestartRequired || !current || !sameRuntimeBinding(current, snapshot.binding)
            || snapshot.binding.backendUrl !== snapshot.origin.backendUrl
            || snapshot.binding.connectorId !== snapshot.origin.connectorId
            || accountId !== snapshot.origin.accountId) {
            runtimeBindingRestartRequired = true;
            throw new Error("Current configuration no longer matches the authenticated outbound origin");
        }
    }
    function currentAgentAnnouncement() {
        const cfg = currentAgentConfig();
        if (!accountEnabled(cfg, accountId))
            return [];
        return accountAgentIds(cfg, accountId).map((id) => ({
            id,
            name: announcedName(resolveAgentIdentity(cfg, id)?.name?.trim() || id),
            ...(sessionGuardAvailable(cfg, id) ? { capabilities: [SESSION_GUARD_CAPABILITY] } : {}),
        })).sort((a, b) => a.id.localeCompare(b.id));
    }
    async function announceAgents(sendFrame, agents = currentAgentAnnouncement()) {
        sendFrame({ type: "agents.announce", agents });
        return new Set(agents.map((agent) => agent.id));
    }
    async function reportOwnFiles(socket, sendFrame) {
        let cfg;
        let agents;
        try {
            cfg = currentAgentConfig();
            agents = currentAgentAnnouncement().map((agent) => agent.id);
        }
        catch {
            return;
        }
        let missed = 0;
        for (const agentId of agents) {
            if (ws !== socket || stopped)
                return;
            try {
                const frame = await ownFilesFrame(cfg, agentId);
                if (ws !== socket || stopped)
                    return;
                sendFrame(frame);
            }
            catch {
                missed += 1;
            }
        }
        if (missed > 0) {
            try {
                hostApi?.logger.warn(`${log} the size of ${missed === 1 ? "one agent's" : `${missed} agents'`} own files was not sent to Octopus Prime`);
            }
            catch { }
        }
    }
    async function reportNotesLoad(socket, frame, sendFrame) {
        const eventId = frame.event_id;
        const agentId = frame.agent_id;
        if (!notesLoadSockets.has(socket) || frame.cortex === undefined)
            return;
        if (typeof eventId !== "string" || !eventId || typeof agentId !== "string" || !agentId)
            return;
        if (notesChecked.has(eventId))
            return;
        notesChecked.add(eventId);
        while (notesChecked.size > REMEMBERED_NOTES_CHECKS)
            notesChecked.delete(notesChecked.values().next().value);
        try {
            const state = await notesLoadState(currentAgentConfig(), agentId, frame.cortex);
            if (state && ws === socket && !stopped)
                sendFrame(notesLoadFrame(eventId, agentId, state));
        }
        catch { }
    }
    function rejectPendingOutbound(error) {
        for (const pending of pendingOutbound.values()) {
            clearTimeout(pending.timer);
            pending.reject(error);
        }
        pendingOutbound.clear();
    }
    function wakeReadinessWaiters() {
        for (const wake of [...readinessWaiters])
            wake();
    }
    function waitForReadinessChange(ms, signal) {
        return new Promise((resolve) => {
            const wake = () => {
                clearTimeout(timer);
                readinessWaiters.delete(wake);
                signal?.removeEventListener("abort", wake);
                resolve();
            };
            const timer = setTimeout(wake, ms);
            readinessWaiters.add(wake);
            signal?.addEventListener("abort", wake, { once: true });
        });
    }
    async function awaitOutboundReadiness(signal) {
        for (;;) {
            if (signal?.aborted)
                throw signal.reason instanceof Error ? signal.reason : new Error("Outbound delivery was cancelled");
            const readiness = captureOutboundReadiness(currentAgentConfig());
            if (readiness)
                return readiness;
            const now = Date.now();
            connectorUnavailableSince ??= now;
            const remaining = connectorUnavailableSince + OUTBOUND_READY_WAIT_MS - now;
            if (remaining <= 0 || !transportGeneration || stopped || fatalTransportError || runtimeBindingRestartRequired) {
                throw new Error(`Connector is not ready with a current authenticated and explicitly pinned outbound origin${refusalNote ? `: connector ${refusalNote}` : ""}`);
            }
            await waitForReadinessChange(Math.min(remaining, OUTBOUND_READY_WAIT_MS), signal);
        }
    }
    function awaitReply(kind, key, answerMs = OUTBOUND_RECEIPT_TIMEOUT_MS) {
        let pending;
        const promise = new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                pendingOutbound.delete(key);
                reject(new OutboundTimeoutError(`Timed out waiting for backend ${kind} receipt`));
            }, answerMs);
            pending = { resolve, reject, timer };
        });
        pendingOutbound.set(key, pending);
        return {
            promise,
            cancel: () => {
                clearTimeout(pending.timer);
                if (pendingOutbound.get(key) === pending)
                    pendingOutbound.delete(key);
            },
        };
    }
    function requestOutbound(kind, outboundId, frame, options = {}) {
        const key = outboundKey(kind, outboundId);
        const active = activeOutboundRequests.get(key);
        if (active)
            return active;
        const request = writeOutboundFrame(kind, key, frame, options).finally(() => activeOutboundRequests.delete(key));
        activeOutboundRequests.set(key, request);
        return request;
    }
    async function writeOutboundFrame(kind, key, frame, options) {
        let lastClose;
        for (let writes = 0;;) {
            let readiness;
            try {
                readiness = await awaitOutboundReadiness(options.signal);
                assertCurrentOutboundReadiness(readiness);
            }
            catch (error) {
                throw unwrittenFailure(kind, error, lastClose);
            }
            try {
                options.assertHandoff?.();
                options.assertSocket?.(readiness.socket);
            }
            catch (error) {
                throw unwrittenFailure(kind, new Error(error instanceof Error ? error.message : String(error)), lastClose);
            }
            const reply = awaitReply(kind, key, options.answerMs);
            try {
                readiness.socket.send(JSON.stringify(frame));
            }
            catch (error) {
                reply.cancel();
                throw unwrittenFailure(kind, error, lastClose);
            }
            writes += 1;
            try {
                return await reply.promise;
            }
            catch (error) {
                if (!(error instanceof ConnectorSocketClosedError) || writes >= Math.min(options.writes ?? MAX_OUTBOUND_WRITES, MAX_OUTBOUND_WRITES)) {
                    throw error;
                }
                lastClose = error;
            }
        }
    }
    function settlePending(key, value) {
        const pending = pendingOutbound.get(key);
        if (!pending)
            return false;
        pendingOutbound.delete(key);
        clearTimeout(pending.timer);
        if (value instanceof Error)
            pending.reject(value);
        else
            pending.resolve(value);
        return true;
    }
    function handleOutboundControlFrame(frame) {
        if (frame.type === APPROVAL_CHECK_RESULT) {
            const requestId = typeof frame.request_id === "string" ? frame.request_id : "";
            if (!requestId)
                return false;
            return settlePending(outboundKey("ask", requestId), { status: "approval_check", frame });
        }
        if (frame.type === APPROVAL_RESULT || frame.type === APPROVAL_REJECTED) {
            const requestId = typeof frame.request_id === "string" ? frame.request_id : "";
            if (!requestId)
                return false;
            return settlePending(outboundKey("approval", requestId), { status: "approval", frame });
        }
        if (frame.type === MESSAGE_CHECKLIST_DONE_RESULT_FRAME) {
            const requestId = typeof frame.request_id === "string" ? frame.request_id : "";
            if (!requestId)
                return false;
            return settlePending(outboundKey("checklist", requestId), { status: "message_checklist", frame });
        }
        if (frame.type === RESTART_RESULT) {
            const requestId = typeof frame.request_id === "string" ? frame.request_id : "";
            if (!requestId)
                return false;
            return settlePending(outboundKey("restart", requestId), { status: "agent_restart", frame });
        }
        if (frame.type === APPS_RESULT || frame.type === APPS_REJECTED) {
            const requestId = typeof frame.request_id === "string" ? frame.request_id : "";
            if (!requestId)
                return false;
            return settlePending(outboundKey("apps", requestId), { status: "apps", frame });
        }
        if (frame.type === "message.post.receipt" || frame.type === "message.post.refused") {
            const postId = typeof frame.post_id === "string" ? frame.post_id : "";
            if (!postId)
                return false;
            if (frame.type === "message.post.refused") {
                const reason = typeof frame.reason === "string" ? frame.reason : "refused";
                return settlePending(outboundKey("post", postId), new PostRefusedError(reason, typeof frame.detail === "string" ? frame.detail : undefined));
            }
            const messageId = typeof frame.message_id === "string" ? frame.message_id : "";
            if (!messageId)
                throw new Error("Backend post receipt omitted message identity");
            return settlePending(outboundKey("post", postId), { status: "sent", messageId });
        }
        if (frame.type === CLAIM_TAKEN_FRAME || frame.type === CLAIM_HELD_FRAME || frame.type === CLAIM_OUTSIDE_FRAME
            || frame.type === PROMISE_REFUSED_FRAME) {
            const clientId = typeof frame.client_id === "string" ? frame.client_id : "";
            if (clientId)
                return settlePending(outboundKey("claim", clientId), { status: "claim", frame });
            if (frame.type !== CLAIM_OUTSIDE_FRAME)
                return false;
        }
        if (frame.type === CLAIM_STATUS_FRAME || frame.type === CLAIM_OUTSIDE_FRAME) {
            return settlePending(outboundKey("check", CLAIM_CHECK_KEY), { status: "claim", frame });
        }
        const outboundId = typeof frame.outbound_id === "string" ? frame.outbound_id : "";
        if (!outboundId)
            return false;
        if (frame.type === "message.outbound.receipt") {
            const messageId = typeof frame.message_id === "string" ? frame.message_id : "";
            if (!messageId)
                throw new Error("Backend outbound receipt omitted message identity");
            return settlePending(outboundKey("send", outboundId), { status: "sent", messageId });
        }
        if (frame.type === "message.outbound.rejected") {
            const reason = typeof frame.reason === "string" ? frame.reason : "rejected";
            return settlePending(outboundKey("send", outboundId), new OutboundRejectedError(reason));
        }
        if (frame.type === "message.outbound.status.result") {
            if (frame.status === "not_sent") {
                return settlePending(outboundKey("status", outboundId), { status: "not_sent" });
            }
            const messageId = typeof frame.message_id === "string" ? frame.message_id : "";
            if (frame.status !== "sent" || !messageId)
                throw new Error("Backend returned an invalid outbound status receipt");
            return settlePending(outboundKey("status", outboundId), {
                status: "sent",
                messageId,
                ...(typeof frame.body_matches === "boolean" ? { bodyMatches: frame.body_matches } : {}),
            });
        }
        if (frame.type === "message.react.result") {
            const messageId = typeof frame.message_id === "string" ? frame.message_id : "";
            if (!messageId)
                throw new Error("Backend reaction receipt omitted message identity");
            return settlePending(outboundKey("react", outboundId), { status: "sent", messageId });
        }
        if (frame.type === "message.react.rejected") {
            const reason = typeof frame.reason === "string" ? frame.reason : "rejected";
            return settlePending(outboundKey("react", outboundId), new Error(`Backend rejected reaction: ${reason}`));
        }
        if (frame.type === "log_book.result") {
            return settlePending(outboundKey("log", outboundId), { status: "log_book", frame });
        }
        if (frame.type === "log_book.rejected") {
            const reason = typeof frame.reason === "string" ? frame.reason : "rejected";
            return settlePending(outboundKey("log", outboundId), new LogBookRefusedError(reason, frame));
        }
        if (frame.type === "audit.result") {
            return settlePending(outboundKey("audit", outboundId), { status: "audit", frame });
        }
        if (frame.type === "audit.rejected") {
            const reason = typeof frame.reason === "string" ? frame.reason : "rejected";
            return settlePending(outboundKey("audit", outboundId), new AuditRefusedError(reason));
        }
        if (frame.type === HISTORY_RESULT) {
            return settlePending(outboundKey("history", outboundId), { status: "channel_history", frame });
        }
        if (frame.type === HISTORY_REJECTED) {
            const reason = typeof frame.reason === "string" ? frame.reason : "rejected";
            return settlePending(outboundKey("history", outboundId), new ChannelHistoryRefusedError(reason));
        }
        if (frame.type === TITLE_RESULT) {
            return settlePending(outboundKey("title", outboundId), { status: "session_title", frame });
        }
        if (frame.type === TITLE_REJECTED) {
            const reason = typeof frame.reason === "string" ? frame.reason : "rejected";
            return settlePending(outboundKey("title", outboundId), new SessionTitleRefusedError(reason));
        }
        if (frame.type === WORK_RESULT) {
            return settlePending(outboundKey("work", outboundId), { status: "agent_work", frame });
        }
        if (frame.type === WORK_REJECTED) {
            const reason = typeof frame.reason === "string" ? frame.reason : "rejected";
            return settlePending(outboundKey("work", outboundId), new AgentWorkRefusedError(reason, typeof frame.detail === "string" ? frame.detail : undefined, typeof frame.code === "string" ? frame.code : undefined));
        }
        return false;
    }
    const heldNoticed = new Set();
    function sendHeldNotice(target) {
        if (stopped || heldNoticed.has(target.key))
            return;
        heldNoticed.add(target.key);
        while (heldNoticed.size > REMEMBERED_HELD_NOTICES)
            heldNoticed.delete(heldNoticed.values().next().value);
        const noticeId = heldNoticeOutboundId(target.outboundId);
        const sent = target.eventId
            ? sendOutbound({
                outboundId: noticeId, eventId: target.eventId, channelId: target.channelId, body: HELD_REPLY_NOTICE,
                ...(target.progress ? { progress: true } : {}),
            }).then(() => undefined)
            : requestOutbound("post", noticeId, postFrame({ postId: noticeId, channelId: target.channelId }, HELD_REPLY_NOTICE))
                .then(() => undefined);
        sent.catch(() => {
            hostApi?.logger.warn(`${log} the held-for-review line for ${target.eventId ? `event ${target.eventId}` : "a post"} was not sent`);
        });
    }
    async function sendOutbound(params) {
        if (!params.outboundId || !params.eventId || !params.channelId) {
            throw new Error("Stable outbound, parent event, and channel identities are required");
        }
        const result = await requestOutbound("send", params.outboundId, outboundFrame(params, params.body, params.place, params.notice, params.progress, params.attachments, { presentation: params.presentation, ask: params.ask }), { signal: params.signal, assertHandoff: params.assertHandoff });
        if (result.status !== "sent")
            throw new Error("Backend did not accept outbound intent");
        return result.messageId;
    }
    async function sendAgentPost(params) {
        if (!params.postId || !params.channelId)
            throw new Error("Stable post and channel identities are required");
        const limits = partLimits(params.postId, (longest, place) => postFrame({ ...params, postId: longest }, "", place, longestAttachments(params.attachments)));
        let bodies = splitReply(params.text, limits);
        let files = params.attachments?.length ? params.attachments : undefined;
        const offered = offeredExtras(params);
        const messageIds = [];
        for (let index = 0; index < bodies.length; index += 1) {
            const postId = replyPartOutboundId(params.postId, index);
            const place = bodies.length > 1 ? { replyId: params.postId, part: index + 1, parts: bodies.length } : undefined;
            const named = index === bodies.length - 1 ? files : undefined;
            const extras = frameExtras(bodies, offered, (body, candidate) => postFrame(params, body, undefined, longestAttachments(params.attachments), candidate));
            try {
                const result = await requestOutbound("post", postId, postFrame({ postId, channelId: params.channelId, sessionRef: params.sessionRef, agentOnly: params.agentOnly }, bodies[index], place, named, extras), { signal: params.signal, assertHandoff: params.assertHandoff });
                if (result.status !== "sent")
                    throw new Error("Backend did not accept the post");
                messageIds.push(result.messageId);
            }
            catch (error) {
                if (named && error instanceof PostRefusedError && FILE_REFUSALS.has(error.reason)) {
                    files = undefined;
                    bodies = partsWithoutFiles(bodies, index, params.textWithoutFiles, limits);
                    index -= 1;
                    continue;
                }
                if ((params.attachments !== undefined || (hasExtras(params) && bodies.length === 1))
                    && error instanceof PostRefusedError && error.reason === "identity_conflict") {
                    const saved = await reconcileOutbound(postId);
                    if (saved.status === "sent") {
                        messageIds.push(saved.messageId);
                        continue;
                    }
                }
                if (index === 0 && error instanceof PostRefusedError && isFinalRefusal(error.reason)) {
                    if (error.reason === HELD_FOR_REVIEW) {
                        sendHeldNotice({ key: `post|${params.postId}`, outboundId: params.postId, channelId: params.channelId });
                    }
                    countRefusal(error, `post|${params.postId}`);
                    const ended = finalRefusal(error);
                    hostApi?.logger.warn(`${log} ${ended.message}`);
                    throw ended;
                }
                if (index === 0)
                    throw error;
                const reason = error instanceof Error ? error.message : String(error);
                throw new Error(`Part ${index + 1} of ${bodies.length} of the post was not confirmed: ${reason}`);
            }
        }
        return messageIds;
    }
    async function sendOutboundReply(params) {
        if (!params.outboundId || !params.eventId || !params.channelId) {
            throw new Error("Stable outbound, parent event, and channel identities are required");
        }
        const turn = activeTurns.get(params.eventId);
        if (turn?.announcement || announcementAcks.has(params.eventId)) {
            throw new PlatformMessageNotDispatchedError(ANNOUNCEMENT_REPLY_DROPPED, {
                cause: new Error(ANNOUNCEMENT_REPLY_DROPPED), retryable: false,
            });
        }
        const progress = turn !== undefined && !turn.replying;
        const limits = replyPartLimits(params, progress, params.attachments);
        let bodies = splitReply(params.text, limits);
        let files = params.attachments?.length ? params.attachments : undefined;
        const offered = offeredExtras(params);
        const messageIds = [];
        let last;
        for (let index = 0; index < bodies.length; index += 1) {
            const named = index === bodies.length - 1 ? files : undefined;
            const extras = frameExtras(bodies, offered, (body, candidate) => outboundFrame(params, body, undefined, undefined, true, longestAttachments(params.attachments), candidate));
            try {
                last = {
                    outboundId: replyPartOutboundId(params.outboundId, index),
                    eventId: params.eventId,
                    channelId: params.channelId,
                    ...(params.agentOnly ? { agentOnly: true } : {}),
                    body: bodies[index],
                    place: bodies.length > 1 ? { replyId: params.outboundId, part: index + 1, parts: bodies.length } : undefined,
                    ...(named ? { attachments: [...named] } : {}),
                    ...(extras.presentation ? { presentation: extras.presentation } : {}),
                    ...(extras.ask ? { ask: extras.ask } : {}),
                };
                messageIds.push(await sendOutbound({ ...last, progress, signal: params.signal, assertHandoff: params.assertHandoff }));
            }
            catch (error) {
                if (named && error instanceof OutboundRejectedError && FILE_REFUSALS.has(error.reason)) {
                    files = undefined;
                    bodies = partsWithoutFiles(bodies, index, params.textWithoutFiles, limits);
                    index -= 1;
                    continue;
                }
                if ((params.attachments !== undefined || (hasExtras(params) && bodies.length === 1))
                    && error instanceof OutboundRejectedError && error.reason === "identity_conflict") {
                    const saved = await reconcileOutbound(replyPartOutboundId(params.outboundId, index));
                    if (saved.status === "sent") {
                        messageIds.push(saved.messageId);
                        continue;
                    }
                }
                if (index === 0 && error instanceof OutboundRejectedError && isFinalRefusal(error.reason)) {
                    if (error.reason === HELD_FOR_REVIEW) {
                        sendHeldNotice({
                            key: `${params.eventId}|${progress}`, outboundId: params.outboundId, eventId: params.eventId,
                            channelId: params.channelId, progress,
                        });
                        if (turn && !progress)
                            turn.held = true;
                    }
                    countRefusal(error, `reply|${params.outboundId}`, params.eventId);
                    const ended = finalRefusal(error);
                    hostApi?.logger.warn(`${log} ${ended.message}`);
                    throw ended;
                }
                if (index === 0) {
                    const saved = bodies.length > 1 && error instanceof OutboundRejectedError && error.reason === "identity_conflict"
                        ? await continueWholeSave(params, limits)
                        : undefined;
                    if (!saved)
                        throw error;
                    messageIds.push(saved.messageId);
                    bodies = [bodies[0], ...saved.rest];
                    continue;
                }
                const reason = error instanceof Error ? error.message : String(error);
                throw new Error(`Part ${index + 1} of ${bodies.length} of the reply was not confirmed: ${reason}`);
            }
        }
        if (progress && turn && last)
            turn.lastProgress = last;
        return messageIds;
    }
    async function uploadReplyFiles(params) {
        if (params.eventId && (activeTurns.get(params.eventId)?.announcement || announcementAcks.has(params.eventId))) {
            return { fileIds: [], failed: params.mediaUrls.length };
        }
        let readiness;
        try {
            readiness = await awaitOutboundReadiness(params.signal);
            assertCurrentOutboundReadiness(readiness);
        }
        catch (error) {
            throw notDispatched(error);
        }
        const fileIds = [];
        let failed = 0;
        let stop;
        for (let index = 0; index < params.mediaUrls.length; index += 1) {
            if (stop !== undefined || fileIds.length >= MAX_REPLY_FILES || index > UPLOAD_INDEX_MAX) {
                failed += 1;
                continue;
            }
            const mediaUrl = params.mediaUrls[index];
            const key = JSON.stringify([readiness.binding.backendUrl, readiness.binding.connectorId, params.channelId,
                params.eventId ?? null, params.outboundId, index]);
            const remembered = uploadedFiles.get(key);
            if (remembered) {
                fileIds.push(remembered);
                continue;
            }
            try {
                const file = await loadFile(mediaUrl, params.access);
                if (file.buffer.byteLength > MAX_REPLY_FILE_BYTES)
                    throw new Error("the file is larger than 5 MB");
                params.assertHandoff?.();
                const fileId = await uploadReplyFile(readiness.binding, params, index, file, params.signal);
                uploadedFiles.set(key, fileId);
                if (uploadedFiles.size > REMEMBERED_UPLOADS)
                    uploadedFiles.delete(uploadedFiles.keys().next().value);
                fileIds.push(fileId);
            }
            catch (error) {
                failed += 1;
                const reason = replyFileReason(error);
                if (error instanceof ReplyFileRefusedError && error.stopsReply)
                    stop = reason;
                hostApi?.logger.warn(`${log} file ${index + 1} of ${params.mediaUrls.length} of a reply couldn't be delivered: ${reason}. `
                    + `The reply is sent without it, and says so.`);
            }
        }
        return { fileIds, failed };
    }
    async function uploadReplyFile(binding, target, index, file, signal) {
        const query = new URLSearchParams({ channel_id: target.channelId, outbound_id: target.outboundId, index: String(index) });
        if (target.eventId)
            query.set("event_id", target.eventId);
        const form = new FormData();
        form.append("file", new Blob([new Uint8Array(file.buffer)], { type: file.contentType || "application/octet-stream" }), file.fileName || `attachment-${index + 1}`);
        const timeout = AbortSignal.timeout(REPLY_FILE_UPLOAD_TIMEOUT_MS);
        let response;
        try {
            response = await fetchFile(`${httpBase(binding.backendUrl)}/api/connector/files?${query}`, {
                method: "POST",
                headers: { authorization: `Bearer ${binding.connectorToken}` },
                body: form,
                redirect: "error",
                signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
            });
        }
        catch {
            throw new ReplyFileRefusedError(0, "");
        }
        let answer;
        try {
            answer = await response.json();
        }
        catch {
            answer = undefined;
        }
        const fields = answer && typeof answer === "object" ? answer : {};
        if (!response.ok)
            throw new ReplyFileRefusedError(response.status, typeof fields.code === "string" ? fields.code : "");
        if (typeof fields.file_id !== "string" || !FILE_ID.test(fields.file_id)) {
            throw new ReplyFileRefusedError(response.status, "unexpected_answer");
        }
        return fields.file_id;
    }
    async function continueWholeSave(params, limits) {
        const saved = wholeReplySave(params.text);
        const status = await reconcileOutbound(params.outboundId, createHash("sha256").update(saved.body, "utf8").digest("hex"));
        if (status.status !== "sent" || status.bodyMatches !== true)
            return undefined;
        return { messageId: status.messageId, rest: splitReplyFrom(params.text, limits, saved.kept) };
    }
    async function sendReaction(params) {
        if (!params.eventId || !params.emoji)
            throw new Error("A reaction needs the message's event id and an emoji");
        const outboundId = randomUUID();
        const result = await requestOutbound("react", outboundId, {
            type: "message.react",
            outbound_id: outboundId,
            event_id: params.eventId,
            emoji: params.emoji,
            remove: params.remove,
            ...(params.agentId ? { agent_id: params.agentId } : {}),
        }, { assertHandoff: params.assertHandoff });
        if (result.status !== "sent")
            throw new Error("Backend did not apply the reaction");
        return result.messageId;
    }
    async function reconcileOutbound(outboundId, bodySha256) {
        if (!outboundId)
            throw new Error("Stable outbound identity is required for reconciliation");
        const result = await requestOutbound("status", outboundId, {
            type: "message.outbound.status",
            outbound_id: outboundId,
            ...(bodySha256 ? { body_sha256: bodySha256 } : {}),
        });
        if (result.status === "log_book" || result.status === "audit" || result.status === "channel_history"
            || result.status === "session_title" || result.status === "agent_work" || result.status === "approval"
            || result.status === "message_checklist" || result.status === "claim" || result.status === "agent_restart"
            || result.status === "approval_check" || result.status === "apps") {
            throw new Error("Backend returned an invalid outbound status receipt");
        }
        return result;
    }
    async function reconcileOutboundReply(outboundId) {
        const messageIds = [];
        for (let index = 0; index < MAX_RECONCILED_PARTS; index += 1) {
            const result = await reconcileOutbound(replyPartOutboundId(outboundId, index));
            if (result.status === "not_sent")
                break;
            messageIds.push(result.messageId);
        }
        return messageIds.length > 0 ? { status: "sent", messageIds } : { status: "not_sent" };
    }
    async function requestLogBook(request, options = {}) {
        const outboundId = randomUUID();
        const result = await requestOutbound("log", outboundId, { ...request, outbound_id: outboundId }, {
            signal: options.signal,
            assertHandoff: options.assertHandoff,
            assertSocket: (socket) => {
                if (!logBookSockets.has(socket))
                    throw new Error("This Octopus Prime server does not offer the project log book");
            },
        });
        if (result.status !== "log_book")
            throw new Error("Backend did not answer the log book request");
        return result.frame;
    }
    async function requestAudit(request, options = {}) {
        const outboundId = randomUUID();
        const { type, ...fields } = request;
        const result = await requestOutbound("audit", outboundId, { type, outbound_id: outboundId, ...fields }, {
            signal: options.signal,
            assertHandoff: options.assertHandoff,
        });
        if (result.status !== "audit")
            throw new Error("Backend did not answer the audit request");
        return result.frame;
    }
    function logBookOffered() {
        return Boolean(ws && negotiated && logBookSockets.has(ws));
    }
    function folderOffered() {
        return Boolean(ws && negotiated && folderSockets.has(ws));
    }
    function feedbackOffered() {
        return Boolean(ws && negotiated && feedbackSockets.has(ws));
    }
    function agentFeedbackSettings() {
        return ws && negotiated ? agentFeedbackOn.get(ws) : undefined;
    }
    function cortexOffered() {
        return Boolean(ws && negotiated && cortexSockets.has(ws));
    }
    function habitsOffered() {
        return Boolean(ws && negotiated && habitsSockets.has(ws));
    }
    function nestOffered() {
        return Boolean(ws && negotiated && nestSockets.has(ws));
    }
    function decisionsOffered() {
        return Boolean(ws && negotiated && decisionsSockets.has(ws));
    }
    function presentationOffered() {
        return Boolean(ws && negotiated && presentationSockets.has(ws));
    }
    function askOffered() {
        return Boolean(ws && negotiated && askSockets.has(ws));
    }
    function mediaOffered() {
        return Boolean(ws && negotiated && mediaSockets.has(ws));
    }
    async function framePictures(api, frame, signal) {
        const binding = activeRuntimeBinding;
        const saveMedia = api.runtime?.channel?.media?.saveMediaBuffer;
        if (!frame.files?.length || !binding || !mediaOffered() || typeof saveMedia !== "function")
            return undefined;
        return loadInboundPictures({
            pictures: frame.files,
            eventId: frame.event_id,
            signal,
            download: (picture, pictureSignal) => fetchFile(`${httpBase(binding.backendUrl)}/api/connector/files/${encodeURIComponent(picture.id)}?${new URLSearchParams({ event_id: frame.event_id })}`, {
                headers: { authorization: `Bearer ${binding.connectorToken}` },
                redirect: "error",
                signal: pictureSignal,
            }),
            save: (buffer, contentType, maxBytes, fileName) => saveMedia(buffer, contentType, "inbound", maxBytes, fileName),
            warn: (message) => api.logger.warn(`${log} ${message}`),
        });
    }
    function offeredExtras(params) {
        return {
            ...(params.presentation && presentationOffered() ? { presentation: params.presentation } : {}),
            ...(params.ask && askOffered() ? { ask: params.ask } : {}),
        };
    }
    function sendQuestionFrame(frame) {
        const socket = ws;
        if (stopped || !negotiated || !socket || socket.readyState !== WebSocket.OPEN || !askSockets.has(socket))
            return;
        try {
            socket.send(JSON.stringify(frame));
        }
        catch { }
    }
    function watchQuestion(questionId, messageId) {
        try {
            registerQuestion({
                questionId,
                deliveryId: `octopus-prime:${accountId}:${messageId}`,
                finalize: (statusLine) => sendQuestionFrame(closedFrame(messageId, questionId, statusLine)),
            });
        }
        catch (error) {
            hostApi?.logger.warn(`${log} question ${questionId} is not watched: ${String(error)}`);
        }
    }
    function handleQuestionAnswer(raw, isAgentAllowed) {
        const frame = parseQuestionAnswer(raw);
        if (!frame || !isAgentAllowed(frame.agent_id) || !hostApi)
            return true;
        const api = hostApi;
        void (async () => {
            const outcome = await resolveAnswer(frame, api.runtime.config.current(), resolveQuestion);
            if (outcome === "failed")
                api.logger.warn(`${log} an answer to question ${frame.question_id} did not reach it`);
            sendQuestionFrame(answerResultFrame(frame, outcome));
        })();
        return true;
    }
    function historyOffered() {
        return Boolean(ws && negotiated && historySockets.has(ws));
    }
    async function requestChannelHistory(request, options = {}) {
        const outboundId = randomUUID();
        const result = await requestOutbound("history", outboundId, { ...request, outbound_id: outboundId }, {
            signal: options.signal,
            assertHandoff: options.assertHandoff,
            assertSocket: (socket) => {
                if (!historySockets.has(socket))
                    throw new Error("This Octopus Prime server does not offer channel history");
            },
        });
        if (result.status !== "channel_history")
            throw new Error("Backend did not answer the channel history request");
        return result.frame;
    }
    function titleOffered() {
        return Boolean(ws && negotiated && titleSockets.has(ws));
    }
    async function requestSessionTitle(request, options = {}) {
        const outboundId = randomUUID();
        const result = await requestOutbound("title", outboundId, { ...request, outbound_id: outboundId }, {
            signal: options.signal,
            assertHandoff: options.assertHandoff,
            assertSocket: (socket) => {
                if (!titleSockets.has(socket))
                    throw new Error("This Octopus Prime server does not offer session titles");
            },
        });
        if (result.status !== "session_title")
            throw new Error("Backend did not answer the session title request");
        return result.frame;
    }
    function workOffered() {
        return Boolean(ws && negotiated && workSockets.has(ws));
    }
    function itemsOffered() {
        return Boolean(ws && negotiated && itemSockets.has(ws));
    }
    async function requestAgentWork(request, options = {}) {
        const outboundId = randomUUID();
        const result = await requestOutbound("work", outboundId, { ...request, outbound_id: outboundId }, {
            signal: options.signal,
            assertHandoff: options.assertHandoff,
            assertSocket: (socket) => {
                if (!workSockets.has(socket)) {
                    throw new Error("This Octopus Prime server does not offer tasks, calendar events and projects");
                }
                if (usesItems(request) && !itemSockets.has(socket)) {
                    throw new Error("This Octopus Prime server does not offer ask cards and quiet tasks yet");
                }
            },
        });
        if (result.status !== "agent_work")
            throw new Error("Backend did not answer the request");
        return result.frame;
    }
    function restartsOffered() {
        return Boolean(ws && negotiated && restartSockets.has(ws));
    }
    async function requestRestartBooking(request, options = {}) {
        const requestId = randomUUID();
        let result;
        try {
            result = await requestOutbound("restart", requestId, { ...request, request_id: requestId }, {
                signal: options.signal,
                assertHandoff: options.assertHandoff,
                assertSocket: (socket) => {
                    if (!restartSockets.has(socket))
                        throw new Error("This Octopus Prime server does not take agents' restart bookings");
                },
                writes: 1,
            });
        }
        catch (error) {
            if (error instanceof OutboundTimeoutError || error instanceof ConnectorSocketClosedError)
                throw new RestartUnansweredError();
            throw error;
        }
        if (result.status !== "agent_restart")
            throw new Error("Backend did not answer the restart booking");
        return result.frame;
    }
    function appsOffered() {
        return Boolean(ws && negotiated && appsSockets.has(ws));
    }
    async function requestApps(request, options = {}) {
        const requestId = randomUUID();
        const started = Date.now();
        let outcome = "not_sent";
        try {
            let result;
            try {
                result = await requestOutbound("apps", requestId, { ...request, request_id: requestId }, {
                    signal: options.signal,
                    assertHandoff: options.assertHandoff,
                    assertSocket: (socket) => {
                        if (!appsSockets.has(socket))
                            throw new Error("This Octopus Prime server does not offer apps");
                    },
                    writes: 1,
                    answerMs: APPS_ANSWER_WAIT_MS,
                });
            }
            catch (error) {
                if (error instanceof OutboundTimeoutError || error instanceof ConnectorSocketClosedError) {
                    outcome = "unanswered";
                    throw new AppsUnansweredError();
                }
                throw error;
            }
            if (result.status !== "apps") {
                outcome = "unanswered";
                throw new AppsUnansweredError();
            }
            outcome = appsOutcome(request, result.frame);
            return result.frame;
        }
        finally {
            try {
                hostApi?.logger.info?.(`${log} ${appsLogLine(request, outcome, Date.now() - started)}`);
            }
            catch { }
        }
    }
    async function requestFolder(request, options = {}) {
        const body = folderBody(request);
        const readiness = await awaitOutboundReadiness(options.signal);
        assertCurrentOutboundReadiness(readiness);
        options.assertHandoff?.();
        if (!folderSockets.has(readiness.socket))
            throw new Error("This Octopus Prime server does not offer the project folder");
        if (isCortexFrame(request.type) && !cortexSockets.has(readiness.socket))
            throw new Error(CORTEX_UNAVAILABLE);
        if (isHabitsFrame(request.type) && !habitsSockets.has(readiness.socket))
            throw new Error(HABITS_UNAVAILABLE);
        if (isNestFrame(request.type) && !nestSockets.has(readiness.socket))
            throw new Error(NEST_UNAVAILABLE);
        if (isDecisionsFrame(request.type) && !decisionsSockets.has(readiness.socket))
            throw new Error(DECISIONS_UNAVAILABLE);
        const timeout = AbortSignal.timeout(FOLDER_REQUEST_TIMEOUT_MS);
        let response;
        try {
            response = await fetchFile(`${httpBase(readiness.binding.backendUrl)}/api/connector/folder`, {
                method: "POST",
                headers: { authorization: `Bearer ${readiness.binding.connectorToken}`, "content-type": "application/json" },
                body,
                redirect: "error",
                signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
            });
        }
        catch {
            throw new Error("The Octopus Prime server could not be reached for the project folder; try again in a moment");
        }
        let answer;
        try {
            answer = await response.json();
        }
        catch {
            answer = undefined;
        }
        const frame = answer && typeof answer === "object" && !Array.isArray(answer) ? answer : {};
        if (response.status === 429)
            throw new Error("Too many project folder calls just now; wait a moment and try again");
        if (!response.ok)
            throw new Error(`The Octopus Prime server refused the project folder call (${response.status})`);
        if (frame.type === FOLDER_REJECTED) {
            throw new FolderRefusedError(typeof frame.reason === "string" ? frame.reason : "rejected", frame);
        }
        const answered = frame.type === FOLDER_RESULT || (request.type === CORTEX_HABITS_FRAME && frame.type === CORTEX_HABITS_RESULT);
        if (!answered)
            throw new Error("Backend did not answer the project folder request");
        return frame;
    }
    async function requestFeedback(request, options = {}) {
        const stream = "stream" in request && request.stream === true;
        const body = JSON.stringify(request);
        const readiness = await awaitOutboundReadiness(options.signal);
        assertCurrentOutboundReadiness(readiness);
        options.assertHandoff?.();
        if (stream ? !agentFeedbackOn.has(readiness.socket) : !feedbackSockets.has(readiness.socket)) {
            throw new FeedbackRefusedError(stream ? "stream_off" : "unavailable");
        }
        const timeout = AbortSignal.timeout(FEEDBACK_REQUEST_TIMEOUT_MS);
        let response;
        try {
            response = await fetchFile(`${httpBase(readiness.binding.backendUrl)}/api/connector/feedback`, {
                method: "POST",
                headers: { authorization: `Bearer ${readiness.binding.connectorToken}`, "content-type": "application/json" },
                body,
                redirect: "error",
                signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
            });
        }
        catch {
            if (stream)
                throw new Error("The Octopus Prime server did not answer, so the feedback may not have arrived. It is not sent again on its own.");
            throw new Error("The Octopus Prime server did not answer, so the bug report may not have arrived. It is not sent "
                + "again on its own: ask the person before sending it again.");
        }
        let answer;
        try {
            answer = await response.json();
        }
        catch {
            answer = undefined;
        }
        const frame = answer && typeof answer === "object" && !Array.isArray(answer) ? answer : {};
        if (response.status === 404 || response.status === 503)
            throw new FeedbackRefusedError("unavailable");
        if (response.status === 429)
            throw new Error("Too many requests to Octopus Prime just now; wait a moment and try again");
        const what = stream ? "the feedback" : "the bug report";
        if (!response.ok)
            throw new Error(`The Octopus Prime server refused ${what} (${response.status}). It is not sent again on its own.`);
        if (frame.type === FEEDBACK_REJECTED) {
            throw new FeedbackRefusedError(typeof frame.reason === "string" ? frame.reason : "rejected", frame);
        }
        const stored = stream ? frame.status === "stored" : frame.sent === true;
        if (frame.type !== FEEDBACK_RESULT || !stored)
            throw new Error(`Backend did not answer ${what}`);
        return frame;
    }
    async function requestHelp(page, options = {}) {
        const readiness = await awaitOutboundReadiness(options.signal);
        assertCurrentOutboundReadiness(readiness);
        const timeout = AbortSignal.timeout(HELP_REQUEST_TIMEOUT_MS);
        const url = `${httpBase(readiness.binding.backendUrl)}${HELP_PATH}${page ? `/${encodeURIComponent(page)}` : ""}`;
        let response;
        try {
            response = await fetchFile(url, {
                method: "GET",
                headers: { authorization: `Bearer ${readiness.binding.connectorToken}` },
                redirect: "error",
                signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
            });
        }
        catch {
            throw new Error("The Octopus Prime server could not be reached for the help; try again in a moment");
        }
        let answer;
        try {
            answer = await response.json();
        }
        catch {
            answer = undefined;
        }
        const body = answer && typeof answer === "object" && !Array.isArray(answer) ? answer : {};
        if (response.status === 404)
            throw new HelpRefusedError(page && body.detail === UNKNOWN_PAGE_DETAIL ? "unknown_page" : "unavailable");
        if (response.status === 503)
            throw new HelpRefusedError("unavailable");
        if (response.status === 429)
            throw new Error("Too many help requests just now; wait a moment and try again");
        if (!response.ok)
            throw new Error(`The Octopus Prime server refused the help request (${response.status})`);
        return body;
    }
    async function directoryCall(call, options = {}) {
        const readiness = await awaitOutboundReadiness(options.signal);
        assertCurrentOutboundReadiness(readiness);
        return call({ fetch: fetchFile, backendUrl: readiness.binding.backendUrl, connectorToken: readiness.binding.connectorToken });
    }
    async function sessionLogBook(frame, signal) {
        const stop = new AbortController();
        const timer = setTimeout(() => stop.abort(new Error(`no answer within ${SESSION_LOG_BOOK_WAIT_MS / 1_000} seconds`)), SESSION_LOG_BOOK_WAIT_MS);
        const cancel = () => stop.abort(new Error("the turn was cancelled"));
        signal?.addEventListener("abort", cancel, { once: true });
        const stopped = new Promise((_resolve, reject) => {
            stop.signal.addEventListener("abort", () => reject(stop.signal.reason), { once: true });
        });
        try {
            if (signal?.aborted)
                cancel();
            const answer = await Promise.race([
                requestLogBook({
                    type: READ_FRAME, channel_id: frame.channel_id, agent_id: frame.agent_id, file: "CONTEXT.md", purpose: "session",
                }, { signal: stop.signal }),
                stopped,
            ]);
            return logBookAnswer(answer);
        }
        catch (error) {
            hostApi?.logger.warn(`${log} project log book was not added to the new session: ${error instanceof Error ? error.message : String(error)}`);
            return undefined;
        }
        finally {
            clearTimeout(timer);
            signal?.removeEventListener("abort", cancel);
        }
    }
    function handleGatewayReset(frame, sendFrame) {
        const requestId = resetRequestId(frame);
        if (!requestId)
            return true;
        const draining = currentDrain()?.requestId === requestId;
        if (frame.now === true) {
            const refused = takeResetNow(currentAgentConfig(), requestId);
            if (refused) {
                sendFrame({ type: RESET_REJECTED, request_id: requestId, reason: refused });
                hostApi?.logger.warn(`${log} a restart now asked from Octopus Prime was refused (${refused})`);
                return true;
            }
            if (draining && !takeForcedRestart(requestId))
                return true;
            sendFrame({ type: RESET_RESULT, request_id: requestId, status: "restarting" });
            hostApi?.logger.warn(`${log} a restart now was asked from Octopus Prime; restarting this Gateway without waiting for running work`);
            if (draining)
                drainLook?.();
            try {
                restartGatewayNow();
            }
            catch (error) {
                hostApi?.logger.error(`${log} the Gateway could not be restarted now: ${error instanceof Error ? error.message : String(error)}`);
            }
            return true;
        }
        const mode = resetMode(frame);
        if (draining || (mode && pendingResetId() === requestId))
            return true;
        const refusal = takeReset(currentAgentConfig());
        if (refusal) {
            sendFrame({ type: RESET_REJECTED, request_id: requestId, reason: refusal });
            hostApi?.logger.warn(`${log} a restart asked from Octopus Prime was refused (${refusal})`
                + (refusal === "not_allowed" ? `; to allow it, run: ${ALLOW_COMMAND}` : ""));
            return true;
        }
        sendFrame({ type: RESET_RESULT, request_id: requestId, status: "restarting" });
        markResetPending(requestId);
        if (mode === "now") {
            hostApi?.logger.warn(`${log} a restart now was asked from Octopus Prime; restarting this Gateway without waiting for running work`);
            beginDrain(requestId, mode, 0);
            startDrainStatus(requestId);
            try {
                restartGatewayNow();
            }
            catch (error) {
                hostApi?.logger.error(`${log} the Gateway could not be restarted now: ${error instanceof Error ? error.message : String(error)}`);
            }
            return true;
        }
        if (mode) {
            const waitMs = drainWaitMs(frame);
            hostApi?.logger.warn(`${log} a restart was asked from Octopus Prime; restarting this Gateway once its running work is done, `
                + `${Math.round(waitMs / 1_000)} seconds at most`);
            beginDrain(requestId, mode, waitMs);
            startDrainStatus(requestId);
        }
        else {
            hostApi?.logger.warn(`${log} a restart was asked from Octopus Prime; restarting this Gateway`);
            endDrain();
            startResetStatus(requestId);
        }
        const restart = restartGateway;
        void outboundSettled(FLUSH_WAIT_MS).then(() => {
            try {
                restart();
            }
            catch (error) {
                hostApi?.logger.error(`${log} the Gateway could not be restarted: ${error instanceof Error ? error.message : String(error)}`);
            }
        });
        return true;
    }
    let resetStatusTimer = null;
    function stopResetStatus() {
        if (resetStatusTimer)
            clearInterval(resetStatusTimer);
        resetStatusTimer = null;
    }
    function startResetStatus(requestId) {
        stopResetStatus();
        stopDrainStatus();
        const until = Date.now() + STATUS_GIVE_UP_MS;
        let lastRuns = -1;
        let lastAt = 0;
        const report = () => {
            if (stopped || pendingResetId() !== requestId || Date.now() >= until) {
                stopResetStatus();
                return;
            }
            const socket = ws;
            if (!negotiated || !socket || socket.readyState !== WebSocket.OPEN)
                return;
            const runs = [...transports.values()].reduce((count, transport) => count + transport.runningTurns(), 0);
            const now = Date.now();
            if (runs === lastRuns && now - lastAt < STATUS_REPEAT_MS)
                return;
            try {
                socket.send(JSON.stringify({ type: RESET_STATUS, request_id: requestId, state: "waiting", runs }));
                lastRuns = runs;
                lastAt = now;
            }
            catch { }
        };
        resetStatusTimer = setInterval(report, STATUS_LOOK_MS);
        report();
    }
    let drainStatusTimer = null;
    let drainLook = null;
    function stopDrainStatus() {
        if (drainStatusTimer)
            clearInterval(drainStatusTimer);
        drainStatusTimer = null;
        drainLook = null;
    }
    function startDrainStatus(requestId) {
        stopResetStatus();
        stopDrainStatus();
        let lastKey = "";
        let lastAt;
        const look = () => {
            const drain = currentDrain();
            const now = Date.now();
            if (stopped || !drain || drain.requestId !== requestId || pendingResetId() !== requestId
                || now >= drain.startedAt + STATUS_GIVE_UP_MS) {
                stopDrainStatus();
                return;
            }
            const { runs, sessions } = gatewayDrainSessions();
            let state = drain.forced || runs === 0 ? "restarting" : "draining";
            let force = false;
            if (state === "draining" && now >= drain.deadlineAt && takeForcedRestart(requestId)) {
                force = true;
                state = "restarting";
                hostApi?.logger.warn(`${log} the wait chosen in Octopus Prime passed with ${runs} turn(s) still running; `
                    + "restarting this Gateway without waiting for them");
            }
            const key = JSON.stringify([runs, sessions.map((row) => [row.agent_id, row.activity, row.since])]);
            const held = state === "draining" && lastAt !== undefined
                && now - lastAt < (key === lastKey ? STATUS_REPEAT_MS : DRAIN_DEBOUNCE_MS);
            if (!held && sendDrainStatus(requestId, state, drain.deadlineAt, runs, sessions)) {
                lastKey = key;
                lastAt = now;
                if (state === "restarting")
                    stopDrainStatus();
            }
            if (force) {
                stopDrainStatus();
                try {
                    restartGatewayNow();
                }
                catch (error) {
                    hostApi?.logger.error(`${log} the Gateway could not be restarted now: ${error instanceof Error ? error.message : String(error)}`);
                }
            }
        };
        drainStatusTimer = setInterval(look, DRAIN_LOOK_MS);
        drainLook = look;
        look();
    }
    function sendDrainStatus(requestId, state, deadlineAt, runs, sessions) {
        const socket = ws;
        if (!negotiated || !socket || socket.readyState !== WebSocket.OPEN)
            return false;
        try {
            socket.send(JSON.stringify({
                type: RESET_STATUS, request_id: requestId, state, deadline_at: new Date(deadlineAt).toISOString(), runs,
                sessions: sessions.map(({ agent_id, agent_name, activity, since }) => ({ agent_id, agent_name, activity, since })),
            }));
            return true;
        }
        catch {
            return false;
        }
    }
    function drainSessions() {
        let cfg;
        try {
            cfg = currentAgentConfig();
        }
        catch {
            cfg = undefined;
        }
        const rows = [];
        for (const turn of activeTurns.values()) {
            if (turn.stopped || !turn.agentId)
                continue;
            const startedAt = turn.startedAt ?? Date.now();
            rows.push({
                agent_id: turn.agentId,
                agent_name: announcedName((cfg && resolveAgentIdentity(cfg, turn.agentId)?.name?.trim()) || turn.agentId),
                activity: activityLabel({ started: turn.started === true, replying: turn.replying }),
                since: new Date(startedAt).toISOString(),
                startedAt,
            });
        }
        return rows;
    }
    function abortRunningTurns() {
        let aborted = 0;
        for (const turn of activeTurns.values()) {
            if (turn.stopped || !turn.abort)
                continue;
            turn.stopped = true;
            aborted += 1;
            try {
                turn.abort();
            }
            catch { }
        }
        return aborted;
    }
    function handleForceStopFrame(frame, sendFrame) {
        if (frame.type === RESUMED_FRAME) {
            if (forceStopped)
                hostApi?.logger.warn(`${log} Octopus Prime restarted this Gateway's agents; they run again`);
            forceStopped = false;
            return true;
        }
        if (frame.type === STOPPED_FRAME) {
            if (!forceStopped)
                hostApi?.logger.warn(`${log} this Gateway was force stopped from Octopus Prime; no agent starts until it is restarted from the app`);
            forceStopped = true;
            abortRunningTurns();
            return true;
        }
        const requestId = stopRequestId(frame);
        if (!requestId)
            return true;
        forceStopped = true;
        const cfg = currentAgentConfig();
        const aborted = abortRunningTurns();
        const program = stopsProgram(frame, cfg);
        hostApi?.logger.warn(`${log} a force stop was asked from Octopus Prime; ${aborted} running turn(s) ended`
            + (program === "stopping" ? "; stopping this Gateway" : `; the Gateway program was left running (${leftRunningReason(frame, cfg)})`));
        try {
            sendFrame({ type: STOP_RESULT, request_id: requestId, aborted, process: program });
        }
        catch {
            hostApi?.logger.warn(`${log} the answer to a force stop could not be sent; the socket closed`);
        }
        if (program === "stopping") {
            const stopProgram = stopGatewayProgram;
            void outboundSettled(STOP_FLUSH_WAIT_MS).then(() => {
                try {
                    stopProgram();
                }
                catch (error) {
                    hostApi?.logger.error(`${log} the Gateway could not be stopped: ${error instanceof Error ? error.message : String(error)}`);
                }
            });
        }
        return true;
    }
    function handleMessageEdited(raw, allowed) {
        const frame = parseMessageEdited(raw);
        if (!frame || !hostApi || !allowed(frame.agent_id))
            return true;
        try {
            if (!noteMessageEdited(hostApi, accountId, frame)) {
                hostApi.logger.warn(`${log} an edited message could not be kept as the agent's context`);
            }
        }
        catch (error) {
            hostApi.logger.warn(`${log} an edited message could not be kept as the agent's context: ${error instanceof Error ? error.message : String(error)}`);
        }
        return true;
    }
    function handleSummaryRequest(raw, allowed) {
        const request = parseSummaryRequest(raw);
        if (!request || !hostApi || forceStopped || !allowed(request.agentId))
            return true;
        const api = hostApi;
        const session = projectSessionOf(accountId, request.agentId, request.projectId);
        const gateway = api.runtime
            ?.gateway;
        if (!session || typeof gateway?.request !== "function") {
            api.logger.warn(`${log} a summary request was not taken: ${session ? "this Gateway can't start the turn" : "no session of the agent in the project"}`);
            return true;
        }
        rememberSummaryRequest(accountId, request);
        const sessionKey = octopusSessionKey(session.agentId, session.channelId, accountId);
        void gateway.request("chat.send", {
            sessionKey, agentId: session.agentId, message: summaryTurnMessage(request),
            idempotencyKey: `octopus-summary-${request.requestId}`, deliver: false,
        }).catch((error) => {
            api.logger.warn(`${log} a summary request's turn did not start: ${error instanceof Error ? error.message : String(error)}`);
        });
        return true;
    }
    function handleMessageReaction(raw, allowed) {
        const frame = parseMessageReaction(raw);
        if (!frame || !hostApi || !allowed(frame.agent_id))
            return true;
        try {
            if (!noteMessageReaction(hostApi, frame, accountId)) {
                hostApi.logger.warn(`${log} a reaction could not be kept as the agent's context`);
            }
        }
        catch (error) {
            hostApi.logger.warn(`${log} a reaction could not be kept as the agent's context: ${error instanceof Error ? error.message : String(error)}`);
        }
        return true;
    }
    function handleApprovalFrame(frame, socket, sendFrame) {
        if (!approvalSockets.has(socket))
            return true;
        if (frame.type === APPROVALS_CONFIG) {
            setApprovalsEnabled(accountId, configEnabled(frame));
            setApprovalChecks(accountId, frame);
            return true;
        }
        void decideApproval(frame, accountId, {
            resolve: (params) => resolveApproval({ ...params, cfg: currentAgentConfig() }),
            isNotFound: (error) => isApprovalNotFoundError(error),
        }).then((answer) => {
            try {
                sendFrame(answer);
            }
            catch { }
            if (answer.status === "failed")
                hostApi?.logger.warn(`${log} an approval decided in Octopus Prime could not be recorded`);
        });
        return true;
    }
    async function requestApproval(frame) {
        const requestId = typeof frame.request_id === "string" ? frame.request_id : "";
        if (!requestId)
            return false;
        const result = await requestOutbound("approval", requestId, frame, {
            assertSocket: (socket) => {
                if (!approvalSockets.has(socket))
                    throw new Error("This Octopus Prime server does not offer agents' approvals");
            },
        });
        if (result.status !== "approval")
            throw new Error("Backend did not answer the approval");
        return result.frame.type === APPROVAL_RESULT && result.frame.status === "shown";
    }
    function checklistOffered() {
        return Boolean(ws && negotiated && checklistSockets.has(ws));
    }
    function helperCardsOffered() {
        return Boolean(ws && negotiated && helperCardSockets.has(ws));
    }
    function handleChecklistUnpack(frame, socket) {
        if (!helperCardSockets.has(socket) || ws !== socket || forceStopped)
            return true;
        try {
            liveChecklist()?.unpack(accountId, frame);
        }
        catch { }
        return true;
    }
    function reactionOffered() {
        return Boolean(ws && negotiated && reactionSockets.has(ws));
    }
    const homesSent = new WeakMap();
    function sendSessionHome(home) {
        const socket = ws;
        if (stopped || !negotiated || !socket || socket.readyState !== WebSocket.OPEN)
            return false;
        const frame = sessionHomeFrame(home.agentId, home.sessionKey, home.channelId);
        let sent = homesSent.get(socket);
        if (!sent)
            homesSent.set(socket, sent = new Set());
        if (sent.has(frame.session_ref))
            return true;
        try {
            socket.send(JSON.stringify(frame));
            sent.add(frame.session_ref);
            return true;
        }
        catch {
            return false;
        }
    }
    function sendKnownSessionHomes() {
        for (const home of sessionHomes(accountId))
            if (!sendSessionHome(home))
                return;
    }
    function sendChecklist(frame) {
        const socket = ws;
        if (stopped || !negotiated || !socket || socket.readyState !== WebSocket.OPEN || !checklistSockets.has(socket))
            return false;
        try {
            socket.send(JSON.stringify(frame));
            return true;
        }
        catch {
            return false;
        }
    }
    function handleChecklistRefresh(frame, socket) {
        if (!checklistSockets.has(socket) || ws !== socket || forceStopped)
            return true;
        try {
            liveChecklist()?.refresh(accountId, frame);
        }
        catch { }
        return true;
    }
    function handleChecklistReconcile(frame, socket) {
        if (!checklistSockets.has(socket) || ws !== socket || forceStopped)
            return true;
        try {
            liveChecklist()?.reconcile(accountId, frame);
        }
        catch { }
        return true;
    }
    const updateNoticeLog = createUpdateNoticeLog();
    function handleUpdateNotice(frame, socket) {
        if (ws !== socket)
            return true;
        try {
            const line = updateNoticeLog(frame);
            if (line)
                hostApi?.logger.warn(`${log} ${line}`);
        }
        catch { }
        return true;
    }
    function orgFrameDependencies() {
        return {
            accountId,
            config: () => currentAgentConfig(),
            writeConfig: async (mutate) => {
                if (!hostApi)
                    throw new Error("Octopus Prime host runtime is unavailable");
                await hostApi.runtime.config.mutateConfigFile({ afterWrite: { mode: "auto" }, mutate });
            },
            guarded: (cfg, agentId) => sessionGuardAvailable(cfg, agentId),
        };
    }
    function handleOrgFrame(frame, socket, sendFrame) {
        if (ws !== socket)
            return true;
        const joining = frame.type === JOIN_ORG_FRAME;
        void loadSessionGuard().then(() => (joining ? answerJoinOrg : answerLeaveOrg)(frame, orgFrameDependencies())).then((answer) => {
            if (!answer)
                return;
            if (ws === socket && !stopped)
                sendFrame(answer);
            const outcome = answer.ok === true ? "done" : `refused (${String(answer.code)})`;
            try {
                hostApi?.logger.info(`${log} ${joining ? "adding an agent to another organization" : "leaving an organization"}: ${outcome}`);
            }
            catch { }
        }, () => undefined);
        return true;
    }
    let forgettingRefused = false;
    function forgetIfJoined() {
        if (forgettingRefused)
            return;
        try {
            if (!isJoinedAccount(currentAgentConfig(), accountId))
                return;
        }
        catch {
            return;
        }
        forgettingRefused = true;
        void forgetRefusedAccount(accountId, orgFrameDependencies()).then((forgotten) => {
            forgettingRefused = forgotten;
            try {
                if (forgotten)
                    hostApi?.logger.info(`${log} removed: Octopus Prime no longer accepts this organization's connection`);
            }
            catch { }
        });
    }
    function handleAgentFeedbackSettings(frame, socket) {
        if (ws !== socket)
            return true;
        const said = agentFeedbackSettingsOf(frame);
        if (said)
            agentFeedbackOn.set(socket, said);
        else
            agentFeedbackOn.delete(socket);
        return true;
    }
    function messageChecklistOffered() {
        return Boolean(ws && negotiated && messageChecklistSockets.has(ws));
    }
    function assertMessageChecklistSocket(socket) {
        if (!messageChecklistSockets.has(socket) || !presentationSockets.has(socket)) {
            throw new Error("This Octopus Prime server does not offer checklist cards");
        }
    }
    async function postChecklistCard(params) {
        const postId = randomUUID();
        const result = await requestOutbound("post", postId, postFrame({ postId, channelId: params.channelId, sessionRef: params.sessionRef }, params.body, undefined, undefined, { presentation: params.presentation }), { signal: params.signal, assertHandoff: params.assertHandoff, assertSocket: assertMessageChecklistSocket });
        if (result.status !== "sent")
            throw new Error("Backend did not accept the checklist card");
        return result.messageId;
    }
    async function requestChecklistDone(request, options = {}) {
        const requestId = randomUUID();
        const result = await requestOutbound("checklist", requestId, { ...request, request_id: requestId }, {
            signal: options.signal, assertHandoff: options.assertHandoff, assertSocket: assertMessageChecklistSocket,
        });
        if (result.status !== "message_checklist")
            throw new Error("Backend did not answer the checklist card's done mark");
        return result.frame;
    }
    function claimsOffered() {
        return Boolean(ws && negotiated && claimsSockets.has(ws));
    }
    function assertClaimsSocket(socket) {
        if (!claimsSockets.has(socket))
            throw new Error("This Octopus Prime server does not offer claims");
    }
    async function requestClaim(request, options = {}) {
        const result = await requestOutbound("claim", request.client_id, { type: CLAIM_TAKE_FRAME, ...request }, {
            signal: options.signal, assertHandoff: options.assertHandoff, assertSocket: assertClaimsSocket,
        });
        if (result.status !== "claim")
            throw new Error("Backend did not answer the claim");
        return result.frame;
    }
    let claimChecks = Promise.resolve();
    function requestClaimCheck(request, options = {}) {
        const run = async () => {
            const result = await writeOutboundFrame("check", outboundKey("check", CLAIM_CHECK_KEY), { type: CLAIM_CHECK_FRAME, ...request }, {
                signal: options.signal, assertHandoff: options.assertHandoff, assertSocket: assertClaimsSocket,
            });
            if (result.status !== "claim")
                throw new Error("Backend did not answer the claims check");
            return result.frame;
        };
        const answer = claimChecks.then(run, run);
        claimChecks = answer.catch(() => undefined);
        return answer;
    }
    function messageCompareOffered() {
        return Boolean(ws && negotiated && messageCompareSockets.has(ws));
    }
    function assertMessageCompareSocket(socket) {
        if (!messageCompareSockets.has(socket) || !presentationSockets.has(socket)) {
            throw new Error("This Octopus Prime server does not offer compare cards");
        }
    }
    async function postCompareCard(params) {
        const postId = randomUUID();
        const result = await requestOutbound("post", postId, postFrame({ postId, channelId: params.channelId, sessionRef: params.sessionRef }, params.body, undefined, undefined, { presentation: params.presentation }), { signal: params.signal, assertHandoff: params.assertHandoff, assertSocket: assertMessageCompareSocket });
        if (result.status !== "sent")
            throw new Error("Backend did not accept the compare card");
        return result.messageId;
    }
    function notifyApproval(frame) {
        const socket = ws;
        if (stopped || !negotiated || !socket || socket.readyState !== WebSocket.OPEN || !approvalSockets.has(socket))
            return;
        try {
            socket.send(JSON.stringify(frame));
        }
        catch { }
    }
    function checkCall(frame, waitMs, signal) {
        const socket = ws;
        const requestId = typeof frame.request_id === "string" ? frame.request_id : "";
        if (stopped || !negotiated || !socket || socket.readyState !== WebSocket.OPEN || !approvalSockets.has(socket)
            || !requestId || signal?.aborted)
            return Promise.resolve(undefined);
        const key = outboundKey("ask", requestId);
        return new Promise((resolve) => {
            const finish = (value) => {
                clearTimeout(pending.timer);
                if (pendingOutbound.get(key) === pending)
                    pendingOutbound.delete(key);
                signal?.removeEventListener("abort", cancel);
                resolve(value);
            };
            const cancel = () => finish(undefined);
            const pending = {
                resolve: (result) => finish(result.status === "approval_check" ? result.frame : undefined),
                reject: cancel,
                timer: setTimeout(cancel, waitMs),
            };
            pendingOutbound.set(key, pending);
            signal?.addEventListener("abort", cancel, { once: true });
            try {
                socket.send(JSON.stringify(frame));
            }
            catch {
                cancel();
            }
        });
    }
    function backupOffered() {
        return Boolean(ws && negotiated && backupSockets.has(ws));
    }
    function startBackup() {
        stopBackup();
        backupScheduler = createGatewayBackup({
            accountId,
            connectorId: () => activeRuntimeBinding?.connectorId ?? "",
            call: (frame) => requestBackup(frame),
            fetch: () => fetchFile,
            config: () => currentAgentConfig(),
            log: {
                info: (message) => hostApi?.logger.info?.(`${log} ${message}`),
                warn: (message) => hostApi?.logger.warn(`${log} ${message}`),
            },
            ...backupDeps,
        });
        backupScheduler.start();
    }
    function stopBackup() {
        backupScheduler?.stop();
        backupScheduler = null;
    }
    function handleBackupRun(socket) {
        if (!backupSockets.has(socket) || !backupScheduler || ws !== socket)
            return true;
        if (!backupScheduler.runNow())
            hostApi?.logger.info?.(`${log} "Back up now" arrived while a backup is running`);
        return true;
    }
    async function requestBackup(frame, options = {}) {
        const readiness = await awaitOutboundReadiness(options.signal);
        assertCurrentOutboundReadiness(readiness);
        if (!backupSockets.has(readiness.socket))
            throw new Error("This Octopus Prime server does not offer Agent Backup");
        return postBackupFrame({
            fetch: fetchFile, backendUrl: readiness.binding.backendUrl, connectorToken: readiness.binding.connectorToken,
            frame, signal: options.signal,
        });
    }
    return {
        requestBackup, backupOffered,
        start, stop, status, sendOutboundReply, sendAgentPost, uploadReplyFiles, reconcileOutboundReply, sendReaction,
        requestLogBook, logBookOffered, requestAudit, requestFolder, folderOffered, cortexOffered, habitsOffered, nestOffered, decisionsOffered, requestFeedback, feedbackOffered, agentFeedbackSettings, requestHelp, directoryCall, requestChannelHistory, historyOffered,
        requestSessionTitle, titleOffered, presentationOffered, askOffered, watchQuestion, requestAgentWork, workOffered, itemsOffered, handleGatewayReset, requestApproval, notifyApproval,
        checkCall, restartsOffered, requestRestartBooking, appsOffered, requestApps,
        checklistOffered, helperCardsOffered, sendChecklist, messageChecklistOffered, postChecklistCard, requestChecklistDone,
        messageCompareOffered, postCompareCard, sendSessionHome, claimsOffered, requestClaim, requestClaimCheck, countGivenUp,
        pendingCount: () => pendingOutbound.size,
        runningTurns: () => activeTurns.size,
        drainSessions,
    };
}
