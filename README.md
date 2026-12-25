# Web Search

**Roam Web Search** lets you search the web, read pages, and check claims from a Pi Roam conversation. The plugin shows sources in the transcript and can use an existing ChatGPT sign-in, a keyless provider, or a separately billed API key.

**Built on [Pi Web Access](https://github.com/nicobailon/pi-web-access) by [Nico Bailon](https://github.com/nicobailon).** The original project supplies the search engine, provider integrations, page extraction, and source checking. This repository adds the native Pi Roam tools, account authorization, workspace settings, and transcript UI. It does not start a separate MCP server or Pi CLI process.

## Install

Use a running Pi Roam installation with `pi-roam` on your PATH, Node.js 26, npm, and Git. Tested with Pi Roam 1.10.0. If your Pi Roam distribution requires a newer Node patch release, use its supported version.

```sh
git clone https://github.com/Eldadkro/roam-web-search.git
cd roam-web-search
npm ci --ignore-scripts
npm run build
pi-roam plugin install "$PWD"
```

Keep the folder in place. If the CLI isn't on your PATH, use **Add plugin** on the Plugins page and select the absolute path to the built folder. Install from the **local folder**, not directly from the Git URL: `generated/core.cjs` is built locally and isn't checked in.

To update an existing checkout, run `git pull --ff-only`, `npm ci --ignore-scripts`, `npm run build`, then apply the changes in Pi Roam.

## Try it

Open **Settings → Agent tools → Web Search**. The session needs **Work on This device**. Pick a setup, save, and ask the agent a question:

- **No API key:** choose **Fast → Exa** and select **Keyless** under Exa. DuckDuckGo is another keyless option.
- **ChatGPT:** sign in to OpenAI in Pi Roam, choose **Fast → OpenAI**, then select **Pi Roam account** and a model that supports web search.
- **With a fallback:** choose **Auto**, OpenAI as primary, and Exa as fallback. A failed or empty search can send your query to the second provider.

> Find the official IANA page about example domains. Read it and cite the passage explaining what they can be used for.

Owners can use **Test connection** to send one fixed query, `IANA example domains`. An account test needs an active session using these settings with search enabled. Tests can consume plan usage or incur provider charges.

## Routing and authentication

| Routing mode | What happens when the agent doesn't specify a provider |
| --- | --- |
| Use Pi Web Access config (default) | Uses the host configuration, including `all` if configured. |
| Fast | Searches the primary provider only. |
| Auto | Tries the fallback after a failure or empty result, within the same timeout. |
| Deep | Sends the query to both selected providers. |
| Manual | Requires the agent to name a provider. |

Routing is a preference, **not an access restriction**. An explicit provider overrides routing, but not your authentication choice. With `all` or Deep, multiple services can receive the query. Editors can set the result count (1–20), timeout (5–180 seconds), and whether to fetch pages by default. Tool switches can be overridden per workspace.

### OpenAI

- **Pi Roam account** uses a built-in OpenAI (Sign in with ChatGPT) or OpenAI Codex login. Automatic selection requires exactly one eligible, signed-in account offering the selected model. Otherwise, select an account explicitly. The initial model is `gpt-6-luna`; choose a model available to your account. Web search depends on model support, plan limits, and workspace policy.
- **API key** uses the host's `OPENAI_API_KEY` or Pi Web Access `openaiApiKey` configuration and its configured model. API billing is separate. A failed account authorization **never silently switches to an OpenAI API key**.

Account mode checks session permissions and model availability, then asks Pi Roam for fresh authorization per request. It only supports the official OpenAI and Codex endpoints. Accounts requiring a custom configuration revision or endpoint are not supported in this mode.

### Other providers

Exa supports host configuration, keyless search, and API-key-only search. The settings picker also lists DuckDuckGo, Brave, Tavily, Ollama, SearXNG, Perplexity, Firecrawl, Kagi, and Jina. Configure credentials and endpoints through the host environment or `~/.pi/web-search.json` as described in the [upstream documentation](https://github.com/nicobailon/pi-web-access#readme). The plugin saves preferences, not credentials. Don't paste keys into chat or commit local configuration.

## Agent tools

In Pi Roam code mode, inspect `api("eldad__web_search__tools")` for the full signatures.

| Tool | Purpose |
| --- | --- |
| `web_search` | Find sources. Returns a `responseId` and, when applicable, a `fetchId`. |
| `fetch_content` | Read an HTTP(S) page. An optional exact `quote` of 25–650 characters selects a passage for the preview. |
| `get_search_content` | Read a saved result by `responseId`. Pass the `fetchId` as `responseId` for fetched pages. Supports offsets and text search. |
| `source_check` | Gather evidence for a claim. Review it before drawing a conclusion. |

```js
// In a Pi Roam code-mode script
const result = await tools.eldad__web_search__tools__web_search({
  query: "IANA example domains",
  provider: "exa",
  numResults: 3,
});
return result.ok ? result.sources : result.text;
```

Results include `ok`, `text`, `route`, `ms`, and up to 20 deduplicated `sources`. Text is capped at 32,000 characters plus a truncation notice. The latest 50 result IDs are scoped to the session worker and expire on restart or engine eviction.

## Sources and privacy

Cards distinguish search snippets, fetched page excerpts, and failed fetches. Pi Roam limits the saved summary of a nested tool call to 1,024 characters, so cards may show fewer links than the tool returned. Numbered Markdown citations appear under answers. When available, links use browser text fragments to highlight retrieved passages. Highlighting depends on browser support and whether the page has changed.

Treat retrieved pages as untrusted data. Links are not proof of a claim. Search and source-check tools can contact sites even when the separate page-fetch tool is disabled. Rendering a preview doesn't make another network request. Summaries and links remain in the ordinary transcript; the plugin doesn't maintain a separate research history.

## Development

```sh
npm ci --ignore-scripts
npm test
```

`npm test` rebuilds the engine and runs the core tests. For the settings tests and type checks, make the matching `@earendil-works/pi-roam` SDK available in `node_modules` and put `pi-roam` on your PATH, then run `npm run test:settings` and `npm run check`.

`native-entry.mjs` hosts the upstream `createWebToolCore`. `build.mjs` bundles it for Pi Roam's static module loader and applies narrow, in-memory hooks for OpenAI authorization and Exa key selection. No installed upstream files are edited. When upgrading the pinned dependency, review the build hooks and `upstream.d.mts` together; the build fails if an expected integration point changes.

## Credits

Thank you to **Nico Bailon** and the contributors to **[pi-web-access](https://github.com/nicobailon/pi-web-access)** for the original Pi extension and reusable web tool core. This plugin builds against [pi-web-access 0.49.0](https://www.npmjs.com/package/pi-web-access/v/0.49.0). The upstream software is © 2025 Nico Bailon and distributed under the [MIT license](licenses/pi-web-access-MIT.txt).
