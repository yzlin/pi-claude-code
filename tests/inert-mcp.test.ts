import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { INERT_MCP_SOURCE } from "../engine/inert-mcp.ts";

test("the inert MCP server lists Pi's tools and refuses to run them", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "pi-claude-code-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const tools = [{ name: "read", description: "Reads a file", inputSchema: { type: "object" } }];
  await writeFile(join(root, "inert-mcp.mjs"), INERT_MCP_SOURCE);
  await writeFile(join(root, "tools.json"), JSON.stringify(tools));

  const requests = ["initialize", "tools/list", "tools/call"].map((method, id) => JSON.stringify({ jsonrpc: "2.0", id, method }));
  const { stdout, stderr } = spawnSync(process.execPath, [join(root, "inert-mcp.mjs"), join(root, "tools.json")], {
    input: `${requests.join("\n")}\n`,
    encoding: "utf8",
    timeout: 10_000,
  });

  assert.equal(stderr, "");
  const [initialized, listed, called] = stdout.trim().split("\n").map((line) => JSON.parse(line).result);
  assert.deepEqual(initialized.capabilities, { tools: {} });
  assert.deepEqual(listed.tools, tools);
  assert.equal(called.isError, true);
});
