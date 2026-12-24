// The provider's Settings in a real browser, on a throwaway Roam server with the real Claude Code. Sends no request.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { it } from "node:test";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { DESKTOP, openPage, owner, thingsStore } from "@earendil-works/pi-roam/v1/testing";
import { ClaudeCodeProvider } from "../../roam/contract.ts";
import { accountNames } from "./account.ts";
import { context, REPOSITORY } from "../world.ts";

it("shows the login, the plan and the models, and never the account", { timeout: 120_000 }, async () => {
  const path = process.env.SETTINGS_SHOT ?? join(tmpdir(), "pi-verify/claude-code-roam-plugin/settings.png");
  await mkdir(dirname(path), { recursive: true });
  const page = await openPage({ plugins: [REPOSITORY], as: owner, viewport: DESKTOP }, context);
  try {
    const { pi } = await thingsStore(page.server.host, context);
    const { thing } = await page.server.host.root(
      async (ctx) =>
        makeThing(await ctx.get(Things, {}), ClaudeCodeProvider, {
          workspace: pi, name: "Claude Code", input: {}, by: { kind: "person", person: page.as.person },
        }, ctx),
      context,
    );
    await page.open(`/w/${pi}/t/${thing}/settings`);
    await page.browser.wait(`document.querySelector('[data-claude-code-login="ready"]') !== null`);
    // Until the first list came, the page shows the engine's built-in models.
    await page.browser.wait(`/Models last refreshed/.test(document.body.innerText) && !/Not yet/.test(document.body.innerText)`);
    const text = await page.browser.text("body");
    await page.browser.screenshot(path);
    console.log("screenshot:", path);
    assert.ok(!(await accountNames()).some((name) => text.includes(name)), "the page shows the account");
    assert.match(text, /Logged in \(.+ plan\)/);
    assert.match(text, /Refresh models/);
  } finally {
    await page.close(context);
  }
});
