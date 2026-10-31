import { hiddenToolPolicies, PLUGIN_ID } from "../doctor-contract-api.js";
export function warnHiddenTools(api) {
    let hidden;
    try {
        hidden = hiddenToolPolicies(api.runtime.config.current());
    }
    catch {
        return;
    }
    for (const { path, profile, alsoAllowPath, repairable } of hidden) {
        api.logger.warn(`${PLUGIN_ID}: the ${profile} tool profile (${path}) hides the Octopus Prime tools from agents that use the`
            + " Gateway's tool bridge, such as claude-cli (an OpenClaw issue: that bridge leaves out the plugin tools"
            + ` a profile lists). Add "${PLUGIN_ID}" to ${alsoAllowPath}`
            + (repairable ? ", or run `openclaw doctor --fix`," : "")
            + " and restart the Gateway.");
    }
}
