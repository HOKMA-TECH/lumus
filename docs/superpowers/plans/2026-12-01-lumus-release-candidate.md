# Lumus Windows Release Candidate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar um release candidate Windows x64 instalável, não assinado, com biblioteca persistente, addons, player local/remoto/torrent, API operável e evidências P01–P10.

**Architecture:** Electron 45 hospeda a interface extraída do `Lumus.html` com renderer isolado. O host Node mantém estado local em SQLite e supervisiona um `stream-server` Rust fixado por commit; a API Fastify/PostgreSQL permanece remota e opcional.

**Tech Stack:** Node.js 24.14.0, Electron 45.5.0, electron-builder 26.18.0, Playwright 1.65.1, Fastify 5.12.8, PostgreSQL 16+, SQLite via `node:sqlite`, `stremio-native/stream-server` commit `f585ab6eda9b1411034548c131bb0dc30c6f5f9e`, NSIS, CycloneDX npm 7.0.1.

---

## File structure

- `apps/desktop/`: Electron main, preload, native dialogs, vault, motor and lifecycle.
- `apps/host/`: HTTP loopback, biblioteca SQLite, autorização de caminhos e media gateway.
- `apps/web/`: interface e contratos do preload/host, sem privilégios de Node.
- `apps/api/`: serviço remoto de contas e e-mail.
- `packages/protocol/`: protocolo Stremio, validação de rede e classificação de streams.
- `vendor/stream-server/`: commit pin, patches e licença; builds baixados ficam em `.cache/` ignorado.
- `scripts/`: entry points PowerShell reproduzíveis para bootstrap, teste, build, package, deploy e smoke.
- `infra/`: unidade de serviço, proxy, backup e templates sem segredos.
- `compliance/`: inventário, SBOM, licenças e oferta de fontes.
- `evidence/`: resultados sanitizados por versão.

## Wave 1 — Fundação e vertical slice Windows

### Task 1: Toolchain, ADRs and reproducible entry points

**Files:**
- Modify: `package.json`
- Modify: `.gitignore`
- Create: `.nvmrc`
- Create: `.npmrc`
- Create: `docs/adr/0001-electron-stream-server.md`
- Create: `docs/adr/0002-local-security-boundary.md`
- Create: `scripts/bootstrap.ps1`
- Create: `scripts/test.ps1`

- [ ] **Step 1: Write the failing repository contract test**

Create `tests/repository-contract.test.js` asserting Node `24.14.0`, exact Electron/build tool versions, required scripts and ADR paths:

```js
import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))

test('toolchain and entry points are pinned', () => {
  assert.equal(pkg.engines.node, '24.14.0')
  assert.equal(pkg.devDependencies.electron, '45.5.0')
  assert.equal(pkg.devDependencies['electron-builder'], '26.18.0')
  for (const name of ['desktop:dev', 'desktop:test', 'build:windows', 'package:windows']) assert.equal(typeof pkg.scripts[name], 'string')
  for (const file of ['docs/adr/0001-electron-stream-server.md', 'docs/adr/0002-local-security-boundary.md', 'scripts/bootstrap.ps1', 'scripts/test.ps1']) assert.equal(fs.existsSync(file), true, file)
})
```

- [ ] **Step 2: Verify RED**

Run: `node --test tests/repository-contract.test.js`

Expected: FAIL because desktop dependencies, scripts and ADRs do not exist.

- [ ] **Step 3: Add pinned dependencies and entry points**

Add workspaces `apps/desktop`, exact dev dependencies `electron@45.5.0`, `electron-builder@26.18.0`, `playwright@1.65.1`, `@cyclonedx/cyclonedx-npm@7.0.1`, and scripts routing to PowerShell entry points. `bootstrap.ps1` must validate Node/Rust/Git versions and run `npm ci`; `test.ps1` must run unit, integration and repository-contract tests and propagate failure codes.

- [ ] **Step 4: Write ADRs with the approved boundaries**

ADR 0001 records Electron plus sidecar `stream-server` and rejected Tauri/.NET options. ADR 0002 records context isolation, loopback-only services, per-run bearer token, path grants and safeStorage.

- [ ] **Step 5: Verify GREEN and install lockfile**

Run: `npm install --save-dev --save-exact electron@45.5.0 electron-builder@26.18.0 playwright@1.65.1 @cyclonedx/cyclonedx-npm@7.0.1`

