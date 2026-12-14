/**
 * `voyagier mcp install <client>` — wire an AI client to the remote Voyagier
 * MCP server in one step (VOY-2043). Clients: Claude Code, Cursor, Claude
 * Desktop, VS Code (Copilot), Windsurf, Gemini CLI, Codex CLI.
 *
 * Voyagier runs a hosted MCP server at https://mcp.voyagier.com/api/mcp
 * (streamable HTTP, Personal Access Token as a Bearer header). Pointing a
 * client at it is otherwise a hand-edited JSON exercise, and every client
 * keeps its config in a different place with a slightly different entry shape.
 * This command resolves the path, merges the `voyagier` entry into whatever is
 * already there, and leaves every other server untouched.
 *
 * Design constraints:
 *   - READ-MERGE-WRITE. The config files below belong to the user and usually
 *     hold other servers. We parse, set exactly one key under `mcpServers`,
 *     and re-serialize. An unparseable existing file aborts the run — never
 *     overwrite something we could not read. Codex's config.toml is text:
 *     one `[mcp_servers.voyagier]` section is spliced in and the rest of the
 *     file, comments included, is left byte-for-byte.
 *   - The token is written INTO the config file (that is the point) but is
 *     never printed. Every stdout/stderr rendering goes through maskToken().
 *   - Path resolution is a pure function of an injected environment
 *     (home/cwd/platform), so specs can point it at a temp dir.
 *
 * Surface:
 *   voyagier mcp install <claude-code|cursor|claude-desktop|vscode|windsurf|gemini|codex>
 *     [--global] [--project] [--token <pat>] [--dry-run] [--json]
 */
import { Command } from "commander";
import chalk from "chalk";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { homedir } from "os";
import { dirname, join, posix, win32 } from "path";
import { TomlError, parse as parseToml } from "smol-toml";
import { getToken } from "../config.js";
import { CliError, CliErrorCode, authFailedMessage } from "../errors.js";
import { jsonOutput } from "../output.js";

/** The hosted MCP endpoint every HTTP-capable client is pointed at. */
export const MCP_ENDPOINT = "https://mcp.voyagier.com/api/mcp";

/** The key our entry occupies under `mcpServers`. */
export const SERVER_KEY = "voyagier";

export type ClientId =
  | "claude-code"
  | "cursor"
  | "claude-desktop"
  | "vscode"
  | "windsurf"
  | "gemini"
  | "codex";
export type Scope = "project" | "global";

export const CLIENT_IDS: readonly ClientId[] = [
  "claude-code",
  "cursor",
  "claude-desktop",
  "vscode",
  "windsurf",
  "gemini",
  "codex",
] as const;

/**
 * Where the command reads its notion of "the machine" from. Injected rather
 * than read inline so specs can resolve paths inside a temp dir, including the
 * per-platform Claude Desktop locations, on any host OS.
 */
export interface InstallEnv {
  home: string;
  cwd: string;
  platform: string;
  /** `%APPDATA%` on Windows; ignored elsewhere, and when relative. */
  appData?: string;
  /** `$XDG_CONFIG_HOME` on macOS/Linux (Windsurf honors it); ignored elsewhere, and when relative. */
  xdgConfigHome?: string;
  /** `$COPILOT_HOME` — relocates the Copilot user config VS Code reads. Ignored when relative. */
  copilotHome?: string;
  /** `$CODEX_HOME` — relocates Codex's `~/.codex` directory. Ignored when relative. */
  codexHome?: string;
}

export function currentInstallEnv(): InstallEnv {
  return {
    home: homedir(),
    cwd: process.cwd(),
    platform: process.platform,
    appData: process.env.APPDATA,
    xdgConfigHome: process.env.XDG_CONFIG_HOME,
    copilotHome: process.env.COPILOT_HOME,
    codexHome: process.env.CODEX_HOME,
  };
}

