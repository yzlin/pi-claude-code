// A stand-in for the Claude Code CLI: answers `auth status` and model discovery from a state file. Never uses quota.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const EMAIL = "someone@example.com";
export const row = (value: string, resolvedModel = value) => ({ value, resolvedModel, displayName: value, description: "Test model" });

type State = {
  status?: Record<string, unknown> | string;
  /** What `auth status` prints in a session's worker instead: the server runs in the test's own process. */
  workerStatus?: string;
  models?: ReturnType<typeof row>[] | null;
  /** What a request prints as an error, or as output, before it fails. */
  requestError?: string;
  requestOutput?: string;
};

export const LOGGED_IN = { loggedIn: true, authMethod: "claude.ai", subscriptionType: "max", email: EMAIL, orgName: "Example Org" };

export async function fakeClaude() {
  const root = await mkdtemp(join(tmpdir(), "pi-claude-code-roam-"));
  const command = join(root, "claude.mjs");
  const file = join(root, "state.json");
  let state: State = { status: LOGGED_IN, models: [row("claude-opus-5-5"), row("claude-sonnet-5")] };
  await writeFile(file, JSON.stringify(state));
  await writeFile(
    command,
    `#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
const state = JSON.parse(readFileSync(${JSON.stringify(file)}, "utf8"));
if (process.argv[2] === "auth") {
  const status = process.ppid === ${process.pid} ? state.status : (state.workerStatus ?? state.status);
  process.stdout.write(typeof status === "string" ? status : JSON.stringify(status));
} else if (process.env.ANTHROPIC_BASE_URL) {
  // A request: only these go through the engine's relay.
  if (state.requestOutput) console.log(state.requestOutput); else console.error(state.requestError);
  process.exitCode = 3;
} else {
  if (state.models === null) { console.error("cannot list models for ${EMAIL}"); process.exit(3); }
  for await (const line of createInterface({ input: process.stdin })) {
    const frame = JSON.parse(line);
    if (frame.type === "control_request") console.log(JSON.stringify({ type: "control_response", response: {
      subtype: "success", request_id: frame.request_id, response: { models: state.models } } }));
  }
}
`,
    { mode: 0o755 },
  );
  const before = process.env.PI_CLAUDE_CODE_COMMAND;
  process.env.PI_CLAUDE_CODE_COMMAND = command;
  return {
    root,
    async set(change: State) {
      state = { ...state, ...change };
      await writeFile(file, JSON.stringify(state));
    },
    async close() {
      if (before === undefined) delete process.env.PI_CLAUDE_CODE_COMMAND;
      else process.env.PI_CLAUDE_CODE_COMMAND = before;
      await rm(root, { recursive: true, force: true });
    },
  };
}
