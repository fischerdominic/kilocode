# Autocomplete Custom-Provider Feature — Change Reference

Purpose: this document records every change made to add custom/self-hosted provider
support to the VS Code extension's autocomplete feature. Use it as a checklist after
merging upstream (`main`) into a feature branch to verify the improvements survived.

## Summary

Autocomplete was hardcoded to Codestral 2508 only (Kilo Gateway or Mistral BYOK).
The FIM request path was:

```
AutocompleteServiceManager → generateFim() → client.kilo.fim() → CLI /kilo/fim handler
```

The CLI handler in `kilo-gateway.ts` only knew how to route to Kilo Gateway or
Mistral. This change adds a **custom-provider branch** that detects a provider with
a `baseURL` in config, resolves the API key, and routes FIM to
`{baseURL}/completions` in OpenAI format.

Model IDs for custom providers are encoded as `custom:{providerID}/{modelID}` to
distinguish them from the preset IDs (`kilo/mistralai/codestral-2508`,
`mistral/codestral-2508`).

## Modified Files

### 1. `packages/opencode/src/kilocode/server/httpapi/handlers/kilo-gateway.ts`

**What changed:** Added a custom-provider branch to the `/kilo/fim` handler.

- After the existing Kilo Gateway / Mistral routing, a new branch checks whether the
  requested provider has a `baseURL` in its config (and is not `kilo` or `mistral`).
- Resolves the API key from the auth system (`auth.get(providerID)`) with fallback to
  `options.apiKey` from the request body.
- POSTs to `{baseURL}/completions` (OpenAI completions format, **not**
  `/chat/completions`) with `prefix` as the prompt.
- Streams the SSE response back to the extension.
- The `suffix` field is **not** sent (true FIM is model-specific; this is a
  prefix-only completion).

**Why this file:** It is Kilo-owned (`kilocode` path), so no `kilocode_change`
markers are needed. It is the single routing point for all FIM requests.

**Merge risk:** Low. The file is in a `kilocode` directory and is not part of
upstream opencode. Upstream merges should not touch it.

---

### 2. `packages/kilo-vscode/src/services/autocomplete/fim.ts`

**What changed:** Added encode/decode helpers and updated `generateFim`.

New exports:
- `encodeAutocompleteModelID(providerID, modelID)` → `"custom:{providerID}/{modelID}"`
  for custom providers; passes through preset IDs unchanged.
- `resolveAutocompleteTarget(modelID)` → `{ provider, model, isCustom }` — parses
  the encoded ID back into its components.
- `providerNameFromModelID(modelID)` → human-readable provider name for telemetry.
- `autocompleteDisplay(modelID)` → display name for the status bar.

Updated:
- `generateFim()` now calls `resolveAutocompleteTarget` to determine the provider
  and model before calling `client.kilo.fim()`.

**Why this file:** Kilo-owned (`kilo-vscode`), no upstream merge risk.

**Merge risk:** Low.

---

### 3. `packages/kilo-vscode/src/services/autocomplete/AutocompleteServiceManager.ts`

**What changed:** Settings reading, model ID encoding, status-bar display, and
custom-provider error handling.

- `readSettings()`: now preserves the raw provider/model selection from VS Code
  settings (previously only understood the two preset options).
- `load()`: calls `encodeAutocompleteModelID()` to produce the encoded model ID
  before passing it to the completion provider.
- Status-bar getters: use `autocompleteDisplay()` for the human-readable label.
- `handleFatalAutocompleteError()`: for custom providers, skips the Kilo-specific
  auth/credits popup and logs a generic warning to the console instead.

**Why this file:** Kilo-owned.

**Merge risk:** Low.

---

### 4. `packages/kilo-vscode/src/services/autocomplete/classic-auto-complete/AutocompleteInlineCompletionProvider.ts`

**What changed:** Telemetry provider-name resolution and custom-provider error handling.

- Replaced the hardcoded provider name with `providerNameFromModelID()` so that
  custom providers are reported correctly in telemetry events.
- In `fetchAndCacheSuggestion()`: for custom providers (`modelId.startsWith("custom:")`),
  HTTP errors (401/402/403/429/5xx) are treated as **retriable** (exponential backoff)
  instead of **fatal** (permanent block). This prevents a one-time auth error from
  permanently disabling autocomplete until CLI reconnect.

