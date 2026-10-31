import { spawn } from "node:child_process";
import { channelSection } from "./runtime-config.js";
export const RESET_FRAME = "gateway.reset";
export const RESULT_FRAME = "gateway.reset.result";
export const REJECTED_FRAME = "gateway.reset.rejected";
export const RESET_EVERY_MS = 5 * 60_000;
export const FLUSH_WAIT_MS = 10_000;
export const STATUS_FRAME = "gateway.reset.status";
export const STATUS_LOOK_MS = 3_000;
export const STATUS_REPEAT_MS = 15_000;
export const STATUS_GIVE_UP_MS = 15 * 60_000;
export const ALLOW_COMMAND = "openclaw config set channels.octopus-prime.allowRemoteReset true";
export const ALLOW_NOTE = "Octopus Prime: to let people you choose in Octopus Prime restart this Gateway from the app, "
    + `run: ${ALLOW_COMMAND}`;
const REQUEST_ID_MAX = 128;
const LAST_RESET = Symbol.for("octopus-prime.gateway-reset.last");
const PENDING_RESET = Symbol.for("octopus-prime.gateway-reset.pending");
export function remoteResetAllowed(cfg) {
    return channelSection(cfg).allowRemoteReset === true;
}
export function restartsEnabled(cfg) {
    const commands = cfg.commands;
    return !(commands && typeof commands === "object" && commands.restart === false);
}
export function resetRequestId(frame) {
    const id = frame.request_id;
    return typeof id === "string" && id.length > 0 && id.length <= REQUEST_ID_MAX ? id : "";
}
export function takeReset(cfg, now = Date.now()) {
    if (!remoteResetAllowed(cfg))
        return "not_allowed";
    if (!restartsEnabled(cfg))
        return "restart_disabled";
    const clock = globalThis;
    const last = clock[LAST_RESET];
    if (typeof last === "number" && now >= last && now - last < RESET_EVERY_MS)
        return "rate_limited";
    clock[LAST_RESET] = now;
    return undefined;
}
export function forgetLastReset() {
    delete globalThis[LAST_RESET];
    delete globalThis[PENDING_RESET];
    endDrain();
}
export function markResetPending(requestId) {
    globalThis[PENDING_RESET] = requestId;
}
export function pendingResetId() {
    return globalThis[PENDING_RESET];
}
export function takeResetNow(cfg, requestId) {
    if (!remoteResetAllowed(cfg))
        return "not_allowed";
    if (!restartsEnabled(cfg))
        return "restart_disabled";
    return pendingResetId() === undefined || pendingResetId() !== requestId ? "not_pending" : undefined;
}
export const MIN_WAIT_S = 60;
export const MAX_WAIT_S = 300;
export const DRAIN_LOOK_MS = 1_000;
export const DRAIN_DEBOUNCE_MS = 2_000;
export const SESSIONS_MAX = 50;
export const ACTIVITY = {
    starting: "Starting",
    model: "Waiting for the AI model",
    tool: "Using a tool",
    replying: "Writing a reply",
    working: "Working",
};
export function resetMode(frame) {
    return frame.mode === "when_idle" || frame.mode === "now" ? frame.mode : undefined;
}
export function drainWaitMs(frame) {
    const seconds = frame.max_wait_s;
    if (typeof seconds !== "number" || !Number.isFinite(seconds))
        return MAX_WAIT_S * 1_000;
    return Math.min(MAX_WAIT_S, Math.max(MIN_WAIT_S, seconds)) * 1_000;
}
export function activityLabel(turn) {
    if (turn.replying)
        return ACTIVITY.replying;
    if (turn.phase === "tool")
        return ACTIVITY.tool;
    if (turn.phase === "model")
        return ACTIVITY.model;
    return turn.started ? ACTIVITY.working : ACTIVITY.starting;
}
export class GatewayRestartingError extends Error {
    constructor() {
        super("this Gateway is restarting for Octopus Prime; the message starts after the restart");
        this.name = "GatewayRestartingError";
    }
}
let drain;
export function beginDrain(requestId, mode, waitMs, now = Date.now()) {
    drain = { requestId, mode, startedAt: now, deadlineAt: mode === "now" ? now : now + waitMs, forced: mode === "now" };
    return drain;
}
export function currentDrain() {
    return drain;
}
export function drainAdmits(now = Date.now()) {
    return !drain || now >= drain.startedAt + STATUS_GIVE_UP_MS;
}
export function takeForcedRestart(requestId) {
    if (!drain || drain.requestId !== requestId || drain.forced)
        return false;
    drain.forced = true;
    return true;
}
export function endDrain() {
    drain = undefined;
}
export function requestGatewayRestart() {
    process.kill(process.pid, "SIGUSR2");
}
export function requestGatewayRestartNow() {
    const entry = process.argv[1];
    if (!entry)
        throw new Error("the program that runs OpenClaw is not known");
    const child = spawn(process.execPath, [entry, "gateway", "restart", "--force"], { detached: true, stdio: "ignore" });
    child.on("error", () => { });
    child.unref();
}
