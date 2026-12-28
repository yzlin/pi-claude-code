import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import "../src/host.ts";
import { discoverClaudeModels, getClaudeStatus, runClaudeRequest } from "../engine/claude-cli.ts";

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

/** A CLI that is signed in and otherwise exits without reading, on a computer so busy that the host writes to it late. */
async function exitsBeforeInput(t: TestContext, afterSeconds: number): Promise<NodeJS.ProcessEnv> {
  const root = await mkdtemp(join(tmpdir(), "pi-claude-code-exit-"));
  const command = join(root, "claude");
  await writeFile(command, `#!/bin/sh
if [ "$1" = auth ]; then echo '{"loggedIn":true,"subscriptionType":"max"}'; exit 0; fi
sleep ${afterSeconds}; exit 3
`);
  await chmod(command, 0o755);
  const { spawn } = childProcess;
  childProcess.spawn = ((...args: Parameters<typeof spawn>) => {
    const child = spawn(...args);
    if (args[1].includes("stream-json")) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
    return child;
  }) as typeof spawn;
  syncBuiltinESMExports();
  t.after(async () => {
    childProcess.spawn = spawn;
    syncBuiltinESMExports();
    await rm(root, { recursive: true, force: true });
  });
  return { ...process.env, PI_CLAUDE_CODE_COMMAND: command };
}

// Without a listener on the input, the failed write is an uncaught EPIPE, which ends the host.
test("model discovery reports a CLI that exits before it reads its input", {
  skip: process.platform === "win32" && "POSIX-only fake CLI",
  timeout: 10_000,
}, async (t) => {
  const env = await exitsBeforeInput(t, 0);
  await assert.rejects(discoverClaudeModels(env), /model discovery failed/);
});

test("a request reports a CLI that exits before it reads its input", {
  skip: process.platform === "win32" && "POSIX-only fake CLI",
  timeout: 10_000,
}, async (t) => {
  const env = await exitsBeforeInput(t, 1);
  // Too much for the pipe, and too little for a write to wait: the writes fail after the host went on.
  const content = [{ type: "text", text: "x".repeat(1_000) }];
  const frames = [
    ...Array.from({ length: 80 }, () => ({ type: "assistant" as const, message: { role: "assistant" as const, content } })),
    { type: "user" as const, message: { role: "user" as const, content } },
  ];
  await assert.rejects(runClaudeRequest({ model: "sonnet", frames, systemPrompt: "", manifest: [], extraBody: {}, env }), /exit 3/);
});

/** Claude Code was there for the login check, and cannot be started after it, as during an update. */
async function goneAfterLoginCheck(t: TestContext): Promise<NodeJS.ProcessEnv> {
  const env = await exitsBeforeInput(t, 0);
  const request = { model: "sonnet", frames: [], systemPrompt: "", manifest: [], extraBody: {}, env };
  await assert.rejects(runClaudeRequest(request), /exit 3/);
  await writeFile(env.PI_CLAUDE_CODE_COMMAND!, "#!/missing/sh\n");
  return env;
}

test("model discovery reports a CLI that cannot be started", {
  skip: process.platform === "win32" && "POSIX-only fake CLI",
  timeout: 10_000,
}, async (t) => {
  await assert.rejects(discoverClaudeModels(await goneAfterLoginCheck(t)), /ENOENT/);
});

test("a request reports a CLI that cannot be started, and ends", {
  skip: process.platform === "win32" && "POSIX-only fake CLI",
  timeout: 10_000,
}, async (t) => {
  const env = await goneAfterLoginCheck(t);
  const frames = [{ type: "user" as const, message: { role: "user" as const, content: [{ type: "text", text: "one" }] } }];
  await assert.rejects(runClaudeRequest({ model: "sonnet", frames, systemPrompt: "", manifest: [], extraBody: {}, env }), /ENOENT/);
});