Run: `node --test tests/repository-contract.test.js && npm test`

Expected: repository contract passes and the original 12 tests remain green.

- [ ] **Step 6: Commit**

```powershell
git add package.json package-lock.json .nvmrc .npmrc .gitignore docs/adr scripts/bootstrap.ps1 scripts/test.ps1 tests/repository-contract.test.js
git commit -m "chore: establish reproducible Windows toolchain"
```

### Task 2: Electron shell, preload contract and protected vault

**Files:**
- Create: `apps/desktop/package.json`
- Create: `apps/desktop/src/main.js`
- Create: `apps/desktop/src/preload.js`
- Create: `apps/desktop/src/native-dialogs.js`
- Create: `apps/desktop/src/vault.js`
- Create: `apps/desktop/test/desktop.test.js`

- [ ] **Step 1: Write failing tests for native selection and vault adapters**

Tests inject fake `dialog` and `safeStorage` dependencies and assert cancellation returns `[]`, files/folders return canonical paths, encrypted values are never returned as plaintext storage, and the exposed preload surface contains only `pickFiles`, `pickFolder`, `vaultGet`, `vaultSet`, `runtimeInfo`.

```js
test('cancelled native selection preserves state', async () => {
  const picker = createNativeDialogs({ showOpenDialog: async () => ({ canceled: true, filePaths: [] }) })
  assert.deepEqual(await picker.pickFiles(), [])
})
```

- [ ] **Step 2: Verify RED**

Run: `node --test apps/desktop/test/desktop.test.js`

Expected: FAIL with missing modules.

- [ ] **Step 3: Implement dependency-injected adapters**

`main.js` creates one `BrowserWindow` with `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`, denied navigation/new-window handlers and preload path. IPC handlers validate channel names and return serializable values only. Vault persists base64 ciphertext under Electron `userData` with owner-only intent and uses `safeStorage.encryptString/decryptString`.

- [ ] **Step 4: Verify GREEN and security flags**

Run: `node --test apps/desktop/test/desktop.test.js`

Expected: all desktop adapter tests pass.

- [ ] **Step 5: Commit**

```powershell
git add apps/desktop package.json package-lock.json
git commit -m "feat: add isolated Electron shell and Windows vault"
```

### Task 3: Persistent native import from the real UI

**Files:**
- Modify: `apps/host/src/library.js`
- Modify: `apps/host/src/server.js`
- Modify: `apps/host/test/host.test.js`
- Modify: `apps/web/app.js`
- Create: `apps/web/native.js`
- Modify: `apps/web/logic.test.js`

- [ ] **Step 1: Add failing integration tests**

Test that a granted folder recursively imports supported video files, ignores symlinks escaping the grant, handles Unicode, reports denied/missing paths, deduplicates reimports and remains present after closing and reopening SQLite.

- [ ] **Step 2: Verify RED**

Run: `node --test apps/host/test/host.test.js apps/web/logic.test.js`

Expected: new folder/persistence/UI bridge tests fail.

- [ ] **Step 3: Implement grant-based import API**

Add `POST /local/v1/grants/import` accepting `{ paths, kind }` only from the Electron session. Canonicalize with `realpath`, walk folders iteratively, limit each batch to 10,000 files, accept the documented media extensions and return `{added, skipped, errors, items}` without logging paths.

- [ ] **Step 4: Replace browser blob-only import**

`apps/web/native.js` selects Electron bridge when present and browser file inputs only in test/browser fallback. `app.js` uses the returned persistent library state; production imports never create `blob:` URLs.

- [ ] **Step 5: Verify GREEN and restart behavior**

Run: `node --test apps/host/test/host.test.js apps/web/logic.test.js`

Expected: import, deduplication, cancellation and restart tests pass.

- [ ] **Step 6: Commit**

```powershell
git add apps/host apps/web
git commit -m "feat: persist native file and folder imports"
```

## Wave 2 — Stream server and player

### Task 4: Pin, build and supervise stream-server

**Files:**
- Create: `vendor/stream-server/UPSTREAM_COMMIT`
- Create: `vendor/stream-server/LICENSE`
- Create: `vendor/stream-server/patches/0001-lumus-loopback-and-proxy-policy.patch`
- Create: `scripts/build-stream-server.ps1`
- Create: `apps/desktop/src/stream-server.js`
- Create: `apps/desktop/test/stream-server.test.js`
- Modify: `.gitignore`

