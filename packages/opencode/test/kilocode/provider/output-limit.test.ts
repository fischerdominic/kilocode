import { describe, expect, test } from "bun:test"
import type { Provider } from "@/provider/provider"
import { OutputLimit } from "@/kilocode/provider/output-limit"

function model(opts: { context: number; output: number }): Provider.Model {
  return {
    id: "test-model",
    providerID: "test",
    limit: { context: opts.context, output: opts.output },
  } as Provider.Model
}

describe("OutputLimit.autoOutput", () => {
  test("derives the cap from the context window minus the compaction trigger", () => {
    expect(OutputLimit.autoOutput({ model: model({ context: 412_000, output: -1 }), percent: 80 })).toBe(82_400)
  })

  test("defaults to 80 percent when the threshold is unset", () => {
    const mdl = model({ context: 412_000, output: -1 })
    expect(OutputLimit.autoOutput({ model: mdl })).toBe(82_400)
    expect(OutputLimit.autoOutput({ model: mdl, percent: null })).toBe(82_400)
  })

  test("honors a custom threshold", () => {
    expect(OutputLimit.autoOutput({ model: model({ context: 412_000, output: -1 }), percent: 90 })).toBe(41_200)
    expect(OutputLimit.autoOutput({ model: model({ context: 100_000, output: -1 }), percent: 82.5 })).toBe(17_500)
  })

  test("falls back to the shared default when the window is unknown", () => {
    expect(OutputLimit.autoOutput({ model: model({ context: 0, output: -1 }), percent: 80 })).toBe(32_000)
  })

  test("never resolves below one token", () => {
    expect(OutputLimit.autoOutput({ model: model({ context: 1_000, output: -1 }), percent: 100 })).toBe(1)
  })
})

describe("OutputLimit.resolve", () => {
  test("resolves the sentinel", () => {
    expect(OutputLimit.resolve({ model: model({ context: 412_000, output: -1 }), percent: 80 })).toBe(82_400)
  })

  test("keeps the shared clamp for concrete limits", () => {
    expect(OutputLimit.resolve({ model: model({ context: 412_000, output: 64_000 }) })).toBe(32_000)
    expect(OutputLimit.resolve({ model: model({ context: 131_072, output: 8_192 }) })).toBe(8_192)
    expect(OutputLimit.resolve({ model: model({ context: 131_072, output: 8_192 }), outputTokenMax: 4_096 })).toBe(
      4_096,
    )
  })
})
