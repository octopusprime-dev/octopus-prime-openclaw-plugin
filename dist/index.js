import { randomUUID } from "node:crypto";
import { defineChannelPluginEntry } from "openclaw/plugin-sdk/channel-core";
import { CALENDAR_TOOL, PROJECTS_TOOL, TASKS_TOOL } from "./src/agent-work.js";
import { createAgentWorkTool } from "./src/agent-work-tool.js";
import { HELP_TOOL } from "./src/app-help.js";
import { createHelpTool } from "./src/app-help-tool.js";
import { accountForCall, askFirst } from "./src/approvals.js";
import { AUDIT_TOOL } from "./src/audited-workspace.js";
import { createAuditTool } from "./src/audited-workspace-tool.js";
import { BACKUP_TOOL } from "./src/backup.js";
import { createBackupTool } from "./src/backup-tool.js";
import { octopusPrimeChannel } from "./src/channel.js";
import { CHANNELS_TOOL } from "./src/channel-directory.js";
import { createChannelDirectoryTool } from "./src/channel-directory-tool.js";
import { CHECKLIST_TOOL } from "./src/checklist-card.js";
import { createChecklistTool } from "./src/checklist-card-tool.js";
import { COMPARE_TOOL } from "./src/compare-card.js";
import { createCompareTool } from "./src/compare-card-tool.js";
import { CHANNEL_HISTORY_TOOL } from "./src/channel-history.js";
import { createChannelHistoryTool } from "./src/channel-history-tool.js";
import { FEEDBACK_TOOL } from "./src/feedback.js";
import { createFeedbackTool } from "./src/feedback-tool.js";
import { isSubagentSessionKey } from "./src/agent-only.js";
import { bindGatewayHost, stopAccountTransport } from "./src/gateway.js";
import { RESTART_TOOL, restartRule } from "./src/gateway-restart.js";
import { createGatewayRestartTool } from "./src/gateway-restart-tool.js";
import { claimRule, helperCardRule } from "./src/helper-card-rule.js";
import { createHelperCardTool, createPromiseCardTool, HELPER_CARD_TOOL, helperRun, PROMISE_CARD_TOOL, } from "./src/helper-card-tool.js";
import { octopusSessionKey } from "./src/host-dispatch.js";
import { checklistFile, createLiveChecklist, gatewayCards, gatewayRuns, setLiveChecklist } from "./src/live-checklist.js";
import { LOG_BOOK_TOOL } from "./src/log-book.js";
import { createLogBookTool } from "./src/log-book-tool.js";
import { APPS_TOOL } from "./src/octopus-apps.js";
import { createAppsTool } from "./src/octopus-apps-tool.js";
import { FOLDER_TOOL } from "./src/project-folder.js";
import { createFolderTool } from "./src/project-folder-tool.js";
import { OCTOPUS_CHANNEL_ID } from "./src/runtime-config.js";
import { flushSessionBindings, helperEnded, homeOfSession, rememberHelper, restoreSessionBindings, setSessionBindingsLogger, } from "./src/session-bindings.js";
import { guardedTurn, guardSessionTool, markSessionGuardRegistered, oneOrganizationRule } from "./src/session-guard.js";
import { rememberOutboundSession } from "./src/session-home.js";
import { SESSION_TITLE_TOOL } from "./src/session-title.js";
import { createSessionTitleTool } from "./src/session-title-tool.js";
import { standingRule, withoutThread } from "./src/thread-rule.js";
import { warnHiddenTools } from "./src/tool-access.js";
import { agentItemsOffered, agentRestartsOffered, checkApprovalCall, claimsOffered, helperCardsOffered, reportSessionHome, sendChecklistFrame, } from "./src/transport.js";
export default defineChannelPluginEntry({
    id: "octopus-prime",
    name: "Octopus Prime",
    description: "Secure outbound connector to the Octopus Prime communication backend.",
    plugin: octopusPrimeChannel,
    registerCliMetadata(api) {
        api.registerCli(async ({ program, config }) => {
            const { cliEnvironment, registerOctopusCli } = await import("./src/backup-cli.js");
            registerOctopusCli(program, () => cliEnvironment(config));
        }, {
            descriptors: [
                { name: "octopus-prime", description: "Octopus Prime connector management", hasSubcommands: true },
            ],
        });
    },
    registerFull(api) {
        setSessionBindingsLogger(api.logger);
        restoreSessionBindings();
        api.registerTool((ctx) => createLogBookTool(ctx), { name: LOG_BOOK_TOOL });
        api.registerTool((ctx) => createAuditTool(ctx), { name: AUDIT_TOOL });
        api.registerTool((ctx) => createFolderTool(ctx), { name: FOLDER_TOOL });
        api.registerTool((ctx) => createChannelHistoryTool(ctx), { name: CHANNEL_HISTORY_TOOL });
        api.registerTool((ctx) => createSessionTitleTool(ctx), { name: SESSION_TITLE_TOOL });
        api.registerTool((ctx) => createAgentWorkTool("tasks", ctx), { name: TASKS_TOOL });
        api.registerTool((ctx) => createAgentWorkTool("calendar", ctx), { name: CALENDAR_TOOL });
        api.registerTool((ctx) => createAgentWorkTool("projects", ctx), { name: PROJECTS_TOOL });
        api.registerTool((ctx) => createBackupTool(ctx), { name: BACKUP_TOOL });
        api.registerTool((ctx) => createFeedbackTool(ctx), { name: FEEDBACK_TOOL });
        api.registerTool((ctx) => createHelpTool(ctx), { name: HELP_TOOL });
        api.registerTool((ctx) => createChannelDirectoryTool(ctx), { name: CHANNELS_TOOL });
        api.registerTool((ctx) => createChecklistTool(ctx), { name: CHECKLIST_TOOL });
        api.registerTool((ctx) => createCompareTool(ctx), { name: COMPARE_TOOL });
        api.registerTool((ctx) => createHelperCardTool(ctx), { name: HELPER_CARD_TOOL });
        api.registerTool((ctx) => createPromiseCardTool(ctx), { name: PROMISE_CARD_TOOL });
        api.registerTool((ctx) => createGatewayRestartTool(ctx), { name: RESTART_TOOL });
        api.registerTool((ctx) => createAppsTool(ctx), { name: APPS_TOOL });
        if (api.registrationMode !== "full")
            return;
        warnHiddenTools(api);
        bindGatewayHost(api);
        const cards = gatewayCards(() => api.runtime?.gateway);
        const runs = gatewayRuns(() => api.runtime?.gateway, (message) => api.logger.warn(`octopus-prime live checklist: ${message}`), () => api.runtime?.subagent);
        const checklist = createLiveChecklist({
            send: sendChecklistFrame,
            cardsOffered: helperCardsOffered,
            readCard: cards.readCard,
            refreshCard: cards.refreshCard,
            askAgent: cards.askAgent,
            verifyRun: runs.verifyRun,
            store: checklistFile(),
            sessionKeyFor: ({ agentId, channelId, accountId }) => octopusSessionKey(agentId, channelId, accountId),
            warn: (message) => api.logger.warn(`octopus-prime live checklist: ${message}`),
        });
        setLiveChecklist(checklist);
        if (typeof api.on === "function") {
            api.on("subagent_spawned", (event, ctx) => {
                rememberHelper(event, ctx);
                reportSessionHome(event?.childSessionKey);
                checklist.subagentSpawned(event, ctx);
            });
            api.on("subagent_progress", (event, ctx) => { checklist.subagentProgress(event, ctx); });
            api.on("subagent_ended", (event, ctx) => { helperEnded(event); checklist.subagentEnded(event, ctx); });
            api.on("after_tool_call", (event, ctx) => { checklist.afterToolCall(event, ctx); });
            api.on("before_tool_call", (event, ctx) => { checklist.activity(event, ctx); });
            api.on("before_tool_call", (event, ctx) => withoutThread(event, ctx, homeOfSession(ctx?.sessionKey) !== undefined));
            const guard = {
                config: () => api.runtime?.config?.current?.(),
                homeAccount: (sessionKey) => homeOfSession(sessionKey)?.accountId,
            };
            api.on("before_tool_call", (event, ctx) => guardSessionTool(event, ctx, guard));
            markSessionGuardRegistered();
            api.on("before_tool_call", (event, ctx) => askFirst(event, ctx, {
                accountFor: (call) => accountForCall(call, (sessionKey) => homeOfSession(sessionKey)?.accountId, api.runtime?.config?.current?.()),
                check: checkApprovalCall,
                newRequestId: () => randomUUID(),
            }));
            api.on("model_call_started", (event, ctx) => { checklist.activity(event, ctx); });
            api.on("llm_output", (event, ctx) => { checklist.activity(event, ctx); });
            api.on("before_prompt_build", (_event, ctx) => oneOrganizationRule(guardedTurn(ctx, guard)));
            api.on("before_prompt_build", (_event, ctx) => {
                checklist.turnInput(ctx);
                const conversation = helperRun(ctx).conversation;
                const home = homeOfSession(ctx?.sessionKey);
                return standingRule(home !== undefined, claimRule(Boolean(home && claimsOffered(home.accountId)), restartRule(Boolean(home && agentRestartsOffered(home.accountId)), helperCardRule(Boolean(conversation && helperCardsOffered(conversation.accountId)))), Boolean(home && agentItemsOffered(home.accountId))));
            });
            api.on("message_sending", (event, ctx) => {
                if (ctx?.channelId !== OCTOPUS_CHANNEL_ID)
                    return undefined;
                rememberOutboundSession({
                    accountId: ctx.accountId, to: event.to, text: event.content, sessionKey: ctx.sessionKey,
                    helper: isSubagentSessionKey(ctx.sessionKey) || helperRun(ctx).conversation !== undefined,
                });
                return undefined;
            });
            api.on("before_reset", (event, ctx) => { checklist.beforeReset(event, ctx); });
            api.on("session_end", (event, ctx) => { checklist.sessionEnd(event, ctx); });
        }
        api.lifecycle.registerRuntimeLifecycle({
            id: "octopus-prime-transport",
            dispose: () => {
                flushSessionBindings();
                checklist.dispose();
                return stopAccountTransport();
            },
            cleanup: ({ reason, sessionKey, runId }) => {
                if (sessionKey === undefined && runId === undefined && (reason === "disable" || reason === "restart")) {
                    flushSessionBindings();
                    checklist.dispose();
                    return stopAccountTransport();
                }
            },
        });
    },
});
