// Keep the upstream search, extraction, policy and result formatting implementation.
import {
  createWebToolCore,
  DEFAULT_TOOL_NAMES,
  getMaxInlineContentChars,
  isToolEnabled,
  loadConfig,
  markToolError,
  resolveFetchModeConfig,
} from "pi-web-access/web-tool-core.ts";
import { getRetrievalOnlyPolicy } from "pi-web-access/retrieval-only.ts";
import { storeResult, deleteResult } from "pi-web-access/storage.ts";
export function createNativeCore() {
  const config = loadConfig();
  getRetrievalOnlyPolicy(config);
  const names = Object.keys(DEFAULT_TOOL_NAMES);
  const enabledTools = Object.fromEntries(
    names.map((n) => [n, isToolEnabled(config, n)]),
  );
  const ids = [];
  function remember(id) {
    ids.push(id);
    if (ids.length > 50) deleteResult(ids.shift());
  }
  const settings = {
    toolNames: { ...DEFAULT_TOOL_NAMES },
    enabledTools,
    maxInlineContentChars: getMaxInlineContentChars(config),
    fetchModes: resolveFetchModeConfig(config),
  };
  const core = createWebToolCore({
    settings,
    storeFetchedContent(id, data) {
      storeResult(id, data);
      remember(id);
    },
    publishResult(data) {
      remember(data.id);
    },
    extractOptions: {
      rejectDirectImages: "Direct image fetching is unavailable in Web Search.",
    },
  });
  const host = {
    enabledToolNames: names
      .filter((n) => enabledTools[n])
      .map((n) => DEFAULT_TOOL_NAMES[n]),
  };
  for (const name of names)
    host[name] = async (args, signal, options) => {
      if (!enabledTools[name]) throw Error("Tool disabled in Pi Web Access");
      // Other providers can ask if the CLI has a login. This host does not
      // expose Pi Roam credentials through the general-purpose CLI registry.
      const extensionContext = options
        ? {
            roam: options,
            modelRegistry: { getAll: () => [], find: () => undefined },
          }
        : undefined;
      const call = { awaitContent: true, extensionContext };
      return markToolError(await core[name](args, signal, call));
    };
  return host;
}
