export const HELP_TOOL = "octopus_help";
export const HELP_PATH = "/api/connector/help";
const PAGE = /^[a-z0-9-]{1,40}$/;
export const UNKNOWN_PAGE_DETAIL = "No such help page";
export const HELP_TOOL_DESCRIPTION = "Read the Octopus Prime help: how to set up and use the Octopus Prime apps and this plugin, "
    + "plans and limits, troubleshooting steps and exact error texts. It is private, so read it here and never send people to a "
    + "public website for it. Leave page out for the index, which lists every page, or name one: overview, glossary, setup, usage, "
    + "plans-and-limits, troubleshooting, errors, compatibility, faq, changelog or updates (what changed in the apps). "
    + "A link written /ai/<page> in the help means that page. You have no Octopus Portal here; never say you opened Portal.";
export const HELP_PARAMETERS = {
    type: "object",
    properties: {
        page: {
            type: "string",
            description: "The page to read, for example setup or troubleshooting. Leave it out for the index.",
        },
    },
    additionalProperties: false,
};
export const HELP_TOOL_UNKNOWN_PAGE = "There is no such help page. Call octopus_help without a page to see the list of pages.";
export const HELP_TOOL_UNAVAILABLE = "The Octopus Prime help is not available from this server right now. Try again later.";
export const HELP_TOOL_HOW = "To read a page, call octopus_help with page set to its name. A link written /ai/<page> in the help means that page.";
export function helpRefusalMessage(reason) {
    return reason === "unknown_page" ? HELP_TOOL_UNKNOWN_PAGE : HELP_TOOL_UNAVAILABLE;
}
export function helpPage(params) {
    const args = (params && typeof params === "object" ? params : {});
    if (args.page === undefined || args.page === null)
        return { page: undefined };
    if (typeof args.page !== "string")
        return { reason: "unknown_page" };
    const name = args.page.trim().toLowerCase()
        .replace(/^(?:https?:\/\/[^/]+)?\/?(?:ai|help)(?:\/|$)/, "")
        .replace(/[#?].*$/, "").replace(/\.md$/, "").replace(/\/+$/, "");
    if (!name || name === "index")
        return { page: undefined };
    return PAGE.test(name) ? { page: name } : { reason: "unknown_page" };
}
export function refusedHelpResult(reason) {
    return {
        content: [{ type: "text", text: helpRefusalMessage(reason) }],
        details: { ok: false, tool: HELP_TOOL, reason },
    };
}
export function helpToolResult(answer) {
    const { page, title, text } = answer;
    if (typeof page !== "string" || typeof title !== "string" || typeof text !== "string")
        return undefined;
    const parts = [text.trim()];
    const listed = Array.isArray(answer.pages) ? answer.pages : [];
    const rows = listed.filter((row) => Boolean(row) && typeof row === "object")
        .filter((row) => typeof row.page === "string" && typeof row.title === "string" && row.page !== page)
        .map((row) => `- ${row.page}: ${row.title}${typeof row.description === "string" && row.description ? `. ${row.description}` : ""}`);
    if (rows.length)
        parts.push(["Pages:", ...rows].join("\n"));
    if (page === "index")
        parts.push(HELP_TOOL_HOW);
    return { content: [{ type: "text", text: parts.join("\n\n") }], details: { ok: true, tool: HELP_TOOL, page, title } };
}
