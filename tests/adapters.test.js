/**
 * Tests for plugins/dao-proxy-pro/vendor/外api/core/adapters.js
 *
 * Multi-protocol adapter: protocol detection, request building,
 * SSE parsing, URL normalization, context length lookup.
 */
const path = require("path");
const fs = require("fs");

// Resolve vendor dir with Unicode name
const vendorBase = path.join(
  __dirname, "..", "plugins", "dao-proxy-pro", "vendor"
);
const apiDir = fs.readdirSync(vendorBase).find((d) => d.includes("api"));
const adapters = require(path.join(vendorBase, apiDir, "core", "adapters.js"));

describe("adapters.js", () => {
  beforeAll(() => {
    adapters.initAdapters({ log: () => {} });
  });

  // ── PROTOCOL constants ───────────────────────────────────
  describe("PROTOCOL", () => {
    it("defines three protocols", () => {
      expect(adapters.PROTOCOL.OPENAI_CHAT).toBe("openai-chat");
      expect(adapters.PROTOCOL.ANTHROPIC).toBe("anthropic");
      expect(adapters.PROTOCOL.OPENAI_RESPONSES).toBe("openai-responses");
    });
  });

  // ── adapterFor ───────────────────────────────────────────
  describe("adapterFor", () => {
    it("returns OpenAI Chat adapter by default", () => {
      const adapter = adapters.adapterFor("openai-chat");
      expect(adapter.protocol).toBe("openai-chat");
    });

    it("returns Anthropic adapter", () => {
      const adapter = adapters.adapterFor("anthropic");
      expect(adapter.protocol).toBe("anthropic");
    });

    it("returns OpenAI Responses adapter", () => {
      const adapter = adapters.adapterFor("openai-responses");
      expect(adapter.protocol).toBe("openai-responses");
    });

    it("defaults to OpenAI Chat for unknown protocol", () => {
      const adapter = adapters.adapterFor("unknown");
      expect(adapter.protocol).toBe("openai-chat");
    });
  });

  // ── detectProtocol ───────────────────────────────────────
  describe("detectProtocol", () => {
    it("uses explicit protocol from config", () => {
      expect(adapters.detectProtocol({ protocol: "anthropic" }, "gpt-4o")).toBe("anthropic");
    });

    it("detects Anthropic from type field", () => {
      expect(adapters.detectProtocol({ type: "anthropic" }, "")).toBe("anthropic");
    });

    it("detects OpenAI Responses from type field", () => {
      expect(adapters.detectProtocol({ type: "openai-responses" }, "")).toBe("openai-responses");
    });

    it("detects Anthropic from baseUrl", () => {
      expect(adapters.detectProtocol({ baseUrl: "https://api.anthropic.com" }, "")).toBe("anthropic");
    });

    it("detects Anthropic from completionPath", () => {
      expect(adapters.detectProtocol({ completionPath: "/v1/messages" }, "")).toBe("anthropic");
    });

    it("detects Anthropic from model name", () => {
      expect(adapters.detectProtocol({}, "claude-3-opus")).toBe("anthropic");
    });

    it("defaults to OpenAI Chat", () => {
      expect(adapters.detectProtocol({}, "some-model")).toBe("openai-chat");
    });
  });

  // ── normalizeBaseURL ─────────────────────────────────────
  describe("normalizeBaseURL", () => {
    it("removes trailing slashes", () => {
      expect(adapters.normalizeBaseURL("https://api.example.com/")).toBe("https://api.example.com");
      expect(adapters.normalizeBaseURL("https://api.example.com///")).toBe("https://api.example.com");
    });

    it("returns empty string for falsy input", () => {
      expect(adapters.normalizeBaseURL("")).toBe("");
      expect(adapters.normalizeBaseURL(null)).toBe("");
      expect(adapters.normalizeBaseURL(undefined)).toBe("");
    });

    it("preserves URL without trailing slash", () => {
      expect(adapters.normalizeBaseURL("https://api.example.com")).toBe("https://api.example.com");
    });
  });

  // ── normalizeReasoningEffort ─────────────────────────────
  describe("normalizeReasoningEffort", () => {
    it("normalizes standard effort levels", () => {
      expect(adapters.normalizeReasoningEffort("low")).toBe("low");
      expect(adapters.normalizeReasoningEffort("medium")).toBe("medium");
      expect(adapters.normalizeReasoningEffort("high")).toBe("high");
    });

    it("normalizes model suffixes", () => {
      expect(adapters.normalizeReasoningEffort("-low")).toBe("low");
      expect(adapters.normalizeReasoningEffort("-med")).toBe("medium");
      expect(adapters.normalizeReasoningEffort("-high")).toBe("high");
      expect(adapters.normalizeReasoningEffort("-xhigh")).toBe("high");
    });

    it("is case-insensitive", () => {
      expect(adapters.normalizeReasoningEffort("LOW")).toBe("low");
      expect(adapters.normalizeReasoningEffort("High")).toBe("high");
    });

    it("defaults to medium for unknown values", () => {
      expect(adapters.normalizeReasoningEffort("extreme")).toBe("medium");
    });

    it("returns null for falsy input", () => {
      expect(adapters.normalizeReasoningEffort("")).toBeNull();
      expect(adapters.normalizeReasoningEffort(null)).toBeNull();
    });
  });

  // ── pickContextLength ────────────────────────────────────
  describe("pickContextLength", () => {
    it("returns correct context for Claude models", () => {
      expect(adapters.pickContextLength("claude-opus-4")).toBe(200000);
      expect(adapters.pickContextLength("claude-sonnet-4")).toBe(200000);
      expect(adapters.pickContextLength("claude-3-5-sonnet")).toBe(200000);
    });

    it("returns correct context for OpenAI models", () => {
      expect(adapters.pickContextLength("gpt-4o")).toBe(128000);
      expect(adapters.pickContextLength("gpt-4o-mini")).toBe(128000);
      expect(adapters.pickContextLength("o3")).toBe(200000);
      expect(adapters.pickContextLength("o4-mini")).toBe(200000);
    });

    it("returns correct context for GPT-5 models", () => {
      expect(adapters.pickContextLength("gpt-5-4")).toBe(256000);
    });

    it("returns correct context for DeepSeek models", () => {
      expect(adapters.pickContextLength("deepseek-chat")).toBe(65536);
      expect(adapters.pickContextLength("deepseek-v3")).toBe(131072);
      expect(adapters.pickContextLength("deepseek-r1")).toBe(131072);
    });

    it("returns correct context for Gemini models", () => {
      expect(adapters.pickContextLength("gemini-2.5-pro")).toBe(1048576);
      expect(adapters.pickContextLength("gemini-2.5-flash")).toBe(1048576);
    });

    it("returns default for unknown models", () => {
      expect(adapters.pickContextLength("some-unknown-model")).toBe(128000);
    });

    it("returns default for null/empty", () => {
      expect(adapters.pickContextLength(null)).toBe(128000);
      expect(adapters.pickContextLength("")).toBe(128000);
    });

    it("is case-insensitive", () => {
      expect(adapters.pickContextLength("Claude-Opus-4")).toBe(200000);
      expect(adapters.pickContextLength("GPT-4O")).toBe(128000);
    });
  });

  // ── OpenAIChatAdapter ────────────────────────────────────
  describe("OpenAIChatAdapter", () => {
    const adapter = adapters.OpenAIChatAdapter;

    describe("buildRequest", () => {
      it("builds basic chat completion request", () => {
        const body = adapter.buildRequest({
          model: "gpt-4o",
          messages: [{ role: "user", content: "Hello" }],
          stream: true,
        });
        expect(body.model).toBe("gpt-4o");
        expect(body.messages).toHaveLength(1);
        expect(body.stream).toBe(true);
      });

      it("includes tools when provided", () => {
        const body = adapter.buildRequest({
          model: "gpt-4o",
          messages: [],
          tools: [{ type: "function", function: { name: "test" } }],
          stream: true,
        });
        expect(body.tools).toHaveLength(1);
      });

      it("includes reasoning_effort when provided", () => {
        const body = adapter.buildRequest({
          model: "o3",
          messages: [],
          stream: true,
          reasoningEffort: "high",
        });
        expect(body.reasoning_effort).toBe("high");
      });

      it("includes max_tokens when provided", () => {
        const body = adapter.buildRequest({
          model: "gpt-4o",
          messages: [],
          maxOutputTokens: 4096,
          stream: true,
        });
        expect(body.max_tokens).toBe(4096);
      });
    });

    describe("parseSSELine", () => {
      it("returns done for [DONE] signal", () => {
        expect(adapter.parseSSELine("[DONE]")).toEqual({ type: "done" });
      });

      it("returns done for null/empty", () => {
        expect(adapter.parseSSELine(null)).toEqual({ type: "done" });
        expect(adapter.parseSSELine("")).toEqual({ type: "done" });
      });

      it("returns skip for invalid JSON", () => {
        expect(adapter.parseSSELine("not json")).toEqual({ type: "skip" });
      });

      it("parses content delta", () => {
        const data = JSON.stringify({
          choices: [{ delta: { content: "Hello" } }],
        });
        const result = adapter.parseSSELine(data);
        expect(result.type).toBe("delta");
        expect(result.content).toBe("Hello");
      });

      it("parses finish_reason", () => {
        const data = JSON.stringify({
          choices: [{ delta: {}, finish_reason: "stop" }],
        });
        const result = adapter.parseSSELine(data);
        expect(result.finishReason).toBe("stop");
      });

      it("parses usage info", () => {
        const data = JSON.stringify({
          choices: [{ delta: {} }],
          usage: { prompt_tokens: 10, completion_tokens: 20 },
        });
        const result = adapter.parseSSELine(data);
        expect(result.usage.input).toBe(10);
        expect(result.usage.output).toBe(20);
      });

      it("parses reasoning_content as thinking", () => {
        const data = JSON.stringify({
          choices: [{ delta: { reasoning_content: "Let me think..." } }],
        });
        const result = adapter.parseSSELine(data);
        expect(result.thinking).toBe("Let me think...");
      });

      it("parses tool_calls delta", () => {
        const data = JSON.stringify({
          choices: [{ delta: { tool_calls: [{ function: { name: "search" } }] } }],
        });
        const result = adapter.parseSSELine(data);
        expect(result.toolCalls).toHaveLength(1);
      });
    });

    describe("parseUnaryResponse", () => {
      it("parses complete response", () => {
        const body = JSON.stringify({
          choices: [{
            message: {
              content: "Hello there",
              tool_calls: [],
            },
            finish_reason: "stop",
          }],
          usage: { prompt_tokens: 5, completion_tokens: 10 },
        });
        const result = adapter.parseUnaryResponse(body);
        expect(result.content).toBe("Hello there");
        expect(result.finishReason).toBe("stop");
        expect(result.usage.input).toBe(5);
        expect(result.usage.output).toBe(10);
      });

      it("returns null for invalid JSON", () => {
        expect(adapter.parseUnaryResponse("not json")).toBeNull();
      });
    });

    describe("getCompletionPath", () => {
      it("returns default path", () => {
        expect(adapter.getCompletionPath({})).toBe("/v1/chat/completions");
      });

      it("uses custom path from config", () => {
        expect(adapter.getCompletionPath({ completionPath: "/custom/path" })).toBe("/custom/path");
      });
    });
  });

  // ── AnthropicAdapter ─────────────────────────────────────
  describe("AnthropicAdapter", () => {
    const adapter = adapters.AnthropicAdapter;

    it("has anthropic protocol", () => {
      expect(adapter.protocol).toBe("anthropic");
    });

    describe("getCompletionPath", () => {
      it("returns default Anthropic path", () => {
        expect(adapter.getCompletionPath({})).toBe("/v1/messages");
      });
    });
  });

  // ── OpenAIResponsesAdapter ───────────────────────────────
  describe("OpenAIResponsesAdapter", () => {
    const adapter = adapters.OpenAIResponsesAdapter;

    it("has openai-responses protocol", () => {
      expect(adapter.protocol).toBe("openai-responses");
    });

    describe("getCompletionPath", () => {
      it("returns default Responses API path", () => {
        expect(adapter.getCompletionPath({})).toBe("/v1/responses");
      });
    });

    describe("parseSSELine", () => {
      it("parses text delta", () => {
        const data = JSON.stringify({
          type: "response.output_text.delta",
          delta: "Hello",
        });
        const result = adapter.parseSSELine(data, "response.output_text.delta");
        expect(result.content).toBe("Hello");
      });

      it("parses completed response", () => {
        const data = JSON.stringify({
          type: "response.completed",
          response: {
            status: "completed",
            usage: { input_tokens: 10, output_tokens: 20 },
          },
        });
        const result = adapter.parseSSELine(data, "response.completed");
        expect(result.finishReason).toBe("stop");
        expect(result.usage.input).toBe(10);
        expect(result.usage.output).toBe(20);
      });

      it("maps incomplete status to length finish reason", () => {
        const data = JSON.stringify({
          type: "response.completed",
          response: { status: "incomplete" },
        });
        const result = adapter.parseSSELine(data, "response.completed");
        expect(result.finishReason).toBe("length");
      });

      it("returns skip for created/in_progress events", () => {
        expect(
          adapter.parseSSELine(JSON.stringify({ type: "response.created" }), "response.created")
        ).toEqual({ type: "skip" });
      });
    });

    describe("parseUnaryResponse", () => {
      it("parses Responses API response", () => {
        const body = JSON.stringify({
          type: "response",
          status: "completed",
          output: [
            {
              type: "message",
              content: [{ type: "output_text", text: "Hello" }],
            },
          ],
          usage: { input_tokens: 5, output_tokens: 3 },
        });
        const result = adapter.parseUnaryResponse(body);
        expect(result.content).toBe("Hello");
        expect(result.finishReason).toBe("stop");
      });

      it("parses function call output", () => {
        const body = JSON.stringify({
          type: "response",
          status: "completed",
          output: [
            {
              type: "function_call",
              call_id: "call_1",
              name: "search",
              arguments: '{"q": "test"}',
            },
          ],
        });
        const result = adapter.parseUnaryResponse(body);
        expect(result.toolCalls).toHaveLength(1);
        expect(result.toolCalls[0].function.name).toBe("search");
      });
    });
  });

  // ── applyAuthHeaders ─────────────────────────────────────
  describe("applyAuthHeaders", () => {
    it("applies Bearer token for OpenAI-style config", () => {
      const headers = {};
      adapters.applyAuthHeaders(headers, { apiKey: "sk-test123" });
      expect(headers["Authorization"]).toBe("Bearer sk-test123");
    });

    it("applies Anthropic API key header", () => {
      const headers = {};
      adapters.applyAuthHeaders(headers, {
        apiKey: "sk-ant-test",
        protocol: "anthropic",
      });
      expect(headers["x-api-key"]).toBe("sk-ant-test");
    });
  });

  // ── getSupportedProtocols ────────────────────────────────
  describe("getSupportedProtocols", () => {
    it("returns all three protocols", () => {
      const protos = adapters.getSupportedProtocols();
      expect(protos).toContain("openai-chat");
      expect(protos).toContain("anthropic");
      expect(protos).toContain("openai-responses");
    });
  });

  // ── getModelInfoCache ────────────────────────────────────
  describe("getModelInfoCache", () => {
    it("returns a Map", () => {
      const cache = adapters.getModelInfoCache();
      expect(cache).toBeInstanceOf(Map);
    });
  });
});