- [ ] **Step 1: Write failing supervisor tests**

Use a fixture child process to assert dynamic port selection, health wait, environment isolation, one controlled restart, graceful termination and forced kill timeout.

- [ ] **Step 2: Verify RED**

Run: `node --test apps/desktop/test/stream-server.test.js`

Expected: FAIL with missing supervisor.

- [ ] **Step 3: Implement pinned source build**

`build-stream-server.ps1` clones only commit `f585ab6eda9b1411034548c131bb0dc30c6f5f9e` into `.cache/stream-server`, verifies `git rev-parse HEAD`, applies the Lumus patch with `git apply --check`, builds the `librqbit` backend in release mode, copies the binary and license into `dist/stream-server`, then records SHA-256.

- [ ] **Step 4: Apply security patch**

The patch binds to `127.0.0.1`, rejects non-loopback Host/Origin, blocks proxy targets resolving to loopback/private/link-local/metadata ranges, limits redirects and response size, and relocates configuration/cache under the Lumus-provided directory. Add upstream regression tests inside the patch.

- [ ] **Step 5: Implement supervisor**

Spawn with a hidden window, random loopback port, unique cache/config directory and restrictive environment. Poll `/heartbeat` until ready, redact stderr, expose `{baseUrl, stop, restart}` and ensure Electron shutdown awaits cleanup.

- [ ] **Step 6: Verify build and supervisor**

Run: `powershell -ExecutionPolicy Bypass -File scripts/build-stream-server.ps1`

Run: `node --test apps/desktop/test/stream-server.test.js`

Expected: binary hash recorded and supervisor tests pass.

- [ ] **Step 7: Commit**

```powershell
git add vendor/stream-server scripts/build-stream-server.ps1 apps/desktop/src/stream-server.js apps/desktop/test/stream-server.test.js .gitignore
git commit -m "feat: integrate pinned and hardened stream server"
```

### Task 5: Media gateway, torrent consent and playback routing

**Files:**
- Create: `apps/host/src/media-router.js`
- Create: `apps/host/src/stream-connector.js`
- Modify: `apps/host/src/server.js`
- Modify: `packages/protocol/src/index.js`
- Modify: `packages/protocol/test/protocol.test.js`
- Create: `apps/host/test/media-router.test.js`

- [ ] **Step 1: Write failing routing tests**

Cover direct MP4 Range, MKV/HLS adaptation, HTTPS addon streams, `infoHash/fileIdx`, unsupported stream reasons, P2P consent absent/present, engine unavailable and cache-full responses.

- [ ] **Step 2: Verify RED**

Run: `node --test apps/host/test/media-router.test.js packages/protocol/test/protocol.test.js`

Expected: routing APIs are missing.

- [ ] **Step 3: Implement deterministic route decisions**

Return one of `{kind:'direct',url}`, `{kind:'engine',url}`, `{kind:'consent',details}`, `{kind:'unsupported',reason}`. Never place a local path or secret in the URL returned to the renderer. Torrent routes require a persisted consent timestamp and construct the engine request from validated lowercase 40/64-character info hash plus bounded `fileIdx`.

- [ ] **Step 4: Implement gateway endpoints**

Add authenticated loopback endpoints for resolving streams, granting/revoking P2P consent, engine status and cache cleanup. Translate engine errors into stable Lumus error codes.

- [ ] **Step 5: Verify GREEN**

Run: `node --test apps/host/test/media-router.test.js packages/protocol/test/protocol.test.js`

Expected: all routing cases pass.

- [ ] **Step 6: Commit**

```powershell
git add apps/host packages/protocol
git commit -m "feat: route local and torrent playback through stream server"
```

### Task 6: Complete player, subtitles, tracks and progress

**Files:**
- Create: `apps/web/player.js`
- Create: `apps/web/player.test.js`
- Modify: `apps/web/app.js`
- Modify: `apps/web/styles.css`
- Modify: `apps/host/src/library.js`

- [ ] **Step 1: Write failing player state tests**

Test loading/playing/reconnecting/error transitions, seek, volume, mute, fullscreen escape, resume, episode-specific progress, audio track presentation, subtitle `<track>` creation and focus restoration.

- [ ] **Step 2: Verify RED**

Run: `node --test apps/web/player.test.js`

