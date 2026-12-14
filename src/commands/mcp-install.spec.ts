import { jest, describe, it, expect, beforeAll, beforeEach, afterEach } from "@jest/globals";
import { Command } from "commander";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { CliError } from "../errors.js";

/**
 * `voyagier mcp install` spec (VOY-2043)
 * -------------------------------------
 * These configs belong to the user and usually contain other MCP servers, so
 * the merge behavior is the contract worth pinning: never clobber, never
 * overwrite something unparseable, never print the token. Every test runs
 * against a temp dir injected through the command's env provider — no spec may
 * resolve a real ~/.claude.json or ~/.cursor/mcp.json.
 */

// ── Mocks ──────────────────────────────────────────────────────────────────

const mockGetToken = jest.fn<() => string>();
const mockJsonOutput = jest.fn();

jest.unstable_mockModule("../config.js", () => ({
  getToken: mockGetToken,
}));

jest.unstable_mockModule("../output.js", () => ({
  jsonOutput: mockJsonOutput,
}));

// ── Dynamic imports ────────────────────────────────────────────────────────

type ClientId =
  | "claude-code"
  | "cursor"
  | "claude-desktop"
  | "vscode"
  | "windsurf"
  | "gemini"
  | "codex";
type Scope = "project" | "global";
interface InstallEnv {
  home: string;
  cwd: string;
  platform: string;
  appData?: string;
  xdgConfigHome?: string;
  copilotHome?: string;
  codexHome?: string;
}

let mod: typeof import("./mcp-install.js");

beforeAll(async () => {
  mod = await import("./mcp-install.js");
});

// ── Harness ────────────────────────────────────────────────────────────────

// Deliberately NOT shaped like a real credential — keeps secret scanners quiet
// and makes it unmistakable in logs that this is fixture data.
const TOKEN = "test_fixture_token_9876";
const MASKED = "test…9876";

const tempDirs: string[] = [];
let env: InstallEnv;
let stdout: string[];
let stdoutSpy: jest.SpiedFunction<typeof console.log>;

function tempRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), "vgy-mcp-install-"));
  tempDirs.push(dir);
  return dir;
}

/** A program exposing only `mcp install`, rooted in the temp environment. */
function buildTestProgram(): Command {
  const program = new Command();
  program.exitOverride();
  const mcp = program.command("mcp");
  mcp.exitOverride();
  mod.registerMcpInstallCommand(mcp, () => env);
  program.commands.forEach((c) => c.commands.forEach((s) => s.exitOverride()));
  return program;
}

async function run(...args: string[]): Promise<void> {
  await buildTestProgram().parseAsync(["node", "voyagier", "mcp", "install", ...args]);
}

/** Run and return the CliError the action threw. */
async function runExpectingError(...args: string[]): Promise<CliError> {
  try {
    await run(...args);
  } catch (err) {
    if (err instanceof CliError) return err;
    throw err;
  }
  throw new Error("expected the command to throw a CliError");
}

function readJson(path: string): Record<string, any> {
  return JSON.parse(readFileSync(path, "utf-8"));
}

beforeEach(() => {
  mockGetToken.mockReset();
  mockGetToken.mockReturnValue(TOKEN);
  mockJsonOutput.mockReset();
  const root = tempRoot();
  const home = join(root, "home");
  const cwd = join(root, "project");
  mkdirSync(home, { recursive: true });
  mkdirSync(cwd, { recursive: true });
  env = { home, cwd, platform: "linux" };
  stdout = [];
  stdoutSpy = jest.spyOn(console, "log").mockImplementation((...parts: unknown[]) => {
    stdout.push(parts.map(String).join(" "));
  });
});

afterEach(() => {
  stdoutSpy.mockRestore();
  for (const dir of tempDirs) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* best-effort */
    }
  }
  tempDirs.length = 0;
});

// ── Path resolution (pure) ─────────────────────────────────────────────────

describe("resolveConfigPath", () => {
  const base: InstallEnv = { home: "/h", cwd: "/w", platform: "linux" };

  it("resolves the claude-code scopes", () => {
    expect(mod.resolveConfigPath("claude-code", "project", base)).toBe("/w/.mcp.json");
    expect(mod.resolveConfigPath("claude-code", "global", base)).toBe("/h/.claude.json");
  });

  it("resolves the cursor scopes", () => {
    expect(mod.resolveConfigPath("cursor", "global", base)).toBe("/h/.cursor/mcp.json");
    expect(mod.resolveConfigPath("cursor", "project", base)).toBe("/w/.cursor/mcp.json");
  });

  it("resolves claude-desktop per platform", () => {
    expect(mod.resolveConfigPath("claude-desktop", "global", { ...base, platform: "darwin" })).toBe(
      "/h/Library/Application Support/Claude/claude_desktop_config.json",
    );
    expect(mod.resolveConfigPath("claude-desktop", "global", base)).toBe(
      "/h/.config/Claude/claude_desktop_config.json",
    );
  });

  it("prefers %APPDATA% on Windows and falls back to the roaming default", () => {
    const withAppData = { ...base, platform: "win32", appData: "C:\\Users\\x\\AppData\\Roaming" };
    expect(mod.resolveConfigPath("claude-desktop", "global", withAppData)).toContain(
      "C:\\Users\\x\\AppData\\Roaming",
    );
    expect(mod.resolveConfigPath("claude-desktop", "global", { ...base, platform: "win32" })).toBe(
      "/h/AppData/Roaming/Claude/claude_desktop_config.json",
    );
  });

  it("defaults claude-code to project scope and the others to global", () => {
    expect(mod.defaultScope("claude-code")).toBe<Scope>("project");
    expect(mod.defaultScope("cursor")).toBe<Scope>("global");
    expect(mod.defaultScope("claude-desktop")).toBe<Scope>("global");
  });
});

// ── Entry shapes ───────────────────────────────────────────────────────────

describe("buildServerEntry", () => {
  it("gives claude-code an http entry with the type label", () => {
    expect(mod.buildServerEntry("claude-code", "T")).toEqual({
      type: "http",
      url: "https://mcp.voyagier.com/api/mcp",
      headers: { Authorization: "Bearer T" },
    });
  });

  it("gives cursor the same http entry without the type field", () => {
    expect(mod.buildServerEntry("cursor", "T")).toEqual({
      url: "https://mcp.voyagier.com/api/mcp",
      headers: { Authorization: "Bearer T" },
    });
  });

  it("gives claude-desktop the stdio bridge, since its config format has no http transport", () => {
    expect(mod.buildServerEntry("claude-desktop", "T")).toEqual({
      command: "npx",
      args: ["-y", "@voyagier/cli", "mcp"],
      env: { VOYAGIER_TOKEN: "T" },
    });
  });
});

