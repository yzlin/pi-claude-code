/**
 * The MCP server Claude Code starts to learn Pi's tools; it never runs one. It is source text because Claude Code needs
 * a file on disk, and Roam bundles the engine without its files. Each request writes it beside its tool manifest.
 */
export const INERT_MCP_SOURCE = String.raw`import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";

const manifestPath = process.argv[2];
if (!manifestPath) process.exit(2);
const tools = JSON.parse(await readFile(manifestPath, "utf8"));
const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });

for await (const line of lines) {
  let request;
  try {
    request = JSON.parse(line);
  } catch {
    continue;
  }

  let result = {};
  if (request.method === "initialize") {
    result = {
      protocolVersion: "2024-11-05",
      capabilities: { tools: {} },
      serverInfo: { name: "pi-inert-tool-inventory", version: "1" },
    };
  } else if (request.method === "tools/list") {
    result = { tools };
  } else if (request.method === "tools/call") {
    result = {
      isError: true,
      content: [{ type: "text", text: "Denied: Claude Code tools are inert; only Pi executes tools." }],
    };
  }

  if (request.id !== undefined) {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: request.id, result }) + "\n");
  }
}
`;
