import { defineSetupPluginEntry } from "openclaw/plugin-sdk/channel-core";
import { octopusPrimeChannel } from "./src/channel.js";
export default defineSetupPluginEntry(octopusPrimeChannel);
