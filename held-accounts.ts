import {
  BACKGROUND_CONTEXT,
  withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import {
  builtInKindOf,
  ModelProvider,
} from "@earendil-works/pi-roam/v1/providers";
import type {
  Holding,
  InterfaceHeld,
} from "@earendil-works/pi-roam/v1/worker/harness";
import type { Account } from "./accounts.ts";
export async function heldAccounts(
  holding: Holding | null | undefined,
  signal: AbortSignal,
) {
  const rows = new Map<string, Account>();
  for (const list of holding?.things.values() ?? [])
    for (const item of list) {
      if (item.implements !== ModelProvider.name || !item.granted.has("use"))
        continue;
      const { ref, thing } = item as unknown as InterfaceHeld<
        typeof ModelProvider
      >;
      const { providerType: type, method, status } = ref.info.value;
      if (
        (type !== "openai" && type !== "openai-codex") ||
        item.kind !== builtInKindOf(type)?.name ||
        !ref.authorize ||
        !ref.granted.has("use")
      )
        continue;
      const authorize = ref.authorize;
      const watch = await ref.models.watch(
        withAbortSignal(signal, BACKGROUND_CONTEXT),
      );
      const models = watch.value.rows.map((m) => m.model);
      await watch.stop();
      rows.set(thing, {
        id: thing,
        type: type === "openai" ? "openai" : "openai-codex",
        method,
        status,
        models,
        grant: async (signal) =>
          (await authorize({}, withAbortSignal(signal, BACKGROUND_CONTEXT)))
            .auth,
      });
    }
  return [...rows.values()];
}