/**
 * An environment-supplied directory override (`APPDATA`, `XDG_CONFIG_HOME`,
 * `COPILOT_HOME`, `CODEX_HOME`), or undefined when it is unset, blank or relative — all of
 * which fall back to the home-directory default. The XDG spec requires
 * `XDG_CONFIG_HOME` to be absolute and says to treat a relative value as
 * invalid; the same rule applies to the others because a --global install
 * must never land inside the current project without the project-scope
 * warning. `CODEX_HOME` follows the same rule. Absoluteness is judged by
 * the target platform's rules, so a Windows path is checked as a Windows path
 * even in a spec on Linux.
 */
function envDir(value: string | undefined, platform: string): string | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  const isAbsolute = platform === "win32" ? win32.isAbsolute : posix.isAbsolute;
  return isAbsolute(value) ? value : undefined;
}

export type ServerEntry = Record<string, unknown>;

/** The `%APPDATA%` directory on Windows, with the roaming default as fallback. */
function windowsAppData(env: InstallEnv): string {
  return envDir(env.appData, env.platform) ?? join(env.home, "AppData", "Roaming");
}

/** `$XDG_CONFIG_HOME`, or the `~/.config` default. */
function xdgConfigHome(env: InstallEnv): string {
  return envDir(env.xdgConfigHome, env.platform) ?? join(env.home, ".config");
}

/** `$COPILOT_HOME`, or the `~/.copilot` default. */
function copilotHome(env: InstallEnv): string {
  return envDir(env.copilotHome, env.platform) ?? join(env.home, ".copilot");
}

/** `$CODEX_HOME`, or the `~/.codex` default. */
function codexHome(env: InstallEnv): string {
  return envDir(env.codexHome, env.platform) ?? join(env.home, ".codex");
}

/** The remote-endpoint entry shared by every client that speaks streamable HTTP. */
function httpEntry(token: string): ServerEntry {
  return {
    url: MCP_ENDPOINT,
    headers: { Authorization: `Bearer ${token}` },
  };
}

/**
 * Everything that differs between clients, in one place: where the config
 * lives per scope, which scope is the default, whether a project scope exists
 * at all, and what the `voyagier` entry looks like. Adding a client means
 * adding a row here (plus the help text below).
 */
/** How the config file is serialized. Every client is JSON except Codex. */
export type ConfigFormat = "json" | "toml";

interface ClientSpec {
  label: string;
  /** Defaults to "json". */
  format?: ConfigFormat;
  /** The scope used when the caller passes neither --global nor --project. */
  defaultScope: Scope;
  /** Set when the client has one config file only; the text is the --project rejection. */
  projectUnsupported?: string;
  /** Absolute path of the config file for a scope. Pure. */
  path: (scope: Scope, env: InstallEnv) => string;
  /** The `mcpServers.voyagier` value. */
  entry: (token: string) => ServerEntry;
  /** Extra guidance printed alongside the result. */
  notes?: string[];
}

