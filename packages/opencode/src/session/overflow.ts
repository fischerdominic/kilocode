import type { Config } from "@/config/config"
import { ConfigV1 } from "@opencode-ai/core/v1/config/config"
import { SessionV1 } from "@opencode-ai/core/v1/session"
import type { Provider } from "@/provider/provider"
import { ProviderTransform } from "@/provider/transform"
import type { MessageV2 } from "./message-v2"
import { KiloSessionOverflow } from "@/kilocode/session/overflow" // kilocode_change
import { OutputLimit } from "@/kilocode/provider/output-limit" // kilocode_change

const COMPACTION_BUFFER = 20_000

export function usable(input: { cfg: ConfigV1.Info; model: Provider.Model; outputTokenMax?: number }) {
  const context = input.model.limit.context
  if (context === 0) return 0

  // kilocode_change start - the -1 output sentinel resolves against the compaction threshold
  const output = OutputLimit.resolve({
    model: input.model,
    percent: input.cfg.compaction?.threshold_percent,
    outputTokenMax: input.outputTokenMax,
  })
  // kilocode_change end
  const reserved = input.cfg.compaction?.reserved ?? Math.min(COMPACTION_BUFFER, output) // kilocode_change - sentinel-aware cap
  return input.model.limit.input ? Math.max(0, input.model.limit.input - reserved) : Math.max(0, context - output) // kilocode_change - sentinel-aware cap
}

export function isOverflow(input: {
  cfg: ConfigV1.Info
  tokens: SessionV1.Assistant["tokens"]
  model: Provider.Model
  outputTokenMax?: number
}) {
  if (input.cfg.compaction?.auto === false) return false
  if (input.model.limit.context === 0) return false

  const count = KiloSessionOverflow.count(input.tokens) // kilocode_change
  // kilocode_change start - post-step checks are safety-only; economic thresholds run in preflight
  return count >= usable(input)
  // kilocode_change end
}
