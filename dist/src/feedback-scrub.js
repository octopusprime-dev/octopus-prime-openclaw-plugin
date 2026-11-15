export const REMOVED = "[removed]";
export const LONG_BLOCK = 300;
export const SCRUB_VERSION = 1;
export const SCRUB_KINDS = ["email", "phone", "url", "secret", "card", "quote"];
const FENCED = /```[\s\S]*?(?:```|$)/g;
const LONG_QUOTED = new RegExp(`"[^"]{${LONG_BLOCK + 1},}"|“[^”]{${LONG_BLOCK + 1},}”`, "g");
const QUOTE_LINES = /(?:^[ \t]*>.*(?:\n|$))+/gm;
const PEM_BLOCK = /-----BEGIN [A-Z0-9 ]{1,40}-----[\s\S]*?(?:-----END [A-Z0-9 ]{1,40}-----|$)/g;
const URL_SHAPE = /\b[a-z][a-z0-9+.-]*:\/\/[^\s'"`)<>]+/gi;
const WWW_SHAPE = /\bwww\.[^\s'"`)<>]+/gi;
const EMAIL = /[^\s@'"`<>()[\]]+@[^\s@'"`<>()[\]]+\.[a-z]{2,}/gi;
const CARD = /(?<![\d.-])(?:\d[ -]?){12,18}\d(?![\d-])/g;
const SECRETS = new RegExp([
    /\b(?:sk|rk|pk)_(?:live|test)_[0-9A-Za-z]{16,}/.source,
    /\bwhsec_[0-9A-Za-z]{20,}/.source,
    /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}/.source,
    /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/.source,
    /\bgh[pousr]_[A-Za-z0-9]{36,}/.source,
    /\bgithub_pat_[A-Za-z0-9_]{22,}/.source,
    /\bxox[abprs]-[A-Za-z0-9-]{10,}/.source,
    /\bAIza[0-9A-Za-z_-]{35}/.source,
    /\bopc_[A-Za-z0-9_-]{40,}/.source,
    /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/.source,
].join("|"), "g");
const KEY_RUN = /[A-Za-z0-9+/=_-]{32,}/g;
const PHONE = /\+?\(?\d[\d ().-]{5,}\d/g;
const DATE = /^\d{4}-\d{2}-\d{2}/;
const DOTTED = /^[\d.]+$/;
const TRAILING = /[.,;:!?]+$/;
function zero() {
    return { email: 0, phone: 0, url: 0, secret: 0, card: 0, quote: 0 };
}
function luhn(digits) {
    let total = 0;
    for (let place = 0; place < digits.length; place += 1) {
        let value = Number(digits[digits.length - 1 - place]);
        if (place % 2)
            value = value > 4 ? value * 2 - 9 : value * 2;
        total += value;
    }
    return total % 10 === 0;
}
function isCard(found) {
    const digits = found.replace(/[ -]/g, "");
    return digits.length >= 13 && digits.length <= 19 && "23456".includes(digits[0]) && new Set(digits).size > 1 && luhn(digits);
}
function isPhone(found) {
    const digits = found.replace(/\D/g, "").length;
    const shaped = found.startsWith("+") || digits >= 10 || /[ ().-]/.test(found);
    return digits >= 7 && digits <= 15 && shaped && !DATE.test(found) && !DOTTED.test(found);
}
function hostOnly(whole, counts) {
    const kept = whole.replace(TRAILING, "");
    const tail = whole.slice(kept.length);
    let host = "";
    let extra = true;
    try {
        const url = new URL(kept.includes("://") ? kept : `http://${kept}`);
        host = url.hostname;
        extra = (url.pathname !== "" && url.pathname !== "/") || url.search !== "" || url.hash !== ""
            || url.username !== "" || url.password !== "";
    }
    catch { }
    if (!extra && host)
        return whole;
    counts.url += 1;
    return (host || REMOVED) + tail;
}
export function scrub(input, counts = zero()) {
    const removed = (kind) => {
        counts[kind] += 1;
        return REMOVED;
    };
    const longOnly = (kind) => (found) => {
        if (found.length <= LONG_BLOCK)
            return found;
        counts[kind] += 1;
        return found.endsWith("\n") ? `${REMOVED}\n` : REMOVED;
    };
    let text = input;
    text = text.replace(FENCED, longOnly("quote"));
    text = text.replace(LONG_QUOTED, () => removed("quote"));
    text = text.replace(QUOTE_LINES, longOnly("quote"));
    text = text.replace(PEM_BLOCK, () => removed("secret"));
    text = text.replace(URL_SHAPE, (found) => hostOnly(found, counts));
    text = text.replace(WWW_SHAPE, (found) => hostOnly(found, counts));
    text = text.replace(EMAIL, () => removed("email"));
    text = text.replace(CARD, (found) => (isCard(found) ? removed("card") : found));
    text = text.replace(SECRETS, () => removed("secret"));
    text = text.replace(KEY_RUN, (found) => (/\d/.test(found) ? removed("secret") : found));
    text = text.replace(PHONE, (found) => (isPhone(found) ? removed("phone") : found));
    return { text, removed: counts };
}
export function scrubAll(text, reason) {
    const counts = zero();
    const cleaned = scrub(text, counts).text;
    if (reason === undefined)
        return { text: cleaned, removed: counts };
    return { text: cleaned, reason: scrub(reason, counts).text, removed: counts };
}
export const SITE_MAX_CHARS = 54;
const SITE_LABEL = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const SITE_START = /^[\p{L}\p{N}]/u;
export function siteOf(input, counts) {
    if (typeof input !== "string")
        return null;
    const rest = input.trim().replace(SCHEME, "");
    if (!SITE_START.test(rest))
        return null;
    let url;
    try {
        url = new URL(`http://${rest}`);
    }
    catch {
        return null;
    }
    const host = url.hostname.endsWith(".") ? url.hostname.slice(0, -1) : url.hostname;
    const labels = host.split(".");
    if (host.length > SITE_MAX_CHARS || labels.length < 2 || !labels.every((label) => SITE_LABEL.test(label))
        || /^\d+$/.test(labels[labels.length - 1]))
        return null;
    if ((url.pathname !== "" && url.pathname !== "/") || url.search !== "" || url.hash !== ""
        || url.username !== "" || url.password !== "" || url.port !== "")
        counts.url += 1;
    return host;
}
export function scrubSiteReport(site, doing) {
    const counts = zero();
    const domain = siteOf(site, counts);
    if (domain === null || typeof doing !== "string")
        return { site: domain, removed: counts };
    const line = scrub(doing, counts).text.split(/\s+/).filter(Boolean).join(" ");
    return line ? { site: domain, doing: line, removed: counts } : { site: domain, removed: counts };
}
