// The server's side of the engine: it checks the login and lists models, but never sends a request.
import { ANTHROPIC_MODELS } from "@earendil-works/pi-ai/providers/anthropic.models";
import { setEngineHost } from "./engine/host.ts";

function workerOnly(): never {
  throw new Error("Claude Code: requests run in a session's worker");
}

setEngineHost({
  // Viewers of a session read its errors.
  showsCliOutput: false,
  anthropicModels: Object.values(ANTHROPIC_MODELS),
  inertMcpPath: workerOnly,
  cwd: workerOnly,
  onSessionCleanup: () => {},
});
