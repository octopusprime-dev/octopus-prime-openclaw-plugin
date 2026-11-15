import { buildAgentSessionKey } from "openclaw/plugin-sdk/core";
import { buildChannelInboundEventContext, } from "openclaw/plugin-sdk/channel-inbound";
import { PlatformMessageNotDispatchedError } from "openclaw/plugin-sdk/error-runtime";
import { accountAgentIds, accountEnabled, accountSection, DEFAULT_ACCOUNT_ID, logPrefix, normalizeAccountId, withAccountConfig, } from "./accounts.js";
import { agentCortex, rememberAsk } from "./agent-cortex.js";
import { rememberAgentChannels } from "./agent-only.js";
import { organizationDecisions, projectDecisions } from "./decisions.js";
import { announcementInstruction } from "./announcement.js";
import { HELP_TOOL } from "./app-help.js";
import { AUDIT_NOTICE, forgetAuditedSession, rememberAuditedSession } from "./audited-workspace.js";
import { DIRECTORY_INSTRUCTION } from "./channel-directory.js";
import { rememberConversationSession } from "./channel-history.js";
import { walkLine } from "./checklist-card.js";
import { answerLine } from "./compare-card.js";
import { withMissingPicturesNote } from "./inbound-media.js";
import { AgentNotConfiguredError } from "./ingress.js";
import { CHECKLIST_INSTRUCTION } from "./live-checklist.js";
import { LOG_INSTRUCTION, LOG_INSTRUCTION_NO_AGENT_TO_AGENT, forgetProjectSession, rememberProjectSession, startsNewSession, withLogBookContext, } from "./log-book.js";
import { TRAINING_LABEL, trainingText } from "./octopus-training.js";
import { projectBriefBlock } from "./project-brief.js";
import { quietContinuation } from "./quiet-continuation.js";
import { appliedSessionReset, recordSessionBinding } from "./session-bindings.js";
import { openWorkLine } from "./session-home.js";
import { applySessionReset, sessionHandoff } from "./session-reset.js";
import { resolvePinnedRuntimeConfig, sameRuntimeBinding, } from "./runtime-config.js";
import { createTurnWatch, turnFailedNotice, } from "./turn-failure.js";
import { machineLoadLine } from "./machine-stats.js";
import { forgetTitledSession, rememberTitledSession } from "./session-title.js";
import { commandsAuthorized } from "./slash-commands.js";
import { createWorkingStatusGate } from "./working-status.js";
const CHANNEL = "octopus-prime";
function pinAdmittedConnector(cfg, accountId, admitted) {
    let current;
    try {
        current = resolvePinnedRuntimeConfig(accountSection(cfg, accountId));
    }
    catch { }
    if (!accountEnabled(cfg, accountId) || !current || !sameRuntimeBinding(current, admitted)) {
        const message = "The Octopus Prime reply connector changed during this turn; delivery was not started.";
        throw new PlatformMessageNotDispatchedError(message, { cause: new Error(message), retryable: false });
    }
    return withAccountConfig(cfg, accountId, { connectorToken: admitted.connectorToken });
}
function timestamp(value) {
    if (!value)
        return undefined;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : undefined;
}
export function turnThread(frame) {
    if (!frame.thread_id)
        return undefined;
    return frame.channel_id.startsWith("dm_") || frame.agent_session === true ? frame.thread_id : undefined;
}
export function senderProtection(frame) {
    if (frame.sender.two_factor !== true)
        return undefined;
    return {
        label: "Octopus Prime sender",
        source: CHANNEL,
        type: "sender_account",
        payload: { sender_id: frame.sender.id, two_step_login: true },
    };
}
export function workspaceAudit(frame) {
    if (frame.audited !== true)
        return undefined;
    return {
        label: "Octopus Prime workspace",
        source: CHANNEL,
        type: "audited_workspace",
        payload: { audited: true, notice: AUDIT_NOTICE },
    };
}
export function projectLog(frame) {
    if (!frame.project_id)
        return undefined;
    return {
        label: "Octopus Prime project log",
        source: CHANNEL,
        type: "project_log",
        payload: { instruction: frame.no_agent_to_agent === true ? LOG_INSTRUCTION_NO_AGENT_TO_AGENT : LOG_INSTRUCTION },
    };
}
export function projectBrief(frame, sessionKey, session) {
    if (!frame.project_id)
        return undefined;
    return projectBriefBlock(frame.project_brief, sessionKey, session);
}
export function projectChannels(frame) {
    if (!frame.project_id || !frame.project_channels?.length)
        return undefined;
    return {
        label: "Octopus Prime project channels",
        source: CHANNEL,
        type: "project_channels",
        payload: {
            instruction: DIRECTORY_INSTRUCTION,
            ...(frame.project_name ? { project: frame.project_name } : {}),
            channels: frame.project_channels.map((channel) => ({
                name: channel.name, id: channel.id, ...(channel.kind ? { kind: channel.kind } : {}),
            })),
        },
    };
}
export function octopusTraining(frame, guidance) {
    const instruction = trainingText(frame.octopus_training, guidance);
    if (!instruction)
        return undefined;
    return {
        label: "Octopus Prime training",
        source: CHANNEL,
        type: "octopus_training",
        payload: { version: TRAINING_LABEL, instruction },
    };
}
export const CONTINUATION_PROJECT_INSTRUCTION = "This message continues earlier work in a fresh session. Start your first reply with one line confirming you read the Project Log (CONTEXT.md and MILESTONES.md).";
export const CONTINUATION_SUMMARY_INSTRUCTION = "This message continues earlier work in a fresh session. Start your first reply with one line confirming you read the summary in this message.";
export function sessionContinuation(frame) {
    if (frame.session_continuation !== true)
        return undefined;
    const quiet = quietContinuation(frame);
    if (quiet)
        return quiet;
    return {
        label: "Octopus Prime session continuation",
        source: CHANNEL,
        type: "session_continuation",
        payload: { instruction: frame.project_id ? CONTINUATION_PROJECT_INSTRUCTION : CONTINUATION_SUMMARY_INSTRUCTION },
    };
}
export const EDITED_INSTRUCTION = "The sender edited this message after sending it, and the edit mentions you, so you are getting it now. Answer the message as it reads now.";
export function messageEdited(frame) {
    if (frame.edited !== true)
        return undefined;
    return {
        label: "Octopus Prime edited message",
        source: CHANNEL,
        type: "message_edited",
        payload: { instruction: EDITED_INSTRUCTION },
    };
}
export function announcement(frame) {
    if (frame.announcement !== true)
        return undefined;
    return {
        label: "Octopus Prime announcement",
        source: CHANNEL,
        type: "announcement",
        payload: { instruction: announcementInstruction(frame.sender.name) },
    };
}
export const REACTION_APPROVAL = "That means understood or approved: go ahead with what it approves; don't ask again.";
export const REACTION_ON_QUESTION = "Your question is still open for them to tap; don't repeat it.";
export const REACTION_QUIET = "Reply only if you have something new to say; it's fine to end the turn without replying.";
export function reaction(frame) {
    const reacted = frame.reaction;
    if (!reacted)
        return undefined;
    const name = (reacted.by.name ?? frame.sender.name ?? "").replace(/\s+/gu, " ").trim() || "Someone";
    return {
        label: "Octopus Prime reaction",
        source: CHANNEL,
        type: "reaction",
        payload: {
            instruction: [
                `${name} reacted ${reacted.emoji} to your message.`,
                ...(reacted.approval ? [REACTION_APPROVAL] : []),
                ...(reacted.on_question ? [REACTION_ON_QUESTION] : []),
                REACTION_QUIET,
            ].join(" "),
        },
    };
}
export function machineLoad(warning) {
    if (!warning)
        return undefined;
    return {
        label: "Octopus Prime computer load",
        source: CHANNEL,
        type: "machine_load",
        payload: { instruction: machineLoadLine(warning.stats, warning.critical) },
    };
}
export const APP_HELP_TOOL = HELP_TOOL;
export const APP_HELP_INSTRUCTION = `Read ${APP_HELP_TOOL} when people ask how Octopus Prime works (private help; never on a public website).`;
export function appHelp(checklist = false) {
    return {
        label: "Octopus Prime help",
        source: CHANNEL,
        type: "app_help",
        payload: { instruction: checklist ? `${APP_HELP_INSTRUCTION} ${CHECKLIST_INSTRUCTION}` : APP_HELP_INSTRUCTION },
    };
}
export const CHECKLIST_ROW_INSTRUCTION = "The person is asking about this row of the conversation's live checklist. "
    + "Say what happened and what comes next, and update your progress_card.";