**Why this file:** Kilo-owned.

**Merge risk:** Low.

---

### 4a. `packages/kilo-vscode/src/services/autocomplete/classic-auto-complete/ErrorBackoff.ts`

**What changed:** Added `failureAsRetriable()` method.

- New method that records a failure as retriable regardless of HTTP status.
- Applies the same exponential backoff logic (2s, 4s, 8s, … capped at 2min) and
  circuit breaker threshold as `failure()` for retriable errors.
- Used by the inline completion provider for custom provider errors.

**Why this file:** Kilo-owned.

**Merge risk:** Low.

---

### 4b. `packages/kilo-vscode/src/services/autocomplete/continuedev/core/llm/countTokens.ts`

**What changed:** Custom provider models now use the GPT tokenizer.

- Added `/^custom:/` to the `modelUsesGptTokenizer()` patterns list.
- Previously, custom provider model IDs (`custom:myprovider/my-model`) fell through
  to the Llama tokenizer, which over-counts tokens and prunes the prefix too
  aggressively (only ~614 tokens of a 2048 budget survived).
- The GPT tokenizer produces fewer tokens for the same text, allowing more context
  through to the model. This is a safe default for modern BPE-based models.

**Why this file:** Kilo-owned (continuedev core is vendored in kilo-vscode).

**Merge risk:** Low.

---

### 5. `packages/kilo-vscode/webview-ui/src/components/settings/autocomplete-model-selector.ts`

**What changed:** `getAutocompleteSelection()` handles custom providers.

- Previously returned only `kilo/mistralai/codestral-2508` or
  `mistral/codestral-2508`.
- Now detects when the user has selected a custom provider model and returns the
  encoded `custom:{providerID}/{modelID}` string.

**Why this file:** Kilo-owned (webview-ui is entirely Kilo Code).

**Merge risk:** Low.

---

### 6. `packages/kilo-vscode/webview-ui/src/components/settings/ModelsTab.tsx`

**What changed:** Autocomplete `ModelSelectorBase` model list.

- Previously passed only `AUTOCOMPLETE_SELECTOR_MODELS` (the two presets).
- Now passes `[...AUTOCOMPLETE_SELECTOR_MODELS, ...provider.models()]` so that
  custom provider models appear in the autocomplete model dropdown.

**Why this file:** Kilo-owned.

**Merge risk:** Low.

---

### 7. `packages/kilo-gateway/src/autocomplete.ts`

**What changed:** Validation now accepts custom provider/model names.

- `validAutocompleteProvider()`: previously only accepted `"kilo"` or `"mistral"`.
  Now accepts any non-empty string (custom providers have arbitrary names).
- `validAutocompleteModel()`: previously only accepted the two preset model IDs.
  Now accepts any non-empty string.
- **This was the critical blocker** — the `handleUpdateSetting` handler in
  `KiloProvider.ts` calls `validAutocompleteSetting()` before writing to VS Code
  settings. Custom provider values were being silently rejected, so the
  `AutocompleteServiceManager` never saw the user's selection.

**Why this file:** Kilo-owned (`kilo-gateway` package).

**Merge risk:** Low.

---

### 8. `packages/kilo-vscode/src/services/autocomplete/__tests__/settings.spec.ts`

**What changed:** Updated tests to reflect new validation behavior.

- "rejects unsupported autocomplete updates" → "accepts custom provider and model names"
- Added "rejects empty-string provider and model" test.

**Why this file:** Kilo-owned.

**Merge risk:** Low.

---

## Files NOT Changed (by design)

| File | Reason |
|---|---|
| `packages/kilo-gateway/src/fim.ts` | `resolveFimTarget` — unchanged. Custom provider routing is handled upstream in the CLI handler. |
| `packages/sdk/js/src/gen/` | Auto-generated SDK. `FimBody` already has `provider` + `model` fields; no schema change needed. |

## Key Design Decisions

1. **`custom:{providerID}/{modelID}` encoding** — distinguishes custom selections
   from the two hardcoded preset IDs without changing the SDK schema.
2. **`/completions` endpoint** — OpenAI completions format, prefix-only. If a user's
   server only exposes `/chat/completions`, the FIM URL in the CLI handler needs
   adjustment.