describe("maskToken", () => {
  it("keeps the prefix and last four characters", () => {
    expect(mod.maskToken(TOKEN)).toBe(MASKED);
  });

  it("reveals nothing about a token too short to mask usefully", () => {
    expect(mod.maskToken("short")).toBe("…");
  });
});

// ── Merge semantics (pure) ─────────────────────────────────────────────────

describe("mergeServerEntry", () => {
  it("creates the mcpServers map when the file does not exist", () => {
    const { config, replaced } = mod.mergeServerEntry(null, { url: "u" }, "/p");
    expect(config).toEqual({ mcpServers: { voyagier: { url: "u" } } });
    expect(replaced).toBe(false);
  });

  it("treats an empty file as an empty document rather than corruption", () => {
    expect(mod.mergeServerEntry("   \n", { url: "u" }, "/p").config).toEqual({
      mcpServers: { voyagier: { url: "u" } },
    });
  });

  it("reports replaced=true when a voyagier entry was already present", () => {
    const raw = JSON.stringify({ mcpServers: { voyagier: { url: "old" } } });
    const { config, replaced } = mod.mergeServerEntry(raw, { url: "new" }, "/p");
    expect(replaced).toBe(true);
    expect(config.mcpServers).toEqual({ voyagier: { url: "new" } });
  });

  it("aborts on unparseable JSON instead of overwriting it", () => {
    expect(() => mod.mergeServerEntry("{ not json", { url: "u" }, "/p")).toThrow(CliError);
    try {
      mod.mergeServerEntry("{ not json", { url: "u" }, "/p");
    } catch (err) {
      expect((err as CliError).code).toBe("STATE_CORRUPT");
      expect((err as CliError).message).toContain("Nothing was written");
    }
  });

  it("aborts when the document is not an object", () => {
    expect(() => mod.mergeServerEntry("[1,2]", { url: "u" }, "/p")).toThrow(/top level/);
  });

  it("aborts when mcpServers is the wrong type", () => {
    expect(() => mod.mergeServerEntry('{"mcpServers": "nope"}', { url: "u" }, "/p")).toThrow(
      /not a JSON object/,
    );
  });
});

describe("detectIndent", () => {
  it("defaults to two spaces for a new file", () => {
    expect(mod.detectIndent(null)).toBe(2);
  });

  it("reuses the existing indentation so a merge does not reformat the file", () => {
    expect(mod.detectIndent('{\n    "a": 1\n}')).toBe("    ");
    expect(mod.detectIndent('{\n\t"a": 1\n}')).toBe("\t");
  });

  it("keeps a compact document compact", () => {
    // ~/.claude.json is normally one long line; pretty-printing it would
    // rewrite a large file for no semantic gain.
    expect(mod.detectIndent('{"mcpServers":{}}')).toBe(0);
  });
});

// ── End-to-end writes ──────────────────────────────────────────────────────

describe("mcp install — fresh file creation", () => {
  it("creates ./.mcp.json for claude-code by default", async () => {
    await run("claude-code");
    const path = join(env.cwd, ".mcp.json");
    expect(readJson(path)).toEqual({
      mcpServers: {
        voyagier: {
          type: "http",
          url: "https://mcp.voyagier.com/api/mcp",
          headers: { Authorization: `Bearer ${TOKEN}` },
        },
      },
    });
  });

  it("creates ~/.claude.json for claude-code --global", async () => {
    await run("claude-code", "--global");
    expect(existsSync(join(env.home, ".claude.json"))).toBe(true);
    expect(existsSync(join(env.cwd, ".mcp.json"))).toBe(false);
  });

  it("creates ~/.cursor/mcp.json for cursor by default, making the directory", async () => {
    await run("cursor");
    const config = readJson(join(env.home, ".cursor", "mcp.json"));
    expect(config.mcpServers.voyagier).toEqual({
      url: "https://mcp.voyagier.com/api/mcp",
      headers: { Authorization: `Bearer ${TOKEN}` },
    });
  });

  it("creates ./.cursor/mcp.json for cursor --project", async () => {
    await run("cursor", "--project");
    expect(existsSync(join(env.cwd, ".cursor", "mcp.json"))).toBe(true);
  });

  it("creates the platform config for claude-desktop with the token in env", async () => {
    await run("claude-desktop");
    const config = readJson(join(env.home, ".config", "Claude", "claude_desktop_config.json"));
    expect(config.mcpServers.voyagier).toEqual({
      command: "npx",
      args: ["-y", "@voyagier/cli", "mcp"],
      env: { VOYAGIER_TOKEN: TOKEN },
    });
  });

  it("mentions the in-app remote connector route for claude-desktop", async () => {
    await run("claude-desktop");
    expect(stdout.join("\n")).toMatch(/a remote connector/i);
  });
});

describe("mcp install — merging into an existing config", () => {
  it("preserves other servers and unrelated top-level keys", async () => {
    const path = join(env.cwd, ".mcp.json");
    writeFileSync(
      path,
      JSON.stringify(
        {
          someOtherKey: { keep: "me" },
          mcpServers: {
            other: { command: "node", args: ["other.js"] },
          },
        },
        null,
        2,
      ),
    );

    await run("claude-code");

    const config = readJson(path);
    expect(config.someOtherKey).toEqual({ keep: "me" });
    expect(config.mcpServers.other).toEqual({ command: "node", args: ["other.js"] });
    expect(config.mcpServers.voyagier.url).toBe("https://mcp.voyagier.com/api/mcp");
  });

  it("updates an existing voyagier entry in place and says so", async () => {
    const path = join(env.home, ".cursor", "mcp.json");
    mkdirSync(join(env.home, ".cursor"), { recursive: true });
    writeFileSync(path, JSON.stringify({ mcpServers: { voyagier: { url: "https://old" } } }));

    await run("cursor");

    expect(readJson(path).mcpServers.voyagier.url).toBe("https://mcp.voyagier.com/api/mcp");
    expect(stdout.join("\n")).toContain("Updated");
  });

  it("aborts without touching a corrupt file", async () => {
    const path = join(env.cwd, ".mcp.json");
    const corrupt = '{ "mcpServers": { "other": ';
    writeFileSync(path, corrupt);

    const err = await runExpectingError("claude-code");

    expect(err.code).toBe("STATE_CORRUPT");
    expect(err.message).toContain(path);
    // The original bytes survive — we never overwrite what we could not read.
    expect(readFileSync(path, "utf-8")).toBe(corrupt);
  });
});

