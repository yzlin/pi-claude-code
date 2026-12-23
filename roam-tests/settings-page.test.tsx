import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, constant } from "@earendil-works/pi-roam/v1";
import { ModelRows } from "@earendil-works/pi-roam/v1/server/providers";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standIn, standInRows, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { PageView, usePageView } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { ClaudeCodeProvider, type Login } from "../roam/contract.ts";
import claudeCodeWeb from "../roam/web.tsx";

const pi = ids.workspace("pi");
const provider = ids.thing("c1", ClaudeCodeProvider);

function Page() {
  return <PageView current page={usePageView()} />;
}

let page: PageStandIns;
afterEach(() => page.close(context));

async function open(first: Login, ticks: readonly string[] = ["read", "manage"]) {
  const login = standInValue<Login>(first);
  const models = standInRows("models", ModelRows, []);
  let refreshes = 0;
  page = await pageStandIns(
    {
      tree: {
        workspace: pi,
        kind: ids.kind("pi.things.pi"),
        name: "Root",
        things: [{ thing: provider, kind: ClaudeCodeProvider.name, name: "Claude Code", ticks: ticks as never }],
      },
      serve: [
        models,
        standIn(ClaudeCodeProvider, ({ self, answer }) => ({
          authorize: (args, ctx) => answer("authorize", args, ctx),
          signInAgain: (args, ctx) => answer("signInAgain", args, ctx),
          setPromptCache: (args, ctx) => answer("setPromptCache", args, ctx),
          login: login.watch(self),
          info: constant({
              providerType: "claude-code" as never,
              providerName: "Claude Code",
              method: "oauth" as const,
              status: "signedIn" as const,
              catalog: { kind: "listed" as const },
            }),
          models: models.list(self, "models").value,
          modelsRefreshedAt: constant({ kind: "never" as const }),
          promptCache: constant({ retention: "short" as const, warm: false }),
          refreshModels: async () => {
            refreshes++;
            return null;
          },
        })) as never,
      ],
      builtIns: ["things", "providers", "mentions"],
      facets: [{ name: "yzlin.claudecode", facet: claudeCodeWeb }],
      address: `/w/${pi}/t/${provider}/settings`,
    },
    context,
  );
  page.render(<Page />);
  return { login, refreshes: () => refreshes };
}

/** The login row, once it says `login`: the header repeats the state. */
async function loginRow(login: Login, state: RegExp): Promise<string> {
  const row = await waitFor(() => {
    const found = document.querySelector(`[data-claude-code-login="${login.kind}"]`);
    assert.ok(found !== null);
    return found.textContent ?? "";
  });
  assert.match(row, state);
  return row;
}

const STATES: readonly [Login, RegExp, RegExp | undefined][] = [
  [{ kind: "ready", plan: "max" }, /Logged in \(max plan\)/, undefined],
  [{ kind: "loggedOut" }, /Not logged in/, /claude auth login/],
  [{ kind: "noPlan" }, /No Claude plan/, /choose your Claude account/],
  [{ kind: "notInstalled" }, /Not installed/, /npm install -g @anthropic-ai\/claude-code/],
  [{ kind: "failed" }, /Could not check/, /claude auth status/],
];
for (const [login, state, help] of STATES) {
  it(`shows ${login.kind} with its next step`, async () => {
    await open(login);
    const row = await loginRow(login, state);
    if (help) assert.match(row, help);
    // Only some built-in plugins load here, so they miss registries of others. Nothing of this plugin may be missing.
    const errors = page.errors.filter((error) => !(JSON.stringify(error).includes("registry_undeclared") && !JSON.stringify(error).includes("claudecode")));
    assert.deepEqual(errors, []);
  });
}

it("follows a login made in a terminal", async () => {
  const { login } = await open({ kind: "loggedOut" });
  await loginRow({ kind: "loggedOut" }, /Not logged in/);
  login.set({ kind: "ready", plan: "pro" });
  await loginRow({ kind: "ready", plan: "pro" }, /Logged in \(pro plan\)/);
});

it("refreshes on request, and offers it only to those who manage", async () => {
  const { refreshes } = await open({ kind: "ready", plan: "max" });
  await page.user.click(await page.screen.findByRole("button", { name: /refresh/i }));
  await waitFor(() => assert.equal(refreshes(), 1));
  page.behavior.setTicks(provider, ["read"]);
  await waitFor(() => assert.ok(page.screen.queryByRole("button", { name: /refresh/i }) === null));
});
