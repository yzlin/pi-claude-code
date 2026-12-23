import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import "../../roam/host.server.ts";
import { resolveClaudeExecutable } from "../../roam/engine/claude-cli.ts";

/** The logged-in account's email and organization, to look for where they must not be. Never print them. */
export async function accountNames(): Promise<string[]> {
  const { stdout } = await promisify(execFile)((await resolveClaudeExecutable(process.env))!, ["auth", "status"]);
  const { email, orgName } = JSON.parse(stdout) as { email?: string; orgName?: string };
  assert.ok(email, "the check knows the account's email");
  return orgName ? [email, orgName] : [email];
}
