# Task: Re-implement the Terminal Shell Setting in the Kilo Code VS Code Extension

You are working in the `kilocode` monorepo. Your job is to re-implement a feature that previously existed on a now-lost branch: a **Terminal shell selection** in the VS Code extension's settings. Follow the steps below exactly. All code is provided; adapt only where the anchor context has shifted (line numbers change after upstream pulls — always locate code by the surrounding context lines, not by line number).

## Context

- The extension lets users choose which shell Kilo Code uses to run commands: **System default**, **PowerShell**, or **Bash**.
- The setting lives at **Settings → Context → Terminal** in the webview and is persisted as `shell` in `kilo.jsonc`:

```json
{
  "shell": "bash"
}
```

- `""` / key absent = system default. Valid values: `"powershell"`, `"bash"`.

## Changes

### Step 1 — Add `shell` to the webview Config type

File: `packages/kilo-vscode/webview-ui/src/types/messages/config.ts`

Find the `Config` interface. It ends with these fields:

```ts
  experimental?: ExperimentalConfig
  sandbox?: SandboxConfig
  indexing?: IndexingConfig
}
```

Add `shell?: string | null` after `indexing`, so it reads:

```ts
  experimental?: ExperimentalConfig
  sandbox?: SandboxConfig
  indexing?: IndexingConfig
  shell?: string | null
}
```

### Step 2 — Add the Terminal card to the Context settings tab

File: `packages/kilo-vscode/webview-ui/src/components/settings/ContextTab.tsx`

**2a. Import.** With the other `@kilocode/kilo-ui` imports at the top, add:

```ts
import { Select } from "@kilocode/kilo-ui/select"
```

(Anchor: right after `import { Switch } from "@kilocode/kilo-ui/switch"`)

**2b. State and handler.** In the component body, after the helper that ends with:

```ts
    return value === null || value === undefined ? "" : String(value)
  }
```

and before `const saveLimit = (value: string) => {`, insert:

```ts
  const shellValue = () => config().shell ?? ""
  const terminalOptions = () => [
    { value: "", label: language.t("settings.context.terminal.systemDefault") },
    { value: "powershell", label: language.t("settings.context.terminal.powershell") },
    { value: "bash", label: language.t("settings.context.terminal.bash") },
  ]
  const setShell = (value?: string) => {
    if (value === undefined) return
    updateConfig({ shell: value === "" ? null : value })
  }
```

Note: `null` (not `""`) is what removes the key on save — `ConfigState.updateConfig` strips nulls.

**2c. Render the card.** The component's `return` currently starts like this:

```tsx
  return (
    <div>
      <h4 style={{ "margin-top": "0", "margin-bottom": "8px" }}>{language.t("settings.context.memory.title")}</h4>
```

Replace that opening with the Terminal section **above** the Memory section, and change the Memory heading's `margin-top` from `"0"` to `"16px"`:

```tsx
  return (
    <div>
      {/* Terminal shell selection */}
      <h4 style={{ "margin-top": "0", "margin-bottom": "8px" }}>{language.t("settings.context.terminal.title")}</h4>
      <Card>
        <SettingsRow
          title={language.t("settings.context.terminal.title")}
          description={language.t("settings.context.terminal.description")}
          last
        >
          <Select
            options={terminalOptions()}
            current={terminalOptions().find((o) => o.value === shellValue())}
            value={(o) => o.value}
            label={(o) => o.label}
            onSelect={(o) => {
              if (o) setShell(o.value)
            }}
            variant="secondary"
            size="small"
            triggerVariant="settings"
          />
        </SettingsRow>
      </Card>

      <h4 style={{ "margin-top": "16px", "margin-bottom": "8px" }}>{language.t("settings.context.memory.title")}</h4>
```

Leave everything after the Memory heading unchanged.

### Step 3 — Add i18n strings to all 22 locales

Files: `packages/kilo-vscode/webview-ui/src/i18n/{ar,br,bs,da,de,en,es,fa,fr,it,ja,ko,nl,no,pl,ru,th,tr,uk,zh,zht}.ts`

In **each** file, find this anchor pair inside `export const dict = {`:

```ts
  "settings.autoCleanup.lastRun.cancelled": "...",
  "settings.context.autoCompaction.title": "...",
```

and insert the 5 terminal keys **between** them (after `settings.autoCleanup.lastRun.cancelled`, before `settings.context.autoCompaction.title`). Use the exact strings for each locale from the table below. Keep the file's existing indentation (2 spaces) and quoting style.

English reference (`en.ts`):

```ts
  "settings.context.terminal.title": "Terminal",
  "settings.context.terminal.description":
    "Choose the shell Kilo Code uses to run commands. System default uses your operating system's default shell.",
  "settings.context.terminal.systemDefault": "System default",
  "settings.context.terminal.powershell": "PowerShell",
  "settings.context.terminal.bash": "Bash",
```

