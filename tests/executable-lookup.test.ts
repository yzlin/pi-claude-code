import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import "../src/host.ts";
import { resolveClaudeExecutable } from "../roam/engine/claude-cli.ts";

const skip = process.platform === "win32" ? "POSIX install folders" : false;

async function home(t: TestContext): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "pi-claude-code-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

async function install(path: string): Promise<string> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, "#!/bin/sh\n", { mode: 0o755 });
  return path;
}

test("finds Claude Code in its install folder when PATH lacks it", { skip }, async (t) => {
  const HOME = await home(t);
  const installed = await install(join(HOME, ".local/bin/claude"));
  assert.equal(await resolveClaudeExecutable({ HOME, PATH: join(HOME, "empty") }), installed);
});

test("prefers the one on PATH over the install folder", { skip }, async (t) => {
  const HOME = await home(t);
  await install(join(HOME, ".local/bin/claude"));
  const onPath = await install(join(HOME, "bin/claude"));
  assert.equal(await resolveClaudeExecutable({ HOME, PATH: join(HOME, "bin") }), onPath);
});

test("never replaces an explicit command with another installation", { skip }, async (t) => {
  const HOME = await home(t);
  await install(join(HOME, ".local/bin/claude"));
  const env = { HOME, PATH: join(HOME, "empty"), PI_CLAUDE_CODE_COMMAND: "claude" };
  assert.equal(await resolveClaudeExecutable(env), undefined);
});
