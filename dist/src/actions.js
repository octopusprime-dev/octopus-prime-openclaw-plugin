import { jsonResult, readReactionParams, resolveReactionMessageId } from "openclaw/plugin-sdk/channel-actions";
import { sendReaction } from "./transport.js";
export const CONVERSATION_ID = /^(?:ch|dm)_[A-Za-z0-9_-]{1,125}$/;
export const octopusMessageActions = {
    describeMessageTool: () => ({ actions: ["react"], capabilities: ["presentation"] }),
    supportsAction: ({ action }) => action === "react",
    handleAction: async (ctx) => {
        if (ctx.action !== "react")
            throw new Error(`Octopus Prime does not support the ${ctx.action} message action`);
        const target = resolveReactionMessageId({ args: ctx.params, toolContext: ctx.toolContext });
        const eventId = target === undefined ? "" : String(target).trim();
        if (!eventId)
            throw new Error("An Octopus Prime reaction needs the message to react to");
        const reaction = readReactionParams(ctx.params, {
            removeErrorMessage: "Name the emoji to remove from an Octopus Prime message.",
        });
        const emoji = reaction.emoji.trim();
        if (!emoji)
            throw new Error("An Octopus Prime reaction needs an emoji");
        const agentId = ctx.agentId?.trim();
        await sendReaction({
            accountId: ctx.accountId ?? ctx.requesterAccountId,
            eventId,
            emoji,
            remove: reaction.remove,
            ...(agentId ? { agentId } : {}),
            assertHandoff: ctx.assertDirectAdapterHandoff,
        });
        return jsonResult(reaction.remove ? { ok: true, removed: emoji } : { ok: true, added: emoji });
    },
};
