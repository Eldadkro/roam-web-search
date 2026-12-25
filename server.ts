import {
  allow,
  deny,
  constant,
  untilAborted,
  type SessionId,
} from "@earendil-works/pi-roam/v1";
import { Check, Presence } from "./probe.ts";
import { createNativeCore } from "./upstream.mjs";
import {
  defineFacet,
  callerKeyOf,
  forbidden,
} from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { thingServer, OwnerAccess } from "@earendil-works/pi-roam/v1/server";
import { kind, names, prefs, providerOptions } from "./contract.ts";
import { defaults } from "./preferences.ts";
import { search } from "./plugin.ts";
// Retain the original switches value and add an independent settings value.
const switches = search.thingValue(kind, "switches", switchesValue(names));
const settings = search.thingValue(kind, "routing", {
  version: 1,
  schema: prefs,
  empty: defaults,
});
import { initialOptions, searchOptions } from "./accounts.ts";
const options = search.thingValue(kind, "provider-options", {
  version: 1,
  schema: providerOptions,
  empty: initialOptions,
});
const order = (off: readonly string[]) =>
  [...names, "manage" as const].filter((name) => off.includes(name));
export default defineFacet((host) => {
  const active = new Map<SessionId, symbol>();
  host.serve(
    Presence,
    (_params, _caller, { session }, self) => {
      self.onLive(async (ctx) => {
        const token = Symbol();
        active.set(session, token);
        try {
          await untilAborted(ctx);
        } finally {
          if (active.get(session) === token) active.delete(session);
        }
      });
      return {};
    },
    {
      admit: (_, principal) =>
        constant(
          principal.kind === "worker"
            ? allow({ session: principal.session })
            : deny("Session worker only"),
        ),
    },
  );
  let probeCore: ReturnType<typeof createNativeCore> | undefined;
  thingServer(host, kind, {
    values: [switches, settings, options],
    implement: ({ thing, self, caller }) => {
      const choices = options.at(self, thing);
      const flags = switches.at(self, thing),
        routing = settings.at(self, thing);
      return {
        disabled: () => self.derive([flags.value], ([off]) => order(off)),
        preferences: () => routing.value,
        options: () => choices.value,
        switchTool: async ({ tool, on }, ctx) => {
          let changed: ReturnType<typeof order> = [];
          await flags.update(
            (off) =>
              (changed = order(
                on ? off.filter((x) => x !== tool) : [...off, tool],
              )),
            ctx,
          );
          return changed;
        },
        probe: async ({ provider, options: selected }, ctx) => {
          if (
            caller.kind !== "person" ||
            !(await ctx.get(OwnerAccess, { callerKey: callerKeyOf(caller) }))
              .owner.value
          )
            throw forbidden("Only a Pi owner can test a provider.");
          const started = Date.now();
          try {
            if (provider === "openai" && selected.openai === "account") {
              for (const session of [...active.keys()]) {
                const worker = await ctx.get(Check, { session });
                const { eligible, ...result } = await worker.probe(
                  { thing, options: selected },
                  ctx,
                );
                if (eligible) return result;
              }
              return {
                success: false,
                ms: 0,
                reason:
                  "Open a session using these settings with Web Search enabled, Work on This device and a signed-in ChatGPT account offering the selected model.",
              };
            }
            const core = (probeCore ??= createNativeCore());
            if (!core.enabledToolNames.includes("web_search"))
              return { success: false, ms: 0 };
            const signal = AbortSignal.timeout(15000);
            const r = await core.webSearch(
              {
                provider,
                query: "IANA example domains",
                numResults: 1,
                includeContent: false,
              },
              ctx.abortSignal
                ? AbortSignal.any([signal, ctx.abortSignal])
                : signal,
              searchOptions(selected, () => []),
            );
            return {
              success: !r.isError && !!r.details.totalResults,
              ms: Date.now() - started,
            };
          } catch {
            return { success: false, ms: Date.now() - started };
          }
        },
        configure: async (change, ctx) => {
          await choices.update(() => change.options, ctx);
          await routing.update(() => change.routing, ctx);
          return change.routing;
        },
      };
    },
    making: async ({ thing, input }, ctx) => {
      await switches.start(thing, order(input.disabled), ctx);
      await settings.start(thing, defaults, ctx);
    },
  });
});