const CLIENTS: Record<ClientId, ClientSpec> = {
  // Claude Code's own default is the project file. It labels the transport
  // with `type`.
  "claude-code": {
    label: "Claude Code",
    defaultScope: "project",
    path: (scope, env) =>
      scope === "project" ? join(env.cwd, ".mcp.json") : join(env.home, ".claude.json"),
    entry: (token) => ({ type: "http", ...httpEntry(token) }),
  },
  // Cursor's default is the user file; it infers the transport from `url`.
  cursor: {
    label: "Cursor",
    defaultScope: "global",
    path: (scope, env) =>
      scope === "project"
        ? join(env.cwd, ".cursor", "mcp.json")
        : join(env.home, ".cursor", "mcp.json"),
    entry: httpEntry,
  },
  // Claude Desktop's config format only describes stdio servers, so it gets
  // the local CLI bridge with the token in the environment. One user-level
  // file, location varies by platform.
  "claude-desktop": {
    label: "Claude Desktop",
    defaultScope: "global",
    projectUnsupported:
      "Claude Desktop reads a single user-level config file; --project does not apply. Re-run without it.",
    path: (_scope, env) => {
      const file = "claude_desktop_config.json";
      if (env.platform === "darwin") {
        return join(env.home, "Library", "Application Support", "Claude", file);
      }
      if (env.platform === "win32") return join(windowsAppData(env), "Claude", file);
      return join(env.home, ".config", "Claude", file);
    },
    entry: (token) => ({
      command: "npx",
      args: ["-y", "@voyagier/cli", "mcp"],
      env: { VOYAGIER_TOKEN: token },
    }),
    notes: [
      "Claude Desktop can also reach Voyagier through a remote connector in the app's settings, which uses the hosted endpoint directly.",
    ],
  },
  // VS Code reads MCP servers through the Copilot harness. Its native files
  // are the Copilot user config (shared with Copilot CLI) and the
  // workspace-root .mcp.json — the same file and entry shape Claude Code
  // uses. The older editor-managed .vscode/mcp.json ("servers") format is
  // deprecated and only forwarded, so it is not written.
  vscode: {
    label: "VS Code",
    defaultScope: "global",
    path: (scope, env) =>
      scope === "project"
        ? join(env.cwd, ".mcp.json")
        : join(copilotHome(env), "mcp-config.json"),
    entry: (token) => ({ type: "http", ...httpEntry(token) }),
    notes: [
      "This is the Copilot-native config VS Code and Copilot CLI share; the editor-managed .vscode/mcp.json format is deprecated and not written.",
    ],
  },
  // Windsurf (Devin Desktop) keeps Cascade's MCP servers in the Devin config
  // directory; remote servers use `serverUrl`. Project scope is
  // .devin/mcp_config.json. Older builds read ~/.codeium/windsurf/ instead.
  windsurf: {
    label: "Windsurf",
    defaultScope: "global",
    path: (scope, env) => {
      const file = "mcp_config.json";
      if (scope === "project") return join(env.cwd, ".devin", file);
      if (env.platform === "win32") return join(windowsAppData(env), "devin", file);
      return join(xdgConfigHome(env), "devin", file);
    },
    entry: (token) => ({
      serverUrl: MCP_ENDPOINT,
      headers: { Authorization: `Bearer ${token}` },
    }),
    notes: [
      "Older Windsurf builds read ~/.codeium/windsurf/mcp_config.json instead; \"Open MCP config file\" in Cascade's MCP menu shows which file your build uses.",
    ],
  },
  // Gemini CLI keeps MCP servers under `mcpServers` in its settings.json;
  // streamable HTTP is `httpUrl`. Its own `gemini mcp add` defaults to the
  // project file.
  gemini: {
    label: "Gemini CLI",
    defaultScope: "project",
    path: (scope, env) =>
      scope === "project"
        ? join(env.cwd, ".gemini", "settings.json")
        : join(env.home, ".gemini", "settings.json"),
    entry: (token) => ({
      httpUrl: MCP_ENDPOINT,
      headers: { Authorization: `Bearer ${token}` },
    }),
  },
  // Codex CLI (and the ChatGPT desktop app and IDE extension, which share
  // the file) keeps MCP servers as [mcp_servers.<name>] tables in
  // config.toml. A static Authorization header goes in `http_headers`.
  codex: {
    label: "Codex",
    format: "toml",
    defaultScope: "global",
    path: (scope, env) =>
      scope === "project"
        ? join(env.cwd, ".codex", "config.toml")
        : join(codexHome(env), "config.toml"),
    entry: (token) => ({
      url: MCP_ENDPOINT,
      http_headers: { Authorization: `Bearer ${token}` },
    }),
    notes: [
      'Codex reads a project\'s .codex/config.toml only for projects you have marked as trusted. To keep the token out of the file instead, replace http_headers with bearer_token_env_var = "VOYAGIER_TOKEN" and export the variable.',
    ],
  },
};

/** Which serializer a client's config file uses. */
export function configFormat(client: ClientId): ConfigFormat {
  return CLIENTS[client].format ?? "json";
}

/** The scope used when the caller passes neither --global nor --project. */
export function defaultScope(client: ClientId): Scope {
  return CLIENTS[client].defaultScope;
}

export function parseClientId(raw: string): ClientId {
  const value = raw.trim().toLowerCase();
  if ((CLIENT_IDS as readonly string[]).includes(value)) return value as ClientId;
  throw new CliError(
    CliErrorCode.VALIDATION,
    `Unknown client "${raw}".\n  Supported: ${CLIENT_IDS.join(", ")}`,
  );
}