Per-locale strings (the 5 values for `title`, `description`, `systemDefault`, `powershell`, `bash` in that order):

| Locale | title | description | systemDefault | powershell | bash |
|---|---|---|---|---|---|
| ar | الطرفية | اختر shell الذي تستخدمه Kilo Code لتنفيذ الأوامر. الإعداد الافتراضي للنظام يستخدم shell الافتراضي لنظام التشغيل. | افتراضي النظام | PowerShell | Bash |
| br | Terminal | Escolha o shell que o Kilo Code usa para executar comandos. O padrão do sistema usa o shell padrão do seu sistema operacional. | Padrão do sistema | PowerShell | Bash |
| bs | Terminal | Odaberite shell koji Kilo Code koristi za izvršavanje komandi. Sistemski zadani koristi zadani shell vašeg operativnog sistema. | Sistemski zadani | PowerShell | Bash |
| da | Terminal | Vælg skallen, Kilo Code bruger til at køre kommandoer. Systemstandard bruger operativsystemets standardskal. | Systemstandard | PowerShell | Bash |
| de | Terminal | Wählen Sie die Shell, die Kilo Code zum Ausführen von Befehlen verwendet. Systemstandard verwendet die Standard-Shell Ihres Betriebssystems. | Systemstandard | PowerShell | Bash |
| en | Terminal | Choose the shell Kilo Code uses to run commands. System default uses your operating system's default shell. | System default | PowerShell | Bash |
| es | Terminal | Elija la shell que Kilo Code usa para ejecutar comandos. El valor predeterminado del sistema usa la shell predeterminada de su sistema operativo. | Predeterminado del sistema | PowerShell | Bash |
| fa | ترمینال | Shell را که Kilo Code برای اجرای دستورات استفاده می‌کند انتخاب کنید. پیش‌فرض سیستم از shell پیش‌فرض سیستم‌عامل شما استفاده می‌کند. | پیش‌فرض سیستم | PowerShell | Bash |
| fr | Terminal | Choisissez l'interpréteur que Kilo Code utilise pour exécuter des commandes. Par défaut système utilise l'interpréteur par défaut de votre système d'exploitation. | Par défaut système | PowerShell | Bash |
| it | Terminale | Scegli la shell che Kilo Code usa per eseguire i comandi. Il valore predefinito di sistema usa la shell predefinita del sistema operativo. | Predefinito di sistema | PowerShell | Bash |
| ja | ターミナル | Kilo Code がコマンドを実行するために使用するシェルを選択します。システムデフォルトは、オペレーティングシステムのデフォルトシェルを使用します。 | システムデフォルト | PowerShell | Bash |
| ko | 터미널 | Kilo Code가 명령을 실행하는 데 사용할 셸을 선택합니다. 시스템 기본값은 운영 체제의 기본 셸을 사용합니다. | 시스템 기본값 | PowerShell | Bash |
| nl | Terminal | Kies de shell die Kilo Code gebruikt om commando's uit te voeren. Systeemstandaard gebruikt de standaardshell van uw besturingssysteem. | Systeemstandaard | PowerShell | Bash |
| no | Terminal | Velg skallet Kilo Code bruker til å kjøre kommandoer. Systemstandard bruker operativsystemets standardskal. | Systemstandard | PowerShell | Bash |
| pl | Terminal | Wybierz powłokę, którą Kilo Code używa do uruchamiania poleceń. Domyślna wartość systemu używa domyślnej powłoki systemu operacyjnego. | Domyślna systemu | PowerShell | Bash |
| ru | Терминал | Выберите оболочку, которую Kilo Code использует для выполнения команд. Системный стандарт использует оболочку по умолчанию вашей операционной системы. | Системный стандарт | PowerShell | Bash |
| th | เทอร์มินัล | เลือก shell ที่ Kilo Code ใช้ในการรันคำสั่ง ค่าเริ่มต้นของระบบจะใช้ shell เริ่มต้นของระบบปฏิบัติการ | ค่าเริ่มต้นของระบบ | PowerShell | Bash |
| tr | Terminal | Kilo Code'un komutları çalıştırmak için kullandığı kabuğu seçin. Sistem varsayılanı, işletim sisteminizin varsayılan kabuğunu kullanır. | Sistem varsayılanı | PowerShell | Bash |
| uk | Термінал | Оберіть оболонку, яку Kilo Code використовує для виконання команд. Системний стандарт використовує оболонку за замовчуванням вашої операційної системи. | Системний стандарт | PowerShell | Bash |
| zh | 终端 | 选择 Kilo Code 用于运行命令的 shell。系统默认使用操作系统的默认 shell。 | 系统默认 | PowerShell | Bash |
| zht | 終端 | 選擇 Kilo Code 用於執行指令的 shell。系統預設使用作業系統的預設 shell。 | 系統預設 | PowerShell | Bash |