describe("mcp install — dry run", () => {
  it("writes nothing and prints the path plus the masked entry", async () => {
    await run("claude-code", "--dry-run");

    expect(existsSync(join(env.cwd, ".mcp.json"))).toBe(false);
    const out = stdout.join("\n");
    expect(out).toContain(join(env.cwd, ".mcp.json"));
    expect(out).toContain("https://mcp.voyagier.com/api/mcp");
    expect(out).toContain(MASKED);
    expect(out).not.toContain(TOKEN);
  });

  it("leaves an existing file byte-identical", async () => {
    const path = join(env.cwd, ".mcp.json");
    const before = JSON.stringify({ mcpServers: { other: { url: "https://x" } } }, null, 4);
    writeFileSync(path, before);

    await run("claude-code", "--dry-run");

    expect(readFileSync(path, "utf-8")).toBe(before);
  });

  it("reports action \"none\" under --json", async () => {
    await run("cursor", "--dry-run", "--json");
    const payload = mockJsonOutput.mock.calls[0]![0] as any;
    expect(payload.data.dryRun).toBe(true);
    expect(payload.data.action).toBe("none");
    expect(existsSync(join(env.home, ".cursor", "mcp.json"))).toBe(false);
  });
});

describe("mcp install — token handling", () => {
  it("uses --token in preference to the stored credential", async () => {
    await run("claude-code", "--token", "test_override_token_0000");
    const config = readJson(join(env.cwd, ".mcp.json"));
    expect(config.mcpServers.voyagier.headers.Authorization).toBe("Bearer test_override_token_0000");
    expect(mockGetToken).not.toHaveBeenCalled();
  });

  it("points at the auth commands when no token is available", async () => {
    mockGetToken.mockImplementation(() => {
      throw new CliError("AUTH_FAILED" as any, "Not authenticated.");
    });

    const err = await runExpectingError("claude-code");

    expect(err.code).toBe("AUTH_FAILED");
    expect(err.message).toMatch(/voyagier login/);
    expect(err.message).toMatch(/auth set-token/);
    expect(existsSync(join(env.cwd, ".mcp.json"))).toBe(false);
  });

  it("rejects an empty --token", async () => {
    const err = await runExpectingError("claude-code", "--token", "   ");
    expect(err.code).toBe("VALIDATION");
  });

  it("never prints the token on the success path", async () => {
    await run("claude-code");
    const out = stdout.join("\n");
    expect(out).not.toContain(TOKEN);
    expect(out).toContain(MASKED);
  });

  it("masks the token in the --json envelope while writing the real one to disk", async () => {
    await run("claude-code", "--json");

    const payload = mockJsonOutput.mock.calls[0]![0] as any;
    expect(payload.ok).toBe(true);
    expect(payload.data).toMatchObject({
      client: "claude-code",
      scope: "project",
      serverKey: "voyagier",
      action: "added",
      dryRun: false,
    });
    expect(payload.data.token).toBe(MASKED);
    expect(payload.data.entry.headers.Authorization).toBe(`Bearer ${MASKED}`);
    expect(JSON.stringify(payload)).not.toContain(TOKEN);
    expect(payload.data.restart).toMatch(/Restart Claude Code/);

    // The real token still landed in the file.
    const config = readJson(join(env.cwd, ".mcp.json"));
    expect(config.mcpServers.voyagier.headers.Authorization).toBe(`Bearer ${TOKEN}`);
  });
});

describe("mcp install — argument validation", () => {
  it("rejects an unknown client", async () => {
    const err = await runExpectingError("emacs");
    expect(err.code).toBe("VALIDATION");
    expect(err.message).toContain("claude-code");
  });

  it("accepts a client name in mixed case", async () => {
    await run("Cursor");
    expect(existsSync(join(env.home, ".cursor", "mcp.json"))).toBe(true);
  });

  it("rejects --global together with --project", async () => {
    const err = await runExpectingError("cursor", "--global", "--project");
    expect(err.code).toBe("VALIDATION");
  });

  it("rejects --project for claude-desktop, which has one config file", async () => {
    const err = await runExpectingError("claude-desktop", "--project");
    expect(err.code).toBe("VALIDATION");
    expect(err.message).toMatch(/--project does not apply/);
  });

  it("resolveScope honors the per-client defaults", () => {
    expect(mod.resolveScope("claude-code", {})).toBe<Scope>("project");
    expect(mod.resolveScope("claude-code", { global: true })).toBe<Scope>("global");
    expect(mod.resolveScope("cursor", {})).toBe<Scope>("global");
    expect(mod.resolveScope("cursor", { project: true })).toBe<Scope>("project");
  });

  it("parseClientId normalizes and validates", () => {
    expect(mod.parseClientId("  CLAUDE-DESKTOP ")).toBe<ClientId>("claude-desktop");
    expect(() => mod.parseClientId("vim")).toThrow(CliError);
  });
});

describe("mcp install — file handling details", () => {
  it("creates new files owner-readable only, since they carry a token", async () => {
    await run("cursor");
    const { statSync } = await import("fs");
    const mode = statSync(join(env.home, ".cursor", "mcp.json")).mode & 0o777;
    // Windows does not model POSIX permission bits; assert only where it does.
    if (process.platform !== "win32") expect(mode).toBe(0o600);
  });

  it("does not pretty-print a compact existing file", async () => {
    const path = join(env.home, ".claude.json");
    writeFileSync(path, '{"numStartups":7,"mcpServers":{"other":{"url":"https://x"}}}');

    await run("claude-code", "--global");

    const raw = readFileSync(path, "utf-8");
    expect(raw.trimEnd().includes("\n")).toBe(false);
    const config = readJson(path);
    expect(config.numStartups).toBe(7);
    expect(config.mcpServers.other).toEqual({ url: "https://x" });
    expect(config.mcpServers.voyagier.type).toBe("http");
  });

  it("keeps the indentation of an existing file", async () => {
    const path = join(env.cwd, ".mcp.json");
    writeFileSync(path, '{\n    "mcpServers": {}\n}\n');
    await run("claude-code");
    expect(readFileSync(path, "utf-8")).toContain('\n    "mcpServers"');
  });

  it("warns that a project-scope file carries a token", async () => {
    await run("claude-code");
    expect(stdout.join("\n")).toMatch(/out of version control/i);
  });
});

// ── VS Code, Windsurf, Gemini CLI ──────────────────────────────────────────
//
// Each new client is pinned on the same contract as the first three: where
// the file lives per scope and platform, the exact entry shape, merge into a
// file holding other servers, in-place update, corrupt-file abort, and a
// masked dry run.

