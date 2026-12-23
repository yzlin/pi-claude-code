// The worker's side of the engine. Import this before any other engine module.
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { pluginFile } from "@earendil-works/chord/plugins";
import { ANTHROPIC_MODELS } from "@earendil-works/pi-ai/providers/anthropic.models";
// Roam's own copy: cleanup registered on a bundled copy of pi-ai would never run.
import { registerSessionResourceCleanup } from "@earendil-works/pi-roam/v1/worker";
import { setEngineHost } from "./engine/host.ts";

/** Working folder by provider session ID, recorded just before each request. */
const folders = new Map<string, string>();

export function rememberFolder(sessionId: string, folder: string | undefined): void {
  if (folder === undefined) folders.delete(sessionId);
  else folders.set(sessionId, folder);
}

setEngineHost({
  // Viewers of a session read its errors.
  showsCliOutput: false,
  anthropicModels: Object.values(ANTHROPIC_MODELS),
  inertMcpPath: () => pluginFile("engine/inert-mcp.mjs"),
  cwd: (sessionId) => {
    const folder = sessionId === undefined ? undefined : folders.get(sessionId);
    // A session may have no folder, or one on another machine. Roam runs the tools either way, so Claude Code
    // only needs a folder that exists here.
    return folder !== undefined && existsSync(folder) ? folder : tmpdir();
  },
  onSessionCleanup: (cleanup) => {
    registerSessionResourceCleanup(cleanup);
  },
});
