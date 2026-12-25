import { readFile } from "node:fs/promises";
import { build } from "esbuild";
// Roam requires a static module graph. Lower lazy loads before its facet build.
await build({
  entryPoints: ["native-entry.mjs"],
  // The engine bundle does not require the optional Pi Roam development SDK.
  tsconfigRaw: {},
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  supported: { "dynamic-import": false },
  outfile: "generated/core.cjs",
  legalComments: "eof",
  define: {
    __dirname: '"/web-search"',
    __filename: '"/web-search/core.cjs"',
    "import.meta.url": '"file:///web-search/core.cjs"',
  },
  plugins: [
    {
      name: "roam-host",
      setup(ctx) {
        // The pinned engine has no per-request auth hook. Bind only these
        // decision points. Fail the build rather than silently lose a guard on upgrade.
        ctx.onLoad(
          { filter: /pi-web-access[\\/](openai-search|exa)\.ts$/ },
          async ({ path }) => {
            let contents = await readFile(path, "utf8");
            function replace(needle, value) {
              if (contents.split(needle).length !== 2)
                throw Error(`Review the Pi Web Access integration: ${needle}`);
              contents = contents.replace(needle, value);
            }
            if (path.endsWith("openai-search.ts")) {
              const available =
                "export async function isOpenAISearchAvailable(ctx?: ExtensionContext): Promise<boolean> {";
              replace(
                available,
                available + "\n if(ctx?.roam?.authorize) return true;",
              );
              const auth =
                "const auth = await resolveOpenAIAuth(ctx, options.signal, options.model);";
              replace(
                auth,
                `const auth = ctx?.roam?.authorize ? await ctx.roam.authorize(options.signal) : await resolveOpenAIAuth(ctx, options.signal, options.model);`,
              );
              replace(
                "const useAlphaSearch = isAlphaSearchEnabled();",
                "const useAlphaSearch = !ctx?.roam?.authorize && isAlphaSearchEnabled();",
              );
            } else {
              replace(
                "const apiKey = await getApiKey(options.signal);",
                `const mode=options.extensionContext?.roam?.exa;
            const apiKey = mode==='keyless'?null:await getApiKey(options.signal);
            if(mode==='api'&&!apiKey)throw Error('Exa API key not configured.');`,
              );
            }
            return { contents, loader: "ts" };
          },
        );
        ctx.onResolve(
          { filter: /^(@earendil-works\/pi-coding-agent|canvas)$/ },
          (args) => ({ path: args.path, namespace: "optional" }),
        );
        ctx.onLoad({ filter: /.*/, namespace: "optional" }, (args) => ({
          contents: `throw Error(${JSON.stringify(args.path + " is unavailable in Web Search")})`,
        }));
      },
    },
  ],
});