describe("vscode", () => {
  const base: InstallEnv = { home: "/h", cwd: "/w", platform: "linux" };

  it("resolves the Copilot user config by default and honors $COPILOT_HOME", () => {
    expect(mod.defaultScope("vscode")).toBe<Scope>("global");
    expect(mod.resolveConfigPath("vscode", "global", base)).toBe("/h/.copilot/mcp-config.json");
    expect(mod.resolveConfigPath("vscode", "global", { ...base, copilotHome: "/c" })).toBe(
      "/c/mcp-config.json",
    );
  });

  it("resolves the workspace-root .mcp.json for --project, the file Claude Code shares", () => {
    expect(mod.resolveConfigPath("vscode", "project", base)).toBe("/w/.mcp.json");
    expect(mod.resolveConfigPath("vscode", "project", base)).toBe(
      mod.resolveConfigPath("claude-code", "project", base),
    );
  });

  it("writes a typed http entry with the bearer header", () => {
    expect(mod.buildServerEntry("vscode", "T")).toEqual({
      type: "http",
      url: "https://mcp.voyagier.com/api/mcp",
      headers: { Authorization: "Bearer T" },
    });
  });

  it("creates ~/.copilot/mcp-config.json under mcpServers", async () => {
    await run("vscode");
    const config = readJson(join(env.home, ".copilot", "mcp-config.json"));
    expect(config).toEqual({
      mcpServers: {
        voyagier: {
          type: "http",
          url: "https://mcp.voyagier.com/api/mcp",
          headers: { Authorization: `Bearer ${TOKEN}` },
        },
      },
    });
    expect(stdout.join("\n")).toMatch(/Restart VS Code/);
  });

  it("merges into a Copilot config that already lists other servers", async () => {
    const dir = join(env.home, ".copilot");
    mkdirSync(dir, { recursive: true });
    const path = join(dir, "mcp-config.json");
    writeFileSync(
      path,
      JSON.stringify(
        {
          mcpServers: {
            playwright: { type: "local", command: "npx", args: ["@playwright/mcp@latest"], tools: ["*"] },
          },
        },
        null,
        2,
      ),
    );

    await run("vscode");

    const config = readJson(path);
    expect(config.mcpServers.playwright).toEqual({
      type: "local",
      command: "npx",
      args: ["@playwright/mcp@latest"],
      tools: ["*"],
    });
    expect(config.mcpServers.voyagier.type).toBe("http");
  });

  it("updates an existing voyagier entry in the project .mcp.json", async () => {
    const path = join(env.cwd, ".mcp.json");
    writeFileSync(path, JSON.stringify({ mcpServers: { voyagier: { type: "http", url: "https://old" } } }));

    await run("vscode", "--project");

    expect(readJson(path).mcpServers.voyagier.url).toBe("https://mcp.voyagier.com/api/mcp");
    expect(stdout.join("\n")).toContain("Updated");
  });

  it("aborts on a corrupt file without touching it", async () => {
    const dir = join(env.home, ".copilot");
    mkdirSync(dir, { recursive: true });
    const path = join(dir, "mcp-config.json");
    writeFileSync(path, "{ nope");

    const err = await runExpectingError("vscode");

    expect(err.code).toBe("STATE_CORRUPT");
    expect(readFileSync(path, "utf-8")).toBe("{ nope");
  });

  it("dry-runs with the token masked and nothing written", async () => {
    await run("vscode", "--dry-run");
    expect(existsSync(join(env.home, ".copilot", "mcp-config.json"))).toBe(false);
    const out = stdout.join("\n");
    expect(out).toContain(join(env.home, ".copilot", "mcp-config.json"));
    expect(out).toContain(MASKED);
    expect(out).not.toContain(TOKEN);
  });

  it("masks the token in the --json envelope", async () => {
    await run("vscode", "--json");
    const payload = mockJsonOutput.mock.calls[0]![0] as any;
    expect(payload.data).toMatchObject({ client: "vscode", scope: "global", action: "added" });
    expect(payload.data.entry.headers.Authorization).toBe(`Bearer ${MASKED}`);
    expect(JSON.stringify(payload)).not.toContain(TOKEN);
  });
});

describe("windsurf", () => {
  const base: InstallEnv = { home: "/h", cwd: "/w", platform: "linux" };

  it("resolves the Devin config directory per platform, honoring $XDG_CONFIG_HOME", () => {
    expect(mod.defaultScope("windsurf")).toBe<Scope>("global");
    expect(mod.resolveConfigPath("windsurf", "global", base)).toBe("/h/.config/devin/mcp_config.json");
    expect(mod.resolveConfigPath("windsurf", "global", { ...base, platform: "darwin" })).toBe(
      "/h/.config/devin/mcp_config.json",
    );
    expect(mod.resolveConfigPath("windsurf", "global", { ...base, xdgConfigHome: "/x" })).toBe(
      "/x/devin/mcp_config.json",
    );
  });

  it("uses %APPDATA% on Windows with the roaming fallback", () => {
    expect(
      mod.resolveConfigPath("windsurf", "global", { ...base, platform: "win32", appData: "C:\\AD" }),
    ).toContain("C:\\AD");
    expect(mod.resolveConfigPath("windsurf", "global", { ...base, platform: "win32" })).toBe(
      "/h/AppData/Roaming/devin/mcp_config.json",
    );
  });

  it("resolves .devin/mcp_config.json for --project", () => {
    expect(mod.resolveConfigPath("windsurf", "project", base)).toBe("/w/.devin/mcp_config.json");
  });

  it("writes a serverUrl entry with the bearer header", () => {
    expect(mod.buildServerEntry("windsurf", "T")).toEqual({
      serverUrl: "https://mcp.voyagier.com/api/mcp",
      headers: { Authorization: "Bearer T" },
    });
  });

  it("creates the user config, making the directory", async () => {
    await run("windsurf");
    const config = readJson(join(env.home, ".config", "devin", "mcp_config.json"));
    expect(config.mcpServers.voyagier).toEqual({
      serverUrl: "https://mcp.voyagier.com/api/mcp",
      headers: { Authorization: `Bearer ${TOKEN}` },
    });
    expect(stdout.join("\n")).toMatch(/Restart Windsurf/);
    expect(stdout.join("\n")).toMatch(/\.codeium\/windsurf/);
  });

  it("creates ./.devin/mcp_config.json for --project", async () => {
    await run("windsurf", "--project");
    expect(existsSync(join(env.cwd, ".devin", "mcp_config.json"))).toBe(true);
    expect(stdout.join("\n")).toMatch(/out of version control/i);
  });

  it("merges into a config with other servers and updates its own entry", async () => {
    const dir = join(env.home, ".config", "devin");
    mkdirSync(dir, { recursive: true });
    const path = join(dir, "mcp_config.json");
    writeFileSync(
      path,
      JSON.stringify({
        mcpServers: {
          other: { command: "node", args: ["x.js"] },
          voyagier: { serverUrl: "https://old" },
        },
      }),
    );

    await run("windsurf");

    const config = readJson(path);
    expect(config.mcpServers.other).toEqual({ command: "node", args: ["x.js"] });
    expect(config.mcpServers.voyagier.serverUrl).toBe("https://mcp.voyagier.com/api/mcp");
    expect(stdout.join("\n")).toContain("Updated");
  });

  it("aborts on a corrupt file without touching it", async () => {
    const dir = join(env.home, ".config", "devin");
    mkdirSync(dir, { recursive: true });
    const path = join(dir, "mcp_config.json");
    writeFileSync(path, "[]");

    const err = await runExpectingError("windsurf");

    expect(err.code).toBe("STATE_CORRUPT");
    expect(readFileSync(path, "utf-8")).toBe("[]");
  });

  it("dry-runs with the token masked and nothing written", async () => {
    await run("windsurf", "--dry-run", "--json");
    expect(existsSync(join(env.home, ".config", "devin", "mcp_config.json"))).toBe(false);
    const payload = mockJsonOutput.mock.calls[0]![0] as any;
    expect(payload.data.action).toBe("none");
    expect(payload.data.entry.serverUrl).toBe("https://mcp.voyagier.com/api/mcp");
    expect(JSON.stringify(payload)).not.toContain(TOKEN);
  });
});

