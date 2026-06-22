/**
 * Tests for tools/detect-modules.js
 *
 * The module detects which vsix plugins need to be rebuilt based on changed
 * files. Key functions: parseArgs, hit, readChanged, main (stdout output).
 */
const path = require("path");
const fs = require("fs");
const { execFileSync } = require("child_process");

const SCRIPT = path.resolve(__dirname, "..", "tools", "detect-modules.js");
const MODULES_JSON = path.resolve(__dirname, "..", "tools", "modules.json");

// Helper: run detect-modules.js with args and optional stdin
function run(args = [], stdin = "") {
  const opts = { encoding: "utf8", timeout: 10000 };
  if (stdin) opts.input = stdin;
  return JSON.parse(
    execFileSync("node", [SCRIPT, ...args], opts).trim()
  );
}

// Read modules.json for expected keys
const reg = JSON.parse(fs.readFileSync(MODULES_JSON, "utf8"));
const allKeys = reg.modules.filter((m) => m.kind === "vsix").map((m) => m.key);

describe("detect-modules.js", () => {
  describe("--all flag", () => {
    it("returns all vsix module keys", () => {
      const result = run(["--all"]);
      expect(result).toEqual(allKeys);
    });
  });

  describe("--stdin mode", () => {
    it("detects rt-flow from plugins/rt-flow/ change", () => {
      const result = run(["--stdin"], "plugins/rt-flow/extension.js\n");
      expect(result).toEqual(["rt-flow"]);
    });

    it("detects dao-proxy-min from plugins/dao-proxy-min/ change", () => {
      const result = run(["--stdin"], "plugins/dao-proxy-min/extension.js\n");
      expect(result).toEqual(["dao-proxy-min"]);
    });

    it("detects dao-proxy-pro from plugins/dao-proxy-pro/ change", () => {
      const result = run(["--stdin"], "plugins/dao-proxy-pro/extension.js\n");
      expect(result).toEqual(["dao-proxy-pro"]);
    });

    it("returns empty array when no trigger matches", () => {
      const result = run(["--stdin"], "docs/some-file.md\n");
      expect(result).toEqual([]);
    });

    it("returns all keys when infra file is changed", () => {
      const infraFiles = [
        ".github/workflows/release.yml",
        "scripts/build-vsix.mjs",
        "tools/modules.json",
        "tools/detect-modules.js",
        "tools/release-notes.js",
        "tools/gen-readme-index.js",
      ];
      for (const f of infraFiles) {
        const result = run(["--stdin"], f + "\n");
        expect(result).toEqual(allKeys);
      }
    });

    it("detects multiple modules from mixed changes", () => {
      const stdin = [
        "plugins/rt-flow/foo.js",
        "plugins/dao-proxy-pro/bar.js",
      ].join("\n") + "\n";
      const result = run(["--stdin"], stdin);
      expect(result).toContain("rt-flow");
      expect(result).toContain("dao-proxy-pro");
      expect(result).not.toContain("dao-proxy-min");
    });

    it("handles empty stdin gracefully", () => {
      const result = run(["--stdin"], "");
      expect(result).toEqual([]);
    });
  });

  describe("--files mode", () => {
    const tmpFile = path.join(__dirname, "_tmp_changed_files.txt");

    afterEach(() => {
      try { fs.unlinkSync(tmpFile); } catch {}
    });

    it("reads changed files from a file", () => {
      fs.writeFileSync(tmpFile, "plugins/rt-flow/extension.js\n");
      const result = run(["--files", tmpFile]);
      expect(result).toEqual(["rt-flow"]);
    });

    it("handles file with blank lines", () => {
      fs.writeFileSync(tmpFile, "\nplugins/dao-proxy-min/x.js\n\n\n");
      const result = run(["--files", tmpFile]);
      expect(result).toEqual(["dao-proxy-min"]);
    });
  });
});
