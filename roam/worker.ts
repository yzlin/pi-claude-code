import { rememberFolder } from "./host.worker.ts";
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { createProvider, GenerationTask, hook, ProviderDoc } from "@earendil-works/pi-roam/v1/worker";
import { thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { ModelProviderCode } from "@earendil-works/pi-roam/v1/worker/providers";
import { ClaudeCodeProvider } from "./contract.ts";
import { CLAUDE_CODE_MODELS, PROVIDER_ID } from "../engine/model-catalog.ts";
import { streamClaudeCode } from "../engine/stream.ts";

export default defineFacet((_host, self) => {
  thingHarness(self, ClaudeCodeProvider, () => {
    // Roam gives a conversation's folder to prompt sections, before each request. This section adds no text.
    const folders = new Map<number | string, string>();
    return {
      prompt: [
        {
          key: "claude-code-folder",
          render: ({ conversationId, env }) => {
            if (env === undefined) folders.delete(conversationId);
            else folders.set(conversationId, env.cwd);
            return undefined;
          },
        },
      ],
      hooks: [
        hook(GenerationTask, {
          beforeRequest: async (_request, api, context) => {
            const provider = await api.snapshot(ProviderDoc, api.conversationId, context);
            if (provider !== undefined) rememberFolder(provider.sessionId, folders.get(api.conversationId));
            return undefined;
          },
        }),
      ],
    };
  });
  self.contribute(ModelProviderCode, [
    {
      kind: ClaudeCodeProvider.name,
      load: async () =>
        createProvider({
          id: PROVIDER_ID,
          name: "Claude Code",
          baseUrl: "process://claude-code",
          // The server's `authorize` decides each request; this only satisfies pi-ai.
          auth: { apiKey: { name: "Claude Code login", resolve: async () => undefined } },
          models: CLAUDE_CODE_MODELS,
          api: { stream: streamClaudeCode, streamSimple: streamClaudeCode },
        }),
    },
  ]);
});
