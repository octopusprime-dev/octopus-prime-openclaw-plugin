export const CHARS_PER_TOKEN = 4;
export const TURN_BUDGETS = {
    tools: 4_500,
    standingLines: 200,
    training: 710,
    organizationDecisions: 2_200,
    projectDecisions: 1_100,
    projectBrief: 600,
};
export function estimateTokens(text) {
    return Math.ceil(text.length / CHARS_PER_TOKEN);
}
export function toolTokens(tool) {
    return estimateTokens(JSON.stringify({ name: tool.name, description: tool.description, input_schema: tool.parameters }));
}