export function checklistRow(frame) {
    if (!frame.checklist_row)
        return undefined;
    return {
        label: "Octopus Prime checklist row",
        source: CHANNEL,
        type: "checklist_row",
        payload: { instruction: CHECKLIST_ROW_INSTRUCTION, row: frame.checklist_row },
    };
}
export function openWork(frame) {
    const line = openWorkLine(frame.open_work, frame.channel_id);
    if (!line)
        return undefined;
    return {
        label: "Octopus Prime open work",
        source: CHANNEL,
        type: "open_work",
        payload: { instruction: line },
    };
}
export function checklistWalk(frame) {
    if (!frame.checklist)
        return undefined;
    return {
        label: "Octopus Prime checklist card",
        source: CHANNEL,
        type: "message_checklist",
        payload: { instruction: walkLine(frame.checklist) },
    };
}
export function compareAnswer(frame) {
    if (!frame.compare)
        return undefined;
    return {
        label: "Octopus Prime compare card",
        source: CHANNEL,
        type: "message_compare",
        payload: { instruction: answerLine(frame.compare) },
    };
}
export function octopusSessionKey(agentId, channelId, accountId) {
    const account = normalizeAccountId(accountId);
    const channel = account === DEFAULT_ACCOUNT_ID ? CHANNEL : `${CHANNEL}:${account}`;
    return buildAgentSessionKey({ agentId, channel, accountId: account, peer: { kind: "channel", id: channelId } });
}
export const OCTOPUS_QUEUE_MODE = "followup";
const QUEUE_COMMAND = /(?:^|[^A-Za-z0-9_-])\/(?:queue|steer)(?![A-Za-z0-9_-])/i;
export function queueModeFor(frame, entry) {
    if (entry?.queueMode)
        return undefined;
    if (commandsAuthorized(frame) && QUEUE_COMMAND.test(frame.command_body ?? frame.body))
        return undefined;
    return OCTOPUS_QUEUE_MODE;
}
const TEXT_ONLY_FIELDS = new Set(["text", "replyToId", "replyToTag", "replyToCurrent"]);
function sameWords(text) {
    return text.trim().replace(/\s+/g, " ").toLowerCase();
}
export function repeatsProgress(payload, sent, channelId) {
    if (!sent || sent.channelId !== channelId || sent.place !== undefined)
        return false;
    const textOnly = Object.entries(payload).every(([key, value]) => TEXT_ONLY_FIELDS.has(key)
        || value === undefined || value === null || value === false || value === "" || (Array.isArray(value) && value.length === 0));
    if (!textOnly || typeof payload.text !== "string")
        return false;
    const words = sameWords(payload.text);
    return words !== "" && words === sameWords(sent.body);
}
function showsMoreThanWords(payload) {
    const data = payload.channelData;
    return Boolean(payload.mediaUrl) || (payload.mediaUrls?.length ?? 0) > 0 || payload.presentation != null
        || payload.interactive != null || payload.location != null
        || (typeof data === "object" && data !== null && Object.keys(data).length > 0);
}
export function createWorkingNotes() {
    const notes = [];
    return {
        hold(payload, index) {
            if (showsMoreThanWords(payload))
                return false;
            if (index !== undefined && typeof payload.text === "string")
                notes.push({ index, words: sameWords(payload.text), payload });
            return true;
        },
        repeats(payload, index) {
            if (index === undefined || showsMoreThanWords(payload) || typeof payload.text !== "string")
                return false;
            const words = sameWords(payload.text);
            return words !== "" && notes.some((note) => note.index === index && note.words === words);
        },
        last() {
            let last;
            for (const note of notes)
                if (!last || note.index >= last.index)
                    last = note;
            return last?.payload;
        },
    };
}
export async function dispatchOctopusInbound(options) {
    const { api, frame, lifecycle } = options;
    const announced = frame.announcement === true;
    const accountId = normalizeAccountId(options.accountId);
    const log = logPrefix(accountId);
    const notes = createWorkingNotes();
    const watch = createTurnWatch({ lastNote: () => notes.last() });
    const working = createWorkingStatusGate({
        lifecycle,
        onWorking: options.onWorking,
        onStatusError: () => api.logger.error(`${log} Working status could not be sent`),
    });
    const sessionRow = (agentId, sessionKey) => {
        const read = options.logBook?.readSessionEntry ?? options.sessionReset?.readSessionEntry;
        try {
            return { entry: read?.({ agentId, sessionKey }) };
        }
        catch (error) {
            return { error };
        }
    };
    const bodyForAgent = async (cfg, sessionKey, row) => {
        if (!frame.project_id) {
            forgetProjectSession(sessionKey);
            return frame.body;
        }
        rememberProjectSession(sessionKey, {
            accountId, channelId: frame.channel_id, agentId: frame.agent_id, projectId: frame.project_id, eventId: frame.event_id,
        });
        const logBook = options.logBook;
        if (!logBook)
            return frame.body;
        if ("error" in row) {
            const { error } = row;
            api.logger.warn(`${log} project log book was not added: ${error instanceof Error ? error.message : String(error)}`);
            return frame.body;
        }
        const entry = row.entry;
        if (!startsNewSession(entry, cfg, sessionKey, turnThread(frame)))
            return frame.body;
        const context = await logBook.sessionContext(frame, lifecycle.abortSignal);
        if (lifecycle.abortSignal?.aborted)
            throw new Error("Octopus dispatch was cancelled");
        return context ? withLogBookContext(frame.body, context) : frame.body;
    };
    const resolveTurn = async () => {
        if (lifecycle.abortSignal?.aborted)
            throw new Error("Octopus dispatch was cancelled");
        const cfg = api.runtime.config.current();
        options.validateOrigin?.(cfg);
        if (!accountEnabled(cfg, accountId))
            throw new Error("Octopus connector account is disabled");
        if (!accountAgentIds(cfg, accountId).includes(frame.agent_id)) {
            if (!announced) {
                options.onTurnFailed?.(turnFailedNotice({ accountId, channelId: frame.channel_id, eventId: frame.event_id }, "setup"));
            }
            throw new AgentNotConfiguredError("Octopus target agent is not currently configured");
        }
        const admitted = resolvePinnedRuntimeConfig(accountSection(cfg, accountId));
        const peer = { kind: "channel", id: frame.channel_id };
        const threadId = turnThread(frame);
        rememberAgentChannels(accountId, frame.project_channels);
        const sessionKey = octopusSessionKey(frame.agent_id, frame.channel_id, accountId);
        const reset = frame.session_reset;
        let resetApplied = false;
        let freshSession = false;
        if (reset && options.sessionReset) {
            try {
                const outcome = await applySessionReset({
                    reset, agentId: frame.agent_id, sessionKey, applied: appliedSessionReset(sessionKey), ...options.sessionReset,
                });
                resetApplied = outcome.applied;
                freshSession = outcome.startsNew;
                if (resetApplied)
                    options.onFreshStart?.();
            }
            catch (error) {
                api.logger.warn(`${log} the fresh session was not started: ${error instanceof Error ? error.message : String(error)}`);
            }
            if (lifecycle.abortSignal?.aborted)
                throw new Error("Octopus dispatch was cancelled");
        }
        const row = sessionRow(frame.agent_id, sessionKey);
        const queueMode = "error" in row ? OCTOPUS_QUEUE_MODE : queueModeFor(frame, row.entry);
        if (frame.audited === true)
            rememberAuditedSession(sessionKey, { accountId, agentId: frame.agent_id });
        else
            forgetAuditedSession(sessionKey);
        rememberConversationSession(sessionKey, {
            accountId, channelId: frame.channel_id, agentId: frame.agent_id, eventId: frame.event_id,
        });
        if (frame.agent_session === true) {
            rememberTitledSession(sessionKey, {
                accountId, channelId: frame.channel_id, agentId: frame.agent_id, eventId: frame.event_id,
            });
        }
        else
            forgetTitledSession(sessionKey);
        recordSessionBinding(sessionKey, {
            accountId, channelId: frame.channel_id, agentId: frame.agent_id, eventId: frame.event_id,
            projectId: frame.project_id, audited: frame.audited === true, titled: frame.agent_session === true,
            ...(resetApplied && reset ? { resetId: reset.id } : {}),
        });
        const pictures = frame.files?.length ? await options.inboundMedia?.(frame, lifecycle.abortSignal) : undefined;
        if (lifecycle.abortSignal?.aborted)
            throw new Error("Octopus dispatch was cancelled");
        const agentBody = withMissingPicturesNote(await bodyForAgent(cfg, sessionKey, row), pictures?.missing ?? []);
        const briefSession = "error" in row ? { newSession: true } : {
            newSession: freshSession || startsNewSession(row.entry, cfg, sessionKey, threadId),
            ...(row.entry?.sessionId ? { sessionId: row.entry.sessionId } : {}),
        };
        const structuredContext = [
            agentCortex(frame, accountId), organizationDecisions(frame),
            senderProtection(frame), workspaceAudit(frame), projectLog(frame), projectChannels(frame),
            projectBrief(frame, sessionKey, briefSession),
            octopusTraining(frame, options.guidance),
            sessionHandoff(reset, freshSession),
            sessionContinuation(frame),
            messageEdited(frame), announcement(frame), reaction(frame), checklistWalk(frame), compareAnswer(frame),
            rememberAsk(frame, accountId),
            openWork(frame),
            machineLoad(options.machineLoad?.()), checklistRow(frame),
            appHelp(options.checklist === true),
            projectDecisions(frame),
        ].filter((entry) => entry !== undefined);
        const ctxPayload = buildChannelInboundEventContext({
            channel: CHANNEL,
            accountId,
            provider: CHANNEL,
            surface: CHANNEL,
            messageId: frame.event_id,
            timestamp: timestamp(frame.ts),
            from: `${CHANNEL}:${frame.sender.id}`,
            sender: {
                id: frame.sender.id,
                name: frame.sender.name,
            },
            conversation: {
                kind: "channel",
                id: frame.channel_id,
                ...(threadId ? { threadId } : {}),
                routePeer: peer,
            },
            route: {
                agentId: frame.agent_id,
                accountId,
                routeSessionKey: sessionKey,
                dispatchSessionKey: sessionKey,
                createIfMissing: true,
            },
            reply: {
                to: frame.channel_id,
                originatingTo: frame.channel_id,
                replyToId: frame.event_id,
                ...(threadId ? { messageThreadId: threadId } : {}),
            },
            message: {
                body: frame.body,
                rawBody: frame.body,
                bodyForAgent: agentBody,
                commandBody: frame.command_body ?? frame.body,
            },
            ...(pictures?.media.length ? { media: pictures.media } : {}),
            ...(structuredContext.length > 0 ? { supplemental: { channelStructuredContext: structuredContext } } : {}),
            access: { commands: { authorized: commandsAuthorized(frame) } },
            channelIngress: "unsupported",
            extra: {
                OctopusEventId: frame.event_id,
                OctopusAgentId: frame.agent_id,
                OctopusSenderId: frame.sender.id,
                OctopusChannelId: frame.channel_id,
            },
        });
        const durable = {
            to: frame.channel_id,
            replyToId: frame.event_id,
            threadId: null,
            requiredCapabilities: {
                text: true,
                replyTo: true,
                reconcileUnknownSend: true,
            },
            prepareRuntimeHandoff: (successor) => pinAdmittedConnector(successor, accountId, admitted),
        };
        const replyOptions = {
            onAgentRunTerminalOutcome: watch.onAgentRunTerminalOutcome,
            onAgentRunStart: () => { void working.onReplyStart(); },
            disableBlockStreaming: true,
            ...(queueMode ? { queueModeOverride: queueMode } : {}),
        };
        const plan = {
            cfg,
            channel: CHANNEL,
            accountId,
            route: {
                agentId: frame.agent_id,
                sessionKey,
            },
            ctxPayload,
            record: { createIfMissing: true },
            dispatcherOptions: { onReplyStart: working.onReplyStart },
            replyOptions,
            delivery: {
                deliver: async (payload) => options.deliver(payload),
                durable,
                preparePayload: (payload, info) => {
                    if (announced)
                        return null;
                    if (info?.kind === "block" && notes.hold(payload, info.assistantMessageIndex))
                        return null;
                    if (info?.kind === "final" && notes.repeats(payload, info.assistantMessageIndex))
                        return null;
                    const prepared = watch.preparePayload(payload, info);
                    if (prepared && info?.kind === "final" && repeatsProgress(prepared, options.progressSent?.(), frame.channel_id)) {
                        watch.onDelivered(prepared, info, { visibleReplySent: true });
                        return null;
                    }
                    if (prepared && info?.kind === "final")
                        options.onReply?.("sending");
                    return prepared;
                },
                onDelivered: (payload, info, delivered) => {
                    watch.onDelivered(payload, info, delivered);
                    if (!announced && info?.kind === "final" && delivered?.visibleReplySent !== false)
                        options.onReply?.("delivered");
                },
                onError: (error, info) => {
                    watch.onError(error, info);
                    api.logger.error(`${log} outbound delivery failed: ${String(error)}`);
                },
            },
        };
        watch.planned();
        return plan;
    };
    const judge = (outcome) => {
        if (announced)
            return;
        try {
            const verdict = watch.verdict({ ...outcome, cancelled: lifecycle.abortSignal?.aborted === true });
            if (verdict.kind === "silent")
                options.onTurnSilent?.();
            if (verdict.kind === "failed") {
                options.onTurnFailed?.(turnFailedNotice({ accountId, channelId: frame.channel_id, eventId: frame.event_id, attempt: frame.attempt }, verdict.cause, verdict.retryAfterSeconds));
            }
        }
        catch {
            api.logger.warn(`${log} the outcome of event ${frame.event_id} could not be judged`);
        }
    };
    let result;
    try {
        result = await api.runtime.channel.inbound.run({
            channel: CHANNEL,
            accountId,
            raw: frame,
            turnAdoptionLifecycle: working.lifecycle,
            adapter: {
                ingest: () => ({
                    id: frame.event_id,
                    timestamp: timestamp(frame.ts),
                    rawText: frame.body,
                    textForAgent: frame.body,
                    textForCommands: frame.body,
                    raw: frame,
                }),
                resolveTurn,
            },
        });
    }
    catch (error) {
        judge({ error });
        throw error;
    }
    judge({ dispatchResult: result.dispatched ? result.dispatchResult : undefined });
    if (!result.dispatched) {
        throw new Error(`OpenClaw did not dispatch admitted Octopus event ${frame.event_id}`);
    }
    return result;
}
