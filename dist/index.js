import { defineChannelPluginEntry } from "openclaw/plugin-sdk/channel-core";
import { CALENDAR_TOOL, PROJECTS_TOOL, TASKS_TOOL } from "./src/agent-work.js";
import { createAgentWorkTool } from "./src/agent-work-tool.js";
import { HELP_TOOL } from "./src/app-help.js";
import { createHelpTool } from "./src/app-help-tool.js";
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
import { bindGatewayHost, stopAccountTransport } from "./src/gateway.js";
import { octopusSessionKey } from "./src/host-dispatch.js";
import { checklistFile, createLiveChecklist, gatewayCards, gatewayRuns, setLiveChecklist } from "./src/live-checklist.js";
import { LOG_BOOK_TOOL } from "./src/log-book.js";
import { createLogBookTool } from "./src/log-book-tool.js";
import { FOLDER_TOOL } from "./src/project-folder.js";
import { createFolderTool } from "./src/project-folder-tool.js";
import { flushSessionBindings, helperEnded, rememberHelper, restoreSessionBindings, setSessionBindingsLogger, } from "./src/session-bindings.js";
import { SESSION_TITLE_TOOL } from "./src/session-title.js";
import { createSessionTitleTool } from "./src/session-title-tool.js";
import { warnHiddenTools } from "./src/tool-access.js";
import { sendChecklistFrame } from "./src/transport.js";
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
        if (api.registrationMode !== "full")
            return;
        warnHiddenTools(api);
        bindGatewayHost(api);
        const cards = gatewayCards(() => api.runtime?.gateway);
        const runs = gatewayRuns(() => api.runtime?.gateway);
        const checklist = createLiveChecklist({
            send: sendChecklistFrame,
            readCard: cards.readCard,
            refreshCard: cards.refreshCard,
            verifyRun: runs.verifyRun,
            store: checklistFile(),
            sessionKeyFor: ({ agentId, channelId, accountId }) => octopusSessionKey(agentId, channelId, accountId),
            warn: (message) => api.logger.warn(`octopus-prime live checklist: ${message}`),
        });
        setLiveChecklist(checklist);
        if (typeof api.on === "function") {
            api.on("subagent_spawned", (event, ctx) => { rememberHelper(event, ctx); checklist.subagentSpawned(event, ctx); });
            api.on("subagent_progress", (event, ctx) => { checklist.subagentProgress(event, ctx); });
            api.on("subagent_ended", (event, ctx) => { helperEnded(event); checklist.subagentEnded(event, ctx); });
            api.on("after_tool_call", (event, ctx) => { checklist.afterToolCall(event, ctx); });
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
