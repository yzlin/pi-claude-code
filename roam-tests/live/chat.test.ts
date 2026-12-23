// LIVE: spends a little Claude quota. One session with two turns and several tool calls, on a throwaway Roam server.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { type FolderPath, idOf, ThingsList, until, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { accountNames } from "./account.ts";
import type { ConversationView, EntryRecord } from "@earendil-works/pi-roam/v1/web";
import { context, roamWorld } from "../world.ts";

const entriesOf = (view: unknown) => ((view as ConversationView | null)?.entries ?? []) as readonly EntryRecord[];
const messagesOf = (view: unknown) => entriesOf(view).flatMap((entry) => entry.model ?? []);
const answers = (view: unknown) => messagesOf(view).filter((m) => m.role === "assistant" && m.stopReason !== "toolUse");

it("chats on a discovered model, with tools in the session's folder, over two turns", { timeout: 170_000 }, async () => {
  assert.equal(process.env.PI_CLAUDE_CODE_ALLOW_USAGE_CREDITS, undefined, "the usage-credit guard is on");
  const world = await roamWorld();
  try {
    const folder = join(world.server.home, "project") as FolderPath;
    const [first, second] = [`first-${randomUUID()}`, `second-${randomUUID()}`];
    await mkdir(folder);
    await writeFile(join(folder, "one.txt"), first);
    await writeFile(join(folder, "two.txt"), second);
    const model = await world.hold(world.owner, world.things.pi, async (ref, ctx) => {
      await until(ref.modelsRefreshedAt!, ({ kind }) => kind === "refreshed", within("discovery", ctx));
      const { rows } = await until(ref.models!, (list) => list.rows.length > 0, within("models", ctx));
      console.log("discovered models:", rows.map((row) => row.model).join(", "));
      const wanted = process.env.LIVE_MODEL ?? "haiku";
      return (rows.find((row) => row.model.includes(wanted)) ?? rows[0]!).model;
    });
    console.log("model:", model);
    const machine = await world.server.host.root(async (ctx) => {
      const one = await ctx.get(OneThing, { kind: ThisDevice.name });
      return (await until(one.thing, (thing) => thing !== "", within("device", ctx))) as MachineId;
    }, context);
    const session = await world.session(world.things.pi, {
      model: { provider: world.provider, model, thinking: "off" },
      location: { kind: "folder", location: { machine, folder } },
    });
    const partials = new Set<string>();
    const messages = await (await world.server.client(world.owner, context)).root(async (ctx) => {
      const things = await ctx.get(ThingsList, { workspace: session as never, kind: AgentKind.name, from: "" });
      const [row] = (await until(things.list, (list) => list.rows.length > 0, within("agent", ctx))).rows;
      const agent = await ctx.get(AgentKind.contract, { workspace: session as never, thing: idOf(AgentKind, row!)! });
      const main = (await until(agent.main, (key) => key !== null, within("main", ctx)))!;
      const feed = await ctx.get(AgentConversation, { session, conversation: main });
      const turn = async (text: string, count: number) => {
        await withTicks(feed, "send")!.submit({ parts: [text], whenBusy: "steer", requestId: uuidv7() }, ctx);
        return until(
          withTicks(feed, "read")!.view,
          (view) => {
            const { entries: _, ...live } = (view ?? {}) as Record<string, unknown>;
            partials.add(JSON.stringify(live));
            return answers(view).length >= count;
          },
          ctx,
        );
      };
      await turn(
        "Read the relative path one.txt with the read tool, then two.txt with the read tool. State the exact contents of both, " +
          "followed by the numbers one to two hundred in words, comma separated.",
        1,
      );
      return messagesOf(
        await turn(
          "Now use the write tool to create the relative path three.txt holding the contents of two.txt you read before, " +
            "without reading it again. Then answer: done.",
          2,
        ),
      );
    }, context);
    const said = messages.filter((m) => m.role === "assistant");
    const results = messages.filter((m) => m.role === "toolResult");
    const limits = said.flatMap((m) => m.diagnostics ?? []).filter((d) => d.type === "claude-code.rate-limit");
    for (const m of said) console.log("answer:", m.stopReason, m.errorMessage ?? "", JSON.stringify(m.usage));
    for (const m of results) console.log("tool:", m.toolName, m.isError ? "failed" : "ok", JSON.stringify(m.content).slice(0, 160));
    console.log("rate limit:", JSON.stringify(limits.map((d) => d.details)));
    const partial = [...partials].filter((p) => p.includes("one, two, three") && !/two hundred"/.test(p)).length;
    console.log("partial answers seen:", partial, "of", partials.size, "live updates");
    const [reply, done] = said.filter((m) => m.stopReason !== "toolUse");
    assert.equal(reply?.stopReason, "stop");
    assert.equal(done?.stopReason, "stop");
    assert.ok(JSON.stringify(reply?.content).includes(first) && JSON.stringify(reply?.content).includes(second), "read both files");
    assert.equal((await readFile(join(folder, "three.txt"), "utf8")).trim(), second);
    assert.ok(results.length >= 3 && results.every((m) => !m.isError), "at least three tool calls, none failed");
    assert.ok(partial > 0, "the answer streamed");
    const saved = JSON.stringify(messages);
    assert.ok(!(await accountNames()).some((name) => saved.includes(name)), "the session holds the account's email or organization");
    assert.ok(
      limits.length > 0 && limits.every((d) => (d.details as { isUsingOverage?: boolean }).isUsingOverage !== true),
      "no usage credits",
    );
  } finally {
    await world.close();
  }
});
