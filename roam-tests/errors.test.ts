import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { idOf, ThingsList, until, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { AgentConversation, AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { EMAIL, fakeClaude, LOGGED_IN } from "./fake-claude.ts";
import { context, roamWorld } from "./world.ts";

let claude: Awaited<ReturnType<typeof fakeClaude>>;
let world: Awaited<ReturnType<typeof roamWorld>>;
before(async () => {
  claude = await fakeClaude();
  world = await roamWorld();
});
after(async () => {
  await world.close();
  await claude.close();
});

/** What a session shows after a message whose request fails, once `beforeSend` ran. */
async function failedConversation(beforeSend: () => Promise<void>): Promise<string> {
  await claude.set({ status: LOGGED_IN, requestError: undefined, requestOutput: undefined, workerStatus: undefined });
  await world.hold(world.owner, world.things.pi, (ref, ctx) => ref.refreshModels!({}, ctx));
  const session = await world.session(world.things.pi, {
    model: { provider: world.provider, model: "claude-opus-5-5", thinking: "off" },
  });
  return (await world.server.client(world.owner, context)).root(async (ctx) => {
    const things = await ctx.get(ThingsList, { workspace: session as never, kind: AgentKind.name, from: "" });
    const [row] = (await until(things.list, (list) => list.rows.length > 0, within("agent", ctx))).rows;
    const agent = await ctx.get(AgentKind.contract, { workspace: session as never, thing: idOf(AgentKind, row!)! });
    const main = (await until(agent.main, (key) => key !== null, within("main", ctx)))!;
    const feed = await ctx.get(AgentConversation, { session, conversation: main });
    await beforeSend();
    await withTicks(feed, "send")!.submit({ parts: ["hi"], whenBusy: "steer", requestId: uuidv7() }, ctx);
    const view = withTicks(feed, "read")!.view;
    return JSON.stringify(await until(view, (now) => JSON.stringify(now ?? {}).includes('"errorMessage"'), within("error", ctx)));
  }, context);
}

it("says that Claude Code failed without quoting output that names the account", async () => {
  const shown = await failedConversation(() => claude.set({ requestError: `cannot continue for ${EMAIL} (Example Org)` }));
  assert.match(shown, /Claude Code exited before [^"]*\(exit 3\)/);
  assert.doesNotMatch(shown, /example/i);
});

it("does the same when the login check in the session's worker fails", async () => {
  const shown = await failedConversation(() => claude.set({ workerStatus: `broken for ${EMAIL}` }));
  assert.match(shown, /Claude Code status check failed/);
  assert.doesNotMatch(shown, /example/i);
});

it("still recognizes a usage-credit rejection it does not quote", async () => {
  const shown = await failedConversation(() =>
    claude.set({ requestError: `third-party apps now draw from your extra usage, ${EMAIL}` }),
  );
  assert.match(shown, /Claude Code billing/);
  assert.doesNotMatch(shown, /example/i);
});

const failedAnswer = (text: string) =>
  [
    { type: "assistant", error: "unknown", message: { role: "assistant", content: [{ type: "text", text }] } },
    { type: "result", subtype: "success", is_error: true },
  ]
    .map((event) => JSON.stringify(event))
    .join("\n");

it("does not quote a failure Claude Code prints as output", async () => {
  const shown = await failedConversation(() => claude.set({ requestOutput: `Example Org (${EMAIL}) has disabled Claude Code` }));
  assert.match(shown, /Invalid Claude Code stream-json output/);
  assert.doesNotMatch(shown, /example/i);
});

it("does not quote an API error, but says that the usage limit is reached", async () => {
  const shown = await failedConversation(() =>
    claude.set({ requestOutput: failedAnswer(`You've hit your session limit, ${EMAIL} of Example Org`) }),
  );
  assert.match(shown, /usage limit is reached/);
  assert.doesNotMatch(shown, /example/i);
});
