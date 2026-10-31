export function createWorkingStatusGate(options) {
    const original = options.lifecycle;
    let adopted = false;
    let started = false;
    let terminal = false;
    let reported = false;
    async function report() {
        if (!adopted || !started || terminal || reported)
            return;
        reported = true;
        try {
            await options.onWorking?.();
        }
        catch {
            try {
                options.onStatusError?.();
            }
            catch { }
        }
    }
    const lifecycle = {
        ...original,
        abortSignal: original.abortSignal,
        onDeferred() {
            if (!adopted)
                started = false;
            original.onDeferred();
        },
        onAdoptionFinalizing: () => original.onAdoptionFinalizing(),
        ...(original.onDeferredHeartbeat ? { onDeferredHeartbeat: () => original.onDeferredHeartbeat() } : {}),
        ...(original.deferredHeartbeatIntervalMs !== undefined ? { deferredHeartbeatIntervalMs: original.deferredHeartbeatIntervalMs } : {}),
        async onAdopted() {
            await original.onAdopted();
            adopted = true;
            await report();
        },
        async onAbandoned() {
            terminal = true;
            await original.onAbandoned();
        },
        async onCancelled() {
            terminal = true;
            await original.onCancelled?.();
        },
        async onFailed(error) {
            terminal = true;
            await original.onFailed?.(error);
        },
    };
    return {
        lifecycle,
        async onReplyStart() {
            started = true;
            await report();
        },
    };
}