describe("gemini", () => {
  const base: InstallEnv = { home: "/h", cwd: "/w", platform: "linux" };

  it("defaults to the project settings file, like gemini mcp add", () => {
    expect(mod.defaultScope("gemini")).toBe<Scope>("project");
    expect(mod.resolveConfigPath("gemini", "project", base)).toBe("/w/.gemini/settings.json");
    expect(mod.resolveConfigPath("gemini", "global", base)).toBe("/h/.gemini/settings.json");
  });

  it("writes an httpUrl entry with the bearer header", () => {
    expect(mod.buildServerEntry("gemini", "T")).toEqual({
      httpUrl: "https://mcp.voyagier.com/api/mcp",
      headers: { Authorization: "Bearer T" },
    });
  });

  it("creates ./.gemini/settings.json by default", async () => {
    await run("gemini");
    const config = readJson(join(env.cwd, ".gemini", "settings.json"));
    expect(config).toEqual({
      mcpServers: {
        voyagier: {
          httpUrl: "https://mcp.voyagier.com/api/mcp",
          headers: { Authorization: `Bearer ${TOKEN}` },
        },
      },
    });
    expect(stdout.join("\n")).toMatch(/Restart Gemini CLI/);
  });

  it("creates ~/.gemini/settings.json for --global", async () => {
    await run("gemini", "--global");
    expect(existsSync(join(env.home, ".gemini", "settings.json"))).toBe(true);
    expect(existsSync(join(env.cwd, ".gemini", "settings.json"))).toBe(false);
  });

  it("keeps the rest of settings.json, which holds Gemini's other settings", async () => {
    const dir = join(env.home, ".gemini");
    mkdirSync(dir, { recursive: true });
    const path = join(dir, "settings.json");
    writeFileSync(
      path,
      JSON.stringify(
        {
          theme: "Default",
          selectedAuthType: "oauth-personal",
          mcp: { allowed: ["voyagier"] },
          mcpServers: { github: { command: "docker", args: ["run"] } },
        },
        null,
        2,
      ),
    );

    await run("gemini", "--global");

    const config = readJson(path);
    expect(config.theme).toBe("Default");
    expect(config.selectedAuthType).toBe("oauth-personal");
    expect(config.mcp).toEqual({ allowed: ["voyagier"] });
    expect(config.mcpServers.github).toEqual({ command: "docker", args: ["run"] });
    expect(config.mcpServers.voyagier.httpUrl).toBe("https://mcp.voyagier.com/api/mcp");
    expect(readFileSync(path, "utf-8")).toContain('\n  "theme"');
  });

  it("updates an existing voyagier entry in place", async () => {
    mkdirSync(join(env.cwd, ".gemini"), { recursive: true });
    const path = join(env.cwd, ".gemini", "settings.json");
    writeFileSync(path, JSON.stringify({ mcpServers: { voyagier: { httpUrl: "https://old" } } }));

    await run("gemini");

    expect(readJson(path).mcpServers.voyagier.httpUrl).toBe("https://mcp.voyagier.com/api/mcp");
    expect(stdout.join("\n")).toContain("Updated");
  });

  it("aborts on a corrupt file without touching it", async () => {
    mkdirSync(join(env.cwd, ".gemini"), { recursive: true });
    const path = join(env.cwd, ".gemini", "settings.json");
    writeFileSync(path, '{"mcpServers": 1}');

    const err = await runExpectingError("gemini");

    expect(err.code).toBe("STATE_CORRUPT");
    expect(readFileSync(path, "utf-8")).toBe('{"mcpServers": 1}');
  });

  it("dry-runs with the token masked and nothing written", async () => {
    await run("gemini", "--dry-run");
    expect(existsSync(join(env.cwd, ".gemini", "settings.json"))).toBe(false);
    const out = stdout.join("\n");
    expect(out).toContain("httpUrl");
    expect(out).toContain(MASKED);
    expect(out).not.toContain(TOKEN);
  });
});

