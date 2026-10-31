import os from "node:os";
import { readFile, readdir, statfs } from "node:fs/promises";
import { resolveStateDir } from "openclaw/plugin-sdk/state-paths";
import { channelSection } from "./runtime-config.js";
const VM_STAT = ["/usr/bin/vm_stat"];
const PS = ["/bin/ps", "-A", "-o", "pid=,ppid=,rss="];
const COMMAND_TIMEOUT_MS = 5_000;
const COMMAND_OUTPUT_MAX = 2 * 1024 * 1024;
export function hostCommandRunner(system) {
    const run = system?.runCommandWithTimeout;
    if (typeof run !== "function")
        return undefined;
    return async (argv) => {
        try {
            const result = await run.call(system, argv, { timeoutMs: COMMAND_TIMEOUT_MS, maxOutputBytes: COMMAND_OUTPUT_MAX });
            return result.code === 0 && (result.termination ?? "exit") === "exit" && typeof result.stdout === "string"
                ? result.stdout
                : undefined;
        }
        catch {
            return undefined;
        }
    };
}
export const HEAVY_MEMORY_ABOVE = 85;
export const HEAVY_CPU_ABOVE = 90;
export const HEAVY_FOR_MS = 60_000;
export const SAMPLE_EVERY_MS = 20_000;
export const BUSY_SAMPLE_EVERY_MS = 10_000;
export const BUSY_ABOVE = 80;
export const WARN_EVERY_MS = 15 * 60_000;
export const CRITICAL_MEMORY_FROM = 95;
const WARNED_MAX = 50;
const AGENT_ID_MAX = 128;
export const STALE_MS = 2 * 60_000;
const MAX_PROCESSES = 256;
export function nodeProbe(run) {
    const available = process.availableMemory;
    return {
        ...(run ? { run } : {}),
        platform: process.platform,
        loadavg: () => os.loadavg(),
        cpuCount: () => os.availableParallelism?.() ?? os.cpus().length,
        totalmem: () => os.totalmem(),
        freemem: () => os.freemem(),
        ...(typeof available === "function" ? { availableMemory: () => available.call(process) } : {}),
        readText: (path) => readFile(path, "utf8"),
        listDir: (path) => readdir(path),
        statfs: async (path) => {
            const stats = await statfs(path);
            return { bavail: Number(stats.bavail), blocks: Number(stats.blocks) };
        },
        stateDir: () => resolveStateDir(),
        pid: process.pid,
        rss: () => process.memoryUsage.rss(),
    };
}
const whole = (value, max = 100) => Math.min(max, Math.max(0, Math.round(value)));
function kilobytes(text) {
    const values = new Map();
    for (const line of text.split("\n")) {
        const match = /^(\w+):\s+(\d+)\s*kB/.exec(line);
        if (match)
            values.set(match[1], Number(match[2]) * 1024);
    }
    return values;
}
async function optional(read) {
    try {
        return await read();
    }
    catch {
        return undefined;
    }
}
async function linuxGatewayProcesses(probe) {
    const seen = new Set();
    const queue = [probe.pid];
    let bytes = 0;
    while (queue.length && seen.size < MAX_PROCESSES) {
        const pid = queue.shift();
        if (seen.has(pid))
            continue;
        seen.add(pid);
        const status = await optional(() => probe.readText(`/proc/${pid}/status`));
        bytes += (status && kilobytes(status).get("VmRSS")) || 0;
        const tasks = await optional(() => probe.listDir(`/proc/${pid}/task`)) ?? [];
        for (const tid of tasks) {
            const children = await optional(() => probe.readText(`/proc/${pid}/task/${tid}/children`)) ?? "";
            for (const child of children.split(/\s+/)) {
                if (/^\d+$/.test(child))
                    queue.push(Number(child));
            }
        }
    }
    return bytes > 0 ? { count: seen.size, bytes } : undefined;
}
export function vmStatUsedBytes(text) {
    const pageSize = Number(/page size of (\d+) bytes/.exec(text)?.[1]);
    const pages = new Map();
    for (const line of text.split("\n")) {
        const match = /^"?([A-Za-z][A-Za-z -]*?)"?:\s+(\d+)\.?\s*$/.exec(line.trim());
        if (match)
            pages.set(match[1], Number(match[2]));
    }
    const anonymous = pages.get("Anonymous pages");
    const wired = pages.get("Pages wired down");
    const compressed = pages.get("Pages occupied by compressor");
    if (!(pageSize > 0) || anonymous === undefined || wired === undefined || compressed === undefined)
        return undefined;
    const app = Math.max(0, anonymous - (pages.get("Pages purgeable") ?? 0));
    return (app + wired + compressed) * pageSize;
}
export function psGatewayProcesses(text, pid) {
    const rss = new Map();
    const children = new Map();
    for (const line of text.split("\n")) {
        const match = /^\s*(\d+)\s+(\d+)\s+(\d+)\s*$/.exec(line);
        if (!match)
            continue;
        const [child, parent, kib] = [Number(match[1]), Number(match[2]), Number(match[3])];
        rss.set(child, kib * 1024);
        children.set(parent, [...(children.get(parent) ?? []), child]);
    }
    if (!rss.has(pid))
        return undefined;
    const seen = new Set();
    const queue = [pid];
    let bytes = 0;
    while (queue.length && seen.size < MAX_PROCESSES) {
        const next = queue.shift();
        if (seen.has(next))
            continue;
        seen.add(next);
        bytes += rss.get(next) ?? 0;
        queue.push(...(children.get(next) ?? []));
    }
    return { count: seen.size, bytes };
}
async function macGatewayProcesses(probe) {
    const text = probe.run ? await optional(() => probe.run(PS)) : undefined;
    const gateway = text ? psGatewayProcesses(text, probe.pid) : undefined;
    return gateway && gateway.bytes > 0 ? gateway : undefined;
}
export async function readMachineStats(probe = nodeProbe()) {
    if (probe.platform !== "darwin" && probe.platform !== "linux")
        return undefined;
    const cores = Math.max(1, probe.cpuCount() || 1);
    const total = probe.totalmem();
    if (!(total > 0))
        return undefined;
    const stats = {
        cpu_percent: whole(((probe.loadavg()[0] ?? 0) / cores) * 100),
        memory_percent: 0,
    };
    let available;
    if (probe.platform === "linux") {
        const meminfo = await optional(async () => kilobytes(await probe.readText("/proc/meminfo")));
        available = meminfo?.get("MemAvailable");
        const swapTotal = meminfo?.get("SwapTotal");
        const swapFree = meminfo?.get("SwapFree");
        if (swapTotal && swapTotal > 0 && swapFree !== undefined) {
            stats.swap_used_percent = whole(((swapTotal - swapFree) / swapTotal) * 100);
        }
    }
    else {
        const vmStat = probe.run ? await optional(() => probe.run(VM_STAT)) : undefined;
        const used = vmStat ? vmStatUsedBytes(vmStat) : undefined;
        available = used !== undefined && used <= total ? total - used : optionalNumber(() => probe.availableMemory?.());
    }
    const free = optionalNumber(() => probe.freemem()) ?? 0;
    if (available === undefined || !(available > 0) || available > total || available < free)
        available = free;
    stats.memory_percent = whole(((total - available) / total) * 100);
    stats.memory_total_bytes = whole(total, Number.MAX_SAFE_INTEGER);
    const disk = await optional(() => probe.statfs(probe.stateDir()));
    if (disk && disk.blocks > 0)
        stats.disk_free_percent = whole((disk.bavail / disk.blocks) * 100);
    const gateway = probe.platform === "linux" ? await linuxGatewayProcesses(probe) : await macGatewayProcesses(probe);
    if (gateway) {
        stats.gateway_memory_bytes = whole(gateway.bytes, Number.MAX_SAFE_INTEGER);
        stats.gateway_processes = gateway.count;
    }
    else {
        const rss = optionalNumber(() => probe.rss());
        if (rss !== undefined && rss > 0)
            stats.gateway_memory_bytes = whole(rss, Number.MAX_SAFE_INTEGER);
    }
    return stats;
}
function optionalNumber(read) {
    try {
        const value = read();
        return typeof value === "number" && Number.isFinite(value) ? value : undefined;
    }
    catch {
        return undefined;
    }
}
export const isHot = (stats) => stats.memory_percent > HEAVY_MEMORY_ABOVE || stats.cpu_percent > HEAVY_CPU_ABOVE;
export const isBusy = (stats) => stats.memory_percent > BUSY_ABOVE || stats.cpu_percent > BUSY_ABOVE;
export function createMachineSampler(probe = nodeProbe(), now = () => performance.now()) {
    let latest;
    let hotSince;
    let running;
    const warned = new Map();
    let run;
    const fresh = () => (latest && now() - latest.at < STALE_MS ? latest : undefined);
    const heavyNow = () => {
        const current = fresh();
        return current && hotSince !== undefined && current.at - hotSince >= HEAVY_FOR_MS ? current : undefined;
    };
    const currentRun = () => {
        if (!heavyNow() || hotSince === undefined)
            run = undefined;
        else if (run?.since !== hotSince)
            run = { since: hotSince, agents: new Set() };
        return run;
    };
    return {
        refresh() {
            if (running)
                return running;
            const every = latest && isBusy(latest.stats) ? BUSY_SAMPLE_EVERY_MS : SAMPLE_EVERY_MS;
            if (latest && now() - latest.at < every)
                return Promise.resolve(latest.stats);
            running = readMachineStats(probe).catch(() => undefined).then((stats) => {
                if (stats) {
                    const at = now();
                    latest = { at, stats };
                    if (!isHot(stats))
                        hotSince = undefined;
                    else
                        hotSince ??= at;
                }
                return fresh()?.stats;
            }).finally(() => { running = undefined; });
            return running;
        },
        latest() {
            return fresh()?.stats;
        },
        heavy() {
            return heavyNow()?.stats;
        },
        report() {
            const current = fresh();
            if (!current)
                return undefined;
            const agents = currentRun()?.agents;
            return { ...current.stats, heavy: heavyNow() !== undefined, ...(agents?.size ? { warned_agents: [...agents] } : {}) };
        },
        warnFor(agentId) {
            const current = heavyNow();
            const thisRun = currentRun();
            if (!current || !thisRun || typeof agentId !== "string" || !agentId || agentId.length > AGENT_ID_MAX)
                return undefined;
            const at = now();
            for (const [id, last] of warned)
                if (at - last.at >= WARN_EVERY_MS)
                    warned.delete(id);
            const critical = current.stats.memory_percent >= CRITICAL_MEMORY_FROM;
            const last = warned.get(agentId);
            if (last && (last.critical || !critical))
                return undefined;
            warned.set(agentId, { at, critical });
            if (thisRun.agents.size < WARNED_MAX)
                thisRun.agents.add(agentId);
            return { stats: current.stats, critical };
        },
    };
}
let shared;
export function machineSampler(run) {
    shared ??= createMachineSampler(nodeProbe(run));
    return shared;
}
export function loadProtectionOf(frame) {
    const value = frame && typeof frame === "object" ? frame.load_protection : undefined;
    return typeof value === "boolean" ? value : undefined;
}
export function machineStatsShared(cfg) {
    return channelSection(cfg).shareMachineStats !== false;
}
const gigabytes = (bytes) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;
export function machineLoadLine(stats, critical = false) {
    const used = stats.gateway_memory_bytes;
    const total = stats.memory_total_bytes;
    const share = typeof used === "number" && used > 0
        ? `; agents' work here uses ${gigabytes(used)}${typeof total === "number" && total > 0 ? ` of ${gigabytes(total)}` : ""}`
        : "";
    const state = critical
        ? "urgent, the computer running you is almost out of memory"
        : "the computer running you is near full capacity";
    return `Octopus Prime: ${state} (memory ${stats.memory_percent}%, CPU ${stats.cpu_percent}%${share}). `
        + "Take corrective action now: 1) close browsers/tabs and processes you opened and pause heavy or parallel work; "
        + "2) message the other agents on this Gateway (whatever model they use) and ask them to do the same; "
        + "3) check what else is using memory/CPU on this computer (other apps, other agent tools) and, if something "
        + "outside your own work is the cause, tell the owner in your chat what it is — never close or kill programs "
        + "you did not start. Explain this if a user asks what happened.";
}
