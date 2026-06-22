/**
 * Tests for tools/bundle-notes.js
 *
 * The module generates the all-in-one release notes combining all three
 * plugins with videos, install instructions, and source code links.
 */
const path = require("path");
const fs = require("fs");
const { execFileSync } = require("child_process");

const SCRIPT = path.resolve(__dirname, "..", "tools", "bundle-notes.js");
const REPO_ROOT = path.resolve(__dirname, "..");

function run(env = {}) {
  return execFileSync("node", [SCRIPT], {
    encoding: "utf8",
    cwd: REPO_ROOT,
    env: { ...process.env, ...env },
  });
}

const reg = JSON.parse(
  fs.readFileSync(path.join(REPO_ROOT, "tools", "modules.json"), "utf8")
);

describe("bundle-notes.js", () => {
  let output;

  beforeAll(() => {
    output = run();
  });

  it("includes the main title", () => {
    expect(output).toContain("Windsurf Assistant");
    expect(output).toContain("三插件 + 源代码 合一");
  });

  it("includes video links", () => {
    expect(output).toContain("bilibili.com/video/BV1Cdjn6VEhF");
    expect(output).toContain("bilibili.com/video/BV1sY9sBLE5M");
    expect(output).toContain("bilibili.com/video/BV1cELA6QEBY");
  });

  it("includes table with all modules", () => {
    for (const m of reg.modules) {
      expect(output).toContain(m.key);
      expect(output).toContain(m.extId);
    }
  });

  it("includes correct version for each module", () => {
    for (const m of reg.modules) {
      const pkg = JSON.parse(
        fs.readFileSync(path.join(REPO_ROOT, m.dir, "package.json"), "utf8")
      );
      expect(output).toContain(`\`${pkg.version}\``);
    }
  });

  it("includes VSIX download links with all-in-one tag", () => {
    for (const m of reg.modules) {
      const pkg = JSON.parse(
        fs.readFileSync(path.join(REPO_ROOT, m.dir, "package.json"), "utf8")
      );
      expect(output).toContain(
        `releases/download/all-in-one/${m.name}-${pkg.version}.vsix`
      );
    }
  });

  it("includes source code section", () => {
    expect(output).toContain("源代码");
    expect(output).toContain("windsurf-assistant-source.zip");
  });

  it("includes install instructions", () => {
    expect(output).toContain("## 🚀 安装");
    expect(output).toContain("code --install-extension");
  });

  it("uses custom GITHUB_REPOSITORY env var", () => {
    const customOutput = run({ GITHUB_REPOSITORY: "custom/repo" });
    expect(customOutput).toContain("github.com/custom/repo");
  });
});
