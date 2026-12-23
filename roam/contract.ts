import { editor, type IdOf, lit, obj, type Static, str, union } from "@earendil-works/pi-roam/v1";
import { ModelProvider } from "@earendil-works/pi-roam/v1/providers";
import { claudeCodePlugin } from "./plugin.ts";

/** What Claude Code on this computer says about its login. Never holds the account's email or organization. */
export const Login = union([
  obj({ kind: lit("checking") }),
  obj({ kind: lit("ready"), plan: str() }),
  obj({ kind: lit("noPlan") }),
  obj({ kind: lit("loggedOut") }),
  obj({ kind: lit("notInstalled") }),
  obj({ kind: lit("failed") }),
]);
export type Login = Static<typeof Login>;

/** Claude Code as a model provider. Only an owner can make one (`server.ts`), and `access.ts` decides who may use it. */
export const ClaudeCodeProvider = claudeCodePlugin.thing("provider", {
  implements: ModelProvider,
  version: 1,
  make: { atLeast: editor, for: "people" },
  state: { login: Login },
  ticks: {},
  input: obj({}),
});
export type ClaudeCodeId = IdOf<typeof ClaudeCodeProvider>;
