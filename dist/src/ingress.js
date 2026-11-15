import { join, resolve } from "node:path";
import { validateIngressOrigin } from "./ingress-origin.js";
import { createStandardRawEventIngressMonitor } from "openclaw/plugin-sdk/channel-ingress-runtime";
import { parseCortex } from "./agent-cortex.js";
import { parseInboundChecklist } from "./checklist-card.js";
import { parseInboundCompare } from "./compare-card.js";
import { parseDecisions } from "./decisions.js";
import { parseOpenWork } from "./session-home.js";
import { parseFrameChannels, parseProjectName } from "./channel-directory.js";
import { parseInboundPictures } from "./inbound-media.js";
import { parseChecklistRow } from "./live-checklist.js";
import { MessageTurns } from "./message-turns.js";
import { parseTraining } from "./octopus-training.js";
import { parseProjectBrief } from "./project-brief.js";
import { parseContinuationRecent } from "./quiet-continuation.js";
import { parseSessionReset } from "./session-reset.js";
import { SqliteIngressQueue } from "./sqlite-ingress-queue.js";
const REACTION_EMOJI_MAX = 32;
export function parseInboundReaction(value) {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return undefined;
    const { message_id: messageId, emoji, approval, on_question: onQuestion, by } = value;
    if (typeof messageId !== "string" || !BACKEND_ID.test(messageId)
        || typeof emoji !== "string" || !emoji || [...emoji].length > REACTION_EMOJI_MAX || /\s/u.test(emoji)
        || typeof approval !== "boolean" || typeof onQuestion !== "boolean"
        || !by || typeof by !== "object" || Array.isArray(by))
        return undefined;
    const { id, name } = by;
    if (typeof id !== "string" || !id || (name !== undefined && typeof name !== "string"))
        return undefined;
    return {
        message_id: messageId, emoji, approval, on_question: onQuestion,
        by: { id, ...(typeof name === "string" ? { name } : {}) },
    };
}
const PROJECT_ID = /^[A-Za-z0-9_-]{1,128}$/;
const BACKEND_ID = PROJECT_ID;
export class InvalidInboundFrameError extends Error {
    constructor(message) {
        super(message);
        this.name = "InvalidInboundFrameError";
    }
}
export class AgentNotConfiguredError extends Error {
    constructor(message) {
        super(message);
        this.name = "AgentNotConfiguredError";
    }
}
export function parseInboundFrame(raw) {
    if (!raw || typeof raw !== "object")
        throw new InvalidInboundFrameError("Inbound frame is not an object");
    const frame = raw;
    const sender = frame.sender;
    if (frame.type !== "message.inbound" ||
        typeof frame.event_id !== "string" || !frame.event_id.trim() ||
        typeof frame.channel_id !== "string" || !frame.channel_id.trim() ||
        typeof frame.agent_id !== "string" || !frame.agent_id.trim() ||
        typeof frame.body !== "string" ||
        !sender || typeof sender !== "object" ||
        typeof sender.id !== "string" ||
        !sender.id) {
        throw new InvalidInboundFrameError("Inbound message is missing stable event, channel, agent, sender, or body facts");
    }
    if (frame.thread_id !== undefined && frame.thread_id !== null && typeof frame.thread_id !== "string") {
        throw new InvalidInboundFrameError("Inbound thread id is invalid");
    }
    const senderName = sender.name;
    if (senderName !== undefined && typeof senderName !== "string")
        throw new InvalidInboundFrameError("Inbound sender name is invalid");
    if (frame.ts !== undefined && typeof frame.ts !== "string")
        throw new InvalidInboundFrameError("Inbound timestamp is invalid");
    const projectId = typeof frame.project_id === "string" && PROJECT_ID.test(frame.project_id) ? frame.project_id : undefined;
    const noAgentToAgent = projectId !== undefined && frame.no_agent_to_agent === true;
    const projectChannels = projectId !== undefined ? parseFrameChannels(frame.project_channels) : undefined;
    const projectName = projectChannels ? parseProjectName(frame.project_name) : undefined;
    const projectBrief = projectId !== undefined ? parseProjectBrief(frame.project_brief) : undefined;
    const twoFactor = sender.two_factor === true;
    const access = sender.command_access;
    const commandAccess = access === "owner" || access === "manager" ? access : undefined;
    const training = parseTraining(frame.octopus_training);
    const cortex = parseCortex(frame.cortex);
    const decisions = parseDecisions(frame.decisions);
    const audited = frame.audited === true;
    const agentSession = frame.agent_session === true;
    const continuation = frame.session_continuation === true;
    const continuationRecent = continuation ? parseContinuationRecent(frame.continuation_quiet, frame.continuation_recent) : undefined;
    const edited = frame.edited === true;
    const announcement = frame.announcement === true;
    const pictures = parseInboundPictures(frame.files);
    const reset = parseSessionReset(frame.session_reset);
    const commandBody = typeof frame.command_body === "string" && frame.command_body.startsWith("/")
        && frame.command_body.length <= frame.body.length ? frame.command_body : undefined;
    const checklistRow = parseChecklistRow(frame.checklist_row);
    const messageId = typeof frame.message_id === "string" && BACKEND_ID.test(frame.message_id) ? frame.message_id : undefined;
    const attempt = typeof frame.attempt === "number" && Number.isSafeInteger(frame.attempt)
        && frame.attempt >= 2 && frame.attempt <= 1000 ? frame.attempt : undefined;
    const reaction = parseInboundReaction(frame.reaction);
    const checklist = parseInboundChecklist(frame.checklist);
    const compare = parseInboundCompare(frame.compare);
    const openWork = parseOpenWork(frame.open_work);
    return {
        type: "message.inbound",
        event_id: frame.event_id,
        channel_id: frame.channel_id,
        ...(frame.thread_id === undefined ? {} : { thread_id: frame.thread_id }),
        agent_id: frame.agent_id,
        sender: {
            id: sender.id,
            ...(senderName === undefined ? {} : { name: senderName }),
            ...(twoFactor ? { two_factor: true } : {}),
            ...(commandAccess ? { command_access: commandAccess } : {}),
        },
        body: frame.body,
        ...(frame.ts === undefined ? {} : { ts: frame.ts }),
        ...(projectId === undefined ? {} : { project_id: projectId }),
        ...(noAgentToAgent ? { no_agent_to_agent: true } : {}),
        ...(projectChannels ? { project_channels: projectChannels } : {}),
        ...(projectName ? { project_name: projectName } : {}),
        ...(training ? { octopus_training: training } : {}),
        ...(cortex ? { cortex } : {}),
        ...(decisions ? { decisions } : {}),
        ...(audited ? { audited: true } : {}),
        ...(agentSession ? { agent_session: true } : {}),
        ...(continuation ? { session_continuation: true } : {}),
        ...(continuationRecent ? { continuation_recent: continuationRecent } : {}),
        ...(edited ? { edited: true } : {}),
        ...(pictures ? { files: pictures } : {}),
        ...(announcement ? { announcement: true } : {}),
        ...(reset ? { session_reset: reset } : {}),
        ...(commandBody ? { command_body: commandBody } : {}),
        ...(checklistRow ? { checklist_row: checklistRow } : {}),
        ...(messageId ? { message_id: messageId } : {}),
        ...(attempt ? { attempt } : {}),
        ...(reaction ? { reaction } : {}),
        ...(checklist ? { checklist } : {}),
        ...(compare ? { compare } : {}),
        ...(openWork ? { open_work: openWork } : {}),
        ...(projectBrief ? { project_brief: projectBrief } : {}),
    };
}
const nonRetryable = (error) => error instanceof AgentNotConfiguredError || error instanceof InvalidInboundFrameError;
export function createOctopusIngress(options) {
    const accountId = options.accountId?.trim() || "default";
    const origin = validateIngressOrigin(options.origin);
    if (origin.accountId !== accountId)
        throw new Error("Ingress origin account binding mismatch");
    const databasePath = join(options.api.runtime.state.resolveStateDir(), "plugins", "octopus-prime", accountId, "origins", "v1", origin.key, "ingress.sqlite");
    if (options.databasePath !== undefined && resolve(options.databasePath) !== resolve(databasePath)) {
        throw new Error("Ingress database path must match its authenticated origin binding");
    }
    const queue = new SqliteIngressQueue({
        path: databasePath,
        channelId: "octopus-prime",
        accountId,
    });
    const turns = new MessageTurns({
        path: databasePath,
        queueName: JSON.stringify(["octopus-prime", accountId]),
        ...(options.now ? { now: options.now } : {}),
    });
    const running = new Set();
    const held = async () => {
        try {
            const { pending, claims } = await queue.listUnsettled();
            return new Set([...pending, ...claims].map((record) => record.id));
        }
        catch {
            return undefined;
        }
    };
    const monitor = createStandardRawEventIngressMonitor({
        queue,
        inspect(raw) {
            const frame = parseInboundFrame(raw);
            return { eventId: frame.event_id, laneKey: frame.channel_id };
        },
        payload: {
            serialize(raw) {
                return JSON.stringify({ bindingVersion: 1, origin, frame: parseInboundFrame(raw) });
            },
            deserialize(body) {
                let stored;
                try {
                    stored = JSON.parse(body);
                    if (!stored || stored.bindingVersion !== 1 || validateIngressOrigin(stored.origin).key !== origin.key) {
                        throw new Error("mismatch");
                    }
                }
                catch {
                    throw new InvalidInboundFrameError("Stored inbound origin binding is missing or mismatched");
                }
                return parseInboundFrame(stored.frame);
            },
            createClaimError(kind, claim) {
                return new InvalidInboundFrameError(`${kind}: ${claim.id}`);
            },
        },
        classifyAdmissionError(error) {
            return error instanceof InvalidInboundFrameError ? error.message : undefined;
        },
        drain: {
            resolveNonRetryableFailure(error) {
                if (error instanceof AgentNotConfiguredError)
                    return { reason: "agent-not-configured", message: error.message };
                return error instanceof InvalidInboundFrameError
                    ? { reason: "invalid-inbound-frame", message: error.message }
                    : null;
            },
        },
        async deliver(frame, lifecycle, claim) {
            let answered = false;
            turns.mark(frame, "running");
            running.add(frame.event_id);
            try {
                const result = await options.dispatch(frame, lifecycle, claim, { answered: () => { answered = true; } });
                turns.mark(frame, answered ? "answered" : "ended");
                return result;
            }
            catch (error) {
                turns.mark(frame, nonRetryable(error) ? "ended" : "queued");
                throw error;
            }
            finally {
                running.delete(frame.event_id);
            }
        },
        onError: options.onError,
    });
    return {
        ...monitor,
        databasePath,
        queue,
        async receive(raw) {
            let frame;
            try {
                frame = parseInboundFrame(raw);
            }
            catch {
                return monitor.receive(raw);
            }
            let decision = turns.decide(frame);
            if (decision.kind === "duplicate") {
                const waiting = await held();
                if (waiting)
                    decision = turns.decide(frame, (eventId) => running.has(eventId) || waiting.has(eventId));
            }
            if (decision.kind === "duplicate") {
                try {
                    options.onDuplicate?.(frame.event_id);
                }
                catch { }
                return { kind: "durable" };
            }
            if (decision.kind === "rerun")
                queue.forgetSettled(frame.event_id);
            const admitted = await monitor.receive(raw);
            if (admitted.kind === "durable" && decision.key)
                turns.queued(frame, decision.key);
            return admitted;
        },
        async close() {
            await monitor.stop();
            queue.close();
            turns.close();
        },
    };
}
