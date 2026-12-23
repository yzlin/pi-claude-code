// Pi's side of the engine. Import this before any other engine module.
import { fileURLToPath } from "node:url";
import { registerSessionResourceCleanup } from "@earendil-works/pi-ai";
// Pi exposes providers/all to extensions, but not individual generated model files.
import { getBuiltinModels } from "@earendil-works/pi-ai/providers/all";
import { setEngineHost } from "../roam/engine/host.ts";

setEngineHost({
  showsCliOutput: true,
  anthropicModels: getBuiltinModels("anthropic"),
  inertMcpPath: () => fileURLToPath(new URL("../roam/engine/inert-mcp.mjs", import.meta.url)),
  cwd: () => process.cwd(),
  onSessionCleanup: (cleanup) => {
    registerSessionResourceCleanup(cleanup);
  },
});
