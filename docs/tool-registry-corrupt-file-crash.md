# fix(cli): corrupted custom tool file crashes `kilo serve` with an uncaught SyntaxError

Status: analysis complete, fix not yet implemented. This document is the reference for
fixing the issue in the `terminal` branch and, separately, upstream.

## Symptom

`kilo serve` (e.g. spawned by the VS Code extension as `kilo serve --port 0`) exits with
code 1 before the server handshake completes. The extension reports:

    CLI process exited with code 1 before server started
    SyntaxError: Unexpected string literal "<model-id>". Expected a ':' following the property name 'id< homoglyph >'.
          at /$bunfs/root/kilo:1615

    Bun v1.4.4 (Linux x64)

Observed in extension 7.8.28 on a remote Linux (vscode-server) machine.

## Root cause

The error message is produced by Bun's **JavaScript/TypeScript parser**, not by a JSON
parser:

- Bun's `JSON.parse` (1.4.4) reports `JSON Parse error: Expected ':' before value in
  object property definition` — a different message.
- Config files (`kilo.json`, `kilo.jsonc`, …) are parsed with `jsonc-parser`
  (`packages/opencode/src/config/parse.ts`) and produce a friendly `JsonError` that
  includes the file path and the full input — also not this message.
- Reproduced exactly (including the property-name wording) with
  `eval('var x = {idк "google/gemma-4-31B-it"}')` on Bun 1.4.4: an unquoted property
  name `idк` whose last character is a **Cyrillic `к` (U+043A)** — a homoglyph of the
  Latin `k` — followed by a string literal with **no colon**. This is the signature of
  hand- or AI-edited source with the wrong keyboard layout / homoglyph contamination.

The model id `google/gemma-4-31B-it` does not appear anywhere in the kilocode source
(checked v7.8.28 and current main) — it is user-local custom-provider data.

### Fatal code path

`ToolRegistry` initialization (`packages/opencode/src/tool/registry.ts`, ~line 277)
globs `{tool,tools}/*.{js,ts}` from every config directory and imports each match with
a bare, unguarded dynamic import:

```ts
const dirs = yield* config.directories()
const matches = dirs.flatMap((dir) =>
  Glob.scanSync("{tool,tools}/*.{js,ts}", { cwd: dir, absolute: true, dot: true, symlink: true }),
)
if (matches.length) yield* config.waitForDependencies()
for (const match of matches) {
  const namespace = path.basename(match, path.extname(match))
  const mod = yield* Effect.promise(() => import(pathToFileURL(match).href)) // <-- no catch
  ...
}
```

A single syntactically invalid file throws during module transpile and takes down
instance initialization, killing the whole CLI process. Config directories scanned
(`ConfigPaths.directories`):

- `Global.Path.config` (Linux: `~/.config/kilo/`)
- `~/.kilo/`, `~/.kilocode/`
- `.kilo/`, `.kilocode/` in the project directory and all ancestors up to the worktree root
- `KILO_CONFIG_DIR` when set

Every other dynamic-import site is guarded:

| Site | Guard |
|---|---|
| Plugins (`packages/opencode/src/plugin/loader.ts`) | `try { await import(row.entry) } catch` → reported, plugin skipped |
| Core plugins (`packages/core/src/config/plugin/external.ts`) | `Effect.ignoreCause` |
| Provider SDKs (`packages/opencode/src/provider/provider.ts`) | `try/catch` → `InitError` |
| Legacy TOML config (`packages/opencode/src/config/config.ts`) | `.catch(() => {})` |
| Custom tools (`packages/opencode/src/tool/registry.ts`) | **none — still unguarded in current main** |

The error also never names the offending file, which makes diagnosis very hard: the
only stack frame points at the compiled bundle (`/$bunfs/root/kilo`).

## User-side remediation (find the corrupt file)

On the affected machine:

```bash
grep -rn "gemma-4-31B" ~/.config/kilo ~/.kilo ~/.kilocode ~/.local/share/kilo \
  <project>/.kilo <project>/.kilocode 2>/dev/null
# hunt the Cyrillic homoglyph specifically:
grep -rnP "id\x{043A}" ~/.config/kilo ~/.kilo ~/.kilocode <project>/.kilo 2>/dev/null
# list candidate tool/plugin files:
find ~/.config/kilo ~/.kilo ~/.kilocode \
  \( -path "*/tool*/*.ts" -o -path "*/tool*/*.js" -o -path "*/plugin*/*.ts" -o -path "*/plugin*/*.js" \) \
  2>/dev/null
```

Repair or delete the corrupt file, then restart the CLI.

## Proposed fix

1. Wrap the per-file import in `registry.ts` in `Effect.catch` (or try/catch), log
   `log.error("failed to load custom tool", { file: match, err })`, and continue with
   the remaining files — mirroring the plugin loader's skip-and-report behavior.
2. Include the resolved file path in the logged/published error so users can find the
   corrupt file immediately.
3. Optional hardening: the same guard pattern with a file-path message for
   `core/src/config/plugin/external.ts` entry imports (currently `ignoreCause` without
   a path).

## Test

Add a unit test that drops a syntactically invalid `.ts` file into a temp `tool/`
config dir, initializes the registry, and asserts the instance still starts and the
error is logged with the file path.