const ROOT = Symbol.for("octopus-prime.shared-state.v1");
function root() {
    const holder = globalThis;
    return (holder[ROOT] ??= {});
}
export function sharedMap(name) {
    const state = root();
    return (state[name] ??= new Map());
}
export function sharedValue(name) {
    return root()[name];
}
export function publishSharedValue(name, value) {
    root()[name] = value;
}
