import assert from "node:assert/strict";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import "../src/host.ts";
import { discoverClaudeModels, getClaudeStatus } from "../roam/engine/claude-cli.ts";

// A helper that still holds the output makes the order certain: the exit comes before the output's end.
test("model discovery ends when Claude Code exits before its output closes", {
  skip: process.platform === "win32" && "POSIX-only fake CLI",
  timeout: 10_000,
}, async (t) => {
  const root = await mkdtemp(join(tmpdir(), "pi-claude-code-exit-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const command = join(root, "claude.mjs");
  await writeFile(command, `#!/usr/bin/env node
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
for await (const line of createInterface({ input: process.stdin })) {
  const frame = JSON.parse(line);
  if (frame.type !== "control_request") continue;
  const models = [{ value: "claude-opus-5-5", displayName: "Opus", description: "Test model" }];
  console.log(JSON.stringify({ type: "control_response", response: {
    subtype: "success", request_id: frame.request_id, response: { models } } }));
}
spawn(process.execPath, ["-e", "setTimeout(() => {}, 700)"], { stdio: ["ignore", "inherit", "ignore"] }).unref();
`);
  await chmod(command, 0o755);
  const models = await discoverClaudeModels({ ...process.env, PI_CLAUDE_CODE_COMMAND: command });
  assert.deepEqual(models.map((model) => model.value), ["claude-opus-5-5"]);
});

test("the login check waits for output that arrives after Claude Code exited", {
  skip: process.platform === "win32" && "POSIX-only fake CLI",
  timeout: 10_000,
}, async (t) => {
  const root = await mkdtemp(join(tmpdir(), "pi-claude-code-exit-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const command = join(root, "claude.mjs");
  const late = `setTimeout(() => console.log(JSON.stringify({ loggedIn: true, subscriptionType: "max" })), 200)`;
  await writeFile(command, `#!/usr/bin/env node
import { spawn } from "node:child_process";
spawn(process.execPath, ["-e", ${JSON.stringify(late)}], { stdio: ["ignore", "inherit", "ignore"] }).unref();
`);
  await chmod(command, 0o755);
  const status = await getClaudeStatus({ ...process.env, PI_CLAUDE_CODE_COMMAND: command });
  assert.equal(status.plan, "max", status.detail);
});
