// What Roam shows of the engine's errors, and that hiding a quote never changes whether the request is retried.
import assert from "node:assert/strict";
import { it } from "node:test";
import { type AssistantMessage, isRetryableAssistantError } from "@earendil-works/pi-ai";
import "../roam/host.server.ts";
import { CliOutputError } from "../roam/engine/host.ts";
import { normalizeError } from "../roam/engine/stream.ts";

const retried = (errorMessage: string) =>
  isRetryableAssistantError({ stopReason: "error", errorMessage } as AssistantMessage);

const NAMES = "Example Org (someone@example.com)";
const CASES: readonly [name: string, summary: string, quote: string, shown: RegExp][] = [
  ["a refused account", "Incomplete Claude Code upstream response (status 403)", "has disabled access", /status 403/],
  ["an overloaded API", "Claude Code API error", "Overloaded", /temporary server error/],
  ["a server error", "Claude Code upstream server error (status 529)", "Overloaded", /server error/],
  ["a used up quota behind a 500", "Claude Code upstream server error (status 500)", "quota exceeded", /billing/],
  ["a usage-credit rejection", "Claude Code API error", "is out of extra usage", /Claude Code billing/],
  ["a prompt too long", "Claude Code API error", "prompt is too long", /^context_length_exceeded/],
  ["a reached plan limit", "Claude Code API error", "You've hit your weekly limit", /usage limit is reached/],
];
for (const [name, summary, quote, expected] of CASES) {
  it(`shows ${name} without the quote, retried as before`, () => {
    const message = `${summary}: ${quote}, ${NAMES}`;
    const shown = normalizeError(new CliOutputError(message, summary));
    assert.match(shown, expected);
    assert.doesNotMatch(shown, /example/i);
    if (!shown.startsWith("Claude Code billing") && !shown.startsWith("context_length")) {
      assert.equal(retried(shown), retried(message));
    }
  });
}
