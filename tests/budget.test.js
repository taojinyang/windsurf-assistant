/**
 * Tests for plugins/dao-proxy-pro/vendor/外api/core/budget.js
 *
 * Token budget management: counting, trimming, schema compaction,
 * tool budget application, and Anthropic beta header composition.
 */
const path = require("path");
const fs = require("fs");

// Resolve vendor dir with Unicode name
const vendorBase = path.join(
  __dirname, "..", "plugins", "dao-proxy-pro", "vendor"
);
const apiDir = fs.readdirSync(vendorBase).find((d) => d.includes("api"));
const budget = require(path.join(vendorBase, apiDir, "core", "budget.js"));

describe("budget.js", () => {
  beforeAll(() => {
    budget.initBudget({ log: () => {} });
  });

  // ── countTokens ──────────────────────────────────────────
  describe("countTokens", () => {
    it("returns 0 for empty or null input", () => {
      expect(budget.countTokens("", "o200k_base")).toBe(0);
      expect(budget.countTokens(null, "o200k_base")).toBe(0);
      expect(budget.countTokens(undefined, "o200k_base")).toBe(0);
    });

    it("returns positive token count for English text", () => {
      const tokens = budget.countTokens("Hello, world!", "o200k_base");
      expect(tokens).toBeGreaterThan(0);
    });

    it("returns higher token count for CJK text than English of same length", () => {
      const cjk = budget.countTokens("你好世界测试", "o200k_base");
      const eng = budget.countTokens("abcdef", "o200k_base");
      expect(cjk).toBeGreaterThan(eng);
    });

    it("uses different ratios for different encoders", () => {
      const text = "Some representative text for comparison testing across encoders.";
      const o200k = budget.countTokens(text, "o200k_base");
      const p50k = budget.countTokens(text, "p50k_base");
      // p50k_base has higher ratio (0.55 vs 0.38), so more tokens
      expect(p50k).toBeGreaterThan(o200k);
    });

    it("falls back to default ratio for unknown encoder", () => {
      const tokens = budget.countTokens("test text", "nonexistent_encoder");
      expect(tokens).toBeGreaterThan(0);
    });
  });

  // ── countTokensMany ──────────────────────────────────────
  describe("countTokensMany", () => {
    it("returns array of token counts", () => {
      const results = budget.countTokensMany(["hello", "world", ""], "o200k_base");
      expect(results).toHaveLength(3);
      expect(results[0]).toBeGreaterThan(0);
      expect(results[1]).toBeGreaterThan(0);
      expect(results[2]).toBe(0);
    });

    it("returns empty array for non-array input", () => {
      expect(budget.countTokensMany(null, "o200k_base")).toEqual([]);
    });
  });

  // ── countMessageTokens ──────────────────────────────────
  describe("countMessageTokens", () => {
    it("returns 0 for null message", () => {
      expect(budget.countMessageTokens(null, "o200k_base")).toBe(0);
    });

    it("counts tokens for text message (base + content)", () => {
      const tokens = budget.countMessageTokens(
        { role: "user", content: "Hello" },
        "o200k_base"
      );
      // 4 base + content tokens
      expect(tokens).toBeGreaterThan(4);
    });

    it("counts tokens for multi-part content array", () => {
      const tokens = budget.countMessageTokens(
        {
          role: "user",
          content: [
            { type: "text", text: "Hello" },
            { type: "text", text: "World" },
          ],
        },
        "o200k_base"
      );
      expect(tokens).toBeGreaterThan(4);
    });

    it("counts image tokens as fixed 85", () => {
      const tokens = budget.countMessageTokens(
        {
          role: "user",
          content: [{ type: "image_url", image_url: { url: "data:..." } }],
        },
        "o200k_base"
      );
      // 4 (base) + 85 (image)
      expect(tokens).toBe(89);
    });

    it("counts tool_calls tokens", () => {
      const withTools = budget.countMessageTokens(
        {
          role: "assistant",
          content: "",
          tool_calls: [
            {
              function: {
                name: "search",
                arguments: '{"query": "test"}',
              },
            },
          ],
        },
        "o200k_base"
      );
      const without = budget.countMessageTokens(
        { role: "assistant", content: "" },
        "o200k_base"
      );
      expect(withTools).toBeGreaterThan(without);
    });

    it("counts reasoning_content tokens", () => {
      const tokens = budget.countMessageTokens(
        { role: "assistant", content: "", reasoning_content: "Let me think step by step..." },
        "o200k_base"
      );
      expect(tokens).toBeGreaterThan(4);
    });
  });

  // ── compactJSONSchema ────────────────────────────────────
  describe("compactJSONSchema", () => {
    it("strips title, description, examples, default, $schema, additionalProperties", () => {
      const schema = {
        $schema: "http://json-schema.org/draft-07/schema#",
        title: "MySchema",
        description: "A description",
        type: "object",
        additionalProperties: false,
        properties: {
          name: {
            type: "string",
            description: "The name",
            examples: ["foo"],
            default: "bar",
          },
        },
        required: ["name"],
      };
      const compacted = budget.compactJSONSchema(schema, true);
      expect(compacted).not.toHaveProperty("$schema");
      expect(compacted).not.toHaveProperty("title");
      expect(compacted).not.toHaveProperty("description");
      expect(compacted).not.toHaveProperty("additionalProperties");
      expect(compacted.type).toBe("object");
      expect(compacted.required).toEqual(["name"]);
      expect(compacted.properties.name).not.toHaveProperty("description");
      expect(compacted.properties.name).not.toHaveProperty("examples");
      expect(compacted.properties.name).not.toHaveProperty("default");
      expect(compacted.properties.name.type).toBe("string");
    });

    it("preserves all fields when stripDoc is false", () => {
      const schema = { title: "Keep", type: "string", description: "Keep this" };
      const result = budget.compactJSONSchema(schema, false);
      expect(result.title).toBe("Keep");
      expect(result.description).toBe("Keep this");
    });

    it("handles arrays in schema", () => {
      const schema = {
        type: "array",
        items: [
          { type: "string", description: "strip me" },
          { type: "number", title: "strip me too" },
        ],
      };
      const result = budget.compactJSONSchema(schema, true);
      expect(result.items[0]).not.toHaveProperty("description");
      expect(result.items[1]).not.toHaveProperty("title");
    });

    it("returns primitive values as-is", () => {
      expect(budget.compactJSONSchema(null)).toBeNull();
      expect(budget.compactJSONSchema(undefined)).toBeUndefined();
    });
  });

  // ── stripDocFields ───────────────────────────────────────
  describe("stripDocFields", () => {
    it("is equivalent to compactJSONSchema with stripDoc=true", () => {
      const schema = { title: "T", type: "object", description: "D" };
      expect(budget.stripDocFields(schema)).toEqual(
        budget.compactJSONSchema(schema, true)
      );
    });
  });

  // ── truncateToolDescription ──────────────────────────────
  describe("truncateToolDescription", () => {
    it("returns short description unchanged", () => {
      const desc = "Short description";
      expect(budget.truncateToolDescription(desc, 100, "o200k_base")).toBe(desc);
    });

    it("truncates long description and adds ellipsis", () => {
      const longDesc = "A".repeat(5000);
      const result = budget.truncateToolDescription(longDesc, 10, "o200k_base");
      expect(result.length).toBeLessThan(longDesc.length);
      expect(result).toMatch(/\.\.\.$/);
    });

    it("handles null/empty input", () => {
      expect(budget.truncateToolDescription("", 100, "o200k_base")).toBe("");
      expect(budget.truncateToolDescription(null, 100, "o200k_base")).toBe("");
    });
  });

  // ── appendSystemDirective ────────────────────────────────
  describe("appendSystemDirective", () => {
    it("appends directive to existing system prompt", () => {
      const result = budget.appendSystemDirective("You are helpful.", "Be concise.");
      expect(result).toBe("You are helpful.\n\nBe concise.");
    });

    it("returns directive alone when system is empty", () => {
      expect(budget.appendSystemDirective("", "Be concise.")).toBe("Be concise.");
      expect(budget.appendSystemDirective(null, "Be concise.")).toBe("Be concise.");
    });

    it("returns system alone when directive is empty", () => {
      expect(budget.appendSystemDirective("You are helpful.", "")).toBe("You are helpful.");
      expect(budget.appendSystemDirective("You are helpful.", null)).toBe("You are helpful.");
    });
  });

  // ── composeAnthropicBeta ─────────────────────────────────
  describe("composeAnthropicBeta", () => {
    it("includes prompt-caching by default", () => {
      const result = budget.composeAnthropicBeta();
      expect(result).toContain("prompt-caching-2024-07-31");
    });

    it("excludes prompt-caching when disabled", () => {
      const result = budget.composeAnthropicBeta({ promptCaching: false });
      expect(result).not.toContain("prompt-caching");
    });

    it("includes extended thinking when enabled", () => {
      const result = budget.composeAnthropicBeta({ extendedThinking: true });
      expect(result).toContain("interleaved-thinking-2025-05-14");
    });

    it("includes code execution when enabled", () => {
      const result = budget.composeAnthropicBeta({ codeExecution: true });
      expect(result).toContain("code-execution-2025-05-22");
    });

    it("combines multiple features", () => {
      const result = budget.composeAnthropicBeta({
        extendedThinking: true,
        codeExecution: true,
      });
      expect(result).toContain("prompt-caching");
      expect(result).toContain("interleaved-thinking");
      expect(result).toContain("code-execution");
    });
  });

  // ── matchesRefusal ───────────────────────────────────────
  describe("matchesRefusal", () => {
    it("detects common refusal patterns", () => {
      expect(budget.matchesRefusal("I can't help with that")).toBe(true);
      expect(budget.matchesRefusal("I cannot assist you")).toBe(true);
      expect(budget.matchesRefusal("I'm unable to do that")).toBe(true);
      expect(budget.matchesRefusal("As an AI language model, I cannot")).toBe(true);
      expect(budget.matchesRefusal("This violates our content policy")).toBe(true);
      expect(budget.matchesRefusal("against safety guidelines")).toBe(true);
    });

    it("returns false for normal responses", () => {
      expect(budget.matchesRefusal("Here is the code you requested")).toBe(false);
      expect(budget.matchesRefusal("The function works correctly")).toBe(false);
    });

    it("returns false for null/empty input", () => {
      expect(budget.matchesRefusal("")).toBe(false);
      expect(budget.matchesRefusal(null)).toBe(false);
    });
  });

  // ── applyHistoryBudget ───────────────────────────────────
  describe("applyHistoryBudget", () => {
    it("returns empty result for empty messages", () => {
      const result = budget.applyHistoryBudget([], 1000, "o200k_base");
      expect(result.messages).toEqual([]);
      expect(result.historyTokens).toBe(0);
      expect(result.messagesTrimmed).toBe(0);
    });

    it("preserves all messages when within budget", () => {
      const msgs = [
        { role: "user", content: "hi" },
        { role: "assistant", content: "hello" },
      ];
      const result = budget.applyHistoryBudget(msgs, 100000, "o200k_base");
      expect(result.messages).toHaveLength(2);
      expect(result.messagesTrimmed).toBe(0);
    });

    it("trims older messages when budget exceeded", () => {
      const msgs = [];
      for (let i = 0; i < 50; i++) {
        msgs.push({ role: "user", content: "x".repeat(200) });
        msgs.push({ role: "assistant", content: "y".repeat(200) });
      }
      const result = budget.applyHistoryBudget(msgs, 100, "o200k_base");
      expect(result.messages.length).toBeLessThan(msgs.length);
      expect(result.messagesTrimmed).toBeGreaterThan(0);
    });

    it("preserves system messages separately", () => {
      const msgs = [
        { role: "system", content: "You are a helper" },
        { role: "user", content: "x".repeat(500) },
        { role: "assistant", content: "y".repeat(500) },
        { role: "user", content: "latest" },
      ];
      const result = budget.applyHistoryBudget(msgs, 50, "o200k_base");
      const systemMsgs = result.messages.filter((m) => m.role === "system");
      expect(systemMsgs.length).toBe(1);
    });
  });

  // ── applyToolsBudget ─────────────────────────────────────
  describe("applyToolsBudget", () => {
    it("returns empty result for empty tools", () => {
      const result = budget.applyToolsBudget([], budget.DEFAULT_BUDGET, "o200k_base");
      expect(result.tools).toEqual([]);
      expect(result.toolTokens).toBe(0);
    });

    it("preserves tools within budget", () => {
      const tools = [
        { type: "function", function: { name: "search", description: "Search files", parameters: { type: "object" } } },
      ];
      const result = budget.applyToolsBudget(tools, budget.DEFAULT_BUDGET, "o200k_base");
      expect(result.tools.length).toBe(1);
      expect(result.toolsRemoved).toBe(0);
    });

    it("compacts schema when configured", () => {
      const tools = [
        {
          type: "function",
          function: {
            name: "test_tool",
            description: "A tool",
            parameters: {
              type: "object",
              title: "StripMe",
              description: "StripMeToo",
              properties: {
                query: { type: "string", description: "StripThis" },
              },
            },
          },
        },
      ];
      const cfg = { ...budget.DEFAULT_BUDGET, compactSchema: true, stripDocFields: true };
      const result = budget.applyToolsBudget(tools, cfg, "o200k_base");
      const params = result.tools[0].function.parameters;
      expect(params).not.toHaveProperty("title");
      expect(params).not.toHaveProperty("description");
    });
  });

  // ── apply (main entry) ──────────────────────────────────
  describe("apply", () => {
    it("processes messages, tools, and system prompt", () => {
      const result = budget.apply({
        messages: [
          { role: "user", content: "Hello" },
          { role: "assistant", content: "Hi there" },
        ],
        tools: [
          { type: "function", function: { name: "search", description: "Search", parameters: {} } },
        ],
        system: "You are a helpful assistant",
        modelUid: "gpt-4o",
      });

      expect(result).toHaveProperty("messages");
      expect(result).toHaveProperty("tools");
      expect(result).toHaveProperty("system");
      expect(result).toHaveProperty("stats");
      expect(result.stats.systemTokens).toBeGreaterThan(0);
      expect(result.stats.totalInputTokens).toBeGreaterThan(0);
      expect(result.stats.outputBudget).toBeGreaterThan(0);
    });

    it("works with empty inputs", () => {
      const result = budget.apply({
        messages: [],
        tools: [],
        system: "",
      });
      expect(result.messages).toEqual([]);
      expect(result.tools).toEqual([]);
    });
  });

  // ── getBudgetStatus / setBudgetConfig ────────────────────
  describe("getBudgetStatus", () => {
    it("returns current status object", () => {
      const status = budget.getBudgetStatus();
      expect(status).toHaveProperty("encoder");
      expect(status).toHaveProperty("defaultBudget");
      expect(status.defaultBudget.maxContextTokens).toBeDefined();
    });
  });

  // ── ENCODER_RATIOS ───────────────────────────────────────
  describe("ENCODER_RATIOS", () => {
    it("contains expected encoder ratios", () => {
      expect(budget.ENCODER_RATIOS.o200k_base).toBeDefined();
      expect(budget.ENCODER_RATIOS.cl100k_base).toBeDefined();
      expect(budget.ENCODER_RATIOS.p50k_base).toBeDefined();
      expect(budget.ENCODER_RATIOS.default).toBeDefined();
    });

    it("ratios are between 0 and 1", () => {
      for (const val of Object.values(budget.ENCODER_RATIOS)) {
        expect(val).toBeGreaterThan(0);
        expect(val).toBeLessThan(1);
      }
    });
  });
});
