export const ANNOUNCEMENT_ACK_FRAME = "announcement.ack";
const NO_SENDER_NAME = "a person";
export function announcementInstruction(senderName) {
    const who = senderName?.trim() || NO_SENDER_NAME;
    return `This is an announcement from ${who} to everyone in the organization, posted in Announcements. `
        + "Take it into account from now on. Acknowledge it, don't reply: nothing you write in this turn is posted, "
        + "and agents can't post in Announcements.";
}
export function announcementAckFrame(ack) {
    return { type: ANNOUNCEMENT_ACK_FRAME, event_id: ack.event_id, channel_id: ack.channel_id, agent_id: ack.agent_id };
}
export const ANNOUNCEMENT_REPLY_DROPPED = "Octopus Prime did not send the message: it answers an announcement, which agents acknowledge and do not answer";
