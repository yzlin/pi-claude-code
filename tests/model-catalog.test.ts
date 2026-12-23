import assert from "node:assert/strict";
import test from "node:test";
import "../src/host.ts";
import {
  CLAUDE_CODE_MODELS,
  learnModel,
  modelFromDiscovery,
  nativeModel,
  supportsAdaptiveThinking,
  supportsNativeToolChanges,
} from "../roam/engine/model-catalog.ts";

test("fallback catalog matches Claude Code's selectable model families", () => {
  assert.deepEqual(
    CLAUDE_CODE_MODELS.map((model) => model.id),
    [
      "default",
      "claude-opus-5-5",
      "claude-fable-5-1",
      "claude-sonnet-5",
      "claude-haiku-4-5-20251001",
    ],
  );
  assert.equal(nativeModel("default"), "default");
  assert.equal(nativeModel("claude-opus-5-5"), "opus[1m]");
  assert.equal(nativeModel("claude-sonnet-5"), "sonnet");
  assert.equal(supportsNativeToolChanges("default"), true);
  assert.equal(supportsNativeToolChanges("claude-opus-5-5"), true);
  assert.equal(supportsNativeToolChanges("claude-fable-5-1"), true);
  assert.equal(supportsNativeToolChanges("claude-sonnet-5"), false);
});

test("maps discovered aliases to stable canonical Pi model ids", () => {
  const opus = modelFromDiscovery({
    value: "opus[1m]",
    resolvedModel: "claude-opus-5-5[1m]",
    displayName: "Opus (1M context)",
    description: "Opus 5.5 with 1M context",
    supportsEffort: true,
    supportedEffortLevels: ["low", "high", "max"],
    supportsAdaptiveThinking: true,
  });
  assert.equal(opus.id, "claude-opus-5-5");
  assert.equal(opus.name, "Claude Opus 5.5");
  assert.equal(opus.contextWindow, 1_000_000);
  assert.deepEqual(opus.cost, { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 });
  assert.deepEqual(opus.thinkingLevelMap, {
    off: null,
    minimal: null,
    low: "low",
    medium: "medium",
    high: "high",
    xhigh: "xhigh",
    max: "max",
  });

  const future = modelFromDiscovery({
    value: "future",
    resolvedModel: "claude-future-1",
    displayName: "Future",
    description: "A newly available model",
  });
  assert.equal(future.id, "claude-future-1");
  assert.equal(future.cost.input, 0);
});

test("every Claude Code model advertises payload-hook support", () => {
  const builtin = modelFromDiscovery({
    value: "sonnet",
    resolvedModel: "claude-sonnet-5",
    displayName: "Sonnet",
    description: "Efficient",
  });
  const fallback = modelFromDiscovery({
    value: "future",
    resolvedModel: "claude-future-1",
    displayName: "Future",
    description: "A newly available model",
  });
  assert.ok(builtin.cost.input > 0, "expected the builtin path");
  assert.equal(fallback.cost.input, 0, "expected the fallback path");
  for (const model of [builtin, fallback, ...CLAUDE_CODE_MODELS]) {
    assert.equal((model.compat as { supportsPayloadHook?: unknown } | undefined)?.supportsPayloadHook, true, model.id);
  }
});

test("a model received from another process keeps its Claude Code route", () => {
  const model = modelFromDiscovery({
    value: "future-route[1m]",
    resolvedModel: "claude-future-9",
    displayName: "Future",
    description: "Future 9",
    supportsAdaptiveThinking: false,
  });
  // As it arrives over a process boundary, in a process that never ran discovery.
  const received = { ...JSON.parse(JSON.stringify(model)), id: "claude-received-9" };
  received.compat.claudeCode.resolvedModel = "claude-received-9";
  assert.equal(nativeModel(received.id), "claude-received-9");
  learnModel(received);
  assert.equal(nativeModel(received.id), "future-route[1m]");
  assert.equal(supportsAdaptiveThinking(received.id), false);
});
