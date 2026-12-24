// Claude Code on this computer, as one provider shows it: its login, checked while someone looks or works, and the
// models it listed last, saved so that a restart does not drop the model a session uses.
import "./host.server.ts";
import {
  arr,
  bool,
  type Ctx,
  EpochMs,
  epochNow,
  type FacetHost,
  invalid,
  method,
  NO_TIME,
  nul,
  obj,
  oneOf,
  opt,
  type PiRoamPrincipal,
  sleep,
  type Static,
  str,
  union,
  unknown,
} from "@earendil-works/pi-roam/v1";
import { ModelCatalog, ModelId, ModelsRefreshedAt, ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { ModelRows, modelDefinition, modelInfo, modelRows } from "@earendil-works/pi-roam/v1/server/providers";
import { type ClaudeCodeId, ClaudeCodeProvider, Login } from "./contract.ts";
import { type ClaudeStatus, discoverClaudeModels, getClaudeStatus } from "../engine/claude-cli.ts";
import {
  CLAUDE_CODE_MODELS,
  type ClaudeCodeModel,
  type DiscoveredClaudeModel,
  modelFromDiscovery,
} from "../engine/model-catalog.ts";
import { messages } from "./messages.ts";
import { claudeCodePlugin } from "./plugin.ts";

const READY_CHECK_MS = 5 * 60_000;
/** Short, so a login in a terminal shows up soon. */
const NOT_READY_CHECK_MS = 30_000;
const MODELS_MS = 24 * 60 * 60_000;
const EFFORT_LEVELS = new Set(["low", "medium", "high", "xhigh", "max"]);

/** A row of Claude Code's model list: the engine's `DiscoveredClaudeModel`. */
const Row = obj({
  value: str(),
  resolvedModel: opt(str()),
  displayName: str(),
  description: str(),
  supportsEffort: opt(bool()),
  supportedEffortLevels: opt(arr(oneOf("low", "medium", "high", "xhigh", "max"))),
  supportsAdaptiveThinking: opt(bool()),
  supportsFastMode: opt(bool()),
  supportsAutoMode: opt(bool()),
});

/** The rows Claude Code listed last, and when (`NO_TIME`: never). */
export const SavedModels = claudeCodePlugin.thingValue(ClaudeCodeProvider, "models", {
  version: 1,
  schema: obj({ rows: arr(Row), at: EpochMs }),
  empty: { rows: [], at: NO_TIME },
});

export const ClaudeCode = claudeCodePlugin.local("claude-code", {
  version: 1,
  params: { provider: ProviderId },
  members: {
    login: Login,
    rows: ModelRows,
    catalog: ModelCatalog,
    refreshedAt: ModelsRefreshedAt,
    /** pi-ai's definition of a model listed now, for the worker's request code; `null`: not listed. */
    definition: method(obj({ model: ModelId }), union([unknown(), nul()])),
    /** Checks the login and lists the models now. Refused with the reason when the models can't be listed. */
    refresh: method(obj({}), nul()),
    /** Checks the login now. */
    check: method(obj({}), Login),
  },
});

export function serveClaudeCode(host: FacetHost<PiRoamPrincipal>): void {
  host.serve(ClaudeCode, ({ provider }, self) => {
    // Only this plugin's own things ask for this object.
    const saved = SavedModels.at(self, provider as ClaudeCodeId);
    const login = self.writable<Login>({ kind: "checking" });
    const catalog = self.writable<ModelCatalog>({ kind: "listed" });

    const check = async (signal?: AbortSignal): Promise<Login> => {
      const now = loginOf(await getClaudeStatus(process.env, signal));
      login.set(now);
      return now;
    };
    const list = async (ctx: Ctx<PiRoamPrincipal>, signal?: AbortSignal): Promise<void> => {
      try {
        const rows = (await discoverClaudeModels(process.env, signal)).map(rowOf);
        await saved.update(() => ({ rows, at: epochNow() }), ctx);
        catalog.set({ kind: "listed" });
      } catch (error) {
        signal?.throwIfAborted();
        // Only the engine's own words: what follows the colon is the CLI's output, which may name the account.
        const details = (error instanceof Error ? error.message : String(error)).split(":")[0]!;
        catalog.set({ kind: "failed", message: messages.message("modelsFailed"), details });
        throw invalid("args", `claude-code: ${details}`, { message: messages.message("modelsFailed") });
      }
    };

    self.onLive(async (ctx) => {
      for (;;) {
        const { kind } = await check(ctx.abortSignal);
        if (kind === "ready" && Date.now() - saved.value.value.at >= MODELS_MS) {
          // Shown in Settings by `catalog`.
          await list(ctx, ctx.abortSignal).catch(() => ctx.abortSignal?.throwIfAborted());
        }
        await sleep(kind === "ready" ? READY_CHECK_MS : NOT_READY_CHECK_MS, ctx);
      }
    });

    return {
      login: self.derive([login], ([now]) => now),
      rows: modelRows(
        self,
        self.derive([saved.value], ([{ rows }]) => modelsOf(rows).map(modelInfo)),
      ),
      catalog: self.derive([catalog], ([now]) => now),
      refreshedAt: self.derive(
        [saved.value],
        ([{ at }]): ModelsRefreshedAt => (at === NO_TIME ? { kind: "never" } : { kind: "refreshed", at }),
      ),
      definition: async ({ model }) => {
        const found = modelsOf(saved.value.value.rows).find(({ id }) => id === model);
        return found === undefined ? null : modelDefinition(found);
      },
      check: () => check(),
      refresh: async (_args, ctx) => {
        const now = await check();
        if (now.kind !== "ready") throw notReady(now);
        await list(ctx);
        return null;
      },
    };
  });
}

/** The refusal of a request or refresh while Claude Code is not ready. */
export function notReady({ kind }: Login) {
  const help = kind === "ready" || kind === "checking" ? "failedHelp" : (`${kind}Help` as const);
  return invalid("args", `claude-code: not ready (${kind})`, { message: messages.message(help) });
}

/** The fields of `model` that are saved: a newer Claude Code may send more, or others in a shape not known here. */
function rowOf(model: DiscoveredClaudeModel): Static<typeof Row> {
  const flag = (value: unknown) => (typeof value === "boolean" ? value : undefined);
  const levels = Array.isArray(model.supportedEffortLevels)
    ? model.supportedEffortLevels.filter((level) => EFFORT_LEVELS.has(level))
    : undefined;
  const row = {
    value: model.value,
    resolvedModel: model.resolvedModel,
    displayName: model.displayName,
    description: model.description,
    supportsEffort: flag(model.supportsEffort),
    supportedEffortLevels: levels,
    supportsAdaptiveThinking: flag(model.supportsAdaptiveThinking),
    supportsFastMode: flag(model.supportsFastMode),
    supportsAutoMode: flag(model.supportsAutoMode),
  };
  return Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined)) as Static<typeof Row>;
}

function modelsOf(rows: readonly DiscoveredClaudeModel[]): ClaudeCodeModel[] {
  const models = rows.length === 0 ? CLAUDE_CODE_MODELS : rows.map(modelFromDiscovery);
  // Two rows may name one model (with and without its long context): the later one is the engine's route.
  return [...new Map(models.map((model) => [model.id, model])).values()];
}

function loginOf(status: ClaudeStatus): Login {
  if (!status.available) return { kind: "notInstalled" };
  if (status.diagnostic) return { kind: "failed" };
  if (!status.loggedIn) return { kind: "loggedOut" };
  return status.plan ? { kind: "ready", plan: status.plan } : { kind: "noPlan" };
}
