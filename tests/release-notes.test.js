/**
 * Tests for tools/release-notes.js
 *
 * The module generates per-module release notes including install instructions,
 * asset URLs, and changelog extraction.
 */
const path = require("path");
const fs = require("fs");
const { execFileSync } = require("child_process");

const SCRIPT = path.resolve(__dirname, "..", "tools", "release-notes.js");
const REPO_ROOT = path.resolve(__dirname, "..");

function run(key, env = {}) {
  return execFileSync("node", [SCRIPT, key], {
    encoding: "utf8",
    cwd: REPO_ROOT,
    env: { ...process.env, ...env },
  });
}

const reg = JSON.parse(
  fs.readFileSync(path.join(REPO_ROOT, "tools", "modules.json"), "utf8")
);

describe("release-notes.js", () => {
  it("exits with error for unknown module key", () => {
    expect(() => {
      execFileSync("node", [SCRIPT, "nonexistent-module"], {
        encoding: "utf8",
        cwd: REPO_ROOT,
      });
    }).toThrow();
  });

  for (const m of reg.modules) {
    describe(`module: ${m.key}`, () => {
      let output;
      let pkg;

      beforeAll(() => {
        output = run(m.key);
        pkg = JSON.parse(
          fs.readFileSync(path.join(REPO_ROOT, m.dir, "package.json"), "utf8")
        );
      });

      it("includes module title and version in heading", () => {
        expect(output).toContain(`# ${m.title} — v${pkg.version}`);
      });

      it("includes module description", () => {
        expect(output).toContain(m.desc);
      });

      it("includes install instructions", () => {
        expect(output).toContain("## 安装");
        expect(output).toContain("code --install-extension");
        expect(output).toContain(`${m.name}-${pkg.version}.vsix`);
      });

      it("includes correct asset download URL", () => {
        const tag = `${m.key}-v${pkg.version}`;
        expect(output).toContain(`releases/download/${tag}/`);
      });

      it("includes extension id", () => {
        expect(output).toContain(m.extId);
      });
    });
  }

  it("uses custom GITHUB_REPOSITORY env var", () => {
    const m = reg.modules[0];
    const output = run(m.key, { GITHUB_REPOSITORY: "myorg/myrepo" });
    expect(output).toContain("github.com/myorg/myrepo");
  });
});
