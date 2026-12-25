import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import {
  BACKGROUND_CONTEXT as context,
  until,
} from "@earendil-works/pi-roam/v1";
import { kindServer, within } from "@earendil-works/pi-roam/v1/testing";
import { kind } from "./contract.ts";
import { search } from "./plugin.ts";
import server from "./server.ts";
import { initialOptions } from "./accounts.ts";
import { defaults } from "./preferences.ts";
test("settings follow edits, preserve switches and deny viewer edits", async () => {
  const k = await kindServer(
    {
      name: search.name,
      root: fileURLToPath(new URL("./", import.meta.url)),
      server,
    },
    kind,
    context,
  );
  try {
    const where = await k.workspace(crypto.randomUUID());
    const user = await k.person("Tester");
    const item = await k.thingIn(where, "Test", { disabled: ["source_check"] });
    for (const role of ["editor", "viewer"]) {
      await k.role(where, item, { kind: "person", person: user.person }, role);
      await k.holding(user, where, item, async (ref, ctx) => {
        if (role === "editor") {
          await ref.configure(
            {
              routing: { ...defaults, count: 12 },
              options: {
                ...initialOptions,
                model: "test-model",
                account: "chosen",
                exa: "keyless",
              },
            },
            ctx,
          );
        } else assert.equal(ref.configure, undefined);
        await until(
          ref.options,
          (p) =>
            p.account === "chosen" &&
            p.model === "test-model" &&
            p.exa === "keyless",
          within("account selection", ctx),
        );
        await until(
          ref.preferences,
          (p) => p.count === 12,
          within("count", ctx),
        );
        await until(
          ref.disabled,
          (a) => a.includes("source_check"),
          within("switches", ctx),
        );
      });
    }
  } finally {
    await k.close();
  }
});
