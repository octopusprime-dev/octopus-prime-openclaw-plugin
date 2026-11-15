import { randomUUID } from "node:crypto";
import { createChatChannelPlugin } from "openclaw/plugin-sdk/channel-core";
import { accountEnabled, accountSection, defaultConnectorAccountId, listConnectorAccountIds, normalizeAccountId, } from "./accounts.js";
import { renderMessagePresentationFallbackText } from "openclaw/plugin-sdk/interactive-runtime";
import { CONVERSATION_ID, octopusMessageActions } from "./actions.js";
import { octopusApprovalCapability } from "./approvals.js";
import { admitOutboundDelivery, askOffered, countGivenUpDelivery, notifyApproval, presentationOffered, reconcileOutboundReply, requestApproval, sendAgentPost, sendOutboundReply, uploadReplyFiles, watchQuestion, } from "./transport.js";
import { CHANNEL_DATA_KEY, channelDataPresentation, isObject, presentationReply, } from "./presentation.js";
import { askFallbackText, askUserQuestionId, channelDataAsk, questionAsk, splitControls } from "./questions.js";
import { channelSecrets } from "../secret-contract-api.js";
import { octopusDirectory, resolveChannelName } from "./directory-adapter.js";
import { octopusGateway } from "./gateway.js";
import { attachmentCount, withAttachmentsNote, withoutAttachments } from "./reply-attachments.js";
import { replyMediaUrls } from "./reply-media.js";
import { agentOnlySend } from "./agent-only.js";
import { outboundFromHelper, outboundSessionRef } from "./session-home.js";
import { replyAttachments, turnAttachmentsFor } from "./turn-attachments.js";
import { getTransportLifecycleStatus } from "./transport.js";
import { optionalString, pinnedRuntimeConfigIssue } from "./runtime-config.js";
import { octopusSetupContract } from "./setup.js";
const SECTION = "octopus-prime";
const PRESENTATION_CAPABILITIES = Object.freeze({
    supported: true,
    context: true,
    divider: true,
    tables: true,
    charts: true,
    buttons: false,
    selects: false,
});
function withoutPresentation(payload) {
    const { presentation: _presentation, presentationTextMode: _mode, ...rest } = payload;
    return rest;
}
function carrying(payload, fields) {
    const channelData = isObject(payload.channelData) ? payload.channelData : {};
    const own = isObject(channelData[CHANNEL_DATA_KEY]) ? channelData[CHANNEL_DATA_KEY] : {};
    return { ...payload, channelData: { ...channelData, [CHANNEL_DATA_KEY]: { ...own, ...fields } } };
}
function renderReply(params) {
    const { payload, presentation, sourcePresentation, accountId } = params;
    const rich = presentationOffered(accountId);
    const asks = askOffered(accountId);
    const fallback = () => renderMessagePresentationFallbackText({ text: payload.text, presentation: sourcePresentation ?? presentation });
    if (asks && askUserQuestionId(payload)) {
        const ask = questionAsk(payload, presentation);
        const words = typeof payload.text === "string" && payload.text.trim() ? payload.text : fallback();
        return ask ? carrying({ ...withoutPresentation(payload), text: wordsFor(words, ask) }, { ask }) : null;
    }
    const { ask, rest } = asks ? splitControls(presentation) : { ask: undefined, rest: presentation };
    if (!ask)
        return rich ? presentationReply({ payload, presentation: rest, sourcePresentation }) : null;
    const card = rich && rest.blocks.length ? presentationReply({ payload, presentation: rest, sourcePresentation }) : null;
    if (card)
        return carrying({ ...card, text: wordsFor(card.text, ask) }, { ask });
    return carrying({ ...withoutPresentation(payload), text: wordsFor(fallback(), ask) }, { ask });
}
function wordsFor(words, ask) {
    return typeof words === "string" && words.trim() ? words : askFallbackText(ask);
}
function replyReceipt(messageIds, replyToId) {
    return {
        primaryPlatformMessageId: messageIds[0],
        platformMessageIds: messageIds,
        parts: messageIds.map((platformMessageId, index) => ({
            platformMessageId,
            kind: "text",
            index,
            ...(replyToId ? { replyToId } : {}),
        })),
        ...(replyToId ? { replyToId } : {}),
        sentAt: Date.now(),
    };
}
function mediaAccessOf(params) {
    return {
        ...(params.mediaAccess ? { mediaAccess: params.mediaAccess } : {}),
        ...(params.mediaLocalRoots ? { mediaLocalRoots: params.mediaLocalRoots } : {}),
        ...(params.mediaReadFile ? { mediaReadFile: params.mediaReadFile } : {}),
    };
}
async function sendReply(params, text, files, presentation, ask) {
    const channelId = params.to.trim();
    if (!channelId)
        throw new Error("An Octopus Prime conversation is required");
    if (params.deliveryPartCount !== undefined && params.deliveryPartCount !== 1) {
        throw new Error("Octopus Prime outbound currently supports one durable text part only");
    }
    const outboundId = params.deliveryQueueId?.trim() || randomUUID();
    const eventId = params.replyToId?.trim();
    const made = eventId
        ? turnAttachmentsFor({ accountId: normalizeAccountId(params.accountId), channelId, eventId, outboundId })
        : [];
    const sentFiles = files ? files.mediaUrls.length + files.unsent : 0;
    let body = text;
    let kept;
    if (sentFiles > 0 || made.length > 0) {
        const uploaded = files && sentFiles > 0
            ? await uploadReplyFiles({
                accountId: params.accountId,
                outboundId,
                channelId,
                ...(eventId ? { eventId } : {}),
                mediaUrls: files.mediaUrls,
                access: files.access,
                signal: params.signal,
                assertHandoff: params.assertDirectAdapterHandoff,
            })
            : { fileIds: [], failed: 0 };
        const named = replyAttachments(uploaded.fileIds, made);
        body = withAttachmentsNote(text, uploaded.failed + (files?.unsent ?? 0) + named.left);
        kept = {
            attachments: named.attachments,
            textWithoutFiles: withAttachmentsNote(text, sentFiles + made.length),
        };
    }
    const sessionRefOf = eventId ? undefined : outboundSessionRef({ accountId: params.accountId, to: channelId, text });
    const agentOnly = agentOnlySend({
        accountId: params.accountId, channelId, helper: outboundFromHelper({ accountId: params.accountId, to: channelId, text }),
    });
    const messageIds = eventId
        ? await sendOutboundReply({
            accountId: params.accountId,
            outboundId,
            eventId,
            channelId,
            ...(agentOnly ? { agentOnly: true } : {}),
            text: body,
            ...kept,
            ...(presentation ? { presentation } : {}),
            ...(ask ? { ask } : {}),
            signal: params.signal,
            assertHandoff: params.assertDirectAdapterHandoff,
        })
        : await sendAgentPost({
            accountId: params.accountId,
            postId: outboundId,
            channelId,
            ...(sessionRefOf ? { sessionRef: sessionRefOf } : {}),
            ...(agentOnly ? { agentOnly: true } : {}),
            text: body,
            ...kept,
            ...(presentation ? { presentation } : {}),
            ...(ask ? { ask } : {}),
            signal: params.signal,
            assertHandoff: params.assertDirectAdapterHandoff,
        });
    if (ask?.kind === "question" && typeof ask.question_id === "string" && messageIds[0]) {
        watchQuestion({ accountId: params.accountId, questionId: ask.question_id, messageId: messageIds[0] });
    }
    await params.onPlatformSendDispatch?.();
    return { messageId: messageIds[0], receipt: replyReceipt(messageIds, eventId) };
}
export function targetsMatchForReplySuppression(params) {
    if (params.targetThreadId?.trim())
        return false;
    const origin = params.originTarget.trim();
    return origin !== "" && origin === params.targetKey.trim();
}
export function resolveAccount(cfg, accountId) {
    const section = accountSection(cfg, accountId);
    const backendUrl = optionalString(section.backendUrl);
    const connectorToken = optionalString(section.connectorToken);
    return {
        accountId: normalizeAccountId(accountId),
        enabled: accountEnabled(cfg, accountId),
        ...(backendUrl ? { backendUrl } : {}),
        ...(connectorToken ? { connectorToken } : {}),
        ...(optionalString(section.connectorId) ? { connectorId: optionalString(section.connectorId) } : {}),
        ...(optionalString(section.orgId) ? { orgId: optionalString(section.orgId) } : {}),
    };
}
export const octopusPrimeChannel = createChatChannelPlugin({
    base: {
        id: SECTION,
        meta: {
            id: SECTION,
            label: "Octopus Prime",
            selectionLabel: "Octopus Prime",
            docsPath: "/channels/octopus-prime",
            blurb: "Durable outbound connector to Octopus Prime",
        },
        config: {
            listAccountIds: listConnectorAccountIds,
            defaultAccountId: defaultConnectorAccountId,
            resolveAccount,
            inspectAccount(cfg, accountId) {
                const account = resolveAccount(cfg, accountId);
                const issue = account.enabled ? pinnedRuntimeConfigIssue(account) : undefined;
                const lifecycle = getTransportLifecycleStatus(cfg, account.accountId);
                return {
                    enabled: account.enabled,
                    configured: !account.enabled || !issue,
                    tokenStatus: account.connectorToken ? "available" : "missing",
                    statusState: issue ? "unconfigured" : lifecycle.state,
                    restartPending: lifecycle.restartPending,
                    ...(issue ? { error: `${issue}. Run Octopus Prime setup, then restart this channel account.` } : {}),
                    ...(!issue && lifecycle.error ? { error: lifecycle.error } : {}),
                };
            },
            isConfigured(account) {
                return !account.enabled || !pinnedRuntimeConfigIssue(account);
            },
            unconfiguredReason(account) {
                const issue = pinnedRuntimeConfigIssue(account);
                return issue ? `${issue}. Run Octopus Prime setup, then restart this channel account.` : "";
            },
        },
        setupContract: octopusSetupContract,
        secrets: channelSecrets,
        gateway: octopusGateway,
        reload: {
            configPrefixes: [`channels.${SECTION}`, `channels.${SECTION}.accounts.*`],
            accountScopedRestart: true,
        },
        messaging: {
            targetResolver: {
                looksLikeId: (raw) => CONVERSATION_ID.test(raw.trim()),
                hint: "<conversation id, ch_... or dm_..., or the name of a channel you are in, such as \"Agent To Agent\" or \"Project / Channel\">",
                resolveTarget: ({ cfg, accountId, input, preferredKind }) => resolveChannelName({ cfg, accountId, input, preferredKind }),
            },
        },
        directory: octopusDirectory,
        actions: octopusMessageActions,
        approvalCapability: octopusApprovalCapability({
            request: requestApproval,
            notify: notifyApproval,
            newRequestId: () => `apr-${randomUUID()}`,
        }),
        agentPrompt: {
            messageToolCapabilities: ({ accountId }) => (askOffered(accountId) ? ["inlineButtons"] : []),
        },
        message: {
            send: {
                text: async (params) => sendReply(params, params.text),
                media: async (params) => sendReply(params, params.text, {
                    mediaUrls: replyMediaUrls({ mediaUrl: params.mediaUrl }),
                    unsent: 0,
                    access: mediaAccessOf(params),
                }),
                payload: async (params) => {
                    const mediaUrls = replyMediaUrls(params.payload);
                    const text = typeof params.payload.text === "string" ? params.payload.text : params.text;
                    const ask = channelDataAsk(params.payload.channelData, CHANNEL_DATA_KEY) ?? questionAsk(params.payload);
                    return sendReply(params, text, {
                        mediaUrls,
                        unsent: Math.max(0, attachmentCount(params.payload) - mediaUrls.length),
                        access: mediaAccessOf(params),
                    }, channelDataPresentation(params.payload.channelData), ask);
                },
            },
            durableFinal: {
                capabilities: {
                    text: true,
                    media: true,
                    payload: true,
                    replyTo: true,
                    reconcileUnknownSend: true,
                },
                automaticUnknownSendReconciliation: true,
                admitDeferredDelivery: admitOutboundDelivery,
                reconcileUnknownSendKinds: { text: true, media: true, payload: true },
                reconcileUnknownSend: async (ctx) => {
                    let result;
                    try {
                        result = await reconcileOutboundReply(ctx.queueId, ctx.accountId);
                    }
                    catch (error) {
                        return {
                            status: "unresolved",
                            error: error instanceof Error ? error.message : String(error),
                            retryable: true,
                        };
                    }
                    if (result.status === "not_sent")
                        return { status: "not_sent" };
                    return {
                        status: "sent",
                        messageId: result.messageIds[0],
                        receipt: replyReceipt(result.messageIds, ctx.effectiveReplyToId),
                    };
                },
                afterUnknownSendTerminal: (ctx) => { countGivenUpDelivery(ctx.accountId, ctx.queueId); },
            },
        },
    },
    threading: { resolveReplyToMode: () => "all" },
    outbound: {
        base: {
            deliveryMode: "direct",
            normalizePayload: ({ payload }) => withoutAttachments(payload),
            sendPayloadGroupsMedia: true,
            targetsMatchForReplySuppression,
            presentationCapabilities: PRESENTATION_CAPABILITIES,
            resolvePresentationCapabilities: ({ accountId }) => {
                const offered = presentationOffered(accountId);
                const asks = askOffered(accountId);
                return { ...PRESENTATION_CAPABILITIES, tables: offered, charts: offered, buttons: asks, selects: asks };
            },
            renderPresentation: ({ payload, presentation, sourcePresentation, ctx }) => renderReply({ payload, presentation, sourcePresentation, accountId: ctx.accountId }),
        },
        attachedResults: {
            channel: SECTION,
            sendText: async () => {
                throw new Error("Octopus Prime outbound requires the durable message adapter");
            },
        },
    },
});
