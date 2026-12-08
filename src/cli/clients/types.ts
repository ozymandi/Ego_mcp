// Shape shared by the per-client modules used by `setup` and `doctor`.

export type Profile = "core" | "design" | "architecture" | "full";

/** The copy setup registers: paths of the package or clone it runs from. */
export interface Copy {
  /** node executable to put in client configs */
  node: string;
  /** absolute path to dist/server.js */
  server: string;
  /** absolute path to the skills folder (holds figma-mcp/) */
  skillsRoot: string;
  /** absolute path to skills/figma-mcp */
  skillDir: string;
}

export interface Edit {
  /** file or target the edit applies to */
  target: string;
  /** one-line human summary, e.g. 'add mcp_servers.gemma_figma' */
  summary: string;
  /** old -> new values worth showing, already free of secrets */
  details?: string[];
  /** performs the edit; called only after confirmation */
  apply(): Promise<void> | void;
  /** file to back up before apply (absent for CLI-driven or link edits) */
  backup?: string;
  /** asks a separate confirmation even with --yes (replacing a real folder) */
  risky?: boolean;
  /** cannot be done automatically: printed for the user to run */
  manual?: boolean;
}

export interface Inspection {
  /** client is installed on this machine */
  found: boolean;
  /** where we looked (config file or folder) */
  where: string;
  /** server entry: points to this copy, another copy, or absent */
  server: "current" | "other" | "missing" | "n/a";
  /** dist/server.js the client points to, when registered */
  serverPath?: string;
  /** skill link state */
  skill: "current" | "other" | "missing" | "n/a";
  notes: string[];
}

export interface ClientModule {
  id: string;
  label: string;
  inspect(copy: Copy): Inspection;
  /** edits needed to register this copy; empty when up to date */
  plan(copy: Copy, profile: Profile | undefined): Edit[];
  /** text printed after applying (e.g. a prompt path), optional */
  after?(copy: Copy): string[];
}