Expected: player module missing.

- [ ] **Step 3: Implement player controller**

Move player behavior out of `app.js`. Use native media events, throttled progress writes every five seconds plus pause/unload flush, sanitized subtitle URLs, keyboard controls and an explicit P2P confirmation dialog matching existing components.

- [ ] **Step 4: Implement source and subtitle selection**

Render source choices before autoplay when multiple streams exist. Populate text tracks from addon and engine metadata; expose audio choices when the browser reports tracks, otherwise label engine-selected audio and provide engine route selection.

- [ ] **Step 5: Verify GREEN**

Run: `node --test apps/web/player.test.js apps/web/logic.test.js`

Expected: all player and existing logic tests pass.

- [ ] **Step 6: Commit**

```powershell
git add apps/web apps/host/src/library.js
git commit -m "feat: complete resilient media player controls"
```

## Wave 3 — Addons, UI fidelity and accounts

### Task 7: Production-empty addons and complete source management

**Files:**
- Modify: `apps/web/app.js`
- Delete: `apps/web/demo-data.js`
- Modify: `scripts/build-web.mjs`
- Modify: `packages/protocol/src/index.js`
- Modify: `packages/protocol/test/protocol.test.js`
- Create: `tests/fixtures/addons/server.js`
- Create: `apps/web/addons.test.js`

- [ ] **Step 1: Write failing production-empty and addon lifecycle tests**

Assert production HTML/scripts contain no demo titles; valid/configured/invalid/slow/duplicate addons follow preview-confirm-install; uninstall removes results and protected configuration; catalog-only, stream-only and subtitles-only fixtures work.

- [ ] **Step 2: Verify RED**

Run: `node --test apps/web/addons.test.js packages/protocol/test/protocol.test.js`

Expected: demo content and missing preview lifecycle cause failures.

- [ ] **Step 3: Remove demo behavior and implement preview**

Delete production demo imports/buttons/data. Add manifest preview with name, origin, resources, types and configuration warning. Persist only after explicit confirmation and route sensitive configured URLs through the vault adapter.

- [ ] **Step 4: Complete search and failure isolation**

Debounce by 300 ms, abort previous requests, merge local and addon results with origin/type labels, paginate only declared extras and keep successful sources when one fails.

- [ ] **Step 5: Verify GREEN**

Run: `node --test apps/web/addons.test.js packages/protocol/test/protocol.test.js && npm run web:build`

Expected: addon fixtures pass and build reports zero demo titles.

- [ ] **Step 6: Commit**

```powershell
git add apps/web packages/protocol scripts/build-web.mjs tests/fixtures/addons
git commit -m "feat: finish secure addon lifecycle and search"
```

### Task 8: Visual and accessibility parity with Lumus.html

**Files:**
- Modify: `apps/web/index.html`
- Modify: `apps/web/styles.css`
- Modify: `apps/web/a11y.css`
- Create: `tests/visual/lumus.spec.js`
- Create: `tests/visual/states.js`
- Create: `scripts/capture-visuals.mjs`

- [ ] **Step 1: Write failing Playwright comparisons and accessibility checks**

Capture opening, add-media, library, add-addon and catalog/profile states at 1280×720 and 1920×1080. Assert no unexpected sidebar, no horizontal overflow, visible focus, dialog focus return and accessible names. Use `Lumus.html` captures as baseline and a documented pixel threshold of 0.5% only for font rasterization.

- [ ] **Step 2: Verify RED**

Run: `npx playwright test tests/visual/lumus.spec.js --project=chromium`

Expected: current divergent states fail.

- [ ] **Step 3: Correct markup and styles**

Use extracted prototype values as the sole visual source. Windows-only controls extend existing panels/buttons; no glass effects, sidebar or initial shelves may be introduced.

- [ ] **Step 4: Verify responsive/accessibility matrix**

Run: `npx playwright test tests/visual/lumus.spec.js --project=chromium`

Expected: all snapshots and accessibility assertions pass at both viewports.

- [ ] **Step 5: Commit**

```powershell
git add apps/web tests/visual scripts/capture-visuals.mjs
git commit -m "fix: match approved Lumus interface states"
```

### Task 9: Production mail, refresh serialization and Windows token vault