describe("mcp install — blank environment overrides", () => {
  // XDG_CONFIG_HOME= / COPILOT_HOME= / APPDATA= must behave like unset: a
  // blank value joined into a path would resolve the user-level file
  // relative to the current directory and put the token there.
  const base: InstallEnv = { home: "/h", cwd: "/w", platform: "linux" };

  it("falls back to ~/.copilot when COPILOT_HOME is blank", () => {
    expect(mod.resolveConfigPath("vscode", "global", { ...base, copilotHome: "" })).toBe(
      "/h/.copilot/mcp-config.json",
    );
    expect(mod.resolveConfigPath("vscode", "global", { ...base, copilotHome: "  " })).toBe(
      "/h/.copilot/mcp-config.json",
    );
  });

  it("falls back to ~/.config when XDG_CONFIG_HOME is blank", () => {
    expect(mod.resolveConfigPath("windsurf", "global", { ...base, xdgConfigHome: "" })).toBe(
      "/h/.config/devin/mcp_config.json",
    );
  });

  it("ignores a relative XDG_CONFIG_HOME or COPILOT_HOME, as the XDG spec requires", () => {
    // A relative value would put a "global" install inside the current project.
    expect(mod.resolveConfigPath("windsurf", "global", { ...base, xdgConfigHome: "config" })).toBe(
      "/h/.config/devin/mcp_config.json",
    );
    expect(mod.resolveConfigPath("windsurf", "global", { ...base, xdgConfigHome: "./x" })).toBe(
      "/h/.config/devin/mcp_config.json",
    );
    expect(mod.resolveConfigPath("vscode", "global", { ...base, copilotHome: "copilot" })).toBe(
      "/h/.copilot/mcp-config.json",
    );
  });

  it("ignores a relative APPDATA on Windows, judged by Windows path rules", () => {
    const win = { ...base, platform: "win32" };
    expect(mod.resolveConfigPath("windsurf", "global", { ...win, appData: "AppData\\Roaming" })).toBe(
      "/h/AppData/Roaming/devin/mcp_config.json",
    );
    expect(mod.resolveConfigPath("claude-desktop", "global", { ...win, appData: "Roaming" })).toBe(
      "/h/AppData/Roaming/Claude/claude_desktop_config.json",
    );
    // A drive-letter path is absolute on Windows even though it is not on POSIX.
    expect(mod.resolveConfigPath("vscode", "global", { ...win, copilotHome: "C:\\cp" })).toBe(
      join("C:\\cp", "mcp-config.json"),
    );
  });

  it("writes the global windsurf file under the home directory when XDG_CONFIG_HOME is relative", async () => {
    env = { ...env, xdgConfigHome: "config" };
    await run("windsurf");
    expect(existsSync(join(env.home, ".config", "devin", "mcp_config.json"))).toBe(true);
    expect(existsSync(join(env.cwd, "config"))).toBe(false);
  });

  it("falls back to the roaming default when APPDATA is blank", () => {
    const win = { ...base, platform: "win32", appData: "" };
    expect(mod.resolveConfigPath("windsurf", "global", win)).toBe(
      "/h/AppData/Roaming/devin/mcp_config.json",
    );
    expect(mod.resolveConfigPath("claude-desktop", "global", win)).toBe(
      "/h/AppData/Roaming/Claude/claude_desktop_config.json",
    );
  });

  it("writes the global vscode file under the home directory, not the cwd, when COPILOT_HOME is blank", async () => {
    env = { ...env, copilotHome: "" };
    await run("vscode");
    expect(existsSync(join(env.home, ".copilot", "mcp-config.json"))).toBe(true);
    expect(existsSync(join(env.cwd, "mcp-config.json"))).toBe(false);
  });
});

describe("mcp install — client list", () => {
  it("names every client in the unknown-client error", async () => {
    const err = await runExpectingError("emacs");
    for (const id of ["claude-code", "cursor", "claude-desktop", "vscode", "windsurf", "gemini", "codex"]) {
      expect(err.message).toContain(id);
    }
  });
});

// ── Codex (TOML) ───────────────────────────────────────────────────────────
//
// config.toml is the user's main Codex config, usually hand-written with
// comments. The contract: our [mcp_servers.voyagier] table is the only thing
// that changes; every other byte survives.

