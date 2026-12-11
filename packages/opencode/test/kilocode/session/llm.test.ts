import { describe, expect, test } from "bun:test"
import { Effect, Stream } from "effect"
import { LLMEvent } from "@opencode-ai/llm"
import type { Provider } from "@/provider/provider"
import { KiloLLM } from "@/kilocode/session/llm"

describe("kilocode.session.llm.timeout", () => {
  test("uses prepared options before the provider fallback", () => {
    const result = KiloLLM.timeout({
      options: { chunkTimeout: 15_000 },
      fallback: { chunkTimeout: 30_000 },
    })

    expect(result).toEqual({ timeout: { chunkMs: 15_000 } })
  })

  test("uses the provider fallback when prepared options omit the timeout", () => {
    const result = KiloLLM.timeout({
      options: {},
      fallback: { chunkTimeout: 30_000 },
    })

    expect(result).toEqual({ timeout: { chunkMs: 30_000 } })
  })

  test("uses the provider fallback when the prepared value is not a number", () => {
    const result = KiloLLM.timeout({
      options: { chunkTimeout: "15_000" },
      fallback: { chunkTimeout: 30_000 },
    })

    expect(result).toEqual({ timeout: { chunkMs: 30_000 } })
  })

  test("omits the timeout when it is not configured", () => {
    expect(KiloLLM.timeout({ options: {} })).toEqual({})
  })
})

describe("kilocode.session.llm.text", () => {
  test("joins text delta events", async () => {
    const out = await Effect.runPromise(
      KiloLLM.text(
        Stream.make(
          LLMEvent.textDelta({ id: "text", text: "hello " }),
          LLMEvent.textDelta({ id: "text", text: "world" }),
        ),
      ),
    )

    expect(out).toBe("hello world")
  })

  test("fails on stream errors after partial text", async () => {
    const err = new Error("provider unavailable")
    const text = KiloLLM.text(
      Stream.concat(Stream.make(LLMEvent.textDelta({ id: "text", text: "partial" })), Stream.fail(err)),
    )

    await expect(Effect.runPromise(text)).rejects.toThrow("provider unavailable")
  })

  test("fails on stream interruption", async () => {
    const text = KiloLLM.text(Stream.fail(new DOMException("Aborted", "AbortError")))

    await expect(Effect.runPromise(text)).rejects.toMatchObject({ name: "AbortError" })
  })
})

describe("kilocode.session.llm.outputTokens", () => {
  function model(output: number): Provider.Model {
    return {
      id: "test-model",
      providerID: "test",
      api: { npm: "@ai-sdk/openai-compatible", id: "test-model" },
      limit: { context: 412_000, output },
    } as Provider.Model
  }

  test("passes the auto sentinel through for the session runner to resolve", () => {
    expect(KiloLLM.outputTokens({ model: model(-1), options: {}, max: undefined })).toBe(-1)
  })

  test("passes the sentinel through even with an explicit cap or small request", () => {
    expect(KiloLLM.outputTokens({ model: model(-1), options: {}, max: 16_000 })).toBe(-1)
    expect(KiloLLM.outputTokens({ model: model(-1), options: {}, max: undefined, small: true })).toBe(-1)
  })

  test("keeps the shared clamp for concrete limits", () => {
    expect(KiloLLM.outputTokens({ model: model(8_192), options: {}, max: undefined })).toBe(8_192)
    expect(KiloLLM.outputTokens({ model: model(64_000), options: {}, max: undefined })).toBe(32_000)
    expect(KiloLLM.outputTokens({ model: model(64_000), options: {}, max: 16_000 })).toBe(16_000)
  })
})