**Files:**
- Modify: `apps/api/package.json`
- Create: `apps/api/src/mailer.js`
- Modify: `apps/api/src/server.js`
- Modify: `apps/api/src/app.js`
- Modify: `apps/api/test/accounts.test.js`
- Create: `apps/desktop/src/account-session.js`
- Create: `apps/desktop/test/account-session.test.js`
- Modify: `apps/web/app.js`

- [ ] **Step 1: Write failing SMTP and session tests**

Use an in-process SMTP fixture to verify verification/recovery mail without logging tokens. Test simultaneous client refresh collapses to one request, rotated tokens replace vault state, logout clears it and renderer never receives the refresh token.

- [ ] **Step 2: Verify RED**

Run: `node --test apps/api/test/accounts.test.js apps/desktop/test/account-session.test.js`

Expected: production mailer and main-process session broker are missing.

- [ ] **Step 3: Implement production mailer**

Pin `nodemailer@10.6.2`, parse `SMTP_URL`, set envelope from `MAIL_FROM`, enforce TLS in production and inject the transport into `buildApp`. Keep generic public responses.

- [ ] **Step 4: Implement main-process account broker**

Only Electron main stores refresh tokens. Preload exposes high-level login/logout/profile operations. Serialize refresh with a single promise, retry one unauthorized request once and clear vault on reuse/revocation.

- [ ] **Step 5: Verify GREEN**

Run: `node --test apps/api/test/accounts.test.js apps/desktop/test/account-session.test.js`

Expected: mail delivery fixture and token isolation tests pass.

- [ ] **Step 6: Commit**

```powershell
git add apps/api apps/desktop apps/web package-lock.json
git commit -m "feat: secure account mail and Windows sessions"
```

## Wave 4 — Packaging, infrastructure and release evidence

### Task 10: Unsigned NSIS installer and lifecycle scripts

**Files:**
- Create: `apps/desktop/electron-builder.yml`
- Create: `apps/desktop/assets/lumus.ico`
- Create: `scripts/build-windows.ps1`
- Create: `scripts/package-windows.ps1`
- Create: `scripts/smoke-windows.ps1`
- Create: `tests/installer/installer.test.js`

- [ ] **Step 1: Write failing package contract test**

Assert installer config is per-user NSIS x64, unsigned RC metadata is visible, stream-server binary/license are included, no demo data or secrets are packaged, and app/installer hashes are generated.

- [ ] **Step 2: Verify RED**

Run: `node --test tests/installer/installer.test.js`

Expected: packaging files and artifacts missing.

- [ ] **Step 3: Build icon and package configuration**

Generate a multiresolution ICO from the approved logo at 16/24/32/48/256 px. Configure `asar`, unpack only native/sidecar resources, disable signing discovery, set product name `Lumus`, version `0.1.0-rc.1`, publisher `HOKMA TECH`, per-user install, shortcut and uninstall metadata.

- [ ] **Step 4: Implement build/package/smoke scripts**

Scripts validate prerequisites, run tests, build web and stream-server, package NSIS, calculate SHA-256 and launch the installed app with a temporary profile for health verification. Every script exits nonzero on failure.

- [ ] **Step 5: Verify installer contract and artifact**

Run: `powershell -ExecutionPolicy Bypass -File scripts/package-windows.ps1`

Run: `node --test tests/installer/installer.test.js`

Expected: unsigned installer and SHA-256 exist under `dist/release/`.

- [ ] **Step 6: Commit**

```powershell
git add apps/desktop scripts tests/installer package.json package-lock.json
git commit -m "build: package unsigned Windows release candidate"
```

### Task 11: Isolated API deployment, backup and smoke automation

**Files:**
- Create: `.env.example`
- Create: `infra/systemd/lumus-api.service`
- Create: `infra/nginx/lumus-api.conf`
- Create: `infra/backup/lumus-backup.sh`
- Create: `infra/backup/lumus-restore-test.sh`
- Create: `scripts/deploy-api.ps1`
- Create: `scripts/smoke-api.mjs`
- Create: `docs/runbooks/api-operations.md`

- [ ] **Step 1: Write failing infra contract tests**

Create `tests/infra-contract.test.js` asserting loopback bind, dedicated user/database names, resource limits, restricted env file, health checks, backup retention 7 daily + 4 weekly and no literal secrets.

- [ ] **Step 2: Verify RED**

Run: `node --test tests/infra-contract.test.js`

Expected: infra files missing.

- [ ] **Step 3: Implement templates and idempotent deployment**

