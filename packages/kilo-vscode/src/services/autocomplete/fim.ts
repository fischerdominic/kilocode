import { ResponseMetaData } from "./types"
import type { KiloConnectionService } from "../cli-backend"
import { DEFAULT_AUTOCOMPLETE_MODEL, getAutocompleteModel, getAutocompleteModelById } from "../../shared/autocomplete-models"

const FIM_MAX_TOKENS = 256

const CUSTOM_PREFIX = "custom:"

/** Encode a (provider, model) selection into the model id the inline provider carries. */
export function encodeAutocompleteModelID(provider?: string, model?: string): string {
  if (!provider || !model) return DEFAULT_AUTOCOMPLETE_MODEL.id
  if (provider === "kilo" || provider === "mistral") return getAutocompleteModel(provider, model).id
  return `${CUSTOM_PREFIX}${provider}/${model}`
}

/** Decode a model id back into the FIM request target (provider, model, temperature). */
export function resolveAutocompleteTarget(modelId: string) {
  if (modelId.startsWith(CUSTOM_PREFIX)) {
    const rest = modelId.slice(CUSTOM_PREFIX.length)
    const idx = rest.indexOf("/")
    return {
      provider: idx === -1 ? rest : rest.slice(0, idx),
      model: idx === -1 ? "" : rest.slice(idx + 1),
      temperature: 0.2,
    }
  }
  const info = getAutocompleteModelById(modelId)
  return { provider: info.providerID, model: info.modelID, temperature: info.temperature }
}

/** Human-readable provider name for a model id (status bar / telemetry). */
export function providerNameFromModelID(modelId: string): string {
  if (modelId.startsWith(CUSTOM_PREFIX)) {
    const rest = modelId.slice(CUSTOM_PREFIX.length)
    const idx = rest.indexOf("/")
    return idx === -1 ? rest : rest.slice(0, idx)
  }
  return getAutocompleteModelById(modelId).provider
}

/** Display label + provider name for a (provider, model) selection. */
export function autocompleteDisplay(provider?: string, model?: string) {
  if (provider && model && provider !== "kilo" && provider !== "mistral") {
    return { label: model, providerName: provider }
  }
  const info = getAutocompleteModel(provider, model)
  return { label: info.label, providerName: info.provider }
}

/**
 * Generate a FIM (Fill-in-the-Middle) completion via the CLI backend.
 * Uses the SDK's kilo.fim() SSE endpoint which handles auth and streaming.
 *
 * @param signal - Optional AbortSignal to cancel the SSE stream early (e.g. when the user types again)
 */
export async function generateFim(
  connectionService: KiloConnectionService,
  modelId: string,
  prefix: string,
  suffix: string,
  onChunk: (text: string) => void,
  signal?: AbortSignal,
): Promise<ResponseMetaData> {
  const client = await connectionService.getClientAsync()
  const target = resolveAutocompleteTarget(modelId)
  let cost = 0
  let inputTokens = 0
  let outputTokens = 0

  // Capture SSE-level errors so they propagate to the caller. The SDK's SSE
  // client catches HTTP errors (402, 401, 429, 5xx) internally and silently
  // ends the stream. Without this, errors never reach ErrorBackoff.
  let sseError: Error | undefined

  console.info(`[FIM] request provider=${target.provider} model=${target.model} url=/kilo/fim`)

  const { stream } = await client.kilo.fim(
    {
      prefix,
      suffix,
      provider: target.provider,
      model: target.model,
      maxTokens: FIM_MAX_TOKENS,
      temperature: target.temperature,
    },
    {
      signal,
      sseMaxRetryAttempts: 1,
      onSseError: (error) => {
        sseError = error instanceof Error ? error : new Error(String(error))
      },
    },
  )

  for await (const chunk of stream) {
    const choice = chunk.choices?.[0]
    const content = choice?.delta?.content ?? choice?.text
    if (content) onChunk(content)
    if (chunk.usage) {
      inputTokens = chunk.usage.prompt_tokens ?? 0
      outputTokens = chunk.usage.completion_tokens ?? 0
    }
    if (chunk.cost !== undefined) cost = chunk.cost
  }

  if (sseError) throw sseError

  return {
    cost,
    inputTokens,
    outputTokens,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
  }
}

/**
 * Check if the CLI backend is connected. The CLI manages credentials internally,
 * so a connected state means we can issue FIM requests.
 */
export function hasValidCredentials(connectionService: KiloConnectionService): boolean {
  return connectionService.getConnectionState() === "connected"
}