3. **No `suffix` sent** — true FIM (infilling with both prefix and suffix) is
   model-specific. The current implementation sends prefix only.
4. **API key resolution** — `auth.get(providerID)` first, then `options.apiKey`
   from the provider config as fallback. **The key must be present** (non-empty)
   or the handler returns 401. For local servers like LM Studio that don't require
   auth, set a dummy value (e.g. `"lm-studio"`) in the provider's `options.apiKey`.
5. **All changes in Kilo-owned paths** — no `kilocode_change` markers needed, no
   upstream merge conflict surface.
6. **Config file is `kilo.jsonc`** (not `kilo.json`) — the CLI reads the
   JSONC file at `~/.config/kilo/kilo.jsonc`. Custom providers must be defined
   there with `options.baseURL` **and** `options.apiKey` (even a dummy value for
   local servers). The `kilo.json` file is a separate, minimal config.

## Post-Merge Verification Checklist

After merging `main` (or `upstream/main`) into your feature branch, verify:

- [ ] `kilo-gateway.ts` still has the custom-provider branch in the `/kilo/fim`
      handler (search for `baseURL` in the file).
- [ ] `fim.ts` still exports `encodeAutocompleteModelID`, `resolveAutocompleteTarget`,
      `providerNameFromModelID`, `autocompleteDisplay`.
- [ ] `AutocompleteServiceManager.ts` still calls `encodeAutocompleteModelID` in
      `load()`, and `handleFatalAutocompleteError` skips the Kilo popup for
      custom providers (search for `isCustom`).
- [ ] `AutocompleteInlineCompletionProvider.ts` still uses
      `providerNameFromModelID` for telemetry, and treats custom provider errors
      as retriable (search for `failureAsRetriable`).
- [ ] `ErrorBackoff.ts` still has the `failureAsRetriable()` method.
- [ ] `countTokens.ts` `modelUsesGptTokenizer` includes `/^custom:/` in its
      patterns (search for `custom`).
- [ ] `autocomplete-model-selector.ts` `getAutocompleteSelection` handles the
      `custom:` prefix.
- [ ] `ModelsTab.tsx` autocomplete selector includes `provider.models()` in its
      model list.
- [ ] Run `bun run typecheck` from `packages/kilo-vscode/` — passes.
- [ ] Run `bun run lint` from `packages/kilo-vscode/` — passes.
- [ ] Build the extension (`bun run build:check:production` from `packages/kilo-vscode/`) — passes.

## Quick Re-Apply (if changes are lost)

If a merge wipes the changes, the fastest recovery is:

1. `git log --all --oneline -- packages/kilo-vscode/src/services/autocomplete/fim.ts`
   to find the commit that introduced the helpers.
2. `git cherry-pick <commit>` or manually re-apply the 8-file diff.
3. Re-run the verification checklist above.

The original implementation commit(s) on the `terminal` branch contain all changes.

## Full File List (10 files)

| # | File | Change |
|---|---|---|
| 1 | `packages/opencode/src/kilocode/server/httpapi/handlers/kilo-gateway.ts` | Custom-provider FIM routing |
| 2 | `packages/kilo-vscode/src/services/autocomplete/fim.ts` | Encode/decode helpers |
| 3 | `packages/kilo-vscode/src/services/autocomplete/AutocompleteServiceManager.ts` | Settings + error handling |
| 4 | `packages/kilo-vscode/src/services/autocomplete/classic-auto-complete/AutocompleteInlineCompletionProvider.ts` | Telemetry + retriable backoff |
| 5 | `packages/kilo-vscode/src/services/autocomplete/classic-auto-complete/ErrorBackoff.ts` | `failureAsRetriable()` method |
| 6 | `packages/kilo-vscode/src/services/autocomplete/continuedev/core/llm/countTokens.ts` | GPT tokenizer for `custom:` models |
| 7 | `packages/kilo-vscode/webview-ui/src/components/settings/autocomplete-model-selector.ts` | Custom selection handling |
| 8 | `packages/kilo-vscode/webview-ui/src/components/settings/ModelsTab.tsx` | Custom models in dropdown |
| 9 | `packages/kilo-gateway/src/autocomplete.ts` | Validation accepts custom names |
| 10 | `packages/kilo-vscode/src/services/autocomplete/__tests__/settings.spec.ts` | Updated tests |
