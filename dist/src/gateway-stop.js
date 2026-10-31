import { spawn } from "node:child_process";
import { remoteResetAllowed, resetRequestId, restartsEnabled } from "./gateway-reset.js";
export const STOP_FRAME = "gateway.stop";
export const RESULT_FRAME = "gateway.stop.result";
export const STOPPED_FRAME = "gateway.stopped";
export const RESUMED_FRAME = "gateway.resumed";
export const CLOSE_CODE = 4410;
export const STOP_FLUSH_WAIT_MS = 2_000;
export const WAKE_FRAMES = [
    "message.inbound", "message.edited", "question.answer", "backup.run", "approval.decide",
];
const WAKE_SET = new Set(WAKE_FRAMES);
export function isWakeFrame(type) {
    return typeof type === "string" && WAKE_SET.has(type);
}
export function isStopStateFrame(type) {
    return type === STOP_FRAME || type === STOPPED_FRAME || type === RESUMED_FRAME;
}
export function stopRequestId(frame) {
    return resetRequestId(frame);
}
export function stopsProgram(frame, cfg) {
    return frame.stop_process === true && remoteResetAllowed(cfg) && restartsEnabled(cfg) ? "stopping" : "left_running";
}
export function leftRunningReason(frame, cfg) {
    if (frame.stop_process !== true)
        return "the backend did not ask for it";
    if (!remoteResetAllowed(cfg))
        return "restarting from Octopus Prime is not allowed here";
    return "OpenClaw's own restarts are off (commands.restart)";
}
export class GatewayStoppedError extends Error {
    constructor() {
        super("Octopus Prime force stopped this Gateway; no agent starts until it is restarted from the app");
        this.name = "GatewayStoppedError";
    }
}
export function requestGatewayStop() {
    const entry = process.argv[1];
    if (!entry)
        throw new Error("the program that runs OpenClaw is not known");
    const child = spawn(process.execPath, [entry, "gateway", "stop", "--force"], { detached: true, stdio: "ignore" });
    child.on("error", () => { });
    child.unref();
}
