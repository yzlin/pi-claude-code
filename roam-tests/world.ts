import { constants, rmSync } from "node:fs";
import { cp, mkdtemp, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  BACKGROUND_CONTEXT as context,
  type Ctx,
  type PersonId,
  type PiRoamPrincipal,
  type Reference,
  type SessionId,
  sessionOf,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { owner as machineOwner, testServer, thingsStore } from "@earendil-works/pi-roam/v1/testing";
import { type ClaudeCodeId, ClaudeCodeProvider } from "../roam/contract.ts";

export { context };

const folder = await realpath(await mkdtemp(join(tmpdir(), "pi-claude-code-repository-")));
process.on("exit", () => rmSync(folder, { recursive: true, force: true }));
/**
 * What `pi-roam plugin install` is given, without the root's development `node_modules`: Pi Roam there would count as
 * part of the plugin's repository, and the build refuses that. Removed when the test process exits.
 */
export const REPOSITORY = join(folder, "pi-claude-code");
await Promise.all(
  ["package.json", "engine", "roam"].map((name) =>
    cp(resolve(import.meta.dirname, "..", name), join(REPOSITORY, name), {
      recursive: true,
      verbatimSymlinks: true,
      mode: constants.COPYFILE_FICLONE,
    }),
  ),
);

/** A throwaway Pi with the plugin, its owner, and one Claude Code provider the owner added. */
export async function roamWorld() {
  const server = await testServer({ plugins: [REPOSITORY] }, context);
  const owner = await machineOwner(server, context);
  const things = await thingsStore(server.host, context);
  const addProvider = (person: PersonId, workspace: WorkspaceId = things.pi) =>
    server.host.root(async (ctx) => {
      const by = { kind: "person", person } as const;
      const made = await makeThing(await ctx.get(Things, {}), ClaudeCodeProvider, { workspace, name: "Claude Code", input: {}, by }, ctx);
      return made.thing;
    }, context);
  const provider = await addProvider(owner.person);
  return {
    server,
    owner,
    things,
    provider,
    addProvider,
    session: (parent: WorkspaceId = things.pi, input: object = {}): Promise<SessionId> =>
      server.host.root(async (ctx) => {
        const by = { kind: "person", person: owner.person } as const;
        const made = await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, { workspace: parent, name: "S", input: input as never, by }, ctx);
        return sessionOf(made.workspace);
      }, context),
    /** Runs `fn` with the provider held in `workspace` by `principal`. */
    hold: <T>(
      principal: PiRoamPrincipal,
      workspace: WorkspaceId,
      fn: (ref: Reference<typeof ClaudeCodeProvider.contract>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
      thing: ClaudeCodeId = provider,
    ) =>
      server.host.root(
        async (ctx) => fn(await ctx.get(ClaudeCodeProvider.contract, { workspace, thing }), ctx),
        context,
        { principal },
      ),
    close: () => server.close(context),
  };
}
