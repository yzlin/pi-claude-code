import type { Model } from "@earendil-works/pi-ai";

/** What the engine needs from the app it runs in. Each adapter supplies it once, before other engine modules load. */
export interface EngineHost {
  /** Pi's built-in Anthropic models, for names, prices and limits. */
  anthropicModels: readonly Model<"anthropic-messages">[];
  /** Path of `inert-mcp.mjs` on disk. */
  inertMcpPath(): string;
  /** Folder Claude Code starts in for a request of this session. */
  cwd(sessionId: string | undefined): string;
  /**
   * Whether errors may quote what the CLI or Anthropic said. It can name the account, so an app that shows errors to people other
   * than the account's owner says no.
   */
  showsCliOutput: boolean;
  /** Registers what to run when a session ends (`undefined`: every session). */
  onSessionCleanup(cleanup: (sessionId?: string) => void): void;
}

let current: EngineHost | undefined;

export function setEngineHost(host: EngineHost): void {
  current = host;
}

export function engineHost(): EngineHost {
  if (!current) throw new Error("Claude Code engine: import the adapter's host module before the engine");
  return current;
}

/** An error whose `message` quotes the CLI or Anthropic; `summary` says the same without the quote. */
export class CliOutputError extends Error {
  readonly summary: string;

  constructor(message: string, summary: string, options?: ErrorOptions) {
    super(message, options);
    this.summary = summary;
  }
}
