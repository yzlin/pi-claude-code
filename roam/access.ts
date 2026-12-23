// Who may spend the plan logged in on this computer: sessions where only owners of this Pi can send.
import {
  AllPeople,
  type Ctx,
  callerKeyOf,
  forbidden,
  type Host,
  type PersonId,
  type PiRoamPrincipal,
  type SessionId,
  until,
} from "@earendil-works/pi-roam/v1";
import { OwnerAccess, People, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { messages } from "./messages.ts";

export async function isOwner(person: PersonId, ctx: Ctx<PiRoamPrincipal>): Promise<boolean> {
  return (await ctx.get(OwnerAccess, { callerKey: callerKeyOf({ kind: "person", person }) })).owner.value;
}

/**
 * Everyone in this Pi who is not an owner. `RolePersons` would be cheaper, but leaves out a person who holds only a
 * temporary elevation. Roam shows the whole list to owners alone, so it is read as the machine's owner; only read.
 */
async function othersIn(host: Host<PiRoamPrincipal>, ctx: Ctx<PiRoamPrincipal>): Promise<PersonId[]> {
  const { person, name } = await (await ctx.get(People, {})).owner({}, ctx);
  return host.root(
    async (as) => {
      const { rows, moreAfter } = await until((await as.get(AllPeople, {})).list, () => true, as);
      // Never decided from part of the list.
      if (moreAfter) throw new Error("claude-code: Roam gave only part of its list of people");
      return rows.filter(({ owner }) => !owner).map((row) => row.person);
    },
    ctx,
    { principal: { kind: "person", person, name } },
  );
}

/** Refuses the request `ctx` makes unless it comes from the agents of a session only owners can send to. */
export async function requireOwnersSession(host: Host<PiRoamPrincipal>, ctx: Ctx<PiRoamPrincipal>): Promise<void> {
  if (ctx.principal?.kind !== "worker") {
    throw forbidden("claude-code: only a session's agents send requests", { message: messages.message("agentsOnly") });
  }
  const session: SessionId = ctx.principal.session;
  const canSend = await Promise.all(
    (await othersIn(host, ctx)).map(async (person) => {
      // Whatever gives it to them: a role here, on a place above or through a group, or an elevation.
      const callerKey = callerKeyOf({ kind: "person", person });
      const answer = (await ctx.get(SessionAccess, { session, callerKey })).answer.value;
      return answer?.ticks.includes("send") === true;
    }),
  );
  if (canSend.includes(true)) {
    throw forbidden("claude-code: someone who is not an owner can send in this session", {
      message: messages.message("sharedSession"),
    });
  }
}
