import { claudeCodePlugin } from "./plugin.ts";

export const messages = claudeCodePlugin.messages({
  en: {
    title: "Claude Code",
    login: "Claude login",
    checking: "Checking…",
    ready: (plan: string) => `Logged in (${plan} plan)`,
    noPlan: "No Claude plan",
    loggedOut: "Not logged in",
    notInstalled: "Not installed",
    failed: "Could not check",
    noPlanHelp: "Claude Code is logged in without a Claude plan. Run `claude auth login` on this computer and choose your Claude account.",
    loggedOutHelp: "Run `claude auth login` in a terminal on this computer, then press Refresh.",
    notInstalledHelp:
      "Install Claude Code on this computer with `npm install -g @anthropic-ai/claude-code`, then press Refresh. If it is installed somewhere unusual, set PI_CLAUDE_CODE_COMMAND.",
    failedHelp: "Run `claude auth status` in a terminal on this computer to see what is wrong, then press Refresh.",
    ownerOnly: "Works only in sessions where nobody but an owner of this Pi can send messages.",
    sharedSession:
      "Claude Code uses the owner's personal Claude plan, so it is off in this session: someone who is not an owner can send messages here. Choose another model, or remove their access.",
    ownerMakes: "Only an owner of this Pi can add Claude Code, because it uses the plan logged in on this computer.",
    agentsOnly: "Only a session's agents can send requests through Claude Code.",
    modelsFailed: "Claude Code did not list its models.",
    terminalLogin: "Claude Code manages its own login. Run `claude auth login` in a terminal on this computer.",
  },
});