/**
 * Resolve the scope from the flags, rejecting combinations a client cannot
 * honor. Claude Desktop reads exactly one config file, so a project scope
 * would be a silent no-op — say so instead.
 */
export function resolveScope(
  client: ClientId,
  opts: { global?: boolean; project?: boolean },
): Scope {
  if (opts.global && opts.project) {
    throw new CliError(CliErrorCode.VALIDATION, "Pass either --global or --project, not both.");
  }
  const unsupported = CLIENTS[client].projectUnsupported;
  if (unsupported !== undefined && opts.project) {
    throw new CliError(CliErrorCode.VALIDATION, unsupported);
  }
  if (opts.global) return "global";
  if (opts.project) return "project";
  return defaultScope(client);
}

/** Absolute path of the config file for a client + scope. Pure. */
export function resolveConfigPath(client: ClientId, scope: Scope, env: InstallEnv): string {
  return CLIENTS[client].path(scope, env);
}

/**
 * The `mcpServers.voyagier` value for a client.
 *
 * Every HTTP-capable client gets the remote endpoint directly, under the
 * key its config format uses for streamable HTTP (`url`, `serverUrl`,
 * `httpUrl`), with the token as a Bearer header. Claude Desktop's config
 * format only describes stdio servers, so it gets the local CLI bridge with
 * the token in the environment instead.
 */
export function buildServerEntry(client: ClientId, token: string): ServerEntry {
  return CLIENTS[client].entry(token);
}

/**
 * Display form of a token: enough to recognize which credential was used,
 * never enough to use it. The full value only ever reaches the config file.
 */
export function maskToken(token: string): string {
  if (token.length <= 8) return "…";
  return `${token.slice(0, 4)}…${token.slice(-4)}`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export interface MergeResult {
  config: Record<string, unknown>;
  /** True when a `voyagier` entry was already present and got overwritten. */
  replaced: boolean;
}

/**
 * Merge our entry into an existing config document.
 *
 * `raw` is the file's current contents, or null when the file does not exist.
 * Everything outside `mcpServers.voyagier` is carried across untouched. A file
 * we cannot parse (or whose shape we do not recognize) aborts with
 * STATE_CORRUPT rather than being replaced — it may hold the user's only copy
 * of a config we did not write.
 */
export function mergeServerEntry(
  raw: string | null,
  entry: ServerEntry,
  path: string,
): MergeResult {
  let config: Record<string, unknown> = {};
  if (raw !== null && raw.trim() !== "") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      throw new CliError(
        CliErrorCode.STATE_CORRUPT,
        `${path} is not valid JSON: ${err instanceof Error ? err.message : String(err)}\n` +
          `  Nothing was written. Fix or move the file, then re-run.`,
      );
    }
    if (!isPlainObject(parsed)) {
      throw new CliError(
        CliErrorCode.STATE_CORRUPT,
        `${path} does not contain a JSON object at the top level.\n` +
          `  Nothing was written. Fix or move the file, then re-run.`,
      );
    }
    config = parsed;
  }

  const existingServers = config.mcpServers;
  if (existingServers !== undefined && !isPlainObject(existingServers)) {
    throw new CliError(
      CliErrorCode.STATE_CORRUPT,
      `${path} has an "mcpServers" key that is not a JSON object.\n` +
        `  Nothing was written. Fix or move the file, then re-run.`,
    );
  }

  const servers: Record<string, unknown> = { ...(existingServers ?? {}) };
  const replaced = Object.prototype.hasOwnProperty.call(servers, SERVER_KEY);
  servers[SERVER_KEY] = entry;
  return { config: { ...config, mcpServers: servers }, replaced };
}

/**
 * Indentation of an existing document, so a merge does not reformat the whole
 * file. Files we create get two spaces; a document that carries no
 * indentation at all (`~/.claude.json` is normally one long compact line, and
 * can be large) stays compact, i.e. indent 0.
 */
export function detectIndent(raw: string | null): string | number {
  if (!raw || raw.trim() === "") return 2;
  const match = raw.match(/\n([ \t]+)\S/);
  return match ? match[1] : 0;
}

// ── TOML (Codex) ───────────────────────────────────────────────────────────

