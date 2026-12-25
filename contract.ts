import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { search } from "./plugin.ts";
export const names = [
  "web_search",
  "fetch_content",
  "get_search_content",
  "source_check",
] as const;
import {
  bool,
  int,
  method,
  obj,
  oneOf,
  str,
  opt,
} from "@earendil-works/pi-roam/v1";
import { providers, strategies } from "./preferences.ts";
function choices<K extends string>(options: Record<K, string>) {
  return oneOf(...(Object.keys(options) as [K, ...K[]]));
}
export const prefs = obj({
  strategy: choices(strategies),
  primary: choices(providers),
  fallback: choices(providers),
  count: int({ min: 1, max: 20 }),
  fetchPages: bool(),
  timeout: int({ min: 5, max: 180 }),
});
export const providerOptions = obj({
  openai: oneOf("account", "api"),
  account: str({ max: 100 }),
  model: str({ min: 1, max: 160 }),
  exa: oneOf("configured", "keyless", "api"),
});
const base = toolSwitches(names, "Web Search");
export const kind = search.thing("tools", {
  ...base,
  version: 3,
  state: { ...base.state, preferences: prefs, options: providerOptions },
  methods: {
    ...base.methods,
    configure: method(obj({ routing: prefs, options: providerOptions }), prefs),
    probe: method(
      obj({ provider: choices(providers), options: providerOptions }),
      obj({ success: bool(), ms: int(), reason: opt(str()) }),
    ),
  },
  ticks: {
    ...base.ticks,
    read: { ...base.ticks.read, gives: ["disabled", "preferences", "options"] },
    edit: {
      ...base.ticks.edit,
      gives: ["read", "switchTool", "configure", "probe"],
    },
  },
});
export const messages = search.messages({
  en: {
    title: "Web Search",
    searched: "Web search",
    readPage: "Read page",
    checked: "Source check",
    saved: "Saved result",
    note: "Agents with Work on This device can send queries and URLs to search providers. Plan limits or provider fees may apply.",
    hidden: "Web search is disabled here and below.",
    web_search: "Search the web",
    fetch_content: "Read web pages",
    get_search_content: "Read saved results",
    source_check: "Check claims against sources",
  },
});
