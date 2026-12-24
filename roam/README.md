# Claude Code

Use your Claude Pro or Max plan in Pi Roam. Requests go through the official Claude Code CLI on the computer that runs
your Pi. Roam keeps the conversation and runs the tools; Claude Code only talks to the model.

> [!WARNING]
> Anthropic may change how `claude -p` is billed, or treat these requests as third-party use. The plugin stops with an
> error once Claude Code reports that a response was charged to usage credits, but that response is already charged.

## Install

You need Pi Roam 1.10 or later, and Claude Code logged in on the same computer:

```sh
npm install -g @anthropic-ai/claude-code
claude auth login
```

The plugin is not published yet, so install it from a checkout of this repository. A git or npm source does not work,
because Roam would not install the engine's dependencies:

```sh
cd pi-claude-code
bun install --cwd engine --frozen-lockfile --production --ignore-scripts
pi-roam plugin install "$PWD"
```

Then, as an owner of the Pi, add **Claude Code** to a place and pick one of its models in a session.

## Settings

Settings shows Claude Code's login with the next step when it is not ready, the models it lists, and a Refresh. The
plugin never reads or stores your credentials, and never shows the account's email or organization. Errors in a session
leave out the words of Claude Code and Anthropic, because they can name the account; run `claude` in a terminal to see
them. The login is checked every few minutes, and the models once a day.

**Keep cache warm** is off by default, because warming sends requests that use your plan.

The environment variables of the [Pi extension](../README.md#configuration) apply here too, set where Pi Roam starts.
Without `PI_CLAUDE_CODE_COMMAND`, the plugin looks for `claude` on the `PATH` and then in its usual install folders.

## Who can use it

The plan belongs to the person logged in on the computer, so:

- Only an owner of the Pi can add the provider.
- A session can use it only while nobody but an owner can send messages there. A role on the session, on a place above
  it, through a group, or a temporary elevation all count. People who can only view do not.
- When someone who is not an owner can send, each request is refused with the reason. It works again once their access
  is gone.

**One gap remains.** Roam's agent to agent tools let the agent of another session message yours, and yours then answers
on your plan. If other people have sessions in your Pi, open **Agent to agent** in your session's Settings and set
**Messages from other sessions** to **Only replies to its own messages** (the default in a Private session).

## Limits

- Roam's plugin API is alpha, so an update of Roam can break this plugin.
- Claude Code starts in the session's folder when that folder is on this computer, and otherwise in a temporary folder.
  The tools always run where Roam runs them.
