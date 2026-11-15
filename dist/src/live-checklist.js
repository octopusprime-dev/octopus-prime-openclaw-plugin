import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { conversationOfRequester, sessionBindingsPath } from "./session-bindings.js";
import { publishSharedValue, sharedMap, sharedValue } from "./shared-state.js";
export const CHECKLIST_FRAME = "checklist.update";
export const CHECKLIST_REFRESH_FRAME = "checklist.refresh";
export const CHECKLIST_RECONCILE_FRAME = "checklist.reconcile";
export const PROGRESS_CARD_TOOL = "progress_card";
export const CHECKLIST_INSTRUCTION = "Keep progress_card current with what you owe here. When a helper reports back, update its step in the same turn. Mark done when delivered.";
export const HELPER_NAME = "Helper";
export const ROWS_MAX = 50;
export const LABEL_MAX = 200;
export const CARD_READ_DELAY_MS = 250;
export const RECONNECT_SESSIONS_MAX = 20;
const CARD_SESSIONS_KEPT = 200;
export const VERIFY_AFTER_MS = [2_000, 10_000, 60_000, 300_000];
export const SWEEP_EVERY_MS = 60_000;
export const SWEEP_AFTER_MS = 60_000;
export const CONFIRM_EVERY_MS = 1_800_000;
export const VERIFY_TIMEOUT_MS = 15_000;
export const ASK_AT_ONCE = 5;
export const QUIET_CAP_MS = 1_800_000;
const COMPLETION_REPORTS = new Set(["subagent_announce", "subagent_settle"]);
export const SAVED_KEEP_MS = 48 * 3_600_000;
export const CHECKLIST_FILE = "live-checklist.json";
const SAVE_DELAY_MS = 1_000;
export const CHECKLIST_ACTIVITY_FRAME = "checklist.activity";
export const CHECKLIST_UNPACK_FRAME = "checklist.unpack";
export const PLAN_KEY = "plan";
export const ACTIVITY_EVERY_MS = 10_000;
export const DESCRIPTION_MAX = 120;
export const STEPS_MAX = 20;
export const STEP_TEXT_MAX = 120;
export const NOTE_MAX = 200;
export const NEEDS_YOU_MAX = 400;
const STEP_IDS_KEPT = 200;
export const SESSIONS_SEND_TOOL = "sessions_send";
export const AGENT_STATE_FRAME = "agent.state";
export const WAITING_ON_HELPER = "waiting_on_helper";
export class CardsUnsupportedError extends Error {
}
const ID = /^[^\s\u0000-\u001f\u007f]{1,512}$/u;
const PLAN_STATUSES = new Set(["pending", "in_progress", "completed"]);
const GIVEN_STATUS = { done: "completed", working: "in_progress", next: "pending" };
const LOST = { error: "error", timeout: "timeout", killed: "killed" };
export function cleanLabel(value) {
    return cleanLine(value, LABEL_MAX);
}
export function cleanLine(value, max) {
    if (typeof value !== "string")
        return "";
    const kept = [...value].map((char) => (/\s/u.test(char) ? " " : /[\p{Cc}\p{Cf}\p{Cs}]/u.test(char) ? "" : char)).join("");
    return [...kept.split(/\s+/u).filter(Boolean).join(" ")].slice(0, max).join("").trimEnd();
}
function cardPlan(steps) {
    if (!Array.isArray(steps))
        return [];
    const plan = [];
    for (const step of steps) {
        if (!step || typeof step !== "object")
            continue;
        const { step: text, status, id } = step;
        const line = cleanLine(text, STEP_TEXT_MAX);
        if (!line || typeof status !== "string" || !PLAN_STATUSES.has(status))
            continue;
        const planId = typeof id === "string" && id.trim() ? id.trim() : typeof id === "number" ? String(id) : undefined;
        plan.push({ text: line, status: status, ...(planId ? { planId } : {}) });
        if (plan.length >= STEPS_MAX)
            break;
    }
    return plan;
}
export function stepId(seed) {
    return `s_${createHash("sha256").update(seed).digest("hex").slice(0, 16)}`;
}
export function unpackAsk(title) {
    return `Post in this conversation the full scope of "${title}": what it did, what changed and where, and anything left.`;
}
const textId = (value) => (typeof value === "string" && ID.test(value) ? value : undefined);
const conversationKey = ({ accountId, channelId, agentId }) => `${accountId}\u0000${channelId}\u0000${agentId}`;
const HELPERS_KEPT = 1_000;
function keep(map, key, value) {
    map.delete(key);
    map.set(key, value);
    while (map.size > HELPERS_KEPT)
        map.delete(map.keys().next().value);
}
const ROW_FIELDS = ["name", "owner", "state", "reason", "changed_at", "session_key", "run_id"];
export function parseChecklistRow(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
        return undefined;
    const row = {};
    for (const field of ROW_FIELDS) {
        const value = cleanLabel(raw[field]);
        if (value)
            row[field] = value;
    }
    return row.name ? row : undefined;
}
export function planRows(steps) {
    if (!Array.isArray(steps))
        return [];
    const rows = [];
    for (const step of steps) {
        if (!step || typeof step !== "object")
            continue;
        const { step: text, status } = step;
        const label = cleanLabel(text);
        if (label && typeof status === "string" && PLAN_STATUSES.has(status))
            rows.push({ label, status: status });
        if (rows.length >= ROWS_MAX)
            break;
    }
    return rows;
}
export function conversationOf(sessionKey) {
    return conversationOfRequester({ requesterSessionKey: sessionKey });
}
const savedTime = (value) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
function savedConversation(raw) {
    const accountId = textId(raw.accountId);
    const channelId = textId(raw.channelId);
    const agentId = textId(raw.agentId);
    return accountId && channelId && agentId ? { accountId, channelId, agentId } : undefined;
}
function savedRow(raw) {
    if (!raw || typeof raw !== "object")
        return undefined;
    const row = raw;
    const key = textId(row.key);
    const sessionKey = textId(row.session_key);
    const runId = row.run_id === undefined ? undefined : textId(row.run_id);
    const state = row.state;
    const outcome = row.outcome;
    if (!key || !sessionKey || (row.run_id !== undefined && !runId) || !["in_progress", "done", "lost"].includes(String(state)))
        return undefined;
    if (outcome !== undefined && !(state === "lost" && (outcome === "gone" || Object.hasOwn(LOST, String(outcome)))))
        return undefined;
    return {
        key, label: cleanLabel(row.label), state: state, ...(outcome ? { outcome: outcome } : {}),
        session_key: sessionKey, ...(runId ? { run_id: runId } : {}),
    };
}
export function createLiveChecklist(deps) {
    const helpers = sharedMap("liveChecklist.helpers");
    const unnamed = sharedMap("liveChecklist.unnamed");
    const pendingPlans = sharedMap("liveChecklist.plans");
    const pendingHelpers = sharedMap("liveChecklist.helperRows");
    const cardSessions = sharedMap("liveChecklist.cardSessions");
    const reads = new Map();
    const checks = new Map();
    const gaveUp = new Map();
    let sweeper;
    let sweeping = false;
    let saveTimer;
    let dirty = false;
    let cardsUnsupported = false;
    const warn = (message) => { try {
        deps.warn?.(message);
    }
    catch { } };
    const trySend = (accountId, frame) => {
        try {
            return deps.send(accountId, frame);
        }
        catch {
            return false;
        }
    };
    const cards = sharedMap("liveChecklist.cards");
    const activitySent = sharedMap("liveChecklist.activity");
    const cardsOn = (accountId) => { try {
        return deps.cardsOffered?.(accountId) === true;
    }
    catch {
        return false;
    } };
    const waits = sharedMap("liveChecklist.waits");
    const unsentClears = sharedMap("liveChecklist.unsentClears");
    const stateFrame = (conversation, since) => ({
        type: AGENT_STATE_FRAME, channel_id: conversation.channelId, agent_id: conversation.agentId,
        state: since === undefined ? "none" : WAITING_ON_HELPER, ...(since === undefined ? {} : { since: new Date(since).toISOString() }),
    });
    const waitKey = (conversation) => conversationKey(conversation).toLowerCase();
    const helperWorking = (conversation) => {
        const key = waitKey(conversation);
        return [...helpers.values()].some((helper) => helper.state === "in_progress" && waitKey(helper.conversation) === key);
    };
    function clearWaiting(named) {
        const key = waitKey(named);
        const conversation = waits.get(key)?.conversation ?? named;
        waits.delete(key);
        if (trySend(conversation.accountId, stateFrame(conversation)))
            unsentClears.delete(key);
        else
            keep(unsentClears, key, conversation);
    }
    const frameOf = (conversation, source, rows) => ({
        type: CHECKLIST_FRAME, channel_id: conversation.channelId, agent_id: conversation.agentId, source, rows,
    });
    const unref = (timer) => { timer.unref?.(); };
    function sendPlan(conversation, rows) {
        if (cardsUnsupported)
            return;
        const frame = frameOf(conversation, "plan", rows.slice(0, ROWS_MAX));
        const key = conversationKey(conversation);
        if (trySend(conversation.accountId, frame))
            pendingPlans.delete(key);
        else
            pendingPlans.set(key, { accountId: conversation.accountId, frame });
    }
    const cardOf = (child) => cards.get(child) ?? { ids: [], notes: {}, added: [] };
    function cardFields(helper) {
        const card = cards.get(helper.child);
        if (!card || !cardsOn(helper.conversation.accountId))
            return {};
        const waiting = typeof card.needsYou === "string";
        const steps = card.steps?.map(({ id, text, status }) => {
            const shown = status === "completed" ? "done" : status === "in_progress" ? (waiting ? "waiting_on_you" : "working") : "next";
            const note = shown === "done" ? card.notes[id] : undefined;
            return { id, text, status: shown, ...(note ? { note } : {}), ...(card.added.includes(id) ? { added: true } : {}) };
        });
        return {
            ...(card.description !== undefined ? { description: card.description } : {}),
            ...(steps ? { steps } : {}),
            ...(card.needsYou !== undefined ? { needs_you: card.needsYou === null ? null : { text: card.needsYou } } : {}),
        };
    }
    function stepIds(card, plan) {
        const used = new Set();
        const texts = new Set(plan.map((step) => step.text));
        return plan.map(({ text, planId }, position) => {
            const free = (entry) => !used.has(entry.id);
            let found = planId !== undefined
                ? card.ids.find((entry) => entry.planId === planId && free(entry))
                : card.ids.find((entry) => entry.planId === undefined && entry.text === text && free(entry))
                    ?? card.ids.find((entry) => entry.planId === undefined && entry.position === position && !texts.has(entry.text) && free(entry));
            const fresh = !found;
            if (!found) {
                let id = stepId(planId !== undefined ? `id\u0000${planId}` : `${position}\u0000${text}`);
                for (let n = 2; card.ids.some((entry) => entry.id === id) || used.has(id); n += 1)
                    id = stepId(`${id}\u0000${n}`);
                found = { id, text, position, ...(planId !== undefined ? { planId } : {}) };
                card.ids.push(found);
                if (card.ids.length > STEP_IDS_KEPT)
                    card.ids.splice(0, card.ids.length - STEP_IDS_KEPT);
            }
            found.text = text;
            found.position = position;
            used.add(found.id);
            return { id: found.id, fresh };
        });
    }
    function setSteps(state, plan) {
        const ids = stepIds(state, plan);
        if (state.sentAt !== undefined) {
            for (const { id, fresh } of ids)
                if (fresh && !state.added.includes(id))
                    state.added.push(id);
        }
        state.steps = plan.map(({ text, status }, index) => ({ id: ids[index].id, text, status }));
    }
    async function readHelperCard(child, agentId, given) {
        let card;
        try {
            card = deps.readCard ? await deps.readCard(child, agentId) : undefined;
        }
        catch (error) {
            if (!(error instanceof CardsUnsupportedError)) {
                warn(`a helper's progress card could not be read: ${error instanceof Error ? error.message : String(error)}`);
            }
            card = undefined;
        }
        const state = cardOf(child);
        setSteps(state, cardPlan(card === undefined ? given : card?.steps));
        keep(cards, child, state);
        const helper = helperOf(child);
        if (helper)
            sendHelper(helper);
    }
    function helperOf(sessionKey) {
        const exact = helpers.get(sessionKey);
        if (exact)
            return exact;
        const key = sessionKey.trim().toLowerCase();
        return [...helpers.values()].find((helper) => helper.child.trim().toLowerCase() === key);
    }
    function sendHelper(helper) {
        const row = {
            key: `${helper.child}#${helper.runId ?? ""}`, label: helper.label, state: helper.state,
            ...(helper.outcome ? { outcome: helper.outcome } : {}), session_key: helper.child,
            ...(helper.runId ? { run_id: helper.runId } : {}), ...cardFields(helper),
        };
        const key = conversationKey(helper.conversation);
        const waiting = pendingHelpers.get(key);
        const rows = waiting ? new Map(waiting.rows) : new Map();
        rows.set(row.key, row);
        const all = [...rows.values()];
        scheduleSave();
        if (helper.state === "in_progress")
            startSweeper();
        for (let start = 0; start < all.length; start += ROWS_MAX) {
            if (!trySend(helper.conversation.accountId, frameOf(helper.conversation, "helpers", all.slice(start, start + ROWS_MAX)))) {
                pendingHelpers.set(key, { accountId: helper.conversation.accountId, conversation: helper.conversation, rows, at: Date.now() });
                return;
            }
        }
        pendingHelpers.delete(key);
    }
    function scheduleSave() {
        if (!deps.store)
            return;
        dirty = true;
        if (saveTimer !== undefined)
            return;
        saveTimer = setTimeout(() => {
            saveTimer = undefined;
            flush();
        }, SAVE_DELAY_MS);
        unref(saveTimer);
    }
    function flush() {
        if (saveTimer !== undefined)
            clearTimeout(saveTimer);
        saveTimer = undefined;
        if (!deps.store || !dirty)
            return;
        dirty = false;
        const saved = {
            version: 1,
            helpers: [...helpers.values()].filter((helper) => helper.state === "in_progress").slice(-HELPERS_KEPT)
                .map(({ child, runId, label, conversation, startedAt, sentAt, activeAt, reportedAt }) => ({
                child, ...(runId ? { runId } : {}), label, ...conversation, startedAt, sentAt,
                ...(activeAt !== undefined ? { activeAt } : {}), ...(reportedAt !== undefined ? { reportedAt } : {})
            })),
            pending: [...pendingHelpers.values()].slice(-HELPERS_KEPT).map(({ conversation, at, rows }) => ({
                ...conversation, at, rows: [...rows.values()]
            })),
        };
        try {
            deps.store.save(saved);
        }
        catch (error) {
            dirty = true;
            warn(`the helper rows were not saved: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
    function restore() {
        if (!deps.store)
            return;
        let saved;
        try {
            saved = deps.store.load();
        }
        catch {
            saved = undefined;
        }
        if (!saved || typeof saved !== "object" || saved.version !== 1)
            return;
        const now = Date.now();
        const { helpers: rows, pending } = saved;
        const expired = [];
        for (const raw of Array.isArray(rows) ? rows.slice(-HELPERS_KEPT) : []) {
            if (!raw || typeof raw !== "object")
                continue;
            const entry = raw;
            const child = textId(entry.child);
            const runId = entry.runId === undefined ? undefined : textId(entry.runId);
            const conversation = savedConversation(entry);
            const startedAt = savedTime(entry.startedAt);
            const sentAt = savedTime(entry.sentAt);
            if (!child || (entry.runId !== undefined && !runId) || !conversation || startedAt === undefined || sentAt === undefined)
                continue;
            if (helpers.has(child))
                continue;
            if (now - startedAt > SAVED_KEEP_MS) {
                expired.push({ child, ...(runId ? { runId } : {}), conversation });
                continue;
            }
            const activeAt = savedTime(entry.activeAt);
            const reportedAt = savedTime(entry.reportedAt);
            keep(helpers, child, {
                conversation, child, ...(runId ? { runId } : {}), label: cleanLabel(entry.label), state: "in_progress",
                startedAt, sentAt, restored: true, ...(activeAt !== undefined ? { activeAt } : {}),
                ...(reportedAt !== undefined ? { reportedAt } : {}),
            });
        }
        for (const raw of Array.isArray(pending) ? pending.slice(-HELPERS_KEPT) : []) {
            if (!raw || typeof raw !== "object")
                continue;
            const entry = raw;
            const conversation = savedConversation(entry);
            const at = savedTime(entry.at);
            if (!conversation || at === undefined || now - at > SAVED_KEEP_MS || !Array.isArray(entry.rows))
                continue;
            const key = conversationKey(conversation);
            const waiting = new Map(pendingHelpers.get(key)?.rows ?? []);
            for (const row of entry.rows.slice(0, HELPERS_KEPT).map(savedRow))
                if (row && !waiting.has(row.key))
                    waiting.set(row.key, row);
            if (waiting.size)
                pendingHelpers.set(key, { accountId: conversation.accountId, conversation, rows: waiting, at });
        }
        if (expired.length)
            scheduleSave();
        const held = [...helpers.values()].some((helper) => helper.state === "in_progress");
        if (held)
            startSweeper();
        if (deps.verifyRun && (held || expired.length)) {
            void Promise.resolve().then(() => Promise.all([sweep(), askAbout(expired)])).catch(() => { });
        }
    }
    async function answerOf(child, runId) {
        if (!deps.verifyRun)
            return undefined;
        let timer;
        try {
            const late = new Promise((resolve) => { timer = setTimeout(() => resolve("late"), VERIFY_TIMEOUT_MS); unref(timer); });
            const said = await Promise.race([deps.verifyRun(child, runId), late]);
            if (said !== "late")
                return said;
            const run = `late\u0000${child}#${runId ?? ""}`;
            if (!gaveUp.has(run)) {
                keep(gaveUp, run, true);
                warn(`the Gateway did not answer in ${VERIFY_TIMEOUT_MS / 1_000} seconds what became of helper run ${runId ?? child}`);
            }
            return undefined;
        }
        catch (error) {
            warn(`the Gateway could not say what became of helper run ${runId ?? child}: ${error instanceof Error ? error.message : String(error)}`);
            return undefined;
        }
        finally {
            if (timer !== undefined)
                clearTimeout(timer);
        }
    }
    async function verify(child, runId, fallback, confirm = false) {
        const answer = await answerOf(child, runId);
        if (!answer)
            return undefined;
        if (answer.state === "running") {
            const known = helpers.get(child);
            if (known && known.state === "in_progress" && known.runId === runId && known.reportedAt !== undefined
                && Date.now() - Math.max(known.reportedAt, known.activeAt ?? 0) >= QUIET_CAP_MS) {
                ended(child, runId, "done", undefined, fallback);
                return { state: "done" };
            }
            if (known && known.state === "in_progress" && known.runId === runId && (confirm || Date.now() - known.sentAt >= CONFIRM_EVERY_MS)) {
                const again = { ...known, sentAt: Date.now() };
                keep(helpers, child, again);
                sendHelper(again);
            }
            return answer;
        }
        if (answer.state === "done")
            ended(child, runId, "done", undefined, fallback);
        else
            ended(child, runId, "lost", answer.state === "gone" ? "gone" : answer.outcome, fallback);
        return answer;
    }
    function verifyLater(child, runId, fallback, step = 0) {
        if (!deps.verifyRun || step >= VERIFY_AFTER_MS.length)
            return;
        const earlier = checks.get(child);
        if (earlier && step === 0)
            clearTimeout(earlier);
        const timer = setTimeout(() => {
            checks.delete(child);
            const known = helpers.get(child);
            if (known && ((runId !== undefined && known.runId !== undefined && known.runId !== runId) || known.state !== "in_progress"))
                return;
            void verify(child, runId, fallback).then((answer) => {
                if (!answer || answer.state === "running")
                    verifyLater(child, runId, fallback, step + 1);
            });
        }, VERIFY_AFTER_MS[step] - (step ? VERIFY_AFTER_MS[step - 1] : 0));
        unref(timer);
        checks.set(child, timer);
    }
    function startSweeper() {
        if (sweeper !== undefined || !deps.verifyRun)
            return;
        sweeper = setInterval(() => { void sweep(); }, SWEEP_EVERY_MS);
        unref(sweeper);
    }
    async function askAbout(rows) {
        for (let start = 0; start < rows.length; start += ASK_AT_ONCE) {
            await Promise.all(rows.slice(start, start + ASK_AT_ONCE).map((row) => verify(row.child, row.runId, row.conversation)));
        }
    }
    async function sweep() {
        if (sweeping)
            return;
        sweeping = true;
        try {
            const now = Date.now();
            await askAbout([...helpers.values()].filter((helper) => helper.state === "in_progress"
                && (helper.restored || now - helper.startedAt >= SWEEP_AFTER_MS)));
        }
        finally {
            sweeping = false;
        }
        if (![...helpers.values()].some((helper) => helper.state === "in_progress") && sweeper !== undefined) {
            clearInterval(sweeper);
            sweeper = undefined;
        }
    }
    function readCardSoon(sessionKey, conversation, given) {
        const key = sessionKey.trim().toLowerCase();
        const earlier = reads.get(key);
        if (earlier)
            clearTimeout(earlier);
        const timer = setTimeout(() => {
            reads.delete(key);
            void readCard(sessionKey, conversation, given);
        }, deps.delayMs ?? CARD_READ_DELAY_MS);
        unref(timer);
        reads.set(key, timer);
    }
    async function readCard(sessionKey, conversation, given) {
        if (cardsUnsupported)
            return;
        let card;
        try {
            card = deps.readCard ? await deps.readCard(sessionKey, conversation.agentId) : undefined;
        }
        catch (error) {
            if (error instanceof CardsUnsupportedError) {
                cardsUnsupported = true;
                return;
            }
            warn(`the progress card of a session could not be read: ${error instanceof Error ? error.message : String(error)}`);
            card = undefined;
        }
        const rows = card === undefined ? given : planRows(card?.steps);
        if (!rows)
            return;
        const key = sessionKey.trim().toLowerCase();
        cardSessions.delete(key);
        if (rows.length) {
            cardSessions.set(key, { sessionKey, conversation });
            while (cardSessions.size > CARD_SESSIONS_KEPT)
                cardSessions.delete(cardSessions.keys().next().value);
        }
        sendPlan(conversation, rows);
    }
    function nameFor(parent, label, known) {
        const given = cleanLabel(label);
        if (given)
            return { label: given };
        if (known?.label)
            return { label: known.label, interim: { parent } };
        const count = (unnamed.get(parent) ?? 0) + 1;
        keep(unnamed, parent, count);
        return { label: `${HELPER_NAME} ${count}`, interim: { parent, count } };
    }
    function labelled(known, label) {
        const given = cleanLabel(label);
        if (!known.interim || !given)
            return;
        const { parent, count } = known.interim;
        if (count !== undefined && unnamed.get(parent) === count)
            keep(unnamed, parent, count - 1);
        const helper = { ...known, label: given };
        delete helper.interim;
        keep(helpers, known.child, helper);
        sendHelper(helper);
    }
    function started(child, runId, conversation, label, parent) {
        const known = helpers.get(child);
        if (known && (known.runId === runId || (runId === undefined && known.state === "in_progress"))) {
            labelled(known, label);
            return;
        }
        const now = Date.now();
        const helper = {
            conversation, child, ...(runId ? { runId } : {}),
            ...nameFor(parent, label, known), state: "in_progress", startedAt: now, sentAt: now,
        };
        const card = cards.get(child);
        if (known && card?.added.length)
            card.added = [];
        keep(helpers, child, helper);
        sendHelper(helper);
    }
    function ended(child, runId, state, outcome, fallback) {
        const known = helpers.get(child);
        const conversation = known?.conversation ?? fallback ?? conversationOf(child);
        if (!conversation) {
            const run = `${child}#${runId ?? ""}`;
            if (!gaveUp.has(run)) {
                keep(gaveUp, run, true);
                warn(`the end of helper run ${runId ?? "(no run id)"} was not sent: its conversation is not known`);
            }
            return;
        }
        if (known && runId !== undefined && known.runId !== undefined && known.runId !== runId)
            return;
        if (known && known.state !== "in_progress")
            return;
        const run = runId ?? known?.runId;
        const now = Date.now();
        const helper = {
            conversation, child, ...(run ? { runId: run } : {}),
            label: known?.label ?? "", state, ...(state === "lost" && outcome ? { outcome } : {}),
            startedAt: known?.startedAt ?? now, sentAt: now, ...(known?.interim ? { interim: known.interim } : {}),
        };
        const check = checks.get(child);
        if (check)
            clearTimeout(check);
        checks.delete(child);
        keep(helpers, child, helper);
        sendHelper(helper);
        if (waits.has(waitKey(conversation)) && !helperWorking(conversation))
            clearWaiting(conversation);
    }
    function activity(sessionKey) {
        const helper = helperOf(sessionKey);
        if (helper?.state === "in_progress")
            keep(helpers, helper.child, { ...helper, activeAt: Date.now() });
        if (!deps.cardsOffered)
            return;
        let conversation;
        let key;
        if (helper) {
            if (helper.state !== "in_progress")
                return;
            conversation = helper.conversation;
            key = `${helper.child}#${helper.runId ?? ""}`;
        }
        else {
            conversation = conversationOf(sessionKey);
            if (!conversation || !cardSessions.has(sessionKey.trim().toLowerCase()))
                return;
            key = PLAN_KEY;
        }
        if (!cardsOn(conversation.accountId))
            return;
        const throttle = `${conversationKey(conversation)}\u0000${key}`;
        const now = Date.now();
        const last = activitySent.get(throttle);
        if (last !== undefined && now >= last && now - last < ACTIVITY_EVERY_MS)
            return;
        const frame = { type: CHECKLIST_ACTIVITY_FRAME, channel_id: conversation.channelId, agent_id: conversation.agentId, key };
        if (trySend(conversation.accountId, frame))
            keep(activitySent, throttle, now);
    }
    function workSent(from, params) {
        const conversation = helperOf(from)?.conversation ?? conversationOf(from);
        if (!conversation)
            return;
        const target = typeof params?.sessionKey === "string" ? helperOf(params.sessionKey) : undefined;
        const label = cleanLabel(params?.label);
        const helper = target ?? (label
            ? [...helpers.values()].reverse().find((one) => one.label === label && waitKey(one.conversation) === waitKey(conversation))
            : undefined);
        if (!helper || waitKey(helper.conversation) !== waitKey(conversation))
            return;
        const card = cardOf(helper.child);
        card.sentAt = Date.now();
        keep(cards, helper.child, card);
        if (helper.state === "in_progress")
            keep(helpers, helper.child, { ...helper, activeAt: card.sentAt });
    }
    function reported(sessionKey) {
        const helper = helperOf(sessionKey);
        if (helper?.state !== "in_progress")
            return;
        keep(helpers, helper.child, { ...helper, reportedAt: Date.now() });
        scheduleSave();
    }
    restore();
    return {
        helperConversation(sessionKey) {
            return typeof sessionKey === "string" && sessionKey ? helperOf(sessionKey)?.conversation : undefined;
        },
        changeCard(sessionKey, change) {
            const helper = helperOf(sessionKey);
            if (!helper)
                return undefined;
            const card = structuredClone(cardOf(helper.child));
            if (change.steps)
                setSteps(card, cardPlan(change.steps.map(({ text, status }) => ({ step: text, status: GIVEN_STATUS[status] }))));
            if (change.note) {
                const named = change.note.step.trim();
                const step = card.steps?.find((one) => one.id === named) ?? card.steps?.find((one) => one.text.toLowerCase() === named.toLowerCase());
                if (!step)
                    return "no_step";
                card.notes = { ...card.notes, [step.id]: change.note.text };
            }
            if (change.description !== undefined)
                card.description = change.description;
            if (change.needs_you !== undefined)
                card.needsYou = change.needs_you;
            keep(cards, helper.child, card);
            sendHelper(helper);
            return "changed";
        },
        activity(event, ctx) {
            if (typeof ctx?.sessionKey === "string")
                activity(ctx.sessionKey);
        },
        turnInput(ctx) {
            const provenance = ctx?.inputProvenance;
            if (!provenance || typeof provenance !== "object")
                return;
            const { kind, sourceTool, sourceSessionKey } = provenance;
            if (kind !== "inter_session" || typeof sourceTool !== "string" || !COMPLETION_REPORTS.has(sourceTool.trim().toLowerCase()))
                return;
            const source = textId(sourceSessionKey);
            if (source)
                reported(source);
        },
        unpack(accountId, frame) {
            const channelId = textId(frame.channel_id);
            const agentId = textId(frame.agent_id);
            const key = textId(frame.key);
            const row = frame.row && typeof frame.row === "object" ? frame.row : {};
            const title = cleanLine(row.title, DESCRIPTION_MAX) || cleanLabel(helpers.get(key?.split("#")[0] ?? "")?.label) || HELPER_NAME;
            if (!channelId || !agentId || !key || !deps.askAgent)
                return true;
            const sessionKey = deps.sessionKeyFor({ accountId, channelId, agentId });
            const asked = `checklist-unpack:${createHash("sha256").update(`${key}\u0000${Date.now()}`).digest("hex").slice(0, 32)}`;
            void deps.askAgent(sessionKey, agentId, unpackAsk(title), asked).catch((error) => {
                warn(`the Unpack ask was not started: ${error instanceof Error ? error.message : String(error)}`);
            });
            return true;
        },
        turnStarted(conversation) {
            const key = waitKey(conversation);
            if (waits.has(key) || unsentClears.has(key))
                clearWaiting(conversation);
        },
        turnEnded(conversation) {
            const key = waitKey(conversation);
            if (waits.has(key) || !helperWorking(conversation))
                return;
            const since = Date.now();
            waits.set(key, { conversation, since });
            trySend(conversation.accountId, stateFrame(conversation, since));
        },
        subagentSpawned(event, ctx) {
            const child = textId(event?.childSessionKey);
            const conversation = conversationOfRequester(ctx, event?.requester);
            if (!child || !conversation || typeof ctx?.requesterSessionKey !== "string")
                return;
            started(child, textId(event.runId), conversation, event.label, ctx.requesterSessionKey.trim().toLowerCase());
        },
        subagentProgress(event, ctx) {
            const child = textId(event?.childSessionKey);
            if (!child)
                return;
            const runId = textId(event.runId);
            if (event.phase === "started") {
                const conversation = helpers.get(child)?.conversation ?? conversationOfRequester(ctx, event.requester);
                if (conversation)
                    started(child, runId, conversation, event.label, (ctx?.requesterSessionKey ?? child).trim().toLowerCase());
            }
            else if (event.phase === "ended") {
                const fallback = conversationOfRequester(ctx, event.requester);
                if (event.outcome === "ok")
                    ended(child, runId, "done", undefined, fallback);
                else if (typeof event.outcome === "string" && LOST[event.outcome])
                    ended(child, runId, "lost", LOST[event.outcome], fallback);
                else
                    verifyLater(child, runId, fallback);
            }
        },
        subagentEnded(event, ctx) {
            const child = textId(event?.targetSessionKey);
            if (!child)
                return;
            const runId = textId(event.runId);
            const fallback = conversationOfRequester(ctx);
            const outcome = event.outcome;
            if (outcome === "ok")
                ended(child, runId, "done", undefined, fallback);
            else if (typeof outcome === "string" && LOST[outcome])
                ended(child, runId, "lost", LOST[outcome], fallback);
            else if (outcome === "reset" || outcome === "deleted") {
                if (helpers.get(child)?.state === "in_progress")
                    ended(child, runId, "lost", "killed", fallback);
            }
            else if (outcome === undefined) {
                ended(child, runId, event.error ? "lost" : "done", event.error ? "error" : undefined, fallback);
            }
            else
                verifyLater(child, runId, fallback);
        },
        afterToolCall(event, ctx) {
            if (typeof ctx?.sessionKey === "string")
                activity(ctx.sessionKey);
            if (event?.toolName === SESSIONS_SEND_TOOL && !event.error && typeof ctx?.sessionKey === "string") {
                workSent(ctx.sessionKey, event.params);
                return;
            }
            if (event?.toolName !== PROGRESS_CARD_TOOL || event.error)
                return;
            const helper = typeof ctx?.sessionKey === "string" ? helperOf(ctx.sessionKey) : undefined;
            if (helper) {
                void readHelperCard(helper.child, typeof ctx?.agentId === "string" && ctx.agentId ? ctx.agentId : helper.conversation.agentId, event.params?.plan);
                return;
            }
            const conversation = conversationOf(ctx?.sessionKey);
            if (!conversation || typeof ctx?.sessionKey !== "string")
                return;
            readCardSoon(ctx.sessionKey, conversation, planRows(event.params?.plan));
        },
        beforeReset(_event, ctx) {
            const conversation = conversationOf(ctx?.sessionKey);
            if (!conversation || typeof ctx?.sessionKey !== "string")
                return;
            cardSessions.delete(ctx.sessionKey.trim().toLowerCase());
            sendPlan(conversation, []);
            if (waits.has(waitKey(conversation)))
                clearWaiting(conversation);
        },
        sessionEnd(event, ctx) {
            if (!["reset", "new", "deleted"].includes(String(event?.reason)))
                return;
            const conversation = conversationOf(ctx?.sessionKey);
            if (conversation && typeof ctx?.sessionKey === "string")
                readCardSoon(ctx.sessionKey, conversation, []);
            if (conversation && waits.has(waitKey(conversation)))
                clearWaiting(conversation);
        },
        freshStart(conversation) {
            try {
                cardSessions.delete(deps.sessionKeyFor(conversation).trim().toLowerCase());
            }
            catch { }
            sendPlan(conversation, []);
            if (waits.has(waitKey(conversation)))
                clearWaiting(conversation);
        },
        connected(accountId) {
            for (const [key, waiting] of [...pendingPlans]) {
                if (waiting.accountId === accountId && trySend(accountId, waiting.frame))
                    pendingPlans.delete(key);
            }
            for (const [key, waiting] of [...pendingHelpers]) {
                if (waiting.accountId !== accountId)
                    continue;
                const all = [...waiting.rows.values()];
                let sent = true;
                for (let start = 0; start < all.length && sent; start += ROWS_MAX) {
                    sent = trySend(accountId, frameOf(waiting.conversation, "helpers", all.slice(start, start + ROWS_MAX)));
                }
                if (sent) {
                    pendingHelpers.delete(key);
                    scheduleSave();
                }
            }
            for (const wait of [...waits.values()]) {
                if (wait.conversation.accountId === accountId)
                    trySend(accountId, stateFrame(wait.conversation, wait.since));
            }
            for (const [key, conversation] of [...unsentClears]) {
                if (conversation.accountId === accountId && trySend(accountId, stateFrame(conversation)))
                    unsentClears.delete(key);
            }
            const sessions = [...cardSessions.values()].filter((kept) => kept.conversation.accountId === accountId);
            for (const { sessionKey, conversation } of sessions.slice(-RECONNECT_SESSIONS_MAX))
                void readCard(sessionKey, conversation);
            const held = [];
            for (const helper of [...helpers.values()]) {
                if (helper.state !== "in_progress" || helper.conversation.accountId !== accountId)
                    continue;
                if (helper.restored) {
                    const checked = { ...helper };
                    delete checked.restored;
                    keep(helpers, helper.child, checked);
                    held.push(checked);
                }
                else
                    held.push(helper);
            }
            void askAbout(held).catch(() => { });
        },
        refresh(accountId, frame) {
            const channelId = textId(frame.channel_id);
            const agentId = textId(frame.agent_id);
            const requestId = textId(frame.request_id);
            if (!channelId || !agentId || !requestId || !deps.refreshCard || cardsUnsupported)
                return true;
            const sessionKey = deps.sessionKeyFor({ accountId, channelId, agentId });
            void deps.refreshCard(sessionKey, agentId, requestId).catch((error) => {
                warn(`the progress card refresh was not started: ${error instanceof Error ? error.message : String(error)}`);
            });
            return true;
        },
        reconcile(accountId, frame) {
            const channelId = textId(frame.channel_id);
            const agentId = textId(frame.agent_id);
            if (!channelId || !agentId || !Array.isArray(frame.rows) || !deps.verifyRun)
                return true;
            const conversation = { accountId, channelId, agentId };
            const rows = frame.rows.slice(0, ROWS_MAX).flatMap((raw) => {
                if (!raw || typeof raw !== "object")
                    return [];
                const { key, session_key: sessionKey, run_id: runId } = raw;
                const child = textId(sessionKey);
                const run = runId === undefined ? undefined : textId(runId);
                return child && (runId === undefined || run) && key === `${child}#${run ?? ""}` ? [{ child, run }] : [];
            });
            void (async () => {
                for (const { child, run } of rows) {
                    const known = helpers.get(child);
                    if (known && known.runId === run) {
                        if (known.state === "in_progress")
                            await verify(child, run, undefined, true);
                        else
                            sendHelper(known);
                        continue;
                    }
                    const answer = await answerOf(child, run);
                    if (!answer)
                        continue;
                    const now = Date.now();
                    sendHelper({
                        conversation, child, ...(run ? { runId: run } : {}), label: "",
                        state: answer.state === "running" ? "in_progress" : answer.state === "done" ? "done" : "lost",
                        ...(answer.state === "gone" ? { outcome: "gone" } : answer.state === "lost" ? { outcome: answer.outcome } : {}),
                        startedAt: now, sentAt: now,
                    });
                }
            })().catch(() => { });
            return true;
        },
        dispose() {
            for (const timer of checks.values())
                clearTimeout(timer);
            checks.clear();
            if (sweeper !== undefined)
                clearInterval(sweeper);
            sweeper = undefined;
            flush();
        },
    };
}
const SHARED = "liveChecklist";
export function liveChecklist() {
    return sharedValue(SHARED);
}
export function setLiveChecklist(checklist) {
    publishSharedValue(SHARED, checklist);
}
const unknownMethod = (error) => /unknown method|method not found|not supported/iu.test(error instanceof Error ? error.message : String(error));
export function gatewayCards(gatewayOf) {
    return {
        async readCard(sessionKey, agentId) {
            const gateway = gatewayOf();
            if (!gateway?.request || (gateway.isAvailable && !(await gateway.isAvailable())))
                return undefined;
            try {
                const answer = await gateway.request("progressCard.get", { sessionKey, agentId });
                const card = answer && typeof answer === "object" ? answer.card : undefined;
                return card && typeof card === "object" ? card : null;
            }
            catch (error) {
                if (unknownMethod(error))
                    throw new CardsUnsupportedError("This Gateway has no progress cards");
                throw error;
            }
        },
        async refreshCard(sessionKey, agentId, idempotencyKey) {
            const gateway = gatewayOf();
            if (!gateway?.request)
                return;
            await gateway.request("progressCard.refresh", { sessionKey, agentId, idempotencyKey });
        },
        async askAgent(sessionKey, agentId, message, idempotencyKey) {
            const gateway = gatewayOf();
            if (!gateway?.request)
                return;
            await gateway.request("chat.send", { sessionKey, agentId, message, idempotencyKey, deliver: true });
        },
    };
}
const ENDED_STATUSES = {
    ok: { state: "done" }, error: { state: "lost", outcome: "error" }, timeout: { state: "lost", outcome: "timeout" },
};
const SESSION_STATUSES = {
    done: { state: "done" }, failed: { state: "lost", outcome: "error" }, killed: { state: "lost", outcome: "killed" },
    timeout: { state: "lost", outcome: "timeout" }, running: { state: "running" }, queued: { state: "running" },
};
export function gatewayRuns(gatewayOf, note, subagentOf) {
    const told = new Map();
    const tell = (run, why) => {
        const line = `could not tell what became of helper run ${run}: ${why}`;
        if (told.has(line))
            return;
        keep(told, line, true);
        try {
            note?.(line);
        }
        catch { }
    };
    const said = (error) => cleanLine(error instanceof Error ? error.message : String(error), 160);
    return {
        async verifyRun(sessionKey, runId) {
            const run = runId ?? sessionKey;
            const gateway = gatewayOf();
            const unasked = (why) => { tell(run, why); return undefined; };
            const viaRuntime = async (why) => {
                const subagent = subagentOf?.();
                if (!runId || typeof subagent?.waitForRun !== "function")
                    return unasked(why);
                tell(run, `${why}; asked through the plugin runtime instead`);
                try {
                    const answer = await subagent.waitForRun({ runId, timeoutMs: 0 });
                    const status = typeof answer?.status === "string" ? answer.status : undefined;
                    if (status === "pending")
                        return { state: "running" };
                    if (status && Object.hasOwn(ENDED_STATUSES, status) && typeof answer?.endedAt === "number")
                        return ENDED_STATUSES[status];
                    return undefined;
                }
                catch (error) {
                    return unasked(`${why}; the plugin runtime's wait was refused too (${said(error)})`);
                }
            };
            if (!gateway?.request)
                return viaRuntime("this host gives the plugin no Gateway to ask");
            if (gateway.isAvailable && !(await gateway.isAvailable()))
                return viaRuntime("the Gateway is not available to the plugin right now");
            let waited = "";
            if (runId) {
                try {
                    const answer = await gateway.request("agent.wait", { runId, timeoutMs: 0 });
                    const status = typeof answer?.status === "string" ? answer.status : undefined;
                    if (status === "pending")
                        return { state: "running" };
                    if (status && Object.hasOwn(ENDED_STATUSES, status) && typeof answer?.endedAt === "number")
                        return ENDED_STATUSES[status];
                }
                catch (error) {
                    waited = `agent.wait was refused (${said(error)}); `;
                }
            }
            let described;
            try {
                described = await gateway.request("sessions.describe", { key: sessionKey });
            }
            catch (error) {
                return viaRuntime(`${waited}sessions.describe was refused (${said(error)})`);
            }
            if (!described || typeof described !== "object" || !("session" in described)) {
                return unasked(`${waited}sessions.describe answered with no session field`);
            }
            if (described.session === null)
                return { state: "gone" };
            if (!described.session || typeof described.session !== "object") {
                return unasked(`${waited}sessions.describe gave a session that is not an object`);
            }
            const session = described.session;
            if (runId && Array.isArray(session.activeRunIds) && session.activeRunIds.length && !session.activeRunIds.includes(runId)) {
                return unasked("its session is running another run, so it says nothing of this one");
            }
            if (session.hasActiveRun === true)
                return { state: "running" };
            if (typeof session.status === "string" && Object.hasOwn(SESSION_STATUSES, session.status))
                return SESSION_STATUSES[session.status];
            return unasked(`${waited}sessions.describe says the session is "${cleanLine(session.status, 40) || "(no status)"}", which is not an end`);
        },
    };
}
export const checklistFilePath = () => join(dirname(sessionBindingsPath()), CHECKLIST_FILE);
export function checklistFile(path = checklistFilePath) {
    return {
        load() {
            try {
                return JSON.parse(readFileSync(path(), "utf8"));
            }
            catch {
                return undefined;
            }
        },
        save(saved) {
            const target = path();
            const temporary = `${target}.${process.pid}.tmp`;
            try {
                mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
                writeFileSync(temporary, JSON.stringify(saved), { mode: 0o600 });
                chmodSync(temporary, 0o600);
                renameSync(temporary, target);
            }
            catch (error) {
                try {
                    rmSync(temporary, { force: true });
                }
                catch { }
                throw error;
            }
        },
    };
}
