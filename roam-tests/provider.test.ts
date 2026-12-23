import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { type Ctx, type PiRoamPrincipal, until } from "@earendil-works/pi-roam/v1";
import type { ModelId } from "@earendil-works/pi-roam/v1/providers";
import { ModelDefinitions } from "@earendil-works/pi-roam/v1/server/providers";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { ClaudeCodeProvider } from "../roam/contract.ts";
import { EMAIL, fakeClaude, LOGGED_IN, row } from "./fake-claude.ts";
import { context, roamWorld } from "./world.ts";

let claude: Awaited<ReturnType<typeof fakeClaude>>;
let world: Awaited<ReturnType<typeof roamWorld>>;
beforeEach(async () => {
  claude = await fakeClaude();
});
afterEach(async () => {
  await world.close();
  await claude.close();
});

type Held = Parameters<Parameters<typeof world.hold>[2]>[0];
const asOwner = <T>(fn: (ref: Held, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => world.hold(world.owner, world.things.pi, fn);
const ids = (list: { rows: readonly { model: string }[] }) => list.rows.map(({ model }) => model).sort();

it("lists the models Claude Code reports, and a changed list after Refresh", async () => {
  world = await roamWorld();
  await asOwner(async (ref, ctx) => {
    await until(ref.modelsRefreshedAt!, ({ kind }) => kind === "refreshed", within("discovery", ctx));
    await until(ref.models!, (list) => ids(list).join() === "claude-opus-5-5,claude-sonnet-5", within("models", ctx));
    await claude.set({ models: [row("claude-opus-5-5"), row("new-route[1m]", "claude-brand-new-9")] });
    await ref.refreshModels!({}, ctx);
    await until(ref.models!, (list) => ids(list).join() === "claude-brand-new-9,claude-opus-5-5", within("new models", ctx));
  });
});

it("gives the worker a definition that carries the model's Claude Code route", async () => {
  await claude.set({ models: [{ ...row("new-route[1m]", "claude-brand-new-9"), future: { shape: 1 } } as never] });
  world = await roamWorld();
  await asOwner((ref, ctx) => ref.refreshModels!({}, ctx));
  const { found, missing } = await world.server.host.root(async (ctx) => {
    const source = (await world.server.host.registry(ModelDefinitions, ctx)).value.get(ClaudeCodeProvider.name)!.value;
    return {
      found: (await source.definition(world.provider, "claude-brand-new-9" as ModelId, ctx)) as any,
      missing: await source.definition(world.provider, "no-such-model" as ModelId, ctx),
    };
  }, context);
  assert.equal(found.compat.claudeCode.value, "new-route[1m]");
  assert.equal(missing, undefined);
});

for (const [name, change, expected] of [
  ["ready with its plan", { status: LOGGED_IN }, { kind: "ready", plan: "max" }],
  ["logged in without a plan", { status: { loggedIn: true, email: EMAIL } }, { kind: "noPlan" }],
  ["logged out", { status: { loggedIn: false } }, { kind: "loggedOut" }],
  ["a failed check", { status: `broken for ${EMAIL}` }, { kind: "failed" }],
] as const) {
  it(`shows ${name}, never the account`, async () => {
    await claude.set(change);
    world = await roamWorld();
    await asOwner(async (ref, ctx) => {
      assert.deepEqual(await until(ref.login!, ({ kind }) => kind !== "checking", within("the login", ctx)), expected);
      assert.equal(ref.info!.value.status, expected.kind === "ready" ? "signedIn" : "signInAgain");
      assert.doesNotMatch(JSON.stringify([ref.login!.value, ref.info!.value]), /example/i);
    });
  });
}

it("shows a missing Claude Code", async () => {
  process.env.PI_CLAUDE_CODE_COMMAND = `${claude.root}/missing`;
  world = await roamWorld();
  await asOwner(async (ref, ctx) => {
    assert.deepEqual(await until(ref.login!, ({ kind }) => kind !== "checking", within("the login", ctx)), { kind: "notInstalled" });
  });
});

it("keeps the last models when a refresh fails, and says so without the CLI's output", async () => {
  world = await roamWorld();
  await asOwner(async (ref, ctx) => {
    await ref.refreshModels!({}, ctx);
    await claude.set({ models: null });
    await assert.rejects(ref.refreshModels!({}, ctx), (error: Error) => !error.message.includes(EMAIL));
    const { catalog } = await until(ref.info!, (info) => info.catalog.kind === "failed", within("the failure", ctx));
    assert.doesNotMatch(JSON.stringify(catalog), /example/i);
    await until(ref.models!, (list) => ids(list).join() === "claude-opus-5-5,claude-sonnet-5", within("the models", ctx));
  });
});

it("does not warm the prompt cache unless asked, and keeps the setting", async () => {
  world = await roamWorld();
  await asOwner(async (ref, ctx) => {
    assert.deepEqual(ref.promptCache!.value, { retention: "short", warm: false });
    assert.deepEqual(await ref.setPromptCache!({ warm: true }, ctx), { retention: "short", warm: true });
  });
});
