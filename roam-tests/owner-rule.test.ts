import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { NO_TIME, type PersonId, type SessionId, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import { person } from "@earendil-works/pi-roam/v1/testing";
import { fakeClaude, LOGGED_IN } from "./fake-claude.ts";
import { context, roamWorld } from "./world.ts";

const MANUAL = { kind: "manual" } as const;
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

/** One request's auth, asked for as `session`'s agents do. */
const request = (session: SessionId) =>
  world.hold({ kind: "worker", session }, session as unknown as WorkspaceId, (ref, ctx) => ref.authorize!({}, ctx));
const refused = (session: SessionId) =>
  assert.rejects(request(session), (error: { data?: { message?: { key?: string } } }) => {
    assert.match(JSON.stringify(error, Object.getOwnPropertyNames(error)), /sharedSession|someone who is not an owner/);
    return true;
  });
const role = (who: PersonId, workspace: WorkspaceId | SessionId, rung: "viewer" | "participant" | "editor" | "admin") =>
  world.things.setRole(
    { workspace: workspace as WorkspaceId, party: { kind: "person", person: who }, role: rung, source: MANUAL, by: MANUAL as never },
    context,
  );
const drop = (who: PersonId, workspace: WorkspaceId | SessionId) =>
  world.things.unsetRole({ workspace: workspace as WorkspaceId, party: { kind: "person", person: who } }, context);

it("lets an owner's own session through", async () => {
  assert.equal((await request(await world.session())).auth.apiKey, "external-process");
});

for (const rung of ["participant", "editor", "admin"] as const) {
  it(`refuses while another person is ${rung} of the session, and works again without them`, async () => {
    const session = await world.session();
    const kim = await person(world.server, { name: "Kim" }, context);
    await role(kim.person, session, rung);
    await refused(session);
    await drop(kim.person, session);
    await request(session);
  });
}

it("lets a session through that others can only view", async () => {
  const session = await world.session();
  const kim = await person(world.server, { name: "Viewer" }, context);
  await role(kim.person, session, "viewer");
  await request(session);
});

it("refuses for a role on the place above, and not for one on another session", async () => {
  const [session, other] = [await world.session(), await world.session()];
  const kim = await person(world.server, { name: "Above" }, context);
  await role(kim.person, other, "editor");
  await request(session);
  await refused(other);
  await role(kim.person, world.things.pi, "participant");
  await refused(session);
  await drop(kim.person, world.things.pi);
  await request(session);
});

it("refuses for a role that comes through a group", async () => {
  const session = await world.session();
  const kim = await person(world.server, { name: "Member" }, context);
  const group = await world.things.makeWorkspaceGroup({ workspace: world.things.pi, name: "Team" } as never, context) as never;
  await world.things.addToGroup({ group, person: kim.person, source: MANUAL } as never, context);
  await request(session);
  await world.things.setRole(
    { workspace: session as unknown as WorkspaceId, party: { kind: "group", group }, role: "participant", source: MANUAL, by: MANUAL as never },
    context,
  );
  await refused(session);
});

it("refuses while another person holds only a temporary Admin elevation", async () => {
  const session = await world.session();
  const kim = await person(world.server, { name: "Elevated" }, context);
  const party = { kind: "person", person: kim.person } as const;
  const workspace = session as unknown as WorkspaceId;
  await world.things.elevate({ workspace, party, until: NO_TIME, by: MANUAL } as never, context);
  await refused(session);
  await world.things.takeBack({ workspace, party } as never, context);
  await request(session);
});

it("refuses for a role on the session's agent alone", async () => {
  const session = await world.session();
  const kim = await person(world.server, { name: "Agent only" }, context);
  const places = await world.things.placesIn(session as unknown as WorkspaceId, context);
  const rows = await Promise.all(places.map(({ thing }) => world.things.thing(thing, context)));
  const agent = rows.find((row) => row?.kind === AgentKind.name)!.thing;
  await world.things.setRole(
    {
      workspace: session as unknown as WorkspaceId,
      thing: agent,
      party: { kind: "person", person: kim.person },
      role: "editor",
      source: MANUAL,
      by: MANUAL as never,
    },
    context,
  );
  await refused(session);
});

it("lets a second owner in", async () => {
  const session = await world.session();
  const ann = await person(world.server, { name: "Second owner" }, context);
  await role(ann.person, session, "editor");
  await refused(session);
  await world.things.setOwner({ person: ann.person, owner: true } as never, context);
  await request(session);
});

it("lets only an owner add the provider", async () => {
  const kim = await person(world.server, { name: "Editor", in: [world.things.pi] }, context);
  await assert.rejects(world.addProvider(kim.person), /only an owner/);
  await world.things.unsetRole({ workspace: world.things.pi, party: { kind: "person", person: kim.person } }, context);
});

it("gives people no request auth", async () => {
  await world.hold(world.owner, world.things.pi, async (ref) => assert.equal(ref.authorize, undefined));
});

it("refuses a request while logged out, and notices a new login at once", async () => {
  const session = await world.session();
  await claude.set({ status: { loggedIn: false } });
  await world.hold(world.owner, world.things.pi, async (ref, ctx) => {
    await assert.rejects(ref.refreshModels!({}, ctx));
  });
  await assert.rejects(request(session), /not ready \(loggedOut\)/);
  await claude.set({ status: LOGGED_IN });
  await request(session);
});
