import {
  initialOptions,
  searchOptions,
  type AccountSource,
  type ProviderOptions,
} from "./accounts.ts";
import { plan, defaults, type Preferences } from "./preferences.ts";
import { compact, evidence, providerOf } from "./sources.ts";
import type { Result } from "./upstream.mjs";
import { createNativeCore } from "./upstream.mjs";
const methods = {
  web_search: "webSearch",
  fetch_content: "fetchContent",
  get_search_content: "getSearchContent",
  source_check: "sourceCheck",
} as const;
export type Tool = keyof typeof methods;
export function sessionEngine(
  allowed: () => boolean,
  create = createNativeCore,
) {
  let core: ReturnType<typeof create> | undefined;
  // The upstream store is module-scoped. Only return ids issued to this session.
  const ids = new Set<string>();
  return async (
    tool: Tool,
    args: {
      quote?: string;
      url?: string;
      responseId?: string;
      query?: string;
      claim?: string;
      provider?: string;
      numResults?: number;
      includeContent?: boolean;
      fetchContent?: boolean;
    } & object,
    signal?: AbortSignal,
    prefs: Preferences = defaults,
    options: ProviderOptions = initialOptions,
    accounts: AccountSource = () => [],
  ) => {
    if (!allowed()) throw new Error("Web Search requires Work on This device.");
    if (tool === "fetch_content") {
      const url = new URL(args.url ?? "");
      if (
        !["http:", "https:"].includes(url.protocol) ||
        url.username ||
        url.password
      )
        throw new Error("Expected an HTTP(S) page without credentials.");
    }
    if (tool === "get_search_content" && !ids.has(args.responseId ?? ""))
      throw new Error(
        "Unknown or expired result in this session. Run the search or fetch again.",
      );
    core ??= create();
    if (!core.enabledToolNames.includes(tool))
      throw new Error(`${tool} disabled in Pi Web Access configuration.`);
    const start = Date.now();
    const timeout = AbortSignal.timeout(prefs.timeout * 1000);
    const abort = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const { quote, ...request } = args;
    const search = tool === "web_search" || tool === "source_check";
    const routes = search ? plan(prefs, args.provider) : [undefined];
    const attempted: string[] = [];
    let result: Result | undefined;
    for (const [i, provider] of routes.entries()) {
      abort.throwIfAborted();
      const params = search
        ? {
            ...args,
            provider,
            numResults: args.numResults ?? prefs.count,
            ...(tool === "web_search"
              ? { includeContent: args.includeContent ?? prefs.fetchPages }
              : { fetchContent: args.fetchContent ?? prefs.fetchPages }),
          }
        : request;
      const last = i === routes.length - 1;
      const name = Array.isArray(provider) ? provider.join(" + ") : provider;
      try {
        result = await core[methods[tool]](
          params,
          abort,
          search ? searchOptions(options, accounts) : undefined,
        );
        attempted.push(
          providerOf(result) || name || (search ? "Configured" : ""),
        );
        if (
          last ||
          (!result.isError &&
            result.details.totalResults !== 0 &&
            result.details.artifact?.sources.length !== 0)
        )
          break;
      } catch (err) {
        if (last || abort.aborted) throw err;
        attempted.push(name ?? "Configured");
      }
    }
    abort.throwIfAborted();
    if (!result) throw Error("No result");
    const sources = evidence(result, quote);
    const route = attempted
      .join(" → ")
      .replace(
        /\bopenai\b/g,
        options.openai === "account"
          ? `OpenAI · ChatGPT (${options.model})`
          : "OpenAI · API key",
      );
    const ms = Date.now() - start;
    const card = compact(
      sources,
      route,
      ms,
      !result.isError,
      args.query ?? args.claim ?? args.url ?? args.responseId ?? "",
    );
    const { responseId, searchId, fetchId } = result.details;
    const id = responseId ?? searchId;
    if (tool !== "get_search_content" && !result.isError) {
      for (const key of [id, fetchId])
        if (key) {
          ids.add(key);
          if (ids.size > 50) ids.delete(ids.values().next().value!);
        }
    }
    const text = result.content
      .map((c) => (c.type === "text" ? c.text : ""))
      .join("\n");
    return {
      ok: !result.isError,
      card,
      route,
      ms,
      sources,
      text: text.length > 32000 ? text.slice(0, 32000) + "\n[Truncated]" : text,
      ...(id ? { responseId: id } : {}),
      ...(fetchId ? { fetchId } : {}),
    };
  };
}