/** A TOML basic string: double-quoted, with backslash, quote and control escapes. */
function tomlString(value: string): string {
  const escaped = value.replace(/[\\"\u0000-\u001f\u007f]/g, (ch) => {
    switch (ch) {
      case "\\":
        return "\\\\";
      case '"':
        return '\\"';
      case "\n":
        return "\\n";
      case "\r":
        return "\\r";
      case "\t":
        return "\\t";
      default:
        return `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`;
    }
  });
  return `"${escaped}"`;
}

/** A TOML bare key when the name allows it, otherwise a quoted one. */
function tomlKey(name: string): string {
  return /^[A-Za-z0-9_-]+$/.test(name) ? name : tomlString(name);
}

/**
 * Render our entry as a `[mcp_servers.voyagier]` table. Only the value shapes
 * buildServerEntry() produces for Codex are supported: strings and flat
 * string maps (rendered as inline tables).
 */
export function renderTomlSection(entry: ServerEntry): string {
  const lines = [`[mcp_servers.${tomlKey(SERVER_KEY)}]`];
  for (const [key, value] of Object.entries(entry)) {
    if (typeof value === "string") {
      lines.push(`${tomlKey(key)} = ${tomlString(value)}`);
    } else if (isPlainObject(value)) {
      const pairs = Object.entries(value).map(
        ([k, v]) => `${tomlKey(k)} = ${tomlString(String(v))}`,
      );
      lines.push(`${tomlKey(key)} = { ${pairs.join(", ")} }`);
    } else {
      throw new Error(`cannot render ${key} as TOML`);
    }
  }
  return lines.join("\n") + "\n";
}

/**
 * Could this line be a standard-table header (`[`, not `[[`)? Only the
 * opening is checked here: a quoted key may contain `]`, so where the header
 * ends is left to the parser.
 */
