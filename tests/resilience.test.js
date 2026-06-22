/**
 * Tests for plugins/dao-proxy-pro/vendor/外api/core/resilience.js
 *
 * Resilience module: auto-continue, refusal matching, context error
 * detection, thinking signature errors, backoff, tool call buffering.
 */
const path = require("path");
const fs = require("fs");

// Resolve vendor dir with Unicode name
const vendorBase = path.join(
  __dirname, "..", "plugins", "dao-proxy-pro", "vendor"
);
const apiDir = fs.readdirSync(vendorBase).find((d) => d.includes("api"));
const resilience = require(path.join(vendorBase, apiDir, "core", "resilience.js"));

describe("resilience.js", () => {
  beforeAll(() => {
    resilience.initResilience({ log: () => {} });
  });

  // ── shouldAutoContinue ───────────────────────────────────
  describe("shouldAutoContinue", () => {
    it("returns true for finish_reason=length when under max", () => {
      expect(resilience.shouldAutoContinue("length", 0, 3)).toBe(true);
      expect(resilience.shouldAutoContinue("length", 2, 3)).toBe(true);
    });

    it("returns false for finish_reason=length when at max", () => {
      expect(resilience.shouldAutoContinue("length", 3, 3)).toBe(false);
    });

    it("returns false for finish_reason=stop", () => {
      expect(resilience.shouldAutoContinue("stop", 0, 3)).toBe(false);
    });

    it("returns false for finish_reason=tool_calls", () => {
      expect(resilience.shouldAutoContinue("tool_calls", 0, 3)).toBe(false);
    });

    it("returns false for null/undefined", () => {
      expect(resilience.shouldAutoContinue(null, 0, 3)).toBe(false);
      expect(resilience.shouldAutoContinue(undefined, 0, 3)).toBe(false);
    });
  });

  // ── buildContinueRequest ─────────────────────────────────
  describe("buildContinueRequest", () => {
    it("appends continue prompt to messages", () => {
      const messages = [
        { role: "user", content: "Hello" },
        { role: "assistant", content: "Hi, let me explain..." },
      ];
      const result = resilience.buildContinueRequest(messages, "Hi, let me explain...", "");
      expect(result.length).toBeGreaterThan(messages.length);
      const last = result[result.length - 1];
      expect(last.role).toBe("user");
      expect(last.content).toBe("Continue.");
      // Second to last should be the accumulated assistant message
      const secondToLast = result[result.length - 2];
      expect(secondToLast.role).toBe("assistant");
      expect(secondToLast.content).toBe("Hi, let me explain...");
    });
  });

  // ── matchesRefusal ───────────────────────────────────────
  describe("matchesRefusal", () => {
    it("detects 'I can\\'t help' pattern", () => {
      expect(resilience.matchesRefusal("I can't help with that request")).toBe(true);
    });

    it("detects 'I cannot assist' pattern", () => {
      expect(resilience.matchesRefusal("I cannot assist you with this")).toBe(true);
    });

    it("detects 'I\\'m unable' pattern", () => {
      expect(resilience.matchesRefusal("I'm unable to provide that")).toBe(true);
    });

    it("detects 'As an AI' pattern", () => {
      expect(resilience.matchesRefusal("As an AI, I have limitations")).toBe(true);
    });

    it("detects safety/policy patterns", () => {
      expect(resilience.matchesRefusal("This violates our safety guidelines")).toBe(true);
      expect(resilience.matchesRefusal("against content policy")).toBe(true);
    });

    it("returns false for normal content", () => {
      expect(resilience.matchesRefusal("Here is the function you requested")).toBe(false);
      expect(resilience.matchesRefusal("The test passes successfully")).toBe(false);
    });

    it("returns false for empty/null input", () => {
      expect(resilience.matchesRefusal("")).toBe(false);
      expect(resilience.matchesRefusal(null)).toBe(false);
    });
  });

  // ── isThinkingSignatureError ─────────────────────────────
  describe("isThinkingSignatureError", () => {
    it("detects thinking signature errors", () => {
      expect(resilience.isThinkingSignatureError("thinking.signature verification failed")).toBe(true);
      expect(resilience.isThinkingSignatureError("signature.verification error")).toBe(true);
      expect(resilience.isThinkingSignatureError("extended.thinking error")).toBe(true);
      expect(resilience.isThinkingSignatureError("reasoning not supported")).toBe(true);
      expect(resilience.isThinkingSignatureError("thinking not enabled for this model")).toBe(true);
      expect(resilience.isThinkingSignatureError("budget_tokens invalid")).toBe(true);
    });

    it("returns false for non-thinking errors", () => {
      expect(resilience.isThinkingSignatureError("connection timeout")).toBe(false);
      expect(resilience.isThinkingSignatureError("rate limit exceeded")).toBe(false);
    });

    it("returns false for empty/null input", () => {
      expect(resilience.isThinkingSignatureError("")).toBe(false);
      expect(resilience.isThinkingSignatureError(null)).toBe(false);
    });
  });

  // ── isContextErr ─────────────────────────────────────────
  describe("isContextErr", () => {
    it("detects context length exceeded errors", () => {
      expect(resilience.isContextErr("context_length_exceeded")).toBe(true);
      expect(resilience.isContextErr("maximum context length is 128000")).toBe(true);
      expect(resilience.isContextErr("token limit exceeded")).toBe(true);
      expect(resilience.isContextErr("too many tokens in the request")).toBe(true);
      expect(resilience.isContextErr("reduce the length of your prompt")).toBe(true);
      expect(resilience.isContextErr("input tokens exceed the limit")).toBe(true);
      expect(resilience.isContextErr("request too large")).toBe(true);
    });

    it("returns false for non-context errors", () => {
      expect(resilience.isContextErr("authentication failed")).toBe(false);
      expect(resilience.isContextErr("server error")).toBe(false);
    });

    it("returns false for empty/null input", () => {
      expect(resilience.isContextErr("")).toBe(false);
      expect(resilience.isContextErr(null)).toBe(false);
    });
  });

  // ── calcBackoffMs ────────────────────────────────────────
  describe("calcBackoffMs", () => {
    it("returns base delay for first retry", () => {
      const ms = resilience.calcBackoffMs(0);
      // base=1000 * 2^0 = 1000, plus up to 10% jitter
      expect(ms).toBeGreaterThanOrEqual(1000);
      expect(ms).toBeLessThanOrEqual(1200);
    });

    it("increases exponentially", () => {
      const ms0 = resilience.calcBackoffMs(0, { jitterRatio: 0 });
      const ms1 = resilience.calcBackoffMs(1, { jitterRatio: 0 });
      const ms2 = resilience.calcBackoffMs(2, { jitterRatio: 0 });
      expect(ms1).toBeGreaterThan(ms0);
      expect(ms2).toBeGreaterThan(ms1);
    });

    it("caps at maxMs (plus jitter)", () => {
      const ms = resilience.calcBackoffMs(100);
      // max is 30000 + up to 10% jitter = 33000
      expect(ms).toBeLessThanOrEqual(33000);
    });

    it("supports custom backoff options", () => {
      const ms = resilience.calcBackoffMs(0, {
        baseMs: 500,
        maxMs: 10000,
        jitterRatio: 0.01,
      });
      // 500 + up to 0.5% jitter
      expect(ms).toBeGreaterThanOrEqual(500);
      expect(ms).toBeLessThanOrEqual(510);
    });
  });

  // ── sleepBackoff ─────────────────────────────────────────
  describe("sleepBackoff", () => {
    it("resolves after specified delay", async () => {
      const start = Date.now();
      await resilience.sleepBackoff(50);
      const elapsed = Date.now() - start;
      expect(elapsed).toBeGreaterThanOrEqual(40);
    });
  });

  // ── isRetryableStatus ────────────────────────────────────
  describe("isRetryableStatus", () => {
    it("returns true for retryable status codes", () => {
      expect(resilience.isRetryableStatus(429)).toBe(true);
      expect(resilience.isRetryableStatus(500)).toBe(true);
      expect(resilience.isRetryableStatus(502)).toBe(true);
      expect(resilience.isRetryableStatus(503)).toBe(true);
      expect(resilience.isRetryableStatus(504)).toBe(true);
    });

    it("returns false for non-retryable status codes", () => {
      expect(resilience.isRetryableStatus(200)).toBe(false);
      expect(resilience.isRetryableStatus(400)).toBe(false);
      expect(resilience.isRetryableStatus(401)).toBe(false);
      expect(resilience.isRetryableStatus(403)).toBe(false);
      expect(resilience.isRetryableStatus(404)).toBe(false);
    });
  });

  // ── getRetryAfterMs ──────────────────────────────────────
  describe("getRetryAfterMs", () => {
    it("parses numeric Retry-After header (seconds)", () => {
      expect(resilience.getRetryAfterMs({ "retry-after": "5" })).toBe(5000);
      expect(resilience.getRetryAfterMs({ "retry-after": "30" })).toBe(30000);
    });

    it("returns null when no Retry-After header", () => {
      expect(resilience.getRetryAfterMs({})).toBeNull();
    });

    it("parses date-based Retry-After header", () => {
      const future = new Date(Date.now() + 10000).toUTCString();
      const ms = resilience.getRetryAfterMs({ "retry-after": future });
      expect(ms).toBeGreaterThan(0);
      expect(ms).toBeLessThanOrEqual(11000);
    });
  });

  // ── ToolCallBuffer ───────────────────────────────────────
  describe("ToolCallBuffer", () => {
    let buf;

    beforeEach(() => {
      buf = new resilience.ToolCallBuffer();
    });

    it("starts empty", () => {
      expect(buf.size).toBe(0);
      expect(buf.emit()).toEqual([]);
    });

    it("buffers incremental tool call deltas", () => {
      buf.buffer(0, { id: "tc_1", function: { name: "search" } });
      buf.buffer(0, { function: { arguments: '{"q":' } });
      buf.buffer(0, { function: { arguments: '"test"}' } });

      const calls = buf.emit();
      expect(calls).toHaveLength(1);
      expect(calls[0].id).toBe("tc_1");
      expect(calls[0].name).toBe("search");
      expect(calls[0].argumentsJson).toBe('{"q":"test"}');
    });

    it("buffers multiple tool calls by index", () => {
      buf.buffer(0, { id: "tc_1", function: { name: "search" } });
      buf.buffer(1, { id: "tc_2", function: { name: "read" } });
      buf.buffer(0, { function: { arguments: '{}' } });
      buf.buffer(1, { function: { arguments: '{}' } });

      const calls = buf.emit();
      expect(calls).toHaveLength(2);
      expect(calls[0].name).toBe("search");
      expect(calls[1].name).toBe("read");
    });

    it("emits in index order", () => {
      buf.buffer(2, { function: { name: "third" } });
      buf.buffer(0, { function: { name: "first" } });
      buf.buffer(1, { function: { name: "second" } });

      const calls = buf.emit();
      expect(calls.map((c) => c.name)).toEqual(["first", "second", "third"]);
    });

    it("clears buffer", () => {
      buf.buffer(0, { function: { name: "search" } });
      expect(buf.size).toBe(1);
      buf.clear();
      expect(buf.size).toBe(0);
      expect(buf.emit()).toEqual([]);
    });

    it("buffers Responses API format", () => {
      buf.bufferResponses(0, { callId: "call_1", name: "search" });
      buf.bufferResponses(0, { partialJson: '{"query":' });
      buf.bufferResponses(0, { partialJson: '"test"}' });

      const calls = buf.emit();
      expect(calls).toHaveLength(1);
      expect(calls[0].id).toBe("call_1");
      expect(calls[0].name).toBe("search");
      expect(calls[0].argumentsJson).toBe('{"query":"test"}');
    });

    it("generates fallback id when none provided", () => {
      buf.buffer(0, { function: { name: "test" } });
      const calls = buf.emit();
      expect(calls[0].id).toBe("tc_0");
    });
  });

  // ── downgradeThinkingRequest ─────────────────────────────
  describe("downgradeThinkingRequest", () => {
    it("disables thinking-related fields", () => {
      const opts = {
        thinkingEnabled: true,
        thinkingBudget: 5000,
        reasoningEffort: "high",
        messages: [{ role: "user", content: "test" }],
      };
      const result = resilience.downgradeThinkingRequest(opts);
      expect(result.thinkingEnabled).toBe(false);
      expect(result.thinkingBudget).toBeNull();
      expect(result.reasoningEffort).toBeNull();
      // Original messages preserved
      expect(result.messages).toEqual(opts.messages);
    });

    it("preserves non-thinking fields", () => {
      const opts = {
        model: "gpt-4o",
        messages: [{ role: "user", content: "test" }],
      };
      const result = resilience.downgradeThinkingRequest(opts);
      expect(result.model).toBe("gpt-4o");
    });
  });

  // ── downgradeContextRequest ──────────────────────────────
  describe("downgradeContextRequest", () => {
    it("trims messages by default ratio (0.7)", () => {
      const msgs = Array.from({ length: 10 }, (_, i) => ({
        role: i % 2 === 0 ? "user" : "assistant",
        content: `msg ${i}`,
      }));
      const result = resilience.downgradeContextRequest(msgs);
      expect(result.length).toBe(7); // 10 * 0.7 = 7
    });

    it("preserves system messages", () => {
      const msgs = [
        { role: "system", content: "system prompt" },
        ...Array.from({ length: 10 }, (_, i) => ({
          role: i % 2 === 0 ? "user" : "assistant",
          content: `msg ${i}`,
        })),
      ];
      const result = resilience.downgradeContextRequest(msgs);
      expect(result[0].role).toBe("system");
    });

    it("returns messages as-is when <= 2 chat messages", () => {
      const msgs = [
        { role: "user", content: "hi" },
        { role: "assistant", content: "hello" },
      ];
      const result = resilience.downgradeContextRequest(msgs);
      expect(result).toEqual(msgs);
    });

    it("supports custom trim ratio", () => {
      const msgs = Array.from({ length: 10 }, (_, i) => ({
        role: i % 2 === 0 ? "user" : "assistant",
        content: `msg ${i}`,
      }));
      const result = resilience.downgradeContextRequest(msgs, 0.5);
      expect(result.length).toBe(5);
    });
  });

  // ── getDefaultConfig ─────────────────────────────────────
  describe("getDefaultConfig", () => {
    it("returns expected default config structure", () => {
      const cfg = resilience.getDefaultConfig();
      expect(cfg.autoContinue).toBe(true);
      expect(cfg.maxAutoContinue).toBe(3);
      expect(cfg.retryOnRefusal).toBe(true);
      expect(cfg.downgradeThinking).toBe(true);
      expect(cfg.retryOn429).toBe(true);
      expect(cfg.retryOnContextErr).toBe(true);
      expect(cfg.backoff).toBeDefined();
      expect(cfg.backoff.baseMs).toBe(1000);
      expect(cfg.backoff.maxMs).toBe(30000);
    });
  });

  // ── BACKOFF constants ────────────────────────────────────
  describe("BACKOFF", () => {
    it("has expected constants", () => {
      expect(resilience.BACKOFF.baseMs).toBe(1000);
      expect(resilience.BACKOFF.maxMs).toBe(30000);
      expect(resilience.BACKOFF.maxRetries).toBe(3);
      expect(resilience.BACKOFF.jitterRatio).toBe(0.1);
    });
  });
});