describe("codex", () => {
  const base: InstallEnv = { home: "/h", cwd: "/w", platform: "linux" };
  const ENTRY_TOML =
    "[mcp_servers.voyagier]\n" +
    'url = "https://mcp.voyagier.com/api/mcp"\n' +
    'http_headers = { Authorization = "Bearer ' +
    TOKEN +
    '" }\n';

  function codexPath(): string {
    return join(env.home, ".codex", "config.toml");
  }
  function seed(content: string): string {
    mkdirSync(join(env.home, ".codex"), { recursive: true });
    writeFileSync(codexPath(), content);
    return codexPath();
  }

  it("resolves ~/.codex/config.toml by default, honoring $CODEX_HOME, and .codex/config.toml for --project", () => {
    expect(mod.defaultScope("codex")).toBe<Scope>("global");
    expect(mod.configFormat("codex")).toBe("toml");
    expect(mod.configFormat("cursor")).toBe("json");
    expect(mod.resolveConfigPath("codex", "global", base)).toBe("/h/.codex/config.toml");
    expect(mod.resolveConfigPath("codex", "global", { ...base, codexHome: "/cx" })).toBe(
      "/cx/config.toml",
    );
    expect(mod.resolveConfigPath("codex", "project", base)).toBe("/w/.codex/config.toml");
    // A blank or relative CODEX_HOME behaves like unset — never a path relative to the cwd.
    expect(mod.resolveConfigPath("codex", "global", { ...base, codexHome: "" })).toBe(
      "/h/.codex/config.toml",
    );
    expect(mod.resolveConfigPath("codex", "global", { ...base, codexHome: "codex" })).toBe(
      "/h/.codex/config.toml",
    );
  });

  it("builds a url + http_headers entry", () => {
    expect(mod.buildServerEntry("codex", "T")).toEqual({
      url: "https://mcp.voyagier.com/api/mcp",
      http_headers: { Authorization: "Bearer T" },
    });
  });

  it("renders the entry as a [mcp_servers.voyagier] table with an inline header map", () => {
    expect(mod.renderTomlSection(mod.buildServerEntry("codex", TOKEN))).toBe(ENTRY_TOML);
  });

  it("escapes quotes and backslashes in TOML strings so the file still parses", () => {
    const tricky = 'a"b\\c';
    const { body, config } = mod.mergeTomlServerEntry(null, mod.buildServerEntry("codex", tricky), "/p");
    expect(body).toContain('Authorization = "Bearer a\\"b\\\\c"');
    expect((config.mcp_servers as any).voyagier.http_headers.Authorization).toBe(`Bearer ${tricky}`);
  });

  it("creates ~/.codex/config.toml from scratch", async () => {
    await run("codex");
    expect(readFileSync(codexPath(), "utf-8")).toBe(ENTRY_TOML);
    expect(stdout.join("\n")).toMatch(/Restart Codex/);
    expect(stdout.join("\n")).toMatch(/bearer_token_env_var/);
  });

  it("creates ./.codex/config.toml for --project and warns about the token", async () => {
    await run("codex", "--project");
    expect(readFileSync(join(env.cwd, ".codex", "config.toml"), "utf-8")).toBe(ENTRY_TOML);
    expect(stdout.join("\n")).toMatch(/out of version control/i);
    expect(stdout.join("\n")).toMatch(/trusted/);
  });

  it("appends to an existing config and keeps every other byte, comments included", async () => {
    const existing =
      "# Codex settings\n" +
      'model = "gpt-5"   # pinned\n' +
      "approval_policy = \"on-request\"\n" +
      "\n" +
      "[mcp_servers.context7]\n" +
      'command = "npx"\n' +
      'args = ["-y", "@upstash/context7-mcp"]\n' +
      "\n" +
      "[mcp_servers.context7.env]\n" +
      'MY_ENV_VAR = "MY_ENV_VALUE"   # keep me\n';
    const path = seed(existing);

    await run("codex");

    const raw = readFileSync(path, "utf-8");
    expect(raw.startsWith(existing.trimEnd() + "\n\n")).toBe(true);
    expect(raw).toBe(existing.trimEnd() + "\n\n" + ENTRY_TOML);
    expect(stdout.join("\n")).toContain("Added");
  });

  it("replaces an existing [mcp_servers.voyagier] table in place, sub-tables included", async () => {
    const path = seed(
      "model = \"gpt-5\"\n" +
        "\n" +
        "[mcp_servers.voyagier]\n" +
        'url = "https://old"\n' +
        'bearer_token_env_var = "OLD"\n' +
        "\n" +
        "[mcp_servers.voyagier.tools.search]   # stale\n" +
        'approval_mode = "approve"\n' +
        "\n" +
        "[mcp_servers.other]\n" +
        'url = "https://other"\n' +
        "\n" +
        "[projects.\"/w\"]\n" +
        'trust_level = "trusted"\n',
    );

    await run("codex");

    const raw = readFileSync(path, "utf-8");
    expect(raw).toBe(
      "model = \"gpt-5\"\n" +
        "\n" +
        ENTRY_TOML +
        "\n" +
        "[mcp_servers.other]\n" +
        'url = "https://other"\n' +
        "\n" +
        "[projects.\"/w\"]\n" +
        'trust_level = "trusted"\n',
    );
    expect(raw).not.toContain("OLD");
    expect(raw).not.toContain("approval_mode");
    expect(stdout.join("\n")).toContain("Updated");
  });

  it("matches the header with TOML's permitted whitespace and quoting", () => {
    const { body, replaced } = mod.mergeTomlServerEntry(
      '[ mcp_servers . "voyagier" ]  # old\nurl = "https://old"\n',
      mod.buildServerEntry("codex", "T"),
      "/p",
    );
    expect(replaced).toBe(true);
    expect(body).not.toContain("https://old");
    expect(body).toContain('url = "https://mcp.voyagier.com/api/mcp"');
  });

  it("recognizes a header whose first component is quoted", () => {
    const { body, replaced } = mod.mergeTomlServerEntry(
      '["mcp_servers"."voyagier"]\nurl = "https://old"\n\n[\'mcp_servers\'.voyagier.env]\nX = "1"\n',
      mod.buildServerEntry("codex", "T"),
      "/p",
    );
    expect(replaced).toBe(true);
    expect(body).not.toContain("https://old");
    expect(body).not.toContain('X = "1"');
    expect(body).toBe(mod.renderTomlSection(mod.buildServerEntry("codex", "T")));
  });

  it("keeps a comment that introduces the next section, and comments after the last table", () => {
    const { body } = mod.mergeTomlServerEntry(
      "[mcp_servers.voyagier]\n" +
        "# ours: goes\n" +
        'url = "https://old"\n' +
        "\n" +
        "# Context7 — keep me\n" +
        "# second line\n" +
        "[mcp_servers.context7]\n" +
        'command = "npx"\n' +
        "\n" +
        "[mcp_servers.voyagier.tools.search]\n" +
        'approval_mode = "approve"\n' +
        "\n" +
        "# trailing note at the end of the file\n",
      mod.buildServerEntry("codex", "T"),
      "/p",
    );
    expect(body).toBe(
      mod.renderTomlSection(mod.buildServerEntry("codex", "T")) +
        "\n" +
        "# Context7 — keep me\n" +
        "# second line\n" +
        "[mcp_servers.context7]\n" +
        'command = "npx"\n' +
        "\n" +
        "# trailing note at the end of the file\n",
    );
    expect(body).not.toContain("# ours: goes");
  });

  it("keeps Windows line endings and the comments around our table in a CRLF file", () => {
    const entry = mod.buildServerEntry("codex", "T");
    const crlfSection = mod.renderTomlSection(entry).replace(/\n/g, "\r\n");
    const { body } = mod.mergeTomlServerEntry(
      'model = "o3"\r\n' +
        "\r\n" +
        "[mcp_servers.voyagier]\r\n" +
        'url = "https://old"\r\n' +
        "\r\n" +
        "# Context7 — keep me\r\n" +
        "[mcp_servers.context7]\r\n" +
        'command = "npx"\r\n',
      entry,
      "/p",
    );
    expect(body).toBe(
      'model = "o3"\r\n' +
        "\r\n" +
        crlfSection +
        "\r\n" +
        "# Context7 — keep me\r\n" +
        "[mcp_servers.context7]\r\n" +
        'command = "npx"\r\n',
    );
    // Appending to a CRLF file uses CRLF too.
    expect(mod.mergeTomlServerEntry("# keep me\r\n", entry, "/p").body).toBe("# keep me\r\n\r\n" + crlfSection);
  });

  it("replaces a sub-table whose quoted name contains ]", () => {
    const entry = mod.buildServerEntry("codex", "T");
    const { body, replaced } = mod.mergeTomlServerEntry(
      "[mcp_servers.voyagier]\n" +
        'url = "https://old"\n' +
        "\n" +
        '[mcp_servers.voyagier.tools."search[docs]"]\n' +
        'approval_mode = "approve"\n' +
        "\n" +
        "[mcp_servers.context7]\n" +
        'command = "npx"\n',
      entry,
      "/p",
    );
    expect(replaced).toBe(true);
    expect(body).toBe(mod.renderTomlSection(entry) + "\n" + "[mcp_servers.context7]\n" + 'command = "npx"\n');
  });

  it("replaces a quoted-] sub-table header that has a comment after it", () => {
    const entry = mod.buildServerEntry("codex", "T");
    const { body } = mod.mergeTomlServerEntry(
      "[mcp_servers.voyagier]\n" +
        'url = "https://old"\n' +
        "\n" +
        "[ mcp_servers . voyagier . tools . 'a]b' ]   # note on the tool\n" +
        'approval_mode = "approve"\n',
      entry,
      "/p",
    );
    expect(body).toBe(mod.renderTomlSection(entry));
  });

  it("still aborts on an array-of-tables under voyagier", () => {
    const aot =
      "[mcp_servers.voyagier]\n" + 'url = "https://old"\n' + "\n" + '[[mcp_servers.voyagier."x]y"]]\n' + "a = 1\n";
    expect(() => mod.mergeTomlServerEntry(aot, mod.buildServerEntry("codex", "T"), "/p")).toThrow(
      /could not be updated safely|cannot update/,
    );
  });

  it("does not treat a [-led line inside a multi-line array as a header", () => {
    const entry = mod.buildServerEntry("codex", "T");
    const lists = 'pairs = [\n  ["mcp_servers", "voyagier"],\n  ["a", "b]c"],\n]\n';
    const { body, replaced } = mod.mergeTomlServerEntry(lists, entry, "/p");
    expect(replaced).toBe(false);
    expect(body).toBe(lists + "\n" + mod.renderTomlSection(entry));
  });

  it("recognizes a header whose key is written with a TOML escape", () => {
    const { body, replaced } = mod.mergeTomlServerEntry(
      '[mcp_servers."voya\\u0067ier"]\nurl = "https://old"\n',
      mod.buildServerEntry("codex", "T"),
      "/p",
    );
    expect(replaced).toBe(true);
    expect(body).toBe(mod.renderTomlSection(mod.buildServerEntry("codex", "T")));
  });

  it("does not treat an array-of-tables [[mcp_servers.voyagier]] as updatable", () => {
    const aot = "[[mcp_servers.voyagier]]\nurl = \"https://old\"\n";
    expect(() => mod.mergeTomlServerEntry(aot, mod.buildServerEntry("codex", "T"), "/p")).toThrow(
      /cannot update/,
    );
  });

  it("does not mistake [mcp_servers.voyagier2] for our table", () => {
    const other = "[mcp_servers.voyagier2]\n" + 'url = "https://two"\n';
    const { body, replaced } = mod.mergeTomlServerEntry(other, mod.buildServerEntry("codex", "T"), "/p");
    expect(replaced).toBe(false);
    expect(body.startsWith(other)).toBe(true);
    expect(body).toContain("[mcp_servers.voyagier]\n");
  });

  it("aborts on invalid TOML without touching the file", async () => {
    const corrupt = "[mcp_servers.other\nurl = \"x\"\n";
    const path = seed(corrupt);

    const err = await runExpectingError("codex");

    expect(err.code).toBe("STATE_CORRUPT");
    expect(err.message).toContain(path);
    expect(err.message).toContain("not valid TOML");
    expect(readFileSync(path, "utf-8")).toBe(corrupt);
  });

  it("reports only the position of a TOML error, never the source line, which may hold a token", async () => {
    const corrupt = "[mcp_servers.other]\nurl = \"https://x\"\n[broken\nbearer = \"Bearer leaked_secret_value\"\n";
    seed(corrupt);

    const err = await runExpectingError("codex");

    expect(err.code).toBe("STATE_CORRUPT");
    expect(err.message).toMatch(/not valid TOML \(line 3, column \d+\)/);
    expect(err.message).not.toContain("leaked_secret_value");
    expect(err.message).not.toContain("[broken");
  });

  it("treats an unchanged nan value elsewhere in the file as unchanged", () => {
    const { body } = mod.mergeTomlServerEntry(
      "[tuning]\nratio = nan\n",
      mod.buildServerEntry("codex", "T"),
      "/p",
    );
    expect(body.startsWith("[tuning]\nratio = nan\n")).toBe(true);
    expect(body).toContain("[mcp_servers.voyagier]");
  });

  it("appends without altering trailing whitespace or blank lines at the end of the file", () => {
    const entry = mod.buildServerEntry("codex", "T");
    const section = mod.renderTomlSection(entry);
    // Trailing spaces on the last comment and extra blank lines are bytes we do not own.
    const spaced = "# last comment   \n\n\n";
    expect(mod.mergeTomlServerEntry(spaced, entry, "/p").body).toBe(spaced + section);
    // One trailing newline gets exactly one blank line before the table.
    expect(mod.mergeTomlServerEntry('a = 1\n', entry, "/p").body).toBe("a = 1\n\n" + section);
    // No trailing newline at all gets a newline plus the blank line.
    expect(mod.mergeTomlServerEntry("a = 1", entry, "/p").body).toBe("a = 1\n\n" + section);
  });

  it("aborts when mcp_servers is not a table", async () => {
    const path = seed('mcp_servers = "nope"\n');
    const err = await runExpectingError("codex");
    expect(err.code).toBe("STATE_CORRUPT");
    expect(err.message).toMatch(/not a table/);
    expect(readFileSync(path, "utf-8")).toBe('mcp_servers = "nope"\n');
  });

  it("aborts when voyagier is defined as an inline table it cannot safely rewrite", async () => {
    const inline = "[mcp_servers]\n" + 'voyagier = { url = "https://old" }\n';
    const path = seed(inline);

    const err = await runExpectingError("codex");

    expect(err.code).toBe("STATE_CORRUPT");
    expect(err.message).toMatch(/cannot update/);
    expect(readFileSync(path, "utf-8")).toBe(inline);
  });

  it("dry-runs with the TOML fragment and the token masked, writing nothing", async () => {
    await run("codex", "--dry-run");

    expect(existsSync(codexPath())).toBe(false);
    const out = stdout.join("\n");
    expect(out).toContain(codexPath());
    expect(out).toContain("[mcp_servers.voyagier]");
    expect(out).toContain('http_headers = { Authorization = "Bearer ' + MASKED + '" }');
    expect(out).not.toContain(TOKEN);
  });

  it("dry-run leaves an existing config.toml byte-identical", async () => {
    const existing = "# untouched\n[mcp_servers.voyagier]\nurl = \"https://old\"\n";
    const path = seed(existing);
    await run("codex", "--dry-run");
    expect(readFileSync(path, "utf-8")).toBe(existing);
  });

  it("masks the token in the --json envelope while writing the real one", async () => {
    await run("codex", "--json");

    const payload = mockJsonOutput.mock.calls[0]![0] as any;
    expect(payload.data).toMatchObject({ client: "codex", scope: "global", action: "added" });
    expect(payload.data.entry).toEqual({
      url: "https://mcp.voyagier.com/api/mcp",
      http_headers: { Authorization: `Bearer ${MASKED}` },
    });
    expect(JSON.stringify(payload)).not.toContain(TOKEN);
    expect(readFileSync(codexPath(), "utf-8")).toContain(`Bearer ${TOKEN}`);
  });

  it("never prints the token on the success path", async () => {
    await run("codex");
    const out = stdout.join("\n");
    expect(out).not.toContain(TOKEN);
    expect(out).toContain(MASKED);
  });

  it("creates the new file owner-readable only", async () => {
    await run("codex");
    const { statSync } = await import("fs");
    if (process.platform !== "win32") expect(statSync(codexPath()).mode & 0o777).toBe(0o600);
  });
});