const STANDARD_TABLE_START = /^\s*\[(?!\[)/;

/**
 * Does this line open our table or one of its sub-tables? Instead of
 * pattern-matching the spellings TOML allows (`[mcp_servers.voyagier]`,
 * `[ "mcp_servers" . 'voyagier' . env ]`, `["voya\u0067ier"]`, …), the
 * whole line (trailing comment included) is handed to the parser on its own
 * and the decoded key path is inspected: it is ours when it leads through
 * `mcp_servers` to a `voyagier` table. A line that does not parse on its own
 * (an array element, a line inside a multi-line string) is not a header.
 */
function isVoyagierTableHeader(line: string): boolean {
  if (!STANDARD_TABLE_START.test(line)) return false;
  let parsed: unknown;
  try {
    parsed = parseToml(`${line}\n`);
  } catch {
    return false;
  }
  if (!isPlainObject(parsed) || !isPlainObject(parsed.mcp_servers)) return false;
  return isPlainObject(parsed.mcp_servers[SERVER_KEY]);
}

/** A blank line or a standalone comment — carries no value, may belong to whatever follows. */
const BLANK_OR_COMMENT = /^\s*(?:#.*)?$/;

/** Any table or array-of-tables header line — where a section ends. */
const ANY_TABLE_HEADER = /^\s*\[/;

/** Deep equality on parsed TOML values (plain data: objects, arrays, scalars, Dates). */
function sameValue(a: unknown, b: unknown): boolean {
  // Object.is, not ===: an unchanged `nan` elsewhere in the file must compare equal.
  if (Object.is(a, b)) return true;
  if (a instanceof Date || b instanceof Date) {
    return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((v, i) => sameValue(v, b[i]))
    );
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((k) => k in b && sameValue(a[k], b[k]));
  }
  return false;
}

/** The parsed document with `mcp_servers.voyagier` removed, for before/after comparison. */
function withoutVoyagier(doc: Record<string, unknown>): Record<string, unknown> {
  const servers = doc.mcp_servers;
  if (!isPlainObject(servers)) return doc;
  const { [SERVER_KEY]: _dropped, ...rest } = servers;
  if (Object.keys(rest).length === 0) {
    // A file that had no [mcp_servers] at all and one left with an empty
    // table are the same document for this comparison.
    const { mcp_servers: _empty, ...withoutServers } = doc;
    return withoutServers;
  }
  return { ...doc, mcp_servers: rest };
}

export interface TomlMergeResult {
  /** The full text to write. */
  body: string;
  /** The parsed result, for the plan. */
  config: Record<string, unknown>;
  replaced: boolean;
}

/**
 * Merge our entry into a Codex config.toml as text.
 *
 * There is no comment-preserving TOML serializer worth shipping, so the file
 * is edited surgically: the existing `[mcp_servers.voyagier]` table (and any
 * `[mcp_servers.voyagier.*]` sub-tables) are cut out and our section is put
 * in their place, or appended when there was none. Everything else keeps its
 * bytes. The parser is used twice as a guard: the input must parse (else
 * STATE_CORRUPT, nothing written), and the output must parse to the input
 * plus our entry and nothing else — if the splice changed anything it should
 * not have, we abort rather than write.
 */
export function mergeTomlServerEntry(
  raw: string | null,
  entry: ServerEntry,
  path: string,
): TomlMergeResult {
  const abort = (why: string): never => {
    throw new CliError(
      CliErrorCode.STATE_CORRUPT,
      `${path} ${why}\n  Nothing was written. Fix or move the file, then re-run.`,
    );
  };

  // The parser's messages quote the offending source lines, which in this
  // file may include a token — ours or someone else's. Only the position is
  // reported, never the parser's message.
  const where = (err: unknown): string =>
    err instanceof TomlError ? ` (line ${err.line}, column ${err.column})` : "";

  const text = raw ?? "";
  let before: Record<string, unknown> = {};
  if (text.trim() !== "") {
    try {
      before = parseToml(text) as Record<string, unknown>;
    } catch (err) {
      abort(`is not valid TOML${where(err)}.`);
    }
  }
  const servers = before.mcp_servers;
  if (servers !== undefined && !isPlainObject(servers)) {
    abort('has an "mcp_servers" key that is not a table.');
  }
  const replaced = isPlainObject(servers) && Object.prototype.hasOwnProperty.call(servers, SERVER_KEY);

  // Cut out every line that belongs to our table(s). Blank and comment lines
  // between our last key and the next header (or the end of the file) are
  // kept: a comment there describes what follows, not us. The parse guard
  // below cannot see comments, so this is the one place they are protected.
  // A file saved with Windows line endings keeps them: lines are split on
  // "\n" and keep their "\r", the patterns are tested without it, and the new
  // section is written with the file's own line ending.
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split("\n");
  const kept: string[] = [];
  let insertAt = -1;
  let inOurs = false;
  let trailing: string[] = [];
  // Put the blank/comment lines that followed a removed block back, without
  // doubling the blank line the block's own spacing already left behind.
  const flush = (): void => {
    while (trailing[0]?.trim() === "" && (kept.length === 0 || kept[kept.length - 1]!.trim() === "")) {
      trailing.shift();
    }
    kept.push(...trailing);
    trailing = [];
  };
  for (const line of lines) {
    const bare = line.endsWith("\r") ? line.slice(0, -1) : line;
    if (isVoyagierTableHeader(bare)) {
      inOurs = true;
      trailing = [];
      if (insertAt === -1) insertAt = kept.length;
      continue;
    }
    if (!inOurs) {
      kept.push(line);
      continue;
    }
    if (ANY_TABLE_HEADER.test(bare)) {
      inOurs = false;
      flush();
      kept.push(line);
    } else if (BLANK_OR_COMMENT.test(bare)) {
      trailing.push(line);
    } else {
      trailing = []; // a key of ours: the comments above it were ours too
    }
  }
  if (inOurs) flush();

  if (replaced && insertAt === -1) {
    // Defined as an inline table or dotted keys under [mcp_servers]; we
    // cannot rewrite that without touching the user's own formatting.
    abort(
      `already defines mcp_servers.${SERVER_KEY} in a form this command cannot update (not a [mcp_servers.${SERVER_KEY}] table).`,
    );
  }

  const section = renderTomlSection(entry).replace(/\n/g, eol);
  let body: string;
  if (insertAt !== -1) {
    // Drop the blank lines the removed table left behind, then put the new
    // section where the old one was.
    while (insertAt < kept.length && kept[insertAt]!.trim() === "") kept.splice(insertAt, 1);
    const head = kept.slice(0, insertAt).join("\n");
    const tail = kept.slice(insertAt).join("\n");
    body = head + (head === "" ? "" : "\n") + section + (tail.trim() === "" ? "" : eol + tail);
  } else {
    // Append after the original bytes as they are — trailing spaces and
    // blank lines at the end of the file included — adding only the
    // separator needed to leave one blank line before the new table.
    const separator =
      text === "" || text.endsWith(eol + eol) ? "" : text.endsWith(eol) ? eol : eol + eol;
    body = text + separator + section;
  }
  if (!body.endsWith("\n")) body += eol;

  // Guard: the result is the input plus our entry, and nothing else moved.
  let after: Record<string, unknown>;
  try {
    after = parseToml(body) as Record<string, unknown>;
  } catch (err) {
    return abort(`could not be updated safely: the merged file does not parse${where(err)}.`);
  }
  const written = isPlainObject(after.mcp_servers) ? after.mcp_servers[SERVER_KEY] : undefined;
  if (!sameValue(written, entry) || !sameValue(withoutVoyagier(before), withoutVoyagier(after))) {
    return abort("could not be updated safely: the merge would have changed other content.");
  }
  return { body, config: after, replaced };
}

// ── Plan + write ───────────────────────────────────────────────────────────

export interface InstallPlan {
  client: ClientId;
  scope: Scope;
  path: string;
  format: ConfigFormat;
  /** Entry with the real token — written to disk, never rendered. */
  entry: ServerEntry;
  /** Entry with the token masked — safe for stdout. */
  maskedEntry: ServerEntry;
  config: Record<string, unknown>;
  indent: string | number;
  /** The exact bytes to write. */
  body: string;
  fileExists: boolean;
  replaced: boolean;
}

/** Everything up to (but excluding) the write. Pure apart from reading the file. */
export function planInstall(
  client: ClientId,
  scope: Scope,
  token: string,
  env: InstallEnv,
): InstallPlan {
  const path = resolveConfigPath(client, scope, env);
  const format = configFormat(client);
  const fileExists = existsSync(path);
  const raw = fileExists ? readFileSync(path, "utf-8") : null;
  const entry = buildServerEntry(client, token);
  const maskedEntry = buildServerEntry(client, maskToken(token));
  const base = { client, scope, path, format, entry, maskedEntry, fileExists };

  if (format === "toml") {
    const { body, config, replaced } = mergeTomlServerEntry(raw, entry, path);
    return { ...base, config, indent: 2, body, replaced };
  }
  const { config, replaced } = mergeServerEntry(raw, entry, path);
  const indent = detectIndent(raw);
  return { ...base, config, indent, body: JSON.stringify(config, null, indent) + "\n", replaced };
}

/**
 * Persist the merged document. New files are created 0600 because they hold a
 * Personal Access Token; a pre-existing file keeps whatever mode the user gave
 * it (we are a guest in someone else's config).
 */
export function writeInstallPlan(plan: InstallPlan): void {
  mkdirSync(dirname(plan.path), { recursive: true });
  if (plan.fileExists) {
    writeFileSync(plan.path, plan.body);
  } else {
    writeFileSync(plan.path, plan.body, { mode: 0o600 });
  }
}

/**
 * The entry as the user will see it in the file, with the token masked —
 * the only rendering that reaches stdout.
 */
export function renderFragment(plan: InstallPlan): string {
  if (plan.format === "toml") return renderTomlSection(plan.maskedEntry).trimEnd();
  return JSON.stringify({ mcpServers: { [SERVER_KEY]: plan.maskedEntry } }, null, 2);
}

/** Resolve the token to write: --token wins, otherwise the stored credential. */
export function resolveToken(explicit?: string): string {
  if (explicit !== undefined) {
    const trimmed = explicit.trim();
    if (trimmed === "") {
      throw new CliError(CliErrorCode.VALIDATION, "--token was empty. Pass the token value.");
    }
    return trimmed;
  }
  try {
    return getToken();
  } catch {
    throw new CliError(
      CliErrorCode.AUTH_FAILED,
      authFailedMessage("No access token available to write into the client config."),
    );
  }
}

/**
 * Extra guidance printed alongside the result, per client. Claude Desktop's
 * config format cannot express the remote endpoint, so point at the in-app
 * route that can.
 */
export function clientNotes(client: ClientId, scope: Scope): string[] {
  const notes: string[] = [...(CLIENTS[client].notes ?? [])];
  if (scope === "project") {
    notes.push("This file holds your access token — keep it out of version control.");
  }
  return notes;
}

/**
 * @param envProvider overrides how the machine is discovered (home, cwd,
 * platform). Production passes nothing and gets the real environment; specs
 * pass a provider rooted in a temp dir so no test can touch a real client
 * config.
 */
export function registerMcpInstallCommand(
  mcp: Command,
  envProvider: () => InstallEnv = currentInstallEnv,
): void {
  mcp
    .command("install")
    .argument("<client>", `client to configure: ${CLIENT_IDS.join(" | ")}`)
    .description("Configure an AI client to use the hosted Voyagier MCP server")
    .option("--global", "write the user-level config")
    .option("--project", "write the project-level config")
    .option("--token <pat>", "token to write (defaults to the stored credential)")
    .option("--dry-run", "show the path and entry without writing")
    .option("--json", "Output raw JSON")
    .addHelpText(
      "after",
      `
Defaults:
  claude-code     --project  → ./.mcp.json                   (--global → ~/.claude.json)
  cursor          --global   → ~/.cursor/mcp.json            (--project → ./.cursor/mcp.json)
  claude-desktop  --global   → claude_desktop_config.json
  vscode          --global   → ~/.copilot/mcp-config.json    (--project → ./.mcp.json)
  windsurf        --global   → ~/.config/devin/mcp_config.json (--project → ./.devin/mcp_config.json)
  gemini          --project  → ./.gemini/settings.json       (--global → ~/.gemini/settings.json)
  codex           --global   → ~/.codex/config.toml          (--project → ./.codex/config.toml)

Existing servers in the file are preserved; only the "${SERVER_KEY}" entry is added or updated
(for codex: the [mcp_servers.${SERVER_KEY}] table; the rest of config.toml, comments included, is kept as is).`,
    )
    .action(
      async (
        clientArg: string,
        opts: {
          global?: boolean;
          project?: boolean;
          token?: string;
          dryRun?: boolean;
          json?: boolean;
        },
      ) => {
        const client = parseClientId(clientArg);
        const scope = resolveScope(client, opts);
        const token = resolveToken(opts.token);
        const plan = planInstall(client, scope, token, envProvider());
        const dryRun = opts.dryRun === true;

        if (!dryRun) writeInstallPlan(plan);

        const label = CLIENTS[client].label;
        const restart = `Restart ${label} to pick up the change.`;
        const notes = clientNotes(client, scope);

        if (opts.json) {
          jsonOutput({
            ok: true,
            data: {
              client,
              scope,
              path: plan.path,
              serverKey: SERVER_KEY,
              entry: plan.maskedEntry,
              token: maskToken(token),
              action: dryRun ? "none" : plan.replaced ? "updated" : "added",
              dryRun,
              restart,
              notes,
            },
          });
          return;
        }

        // The masked entry is the ONLY entry that reaches stdout.
        const fragment = renderFragment(plan);

        if (dryRun) {
          console.log(chalk.bold("\nDry run — nothing written.\n"));
          console.log(`  file:  ${plan.path}`);
          console.log(`  token: ${chalk.dim(maskToken(token))}`);
          console.log(`  entry:`);
          for (const line of fragment.split("\n")) console.log(chalk.dim(`    ${line}`));
          for (const note of notes) console.log(`\n  ${chalk.dim(note)}`);
          console.log();
          return;
        }

        const verb = plan.replaced ? "Updated" : "Added";
        console.log(
          `\n${chalk.green("✓")} ${verb} the "${SERVER_KEY}" MCP server in ${chalk.bold(plan.path)}`,
        );
        console.log(`  token: ${chalk.dim(maskToken(token))}`);
        for (const note of notes) console.log(`  ${chalk.dim(note)}`);
        console.log(`\n  ${restart}\n`);
      },
    );
}
