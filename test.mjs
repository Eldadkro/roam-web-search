import test from "node:test";
import assert from "node:assert/strict";
import { sessionEngine } from "./engine.ts";
import { createNativeCore } from "./upstream.mjs";
const fake = () => {
  let n = 0;
  const reply = async () => ({
    details: { responseId: String(++n) },
    content: [{ type: "text", text: "ok" }],
  });
  return {
    enabledToolNames: [
      "web_search",
      "fetch_content",
      "get_search_content",
      "source_check",
    ],
    webSearch: reply,
    fetchContent: reply,
    getSearchContent: reply,
    sourceCheck: reply,
  };
};
test("all four upstream entry points load", () => {
  const core = createNativeCore();
  for (const name of [
    "webSearch",
    "fetchContent",
    "getSearchContent",
    "sourceCheck",
  ])
    assert.equal(typeof core[name], "function");
});
test("access and URL boundaries", async () => {
  let work = false;
  const run = sessionEngine(() => work, fake);
  await assert.rejects(run("web_search", {}), /requires Work/);
  work = true;
  for (const url of ["file:///tmp/x", "https://user:pass@example.org"])
    await assert.rejects(run("fetch_content", { url }), /HTTP/);
  await assert.rejects(run("source_check", {}, AbortSignal.abort()), /abort/i);
});
test("four tool routes, isolation and eviction", async () => {
  const a = sessionEngine(() => true, fake),
    b = sessionEngine(() => true, fake);
  const { responseId } = await a("web_search", { query: "test" });
  await assert.rejects(b("get_search_content", { responseId }), /Unknown/);
  assert.equal((await a("get_search_content", { responseId })).text, "ok");
  await a("fetch_content", { url: "https://example.org" });
  for (let i = 0; i < 49; i++) await a("source_check", { claim: "test" });
  await assert.rejects(a("get_search_content", { responseId }), /Unknown/);
});
import { defaults, plan } from "./preferences.ts";
import { citations, compact, evidence, safeURL } from "./sources.ts";
test("provider routing and explicit choices", () => {
  const route = (strategy, explicit) =>
    plan({ ...defaults, strategy }, explicit);
  assert.deepEqual(route("configured"), [undefined]);
  assert.deepEqual(route("fast"), ["exa"]);
  assert.deepEqual(route("deep"), [["exa", "duckduckgo"]]);
  assert.deepEqual(route("manual", "brave"), ["brave"]);
  assert.throws(() => route("manual"));
  assert.deepEqual(route("auto", "tavily"), ["tavily"]);
});
test("auto retries empty searches, errors and exceptions; explicit false overrides fetch default", async () => {
  for (const mode of ["empty", "error", "throw"]) {
    const calls = [];
    const run = sessionEngine(
      () => true,
      () => ({
        ...fake(),
        webSearch: async (args) => {
          calls.push(args);
          if (calls.length === 1 && mode === "throw") throw Error("offline");
          return {
            details: { totalResults: calls.length === 1 ? 0 : 1 },
            content: [],
            isError: mode === "error" && calls.length === 1,
          };
        },
      }),
    );
    const r = await run(
      "web_search",
      { query: "example", includeContent: false },
      undefined,
      { ...defaults, strategy: "auto", fetchPages: true, count: 9 },
    );
    assert.equal(r.route, "exa → duckduckgo");
    assert.equal(r.ok, true);
    assert.equal(calls[1].numResults, 9);
    assert.equal(calls[1].includeContent, false);
  }
});
test("source checks never label generated text as a page passage", () => {
  const url = "https://example.org";
  const artifact = {
    sources: [
      { url, title: "Example", fetched: true, snippet: "Search snippet" },
    ],
    passages: [
      { source_url: url, origin: "provider_summary", text: "Summary" },
    ],
  };
  const r = { details: { artifact } };
  assert.equal(evidence(r)[0].status, "snippet");
  artifact.passages.push({
    source_url: url,
    extraction_span: { start: 0, end: 80 },
    text: "The example domain is reserved for documentation.",
  });
  const [s] = evidence(r);
  assert.equal(s.status, "page");
  assert.equal(citations(s.citation)[0].passage, s.preview);
});
test("preview links use only safe HTTP(S), matching text, and no bare search quotes", () => {
  for (const url of [
    "javascript:alert(1)",
    "file:///local",
    "https://a:b@example.org",
  ])
    assert.equal(safeURL(url), undefined);
  const quote = "A specific passage found in the source.";
  const r = {
    details: {},
    structuredContent: {
      urls: [
        {
          url: "https://example.org/a(b)",
          content: "Before. " + quote + " After.",
        },
      ],
    },
  };
  const [s] = evidence(r, quote);
  assert.equal(s.preview, quote);
  assert.equal(
    citations("`" + s.citation + "` " + s.citation)[0].passage,
    quote,
  );
  assert.ok(
    !evidence(r, "another passage not in the original")[0].citation.includes(
      ":~:text=",
    ),
  );
});
test("transcript subject stays under 1024 characters even after escaping", () => {
  const sources = Array.from({ length: 20 }, (_, i) => ({
    title: '"'.repeat(180),
    preview: "\\".repeat(650),
    url: `https://example.org/${i}`,
    status: "snippet",
  }));
  const card = compact(sources, "exa", 10, true, "test");
  assert.ok(card.rows.length);
  assert.ok(JSON.stringify(card).length <= 1024);
});
import { initialOptions, searchOptions } from "./accounts.ts";
const account = (extra = {}) => ({
  id: "one",
  type: "openai",
  method: "oauth",
  status: "signedIn",
  models: ["gpt-6-luna"],
  grant: async () => ({ apiKey: "fake-session-token" }),
  ...extra,
});
test("only signed-in OAuth providers with the requested model are eligible", async () => {
  const signal = new AbortController().signal;
  for (const rows of [
    [],
    [account({ method: "api_key" })],
    [account({ models: [] })],
    [account({ status: "signInAgain" })],
    [account(), account({ id: "two" })],
  ]) {
    await assert.rejects(
      searchOptions(initialOptions, () => rows).authorize(signal),
      /OpenAI/,
    );
  }
  const resolved = await searchOptions(
    { ...initialOptions, account: "two" },
    () => [account(), account({ id: "two", type: "openai-codex" })],
  ).authorize(signal);
  assert.equal(
    resolved.responsesUrl,
    "https://chatgpt.com/backend-api/codex/responses",
  );
  assert.equal(
    searchOptions({ ...initialOptions, openai: "api" }, () => {
      throw Error("API mode requested OAuth");
    }).authorize,
    undefined,
  );
});
test("authorization is refused after revocation and for a nonstandard destination", async () => {
  const signal = new AbortController().signal;
  let enabled = true;
  await assert.rejects(
    searchOptions(initialOptions, () =>
      enabled
        ? [
            account({
              grant: async () => {
                enabled = false;
                return { apiKey: "fake" };
              },
            }),
          ]
        : [],
    ).authorize(signal),
    /unavailable/,
  );
  await assert.rejects(
    searchOptions(initialOptions, () => [
      account({
        grant: async () => ({
          apiKey: "fake",
          baseUrl: "https://example.org/",
        }),
      }),
    ]).authorize(signal),
    /nonstandard/,
  );
});
function mockOpenAI(t) {
  return t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        "data: " +
          JSON.stringify({
            type: "response.completed",
            response: {
              output: [
                {
                  type: "web_search_call",
                  action: {
                    type: "search",
                    sources: [
                      {
                        type: "url",
                        title: "Example",
                        url: "https://example.org",
                      },
                    ],
                  },
                },
                {
                  type: "message",
                  content: [
                    {
                      type: "output_text",
                      text: "An example page.",
                      annotations: [],
                    },
                  ],
                },
              ],
            },
          }) +
          "\n\n",
        { headers: { "content-type": "text/event-stream" } },
      ),
  );
}
test("bundled shared engine obtains fresh auth, emits web search requests, and does not expose tokens", async (t) => {
  const network = mockOpenAI(t);
  let n = 0;
  const run = sessionEngine(() => true);
  const accounts = () => [
    account({ grant: async () => ({ apiKey: `fake-session-${++n}` }) }),
  ];
  for (const tool of ["web_search", "source_check"]) {
    const r = await run(
      tool,
      {
        provider: "openai",
        ...(tool === "web_search"
          ? { query: "example" }
          : { claim: "example", fetchContent: false }),
      },
      undefined,
      defaults,
      initialOptions,
      accounts,
    );
    assert.equal(r.ok, true, r.text.slice(0, 180));
    assert.equal(r.sources.length, 1);
    assert.ok(!JSON.stringify(r).includes("fake-session-"));
  }
  assert.equal(n, 2);
  assert.equal(network.mock.callCount(), 2);
  for (const [index, call] of network.mock.calls.entries()) {
    const [url, init] = call.arguments;
    assert.equal(String(url), "https://api.openai.com/v1/responses");
    assert.equal(
      new Headers(init.headers).get("Authorization"),
      `Bearer fake-session-${index + 1}`,
    );
    const body = JSON.parse(init.body);
    assert.equal(body.model, initialOptions.model);
    assert.equal(body.tools[0].type, "web_search");
    assert.equal(body.store, false);
    assert.equal(body.stream, true);
  }
});
test("missing account never falls back to an API key, even if one exists", async (t) => {
  const old = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "fake-fallback-key";
  try {
    const network = mockOpenAI(t);
    const run = sessionEngine(() => true);
    const r = await run("web_search", { provider: "openai", query: "example" });
    assert.equal(r.ok, false);
    assert.match(r.text, /no matching ChatGPT/);
    assert.equal(network.mock.callCount(), 0);
  } finally {
    if (old === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = old;
  }
});
