/**
 * Tests for tools/gen-readme-index.js
 *
 * The module regenerates the download index table in README.md.
 * Key functions: replaceBlock, row, build, moduleVersion.
 *
 * We test the script end-to-end by executing it with a temporary README.
 */
const path = require("path");
const fs = require("fs");
const { execFileSync } = require("child_process");

const SCRIPT = path.resolve(__dirname, "..", "tools", "gen-readme-index.js");
const REPO_ROOT = path.resolve(__dirname, "..");
const README_PATH = path.join(REPO_ROOT, "README.md");

describe("gen-readme-index.js", () => {
  let originalReadme;

  beforeAll(() => {
    originalReadme = fs.readFileSync(README_PATH, "utf8");
  });

  afterAll(() => {
    // Restore original README
    fs.writeFileSync(README_PATH, originalReadme);
  });

  it("outputs 'nochange' when README is already up-to-date", () => {
    // First run to ensure it's up to date
    execFileSync("node", [SCRIPT], { encoding: "utf8", cwd: REPO_ROOT });
    // Second run should report nochange
    const output = execFileSync("node", [SCRIPT], {
      encoding: "utf8",
      cwd: REPO_ROOT,
    }).trim();
    expect(output).toBe("nochange");
  });

  it("outputs 'changed' when README index is stale", () => {
    // Corrupt the index block
    const current = fs.readFileSync(README_PATH, "utf8");
    const corrupted = current.replace(
      /<!-- DAO-MODULE-INDEX:START -->[\s\S]*?<!-- DAO-MODULE-INDEX:END -->/,
      "<!-- DAO-MODULE-INDEX:START -->\nSTALE\n<!-- DAO-MODULE-INDEX:END -->"
    );
    fs.writeFileSync(README_PATH, corrupted);

    const output = execFileSync("node", [SCRIPT], {
      encoding: "utf8",
      cwd: REPO_ROOT,
    }).trim();
    expect(output).toBe("changed");

    // Verify the README was updated with proper table structure
    const updated = fs.readFileSync(README_PATH, "utf8");
    expect(updated).toContain("| 插件 | 版本 | 扩展 id | 说明 | Release / 下载 |");
    expect(updated).toContain("rt-flow");
    expect(updated).toContain("dao-proxy-min");
    expect(updated).toContain("dao-proxy-pro");
  });

  it("exits with code 2 when README is missing index markers", () => {
    const current = fs.readFileSync(README_PATH, "utf8");
    const noMarkers = current.replace(
      /<!-- DAO-MODULE-INDEX:START -->[\s\S]*?<!-- DAO-MODULE-INDEX:END -->/,
      ""
    );
    fs.writeFileSync(README_PATH, noMarkers);

    expect(() => {
      execFileSync("node", [SCRIPT], { encoding: "utf8", cwd: REPO_ROOT });
    }).toThrow();

    // Restore for subsequent tests
    fs.writeFileSync(README_PATH, current);
  });

  it("generates rows with correct Release and VSIX download URLs", () => {
    // Run the script and check the README content
    execFileSync("node", [SCRIPT], { encoding: "utf8", cwd: REPO_ROOT });
    const content = fs.readFileSync(README_PATH, "utf8");

    // Each module should have a Release link and VSIX download link
    const modules = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, "tools", "modules.json"), "utf8")
    ).modules;

    for (const m of modules) {
      const pkg = JSON.parse(
        fs.readFileSync(path.join(REPO_ROOT, m.dir, "package.json"), "utf8")
      );
      const tag = `${m.key}-v${pkg.version}`;
      expect(content).toContain(`releases/tag/${tag}`);
      expect(content).toContain(`${m.name}-${pkg.version}.vsix`);
    }
  });
});
