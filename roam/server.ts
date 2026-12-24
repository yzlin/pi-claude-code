import { defineFacet, forbidden, invalid, type JsonValue } from "@earendil-works/pi-roam/v1";
import { type ModelProviderInfo, PromptCache, type ProviderTypeId } from "@earendil-works/pi-roam/v1/providers";
import { ServerRuntime, thingServer } from "@earendil-works/pi-roam/v1/server";
import { ModelDefinitions, setPromptCache } from "@earendil-works/pi-roam/v1/server/providers";
import { isOwner, requireOwnersSession } from "./access.ts";
import { ClaudeCode, notReady, SavedModels, serveClaudeCode } from "./claude-code.ts";
import { ClaudeCodeProvider } from "./contract.ts";
import { PROVIDER_ID } from "../engine/model-catalog.ts";
import { messages } from "./messages.ts";
import { claudeCodePlugin } from "./plugin.ts";

const PromptCacheValue = claudeCodePlugin.thingValue(ClaudeCodeProvider, "prompt-cache", {
  version: 1,
  schema: PromptCache,
  // Pi's own default warms the cache with background requests, which would spend the plan unasked.
  empty: { retention: "short", warm: false },
});

export default defineFacet((host, self) => {
  serveClaudeCode(host);
  thingServer(host, ClaudeCodeProvider, {
    values: [PromptCacheValue, SavedModels],
    making: async ({ by }, ctx) => {
      if (by.kind === "person" && (await isOwner(by.person, ctx))) return;
      throw forbidden("claude-code: only an owner adds this provider", { message: messages.message("ownerMakes") });
    },
    implement: ({ thing, self: object }) => {
      const claude = object.get(ClaudeCode, { provider: thing });
      const promptCache = PromptCacheValue.at(object, thing);
      const runtime = object.registry(ServerRuntime);
      return {
        login: object.derive([claude.login], ([now]) => now),
        info: object.derive(
          [claude.login, claude.catalog],
          ([login, catalog]): ModelProviderInfo => ({
            providerType: PROVIDER_ID as ProviderTypeId,
            providerName: "Claude Code",
            method: "oauth",
            status: login.kind === "ready" || login.kind === "checking" ? "signedIn" : "signInAgain",
            catalog,
          }),
        ),
        models: object.list("models", claude.rows).value,
        authorize: async (_args, ctx) => {
          await requireOwnersSession(runtime.value.host, ctx);
          // Checked again before a refusal: the last check may be older than a login in a terminal.
          if (claude.login.value.kind !== "ready") {
            const now = await claude.check({}, ctx);
            if (now.kind !== "ready") throw notReady(now);
          }
          return { auth: { apiKey: "external-process" }, source: "Claude Code CLI" };
        },
        signInAgain: async () => {
          throw invalid("args", "claude-code: log in with the CLI", { message: messages.message("terminalLogin") });
        },
        modelsRefreshedAt: object.derive([claude.refreshedAt], ([at]) => at),
        refreshModels: (_args, ctx) => claude.refresh({}, ctx),
        promptCache: promptCache.value,
        setPromptCache: (change, ctx) => setPromptCache(promptCache, change, ctx),
      };
    },
  });
  self.contribute(ModelDefinitions, [
    {
      kind: ClaudeCodeProvider.name,
      definition: async (provider, model, ctx) => {
        const found = await (await ctx.get(ClaudeCode, { provider })).definition({ model }, ctx);
        return (found as JsonValue) ?? undefined;
      },
    },
  ]);
});
