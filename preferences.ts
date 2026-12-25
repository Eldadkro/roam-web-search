export const providers = {
  exa: "Exa",
  duckduckgo: "DuckDuckGo",
  brave: "Brave",
  tavily: "Tavily",
  openai: "OpenAI",
  ollama: "Ollama",
  searxng: "SearXNG",
  perplexity: "Perplexity",
  firecrawl: "Firecrawl",
  kagi: "Kagi",
  jina: "Jina",
};
export const strategies = {
  configured: "Use Pi Web Access config",
  fast: "Fast · primary only",
  auto: "Auto · fallback on failure",
  deep: "Deep · both providers",
  manual: "Manual · require provider",
};
export type Preferences = {
  strategy: keyof typeof strategies;
  primary: keyof typeof providers;
  fallback: keyof typeof providers;
  count: number;
  fetchPages: boolean;
  timeout: number;
};
export const defaults: Preferences = {
  strategy: "configured",
  primary: "exa",
  fallback: "duckduckgo",
  count: 5,
  fetchPages: false,
  timeout: 120,
};
export function plan(p: Preferences, explicit?: string) {
  if (explicit && explicit !== "auto") return [explicit];
  if (p.strategy === "manual")
    throw Error("Choose an explicit provider for this search.");
  if (p.strategy === "configured") return [undefined];
  if (p.strategy === "fast" || p.primary === p.fallback) return [p.primary];
  return p.strategy === "deep"
    ? [[p.primary, p.fallback]]
    : [p.primary, p.fallback];
}
