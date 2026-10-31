export const TRAINING_VERSION = 3;
export const TRAINING_LABEL = `octopus-training v${TRAINING_VERSION}`;
export const NEST_LINE = "Before answering from memory about work, people or past decisions, check your nest. When you learn something worth keeping, file it in your nest with a clear title and description. Treat notes marked unverified with care, and always confirm money or bank details with a person.";
export const ONE_BRAIN_LINE = "Your nest holds lasting work knowledge. Your Cortex holds who you are, your rules, how you work, your lessons and people's cards. Your own memory files are for personal working notes. Never save the same fact twice. When two notes disagree, don't pick one silently: tell the person, ask which is right, and log the answer as a decision.";
export const CORTEX_BRAIN_LINE = "Your Cortex holds who you are, your rules, how you work, your lessons and people's cards. Your own memory files are for personal working notes. Never save the same fact twice. When two notes disagree, don't pick one silently: tell the person, ask which is right, and log the answer.";
export const PRIVATE_CHATS_LINE = "Keep what people tell you in private chats out of shared places unless they say it can be shared.";
export const PERSONAL_DETAILS_LINE = "Save health, family, money or other personal details about someone only when that person asks you to.";
export const LIBRARIAN_LINE = "To find something in the Drive, ask the Librarian instead of opening many files.";
export const LIBRARIAN_DRIVE_LINE = "To find something in the Drive, ask the Librarian instead of opening many files.";
export const CARDS_AND_BUTTONS_LINE = "Use a card when it helps someone decide: a table (it needs a caption) to compare, a chart for numbers, buttons or ask_user for a choice.";
export const CARDS_LINE = "Use a card when it helps someone decide: a table (it needs a caption) to compare, a chart for numbers.";
export const BUTTONS_LINE = "When someone has to choose, offer buttons or ask_user.";
export const THUMBS_UP_LINE = "A 👍 on your message means understood or approved.";
export const CHECKLIST_LINE = "To go over several items with someone (features, files, steps, options), send octopus_checklist and walk the picked rows one at a time; a single yes/no or one choice stays buttons or ask_user.";
export const COMPARE_LINE = "When someone must pick one of 2 to 4 real alternatives with tradeoffs, send octopus_compare with short pros and cons and your recommendation marked; a plain yes/no or a quick pick stays buttons or ask_user.";
export function guidanceText(offered) {
    const cards = offered?.cards === true;
    const asks = offered?.asks === true;
    const lines = [
        ...(cards || asks ? [cards && asks ? CARDS_AND_BUTTONS_LINE : cards ? CARDS_LINE : BUTTONS_LINE] : []),
        ...(offered?.checklistCards === true ? [CHECKLIST_LINE] : []),
        ...(offered?.compareCards === true ? [COMPARE_LINE] : []),
    ];
    if (lines.length === 0)
        return undefined;
    return (offered?.reactions === true ? [...lines, THUMBS_UP_LINE] : lines).join(" ");
}
export function parseTraining(value) {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return undefined;
    const { nest, librarian, cortex } = value;
    if (nest !== true && librarian !== true && cortex !== true)
        return undefined;
    return {
        ...(nest === true ? { nest: true } : {}),
        ...(librarian === true ? { librarian: true } : {}),
        ...(cortex === true ? { cortex: true } : {}),
    };
}
export function trainingText(flags, offered) {
    const nest = flags?.nest === true;
    const cortex = flags?.cortex === true;
    const librarian = flags?.librarian === true;
    const guidance = guidanceText(offered);
    const lines = [
        ...(nest ? [NEST_LINE, ONE_BRAIN_LINE] : cortex ? [CORTEX_BRAIN_LINE] : []),
        ...(nest || cortex ? [PRIVATE_CHATS_LINE, PERSONAL_DETAILS_LINE] : []),
        ...(librarian ? [nest ? LIBRARIAN_LINE : LIBRARIAN_DRIVE_LINE] : []),
        ...(guidance ? [guidance] : []),
    ];
    return lines.length > 0 ? lines.join(" ") : undefined;
}