`deploy-api.ps1` reads the documented SSH target via local secure configuration, performs read-only collision checks first, uploads an immutable source archive, creates only `/opt/lumus`, `lumus` service/database roles and the exclusive proxy rule, validates configuration before reload and never changes global PostgreSQL/Cloudflare settings.

- [ ] **Step 4: Implement backup, restore drill and smoke**

Backup uses `pg_dump` custom format, encryption configured outside Git and retention 7+4. Restore test targets a uniquely named disposable database. Smoke covers HTTPS readiness, registration with a test mailbox adapter and test data cleanup.

- [ ] **Step 5: Verify locally and then remotely**

Run: `node --test tests/infra-contract.test.js`

Run after access recovery: `powershell -ExecutionPolicy Bypass -File scripts/deploy-api.ps1 -Mode Inventory`

Expected: local contract passes; inventory reports no collision before any write mode is allowed.

- [ ] **Step 6: Commit**

```powershell
git add .env.example infra scripts/deploy-api.ps1 scripts/smoke-api.mjs docs/runbooks tests/infra-contract.test.js
git commit -m "ops: add isolated API deployment and recovery runbook"
```

### Task 12: CI, SBOM, licenses, P01–P10 evidence and GitHub RC

**Files:**
- Create: `.github/workflows/ci.yml`
- Create: `.github/workflows/release.yml`
- Create: `compliance/THIRD-PARTY-NOTICES.md`
- Create: `compliance/source-offer.md`
- Create: `compliance/inventory.json`
- Create: `scripts/generate-compliance.mjs`
- Create: `scripts/verify-release.mjs`
- Create: `evidence/0.1.0-rc.1/README.md`
- Create: `docs/release/0.1.0-rc.1.md`

- [ ] **Step 1: Write failing release verification test**

The verifier must reject missing installer/hash/SBOM/notices/source instructions, unpinned Actions, absent P01–P10 result rows, secret patterns and inventory files not matching the installer payload.

- [ ] **Step 2: Verify RED**

Run: `node scripts/verify-release.mjs --version 0.1.0-rc.1`

Expected: release artifacts and evidence missing.

- [ ] **Step 3: Implement pinned CI and release workflows**

CI runs Linux API/PostgreSQL and Windows desktop/player/installer jobs using commit-SHA-pinned actions and minimal permissions. Release triggers only on `v*` tags and uploads existing verified artifacts; it cannot create production infrastructure.

- [ ] **Step 4: Generate and reconcile compliance artifacts**

Generate CycloneDX JSON from the lockfile plus stream-server Cargo lock and installer payload. Record component, version, commit/hash, license, source URL, usage and obligations. Include Electron/Chromium, stream-server, FFmpeg/runtime assets and Lumus original-code license decision.

- [ ] **Step 5: Execute P01–P10 and record observed evidence**

Run unit/integration/visual tests, MP4/MKV/SRT controlled samples, local torrent fixture, offline/restart checks, account flows, installer/upgrade/uninstall and API backup/restore. Each row records command, expected, observed, status and sanitized artifact path; unexecuted rows block release verification.

- [ ] **Step 6: Verify the complete release**

Run: `powershell -ExecutionPolicy Bypass -File scripts/test.ps1`

Run: `powershell -ExecutionPolicy Bypass -File scripts/package-windows.ps1`

Run: `node scripts/verify-release.mjs --version 0.1.0-rc.1`

Expected: all tests pass, installer/hash/SBOM/notices/source package agree and P01–P10 are marked passed.

- [ ] **Step 7: Create private GitHub repository and RC tag**

Confirm no repository named Lumus exists, create private `HOKMA-TECH/lumus`, push `main`, enable available branch protection without weakening account settings, tag `v0.1.0-rc.1` and publish the verified unsigned installer with its checksum and limitations.

- [ ] **Step 8: Commit**

```powershell
git add .github compliance scripts evidence docs/release
git commit -m "release: prepare Lumus 0.1.0 release candidate"
```

## Completion gate

The work is complete only when all twelve tasks are committed, the worktree is clean, `scripts/test.ps1`, `scripts/package-windows.ps1` and `scripts/verify-release.mjs` pass from a clean checkout, P01–P10 have observed evidence, the GitHub tag exists, and the API deployment has passed collision checks, HTTPS smoke, backup and restore drill.
