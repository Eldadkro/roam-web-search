import { useState } from "react";
import {
  useAction,
  useWatch,
  useThing,
  ErrorLine,
  type ThingSettingsProps,
} from "@earendil-works/pi-roam/v1/web";
import type { kind } from "./contract.ts";
import {
  defaults,
  providers,
  strategies,
  type Preferences,
} from "./preferences.ts";
import styles from "./search.module.css";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { initialOptions, type ProviderOptions } from "./accounts.ts";
import type { IdOf, WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
  builtInKindOf,
  type ProviderRows,
} from "@earendil-works/pi-roam/v1/providers";
function AccountStatus({
  row,
  workspace,
}: {
  row: ProviderRows;
  workspace: WorkspaceId;
}) {
  const provider = builtInKindOf(
    row.providerName === "OpenAI" ? "openai" : "openai-codex",
  )!;
  const held = useThing(
    provider,
    workspace,
    row.provider as IdOf<typeof provider>,
    ["info"],
  );
  if (held.kind !== "ready")
    return (
      <small>
        {row.name} ·{" "}
        {held.kind === "loading"
          ? "Checking sign-in…"
          : "Sign-in details unavailable"}
      </small>
    );
  const { info } = held.held.data;
  return (
    <small>
      {row.name} ·{" "}
      {info.method !== "oauth"
        ? "API key login, not a subscription"
        : info.status === "signedIn"
          ? "Signed in with ChatGPT"
          : "Sign in again"}
    </small>
  );
}
export function Settings({ held, readOnly, workspace }: ThingSettingsProps) {
  const can = (held as unknown as ThingSettingsProps<typeof kind>["held"]).can;
  const savedOptions = useWatch(can.read?.options);
  const [draftOptions, setOptions] = useState<ProviderOptions>();
  const own = useSessionModels(workspace, "own");
  const inherited = useSessionModels(workspace, "new");
  const saved = useWatch(can.read?.preferences);
  const action = useAction(held);
  const [draft, set] = useState<Preferences>();
  const [probe, select] = useState<keyof typeof providers>("openai");
  const [report, reportTest] = useState("");
  const edit = readOnly ? undefined : can.edit;
  if (!saved || !savedOptions) return null;
  const options = draftOptions ?? savedOptions;
  const updateOptions = (delta: Partial<ProviderOptions>) => {
    setOptions({ ...options, ...delta });
    reportTest("");
  };
  const rows = (
    own.kind === "ready" && own.rows.length
      ? own.rows
      : inherited.kind === "ready"
        ? inherited.rows
        : []
  ).filter(
    (r) => r.providerName === "OpenAI" || r.providerName === "OpenAI Codex",
  );
  const models = Array.from(
    new Set(
      rows
        .filter((r) => !options.account || r.provider === options.account)
        .flatMap((r) => r.models.map((m) => m.model as string)),
    ),
  );
  const p = draft ?? saved;
  const dual = p.strategy === "auto" || p.strategy === "deep";
  const conflict = dual && p.primary === p.fallback;
  const update = (next: Partial<Preferences>) => set({ ...p, ...next });
  const selector = (
    name: "strategy" | "primary" | "fallback",
    label: string,
    options: Record<string, string>,
  ) => (
    <label>
      {label}
      <select
        value={p[name]}
        onChange={(e) => update({ [name]: e.target.value })}
      >
        {Object.entries(options).map(([id, title]) => (
          <option key={id} value={id}>
            {title}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <fieldset className={styles.settings} disabled={!edit || action.pending}>
      <legend>Search preferences</legend>
      {selector("strategy", "Routing", strategies)}
      {(dual || p.strategy === "fast") &&
        selector("primary", "Primary", providers)}
      {dual &&
        selector(
          "fallback",
          p.strategy === "deep" ? "Second provider" : "Fallback",
          providers,
        )}
      {conflict && <small role="alert">Choose two different providers.</small>}
      <small>
        {
          {
            configured:
              "Uses the host configuration, which may send each query to all eligible providers.",
            fast: "One provider per search.",
            auto: "Retry with the fallback on an error or empty search.",
            deep: "Sends the query to both providers. Both may charge for the request.",
            manual: "The agent must name a provider for every search.",
          }[p.strategy]
        }{" "}
        An explicit provider overrides routing.
      </small>
      <details
        open={
          p.primary === "openai" ||
          p.fallback === "openai" ||
          probe === "openai"
        }
      >
        <summary>
          OpenAI ·{" "}
          {options.openai === "account" ? "Pi Roam account" : "API key"}
        </summary>
        <label>
          Authentication
          <select
            value={options.openai}
            onChange={(e) =>
              updateOptions({
                openai: e.target.value as ProviderOptions["openai"],
              })
            }
          >
            <option value="account">Pi Roam account</option>
            <option value="api">API key</option>
          </select>
        </label>
        {options.openai === "account" ? (
          <>
            <label>
              Account
              <select
                value={options.account}
                onChange={(e) => updateOptions({ account: e.target.value })}
              >
                <option value="">Automatic · one eligible login</option>
                {options.account &&
                  !rows.some((r) => r.provider === options.account) && (
                    <option value={options.account}>Unavailable here</option>
                  )}
                {rows.map((r) => (
                  <option key={r.provider} value={r.provider}>
                    {r.name} · {r.providerName}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Search model
              <select
                value={options.model}
                onChange={(e) => updateOptions({ model: e.target.value })}
              >
                {!models.includes(options.model) && (
                  <option value={options.model}>
                    {options.model} · not listed
                  </option>
                )}
                {models.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            {rows
              .filter(
                (row) => !options.account || row.provider === options.account,
              )
              .map((row) => (
                <AccountStatus
                  key={row.provider}
                  row={row}
                  workspace={workspace}
                />
              ))}
            <small>
              {rows.length
                ? "Requires a ChatGPT or Codex sign-in with web search access. No API key fallback."
                : "No OpenAI models listed here. Sign in to OpenAI in Pi Roam."}
            </small>
          </>
        ) : (
          <small>
            Uses OPENAI_API_KEY or the Pi Web Access key and model. Separate API
            billing applies.
          </small>
        )}
      </details>
      <details open={p.primary === "exa" || p.fallback === "exa"}>
        <summary>Exa · {options.exa}</summary>
        <label>
          Authentication
          <select
            value={options.exa}
            onChange={(e) =>
              updateOptions({ exa: e.target.value as ProviderOptions["exa"] })
            }
          >
            <option value="configured">Use host configuration</option>
            <option value="keyless">Keyless</option>
            <option value="api">API key only</option>
          </select>
        </label>
      </details>
      <label>
        Results per search
        <input
          type="number"
          min={1}
          max={20}
          value={p.count || ""}
          onChange={(e) => update({ count: Number(e.target.value) })}
        />
      </label>
      <label>
        Timeout (seconds)
        <input
          type="number"
          min={5}
          max={180}
          value={p.timeout || ""}
          onChange={(e) => update({ timeout: Number(e.target.value) })}
        />
      </label>
      <label>
        Fetch pages by default
        <input
          type="checkbox"
          checked={p.fetchPages}
          onChange={(e) => update({ fetchPages: e.target.checked })}
        />
      </label>
      <small>
        Page fetching contacts external sites. Keys and endpoints come from the
        host’s Pi Web Access configuration or environment. Exa and DuckDuckGo
        support keyless searches.
      </small>
      {edit && (
        <div>
          <button
            type="button"
            disabled={
              (!draft && !draftOptions) ||
              conflict ||
              !Number.isInteger(p.count) ||
              p.count < 1 ||
              p.count > 20 ||
              !Number.isInteger(p.timeout) ||
              p.timeout < 5 ||
              p.timeout > 180
            }
            onClick={() =>
              action.run(async (ctx) => {
                await edit.configure({ routing: p, options }, ctx);
                set(undefined);
                setOptions(undefined);
              })
            }
          >
            {action.pending ? "Saving…" : "Save preferences"}
          </button>{" "}
          <button
            type="button"
            onClick={() => {
              set(defaults);
              setOptions(initialOptions);
              reportTest("");
            }}
          >
            Defaults
          </button>{" "}
          {(draft || draftOptions) && (
            <button
              type="button"
              onClick={() => {
                set(undefined);
                setOptions(undefined);
                reportTest("");
              }}
            >
              Cancel
            </button>
          )}
        </div>
      )}
      {edit && (
        <details>
          <summary>Test a provider · owner only</summary>
          <p>
            Runs one “IANA example domains” search without fetching pages.
            Account tests need an active session using these settings. Provider
            charges or plan limits may apply.
          </p>
          <select
            aria-label="Provider to test"
            value={probe}
            onChange={(e) => {
              select(e.target.value as keyof typeof providers);
              reportTest("");
            }}
          >
            {Object.entries(providers).map(([id, title]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>{" "}
          <button
            type="button"
            onClick={() =>
              action.run(async (ctx) => {
                reportTest("");
                const result = await edit.probe(
                  { provider: probe, options },
                  ctx,
                );
                reportTest(
                  result.success
                    ? `Connected · ${result.ms} ms`
                    : (result.reason ??
                        "No results. Check provider credentials, limits and connectivity."),
                );
              })
            }
          >
            Test connection
          </button>
          <p role="status">{report}</p>
        </details>
      )}
      {action.error !== undefined && <ErrorLine text={action.error} />}
    </fieldset>
  );
}
