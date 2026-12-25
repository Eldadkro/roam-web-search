export type ProviderOptions = {
  openai: "account" | "api";
  account: string;
  model: string;
  exa: "configured" | "keyless" | "api";
};
export const initialOptions: ProviderOptions = {
  openai: "account",
  account: "",
  model: "gpt-6-luna",
  exa: "configured",
};
export type Account = {
  id: string;
  type: "openai" | "openai-codex";
  method: string;
  status: string;
  models: readonly string[];
  grant: (
    signal: AbortSignal,
  ) => Promise<{ apiKey?: string; baseUrl?: string }>;
};
export type AccountSource = (
  signal: AbortSignal,
) => Account[] | Promise<Account[]>;
// Resolve on each request, never when saving preferences. Only the session's
// held, built-in OAuth providers can supply credentials; never send to proxies.
export function searchOptions(p: ProviderOptions, accounts: AccountSource) {
  if (p.openai === "api") return { exa: p.exa };
  return {
    exa: p.exa,
    authorize: async (signal: AbortSignal = AbortSignal.timeout(30000)) => {
      signal.throwIfAborted();
      const choices = (await accounts(signal)).filter(
        (a) => a.method === "oauth" && (!p.account || a.id === p.account),
      );
      const usable = choices.filter(
        (a) => a.status === "signedIn" && a.models.includes(p.model),
      );
      if (!choices.length)
        throw Error(
          "OpenAI: no matching ChatGPT sign-in in this session. Check provider access or choose API key in Web Search.",
        );
      if (!usable.length)
        throw Error(
          "OpenAI: sign in again or choose a model offered by this account.",
        );
      if (usable.length > 1)
        throw Error(
          "OpenAI: select a specific account in Web Search settings.",
        );
      const selected = usable[0];
      const codex = selected.type === "openai-codex";
      const url = codex
        ? "https://chatgpt.com/backend-api"
        : "https://api.openai.com/v1";
      let auth;
      try {
        auth = await selected.grant(signal);
      } catch {
        signal.throwIfAborted();
        throw Error(
          "OpenAI: Pi Roam could not authorize this account. Check sign-in and provider configuration.",
        );
      }
      signal.throwIfAborted();
      if (
        !auth.apiKey ||
        (auth.baseUrl && auth.baseUrl.replace(/\/+$/, "") !== url) ||
        !(await accounts(signal)).some(
          (a) =>
            a.id === selected.id &&
            a.method === "oauth" &&
            a.status === "signedIn" &&
            a.type === selected.type &&
            a.models.includes(p.model),
        )
      )
        throw Error("OpenAI: account unavailable or nonstandard endpoint.");
      return {
        provider: selected.type,
        apiKey: auth.apiKey,
        model: p.model,
        headers: {},
        useCodexEndpoint: codex,
        responsesUrl: url + (codex ? "/codex" : "") + "/responses",
      };
    },
  };
}