Formatting note from the original: in most locales the long `description` value is split across two lines (key line, then indented value line), exactly like the `en.ts` reference above. In `zh.ts` and `zht.ts` the description fit on one line originally — either style is fine as long as the strings are exact.

### Step 4 — Document the setting in kilo-docs

File: `packages/kilo-docs/pages/getting-started/settings/index.md`

Find the section that ends with the line `Valid values are expanded and collapsed.` (the "Terminal command blocks" section). Insert a new section immediately after it, before the next `###` heading:

````md
### Terminal Shell

Choose the shell Kilo Code uses to run commands under **Settings → Context → Terminal**. The options are:

- **System default** (default) — uses your operating system's default shell. On Windows this is PowerShell, which is why commands may run as PowerShell by default.
- **PowerShell** — always use PowerShell.
- **Bash** — always use Bash. On Windows this uses Git for Windows Bash when Git is installed.

This is useful when a model is more comfortable with one shell syntax than another. The setting stores `shell` in `kilo.jsonc`:

```json
{
  "shell": "bash"
}
```

Valid values are `powershell` and `bash`. Leave the key out (or set it to an empty string) to use the system default. The setting applies to the `bash`/terminal tool the agent uses to run commands.
````

## How the feature works (for your understanding — do not implement)

1. User picks an option in Settings → Context → Terminal (`ContextTab.tsx`).
2. `setShell(value)` calls `updateConfig({ shell: value === "" ? null : value })`.
3. The webview `ConfigState` (in `packages/kilo-vscode/webview-ui/src/utils/config-utils.ts`) accumulates the draft; `stripNulls` removes the key when the value is `null`.
4. Saving posts an `updateConfig` message to the extension host; `KiloProvider.handleUpdateConfig` writes `kilo.jsonc`.
5. The CLI backend reads `cfg.shell` when initializing the shell tool and resolves it with `Shell.acceptable()` — no CLI changes needed.

## Verification (Definition of done)

Run these from `packages/kilo-vscode/` and fix any failures you introduced:

1. `bun run typecheck` — host + webview types pass.
2. `bun run test:unit` — unit tests pass.
3. `bun run lint` — no new lint errors.
4. Manual (if an IDE session is available): `bun run extension` → open **Settings → Context** → confirm the Terminal card appears at the top with the three options and correct translations for the active locale. Pick **Bash**, save, and confirm the global `kilo.jsonc` now contains `"shell": "bash"`. Switch back to **System default**, save, and confirm the `shell` key is **removed** (not left as `""`).
5. In a chat session, ask the agent to run a shell command and confirm it executes in the configured shell (the CLI logs `shell tool using shell` at info level with the resolved path).

## Result format

Report: files changed (should be exactly 25), verification results, and any anchor mismatches you had to resolve (with what you found instead).

## Pushing in the future (remotes + pre-push hook)

This repo is a fork. The remote/branch layout is set up so `main` tracks the original and your feature branches track your fork:

| Remote | URL | Purpose |
|---|---|---|
| `origin` | `git@github.com:fischerdominic/kilocode.git` (SSH) | Your fork — push feature branches here. |
| `upstream` | `https://github.com/Kilo-Org/kilocode.git` (HTTPS) | Original repo — pull `main` from here. Read-only for you. |

Branch tracking:
- `main` → pulls from `upstream/main`, pushes to `origin/main` (via `branch.main.pushRemote=origin`).
- `terminal` / `dev` → pull and push to `origin` (your fork).

**Always push to `origin`, never `upstream`** — you have no write access to `Kilo-Org/kilocode`, so `git push upstream <branch>` is rejected by GitHub.

### The pre-push hook needs `bun`

The `.husky/pre-push` hook runs a bun version check plus `bun typecheck` on every push. If `bun` is not on the PATH that git inherits, the push aborts **before** git contacts GitHub:

```
.husky/pre-push: line 5: bun: command not found
husky - pre-push script failed (code 127)
error: failed to push some refs
```

This is an environment problem, not a permissions problem.

### How to push

**Option A — skip the hook (fastest; the default while `bun` is not installed):**
```
git push --no-verify origin terminal
```
Pushes your branch to the fork without running the typecheck. Fine for feature branches on your own fork — you're just deferring the check.

**Option B — install bun so the hook runs (proper, one-time):**
```
npm install -g bun@1.4.4
```
Restart your terminal, then a normal push works and runs the full pre-push typecheck:
```
git push origin terminal
```
Pin `@1.4.4` to match the `packageManager` field — the hook enforces the `^1.4.4` semver range.

### Note on `main` merges

To bring upstream changes into a feature branch: `git checkout main && git pull` (pulls `upstream/main` over HTTPS, no auth) → `git checkout terminal && git merge main`. If a merge conflicts, resolve the files, `git add <file>`, then `git commit --no-edit`. Lockfile conflicts (`bun.lock`) are usually a single `version` field — resolve it to match the merged `package.json`.
