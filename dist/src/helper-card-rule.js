import { CLAIM_LINE, ITEM_LINES, OUTSIDE_CHANGE_LINE } from "./octopus-training.js";
export const HELPER_CARD_INSTRUCTION = "People watch your work as a card. Keep your progress card's steps current, give the card a one-line description, and when only a person can unblock you, say exactly what you need and what happens after with octopus_helper_card, then wait.";
export function helperCardRule(isHelperRun) {
    return isHelperRun ? { appendSystemContext: HELPER_CARD_INSTRUCTION } : undefined;
}
export const CLAIM_INSTRUCTION = `${CLAIM_LINE} ${OUTSIDE_CHANGE_LINE}`;
export const ITEM_INSTRUCTION = ITEM_LINES.join(" ");
export function claimRule(claimsOffered, helper, itemsOffered = false) {
    const parts = [
        ...(claimsOffered ? [CLAIM_INSTRUCTION] : []), ...(itemsOffered ? [ITEM_INSTRUCTION] : []),
        ...(helper ? [helper.appendSystemContext] : []),
    ];
    return parts.length ? { appendSystemContext: parts.join("\n\n") } : undefined;
}
