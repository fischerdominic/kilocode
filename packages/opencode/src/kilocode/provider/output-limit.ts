import type { Provider } from "@/provider/provider"
import { ProviderTransform } from "@/provider/transform"

export namespace OutputLimit {
  /**
   * Sentinel for `limit.output` in model config: derive the output cap from the
   * context window and the auto-compaction threshold, so one response can never
   * be larger than the headroom left before compaction runs. Example: a
   * 412k window with `threshold_percent: 80` resolves to 82,400 output tokens.
   *
   * The resolved cap bypasses the shared 32k default
   * (`KILO_EXPERIMENTAL_OUTPUT_TOKEN_MAX`); the per-request dynamic cap for the
   * remaining context window still applies on top.
   */
  export const AUTO_OUTPUT_TOKENS = -1

  /** Compaction percent used when `compaction.threshold_percent` is unset. */
  const DEFAULT_PERCENT = 80

  export function autoOutput(input: { model: Provider.Model; percent?: number | null }): number {
    const context = input.model.limit.context
    if (!context) return ProviderTransform.OUTPUT_TOKEN_MAX
    const percent = typeof input.percent === "number" && input.percent > 0 ? input.percent : DEFAULT_PERCENT
    return Math.max(1, context - Math.floor((context * percent) / 100))
  }

  /** Static output cap: the sentinel resolves to auto, concrete limits keep the shared clamp. */
  export function resolve(input: { model: Provider.Model; percent?: number | null; outputTokenMax?: number }): number {
    if (input.model.limit.output === AUTO_OUTPUT_TOKENS) return autoOutput(input)
    return ProviderTransform.maxOutputTokens(input.model, input.outputTokenMax)
  }
}
