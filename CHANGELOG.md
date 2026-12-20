# Changelog

## 0.5.7 — 2026-12-20

- **Fixes the quota panel reporting 100% left while the account is blocked by
  an exhausted weekly limit.** `GET /api/balance` reports each window
  independently; a real read returned `session.remaining_percent: 100` together
  with `weekly.remaining_percent: 0`. The sidebar picked the first window in
  display order and showed a full blue 100% bar with the session reset, and the
  expanded card also labelled the session "100% left" — while Ollama's own usage
  page said "Weekly limit reached".
  - The browser half now derives the **effective** allowance across nested
    gating windows (monthly gates weekly and session; weekly gates session; an
    exhausted session does not rewrite the weekly meter). The sidebar summary is
    the tightest reported window, shows 0% with the red severity, and ties wait
    for the latest reset. Effective rows name the broader window constraining
    them (`Limited by weekly usage` / `受周用量约束`, and likewise for monthly),
    switch to `Weekly limit reached` / `周用量已用尽` only once that cap is
    actually exhausted, and show the reset that lifts the block. A binding
    window with no disclosed reset falls back to its documented cadence instead
    of borrowing a narrower window's clock.
  - The host wire contract is unchanged (`fetchedAt` + raw per-window
    `usage`), so existing snapshots and ecosystem readers keep working.
  - `pnpm run check:live` now prints the effective share and fails if it exceeds
    any raw window.
  - New bilingual ADR: [docs/adr/0010-effective-allowance-across-windows.md](docs/adr/0010-effective-allowance-across-windows.md)
    (Chinese: [0010-effective-allowance-across-windows.zh.md](docs/adr/0010-effective-allowance-across-windows.zh.md)).
- Verification for this release: `typecheck`, `test` (229 passed), `build`,
  `check:pi-ai`, `pack:check`, and live `check:live` against the account's real
  `/balance` response.
- Migration: none. Upgrade without configuration changes; the 0.5.6 harness
  compatibility entry (DSH `0.3.0-rc.1` through `0.3.0-rc.4`) is included in
  this release.

## 0.5.6 — 2026-12-18

- **Admits harness `0.3.0-rc.4` — and records `0.3.0-rc.2` and
  `0.3.0-rc.3` as compatible — after following the drift those releases
  actually carry.** `pnpm run check:contract 0.3.0-rc.1 0.3.0-rc.4` still
  answers *not contract identical* — ten packages with findings — and the
  intermediate comparisons `rc.1 → rc.2` and `rc.2 → rc.3` are not identical
  either, so this is not a version-support bump (ADR 0009). `rc.3 → rc.4`,
  by contrast, is contract identical. What moved, and why nothing else had
  to:
  - **pi-ai generation is unchanged.** Between `rc.1` and `rc.4`,
    `@deepseek-ai/dsh-llm-pi-ai`'s `src/catalog.ts` changes only a comment
    link path (`.agents/notes/implemented/...` → `.../archived/...`). No
    runtime code, type, or export moved, the dependency is still `^1.9.0`,
    and `check:pi-ai` still reads `^1.9.0 overlaps
    @deepseek-ai/dsh-llm-pi-ai@0.3.0-rc.4 (installed dev dependency)
    (^1.9.0)`; the resolved pi-ai is still `1.10.0`.
  - **`dsh-web-app` kept its boot contract and gained optional rows.**
    `cordis.patch.yml`, `lib/index.js`, and `lib/startup.js` are
    byte-identical across `rc.1 → rc.4`, and the `connection` row is still
    declared with `inject: [webStartup]`. `dsh-web-app` now ships
    `cua.patch.yml` (listed in `dsh.bundle.patch` and exported), and
    `presets/chat.patch.yml` gained `optional-working-directory-context` and
    `tool-registry-native` (its tool allow-list is `web_search` and
    `web_fetch`). The package also declares the new CUA dependencies and
    lists `dsh-cua-macos` / `dsh-cua-windows` under `optionalDependencies`.
    None of this touches this plugin's bundle patch, which is unchanged; the
    eight composition tests re-prove the patch against the installed `rc.4`
    composition.
  - **The other packages are publishing metadata.** Their findings are README
    text and dependency pins on the `0.3.0-rc.4` train (`cordis ~4.2.1`,
    `cordis-plugin-loader ~1.2.1`, `schemastery ~3.20.1`). No export this
    plugin imports disappeared and no runtime file changed.
- Development dependencies move to harness `0.3.0-rc.4`, cordis `4.2.1`,
  cordis-plugin-loader `1.2.1`, and schemastery `3.20.1`; the release-age
  exemptions in `pnpm-workspace.yaml` move with the pin, and `pnpm install`
  added nine exemptions for the new CUA / working-directory dependencies.
- `dsh.compatibility.dshReleases` records `0.3.0-rc.2`, `0.3.0-rc.3`, and
  `0.3.0-rc.4` as `compatible`. **`engines.dsh` stays `>=0.3.0-rc.1`** — the
  floor did not move. The `0.2.x` verdicts remain `incompatible`; hosts on
  `0.2.x` keep `0.5.4`.
- No `src/`, `cordis.patch.yml`, or test changed. The provider id, settings
  namespace, credential reference, model catalog, both UI seats, and the
  `usage/read` wire shape are unchanged.
- Verification for this release: `typecheck`, `test` (221 passed),
  `build`, `check:pi-ai`, and `pack:check`.
- Migration: none for hosts already on `0.3.0-rc.1`; upgrading DSH to
  `0.3.0-rc.4` before installing this release is the supported path.
  Existing Ollama settings carry over when the new bundle replaces the old
  one.

## 0.5.5 — 2026-12-13

- **Admits harness `0.3.0-rc.1`, after following the drift that release
  actually carries.** `pnpm run check:contract 0.2.3-alpha.2 0.3.0-rc.1`
  answers *not contract identical* — ten packages with findings — so this was
  not a version-support bump (ADR 0009). What moved, and why nothing else had
  to:
  - **pi-ai generation.** `@deepseek-ai/dsh-llm-pi-ai` moves its dependency
    from `^1.3.0` to `^1.9.0`, and this route streams through its own pi-ai
    copy, so `dependencies["@earendil-works/pi-ai"]` moves to `^1.9.0` with
    it (resolved `1.10.0`). `check:pi-ai` reads `^1.9.0 overlaps
    @deepseek-ai/dsh-llm-pi-ai@0.3.0-rc.1 (installed dev dependency)
    (^1.9.0)`.
  - **`dsh-llm` gained `INVALID_TOOL_ARGUMENTS` and `isModelInCatalog`.** Both
    are additive; this route already throws built-in `LlmError` codes and
    never calls the new catalog predicate.
  - **`dsh-web-app` still declares the `connection` row with
    `inject: [webStartup]`.** The bundle patch is unchanged, and
    `tests/composition.test.ts` re-proves it against the installed
    composition.
  - **`dsh-client-connection` moved its RPC/bridge files.** The
    `connection.rpc.handle(channel, handler)` registration and the
    `{ok:true,value}` / `{ok:false,error}` reply envelope this route uses are
    unchanged, and the 15 RPC tests run against the new package.
  - **The remaining findings are publishing metadata** — package `version`
    and dependency pins on the `0.3.0-rc.1` train, plus a new
    `presets/chat.patch.yml` in `dsh-web-app`. No export this plugin imports
    disappeared.
- Development dependencies move to harness `0.3.0-rc.1` and cordis `4.2.0`;
  the release-age exemptions in `pnpm-workspace.yaml` move with the pin.
- **`engines.dsh` moves to `>=0.3.0-rc.1`, and the `0.2.x` verdicts become
  `incompatible`.** The route streams through its own pi-ai copy, and this
  build now declares the `1.9` generation the `0.3.0-rc.1` adapter speaks; a
  `0.2.x` host ships the `1.3` generation, so admitting it would claim an
  alignment this release does not prove. Hosts on `0.2.x` keep `0.5.4`.
- Verification for this release: `typecheck`, `test` (221 passed), `build`,
  `check:pi-ai`, and `pack:check`.
- Migration: upgrade DSH to `0.3.0-rc.1` before installing this release. The
  provider id, settings namespace, credential reference, model catalog, both
  UI seats, and the `usage/read` wire shape are unchanged.

## 0.5.4 — 2026-11-26

- Restores startup on DSH `0.2.3-alpha.2`: the plugin validates API keys without importing the removed LLM helper. Credential references, stored values and error codes are unchanged.
- Supplies the new Pi adapter's resolved image budget while retaining the old adapter's field. The route keeps its 20 MiB aggregate base64 budget, 50-image count limit and 1 MiB per-image budget. On newer DSH the per-image limit is enforced after encoding and may resize oversized images further.
- Existing Ollama settings carry over; install the new bundle over the old one.

## 0.5.3 — 2026-11-14

- **Admits harness `0.2.2-rc.3`, after following the drift that release actually
  carries.** `pnpm run check:contract 0.2.2-rc.1 0.2.2-rc.3` answers *not
  contract identical* — ten packages with findings — so this was not a
  version-support bump (ADR 0009). What moved, and why nothing had to follow:
  - **The comparator derives its release token from the release it is given.**
    It normalized the literal `0.2.1-rc.N`, which was right while this plugin sat
    on that train and wrong the moment the train moved: every manifest would then
    differ on `version` alone, and an unchanged release would read as drift.
    `releaseToken(from)` now builds `0.2.2-rc.N` from the argument, so a
    cross-train comparison still reports the token — an untested train is not a
    version-support bump — while a within-train comparison normalizes it.
  - **Publishing configuration, not contract.** `rc.3` ships `src/`, source
    maps, and the translated READMEs inside every package, so the file-set and
    byte-identity legs fire on all ten packages. No `exports` entry this plugin
    imports was removed, and `package.json` moved only on `files`, maps, and the
    release token.
  - **`dsh-web-app` re-cut its composition.** `account-controller` becomes
    `ui-account-notifications`; `office-to-pdf` becomes `office-kit` plus
    `workspace-dependencies` and `skill-office`; `mcp-manager` and
    `ui-agent-team` join. The `connection` row still injects `[webStartup]`
    alone, so the bundle patch is unchanged — re-proved by
    `tests/composition.test.ts` against the *installed* composition.
  - **`dsh-llm` moves its error base and narrows `LlmError`.** `HarnessError`
    now lives in `@deepseek-ai/dsh-error` and is re-exported; `LlmError`'s
    constructor takes only a built-in failure code, with `LlmError.fromFailure`
    for a provider's own string. This route already throws
    `MISSING_CREDENTIAL`, a built-in code, so the narrowing costs it nothing.
  - **`dsh-llm-pi-ai` records a request-prefix digest.** `replay.ts` and
    `stream.ts` gained optional `prefixDigest` parameters beside a new
    `prefix-binding` module. `ResolvedPiAiProviderProfile` did not change, and
    the adapter supplies the digest itself.
  - **`dsh-web` exposes providers over Remote.** `WebRuntime` extends
    `TypertRemoteService` and gains `listProviders()` plus
    `web/providers-changed`. Registration and the provider shapes this route
    implements are unchanged.
  - **`dsh-attachment` and `dsh-credentials` are surface-only here.**
    `AttachmentError` extends the shared base and gains `isAttachmentError`; a
    credential description may now carry a masked preview. Neither sits on this
    route's path.
  - Development dependencies move to `0.2.2-rc.3`, so typecheck and tests run
    against the contract the build installs into;
    `dsh.compatibility.dshReleases` gains `0.2.2-rc.3`; the release-age
    exemptions in `pnpm-workspace.yaml` move with the pin. `engines.dsh` stays
    `>=0.2.1-rc.1` — the floor is the first release whose `connection` row
    injects `webStartup`, and that has not moved.
  - `0.2.2-rc.2` is published but not admitted: it was never reviewed against
    this build, and a verdict without that review is the failure ADR 0009 exists
    to prevent.
- Verification for this release: `typecheck`, `test` (221 passed), `build`,
  `check:pi-ai` (`^1.3.0 overlaps @deepseek-ai/dsh-llm-pi-ai@0.2.2-rc.3
  (installed dev dependency) (^1.3.0)`), and `pack:check`.
- Migration: none. The provider id, settings namespace, credential reference,
  model catalog, both UI seats, and the `usage/read` wire shape are unchanged;
  the supported set only widens.

## 0.5.2 — 2026-11-06

- **Admits harness `0.2.2-rc.1`, after following the drift that release actually
  carries.** `pnpm run check:contract 0.2.1-rc.5 0.2.2-rc.1` answers *not
  contract identical* — ten packages with findings — so this was not a
  version-support bump (ADR 0009). What moved, and what followed:
  - **pi-ai generation.** `@deepseek-ai/dsh-llm-pi-ai` moves its own dependency
    from `@earendil-works/pi-ai ^1.1.0` to `^1.3.0`, and this route streams
    through its own pi-ai copy, so
    `dependencies["@earendil-works/pi-ai"]` moves to `^1.3.0` with it (resolved
    `1.4.0`). `pnpm run check:pi-ai` now reads `^1.3.0 overlaps
    @deepseek-ai/dsh-llm-pi-ai@0.2.2-rc.1 (installed dev dependency) (^1.3.0)`.
  - **Two required fields on the resolved profile.**
    `ResolvedPiAiProviderProfile` gained `maxRequestImages` and
    `imageOffloadCountQuantum`, required there because the adapter reads both on
    every request (a request over the count bound fails with
    `IMAGE_OFFLOAD_REQUIRED`). `profile.ts` supplies the host's own defaults —
    50 retained occurrences, 10 offloaded per count overflow — as named
    constants, so a route that never configures the bound behaves exactly like
    one the host resolved. `tsc` named exactly these two and nothing else.
  - **cordis `4.1.0`, loader `1.1.0`, schemastery `3.19.0`.** Development
    dependencies follow, and the schemastery peer range widens from `~3.18.5` to
    `~3.19.0`; typecheck and the plugin lifecycle tests run green against them.
  - **The composition is unchanged where this plugin patches it.**
    `@deepseek-ai/dsh-web-app@0.2.2-rc.1` ships a new `cordis.patch.yml`, but its
    `connection` row still injects `[webStartup]` only, so the bundle patch and
    the `engines.dsh` floor stay as they were — and
    `tests/composition.test.ts` re-proves it against the *installed* composition
    instead of trusting the version number.
  - Additive only: six new locale files per package (`de`/`es`/`fr`/`ja`/`pt`/
    `ru`). No message, tool, or channel contract this plugin speaks changed.
- **The sidebar row is no longer rendered when the endpoint reports nothing to
  meter.** A profile pointed at a local Ollama — or at any endpoint without an
  allowance surface — used to get a row reading "Quota unavailable" on every
  poll, under a bar stuck at zero, with no control that could change the
  answer; the Models card already said *this endpoint does not report cloud
  usage*. An `unsupported` read that arrives with no snapshot now renders
  nothing on `sidebar.footer.action`, while an `unsupported` read that arrives
  *after* a good one keeps the last numbers on screen.
- A refusal still keeps the row, so a transient failure stays visible and
  recovers on its own cadence; only the "no allowance surface" answer hides it.
  Covered by two new client tests (hidden row; last-good snapshot retained).
- Verification for this release: `typecheck`, `test` (221 passed), `build`,
  `check:pi-ai`, `check:live` against the real account (`check-live-allowance:
  ok — 2 window(s)`, session 96.1% left, weekly 47.7% left), and `pack:check`.
- Migration: none. The provider id, settings namespace, credential reference,
  model catalog, both UI seats, and the `usage/read` wire shape are unchanged;
  the supported set only widens.

## 0.5.1 — 2026-11-03

- **Admits `0.2.1-rc.4` and `0.2.1-rc.5` to the supported harness releases, on
  proof rather than on the version number.** The desktop app now runs
  `0.2.1-rc.5` (`@deepseek-ai/*` inside the app bundle, and the profile's own
  compatibility record, both say so), while this build was pinned to `rc.3` and
  its matrix stopped there. A comparator over every harness package this plugin
  declares — `attachment`, `client-connection`, `credentials`, `home-paths`,
  `launch-environment`, `llm`, `llm-pi-ai`, `timeout`, `web`, `web-app` — finds
  each of `rc.3`, `rc.4`, and `rc.5` contract identical: identical file sets,
  byte-identical non-manifest files, and manifests that differ only in the
  release token. No source file changes, no bundle-patch change, no pi-ai
  generation change; the composition's `connection` row still injects
  `webStartup` only, which is what `cordis.patch.yml` restates.
- **The admission criterion is now executable** — `pnpm run check:contract
  <from> <to>` (`scripts/compare-harness-contract.mjs`) packs both releases from
  the registry and reports per package, exiting non-zero on any drift. It is not
  part of `pnpm check`, which stays offline and deterministic. Demonstrated in
  both directions: `rc.3 → rc.4` and `rc.3 → rc.5` pass, `0.2.0-rc.2 →
  0.2.1-rc.5` fails on `dsh-web-app`'s `cordis.patch.yml`, its added `locale/`
  payload, and its peer table — the move that broke `0.4.0`. Rationale, and the
  four rejected answers (admit by range; admit only after a report; trust
  `pnpm test` alone; keep the comparison in a scratch script):
  [ADR 0009](docs/adr/0009-harness-release-admission.md).
- Development dependencies move to `0.2.1-rc.5`, so typecheck and tests run
  against the contract this build is installed into, and
  `dsh.compatibility.dshReleases` gains `0.2.1-rc.4` and `0.2.1-rc.5`.
  `engines.dsh` stays `>=0.2.1-rc.1`: the floor is the first release whose
  `connection` row injects `webStartup`, and nothing since has moved it.
- The release-age exemptions in `pnpm-workspace.yaml` are retargeted to
  `0.2.1-rc.5`. They still named `0.2.0-rc.2` — three releases behind the pin
  they exist to protect — so a cold install under a release-age gate would have
  refused the version the typecheck now needs.
- Migration: none. The provider id, settings namespace, credential reference,
  model catalog, and both UI seats are unchanged; the supported set only widens.

## 0.5.0 — 2026-10-24

- **Fixes the usage channel on every `0.2.1` harness release, including
  `0.2.1-rc.3`.** The bundle patch repaired the composition's `connection` row
  by restating its `inject` as `[webRuntime, webServer]`. `0.2.1-rc.1` moved that
  row's startup dependency to the `webStartup` service (the `0.2.0` line injects
  `webRuntime`) — and `0.4.2` already listed `0.2.1-rc.1`/`rc.2` as compatible
  while still restating the old name, its predecessors admitting the `0.2.1`
  line through an unbounded `engines.dsh` — so on `0.2.1-rc.1`, `rc.2`, and
  `rc.3` a required row waited for a service no composition provides and the
  whole boot failed with `1 required plugin did not activate`. The patch now
  restates `[webStartup, webServer]`. Deployments have been working around this
  with a profile-level `- id: connection` patch, which is now redundant and can
  be deleted.
- `engines.dsh` becomes `>=0.2.1-rc.1` and the `@deepseek-ai/dsh-*` peer floors
  move with it. The `0.2.0` line is out: it names the startup service
  `webRuntime`, and a static patch cannot restate both spellings — the row would
  have to inject a name that release does not provide. `dsh.compatibility`
  records the verdict per release, so an installer reads the same answer instead
  of discovering it at boot.
- **The patch is now pinned by a test, not by memory.**
  `tests/composition.test.ts` reads the installed `@deepseek-ai/dsh-web-app`
  composition (`@deepseek-ai/dsh-web-app` is a development dependency for
  exactly that reason) and fails when the row it patches injects something this
  bundle does not restate, when the two lists stop matching the constant the
  mount diagnostic names, when `webRuntime` reappears, or when
  `dsh.compatibility.dshReleases` disagrees with `engines.dsh`. The same file
  asserts the composition and the pi-ai adapter come from one harness release.
  A rename upstream now breaks `pnpm test` instead of a user's boot.
- The mount-time diagnostic for a refused channel names the whole requirement —
  `the connection row must inject webStartup + webServer` — instead of only
  `webServer`, so a log line after a harness upgrade says what to re-check.
- Development dependencies move to `0.2.1-rc.3`, so typecheck and tests run
  against the contract this build is installed into. The lockfile also resolves
  `@earendil-works/pi-ai` `1.4.0` (a minor inside the `^1.1.0` range the
  `0.2.1-rc.3` harness declares); `tests/generation.test.ts` pins the wire
  contract for both context shapes through that copy, so the transcript
  boundary is verified rather than assumed.
- **Migration: one step, and only for a deployment that carries the workaround.**
  Delete the profile-level `- id: connection` patch that added `webStartup` —
  this bundle now does it — and restart. Nothing else moves: the provider id,
  settings namespace, credential reference, model catalog, and both UI seats are
  unchanged. Design rationale and the rejected alternatives (leaving the
  workaround to users; injecting `webServer` on this plugin's own row; moving
  the usage channel off the connection service):
  [ADR 0008](docs/adr/0008-composition-patch-follows-the-startup-service.md).

## 0.4.2 — 2026-10-19

- **Moves the route's pi-ai to the 1.x generation the `0.2.1` harness speaks.**
  `@earendil-works/pi-ai` moves from `^0.87.1` to `^1.1.0` — the range
  `dsh-llm-pi-ai@0.2.1-rc.2` declares, and the one the scheduled `pi-ai-drift`
  workflow has been failing on since 2026-10-17 — and the development
  dependencies move to `0.2.1-rc.2`, so typecheck and tests run against the
  contract this build is installed into. The lockfile resolves pi-ai `1.3.0`, a
  later minor the `^1.1.0` range admits.
- No route code changed: the `TranscriptContext` contract the route's shim
  normalizes is identical between 0.87 and 1.x, the pi-ai surface this route
  uses (`createProvider`, `openai-completions`, `ProviderStreams`, auth store,
  `normalizeContext`) is source-compatible, and `tests/generation.test.ts`
  already pins both context shapes at the wire level.
- `tests/alignment.test.ts` now asserts the boundary fact — the harness range
  must admit the loaded copy — instead of requiring the loaded copy's
  `major.minor` to equal the range's floor. `^1.1.0` admits `1.3.0`; a
  legitimate minor upgrade is no longer reported as drift.
- **Migration: none for a deployment that uses this plugin.** The provider id,
  settings namespace, credential reference, model catalog, and both UI seats are
  unchanged; only the supported harness generation moves forward. `0.2.0`-era
  hosts keep working through the context shim. Design rationale and the rejected
  alternatives: [ADR 0004](docs/adr/0004-pi-ai-generation-alignment.md).

## 0.4.1 — 2026-10-14

- **A transient failure no longer leaves the panel reading "unavailable".** The
  panel's read travels through whatever sits in front of the endpoint, and in
  this deployment that is a local proxy that intermittently answers a single
  `502 Bad Gateway` (observed live: 502, then 200 on a reconnected tunnel) or
  resets the connection. One such moment became 「读取用量失败。」/「额度不可用」 and
  the row kept that answer until its next poll — fifteen minutes — or a manual
  refresh; two incidents had the panel failing at boot while a read a minute
  later answered with real numbers (boot is also when the catalog refresh fires
  ~19 requests at the same endpoint through the same proxy). `readUsage` now
  retries once when the failure is transient — a transport failure before any
  response, a 429, or any 5xx — and reports everything else immediately, with
  `UsageError.retryable` carrying that judgement.
- A failed row polls every 60 seconds instead of waiting its 15-minute cadence,
  so a blip that outlives the retry heals by itself. (60 s is the rate the
  endpoint's own documentation recommends.)
- A failure now carries its diagnosis as a hover title — `OLLAMA_USAGE_FAILED:
  https://ollama.com/api/balance answered 502` — on the failure line and on the
  empty panel, so a screenshot of a failure says which layer broke. The visible
  copy stays localized; the title names a URL and a status, never a secret.
- An attempt that ran out its timeout is still not retried: it already spent the
  whole budget, and a doubled wait would tell the user nothing new.
- Design rationale and the rejected alternatives: [ADR 0007](docs/adr/0007-transient-failures-retry-and-recover.md).

## 0.4.0 — 2026-10-12

- **Fixes the quota panel: the account's allowance is read from
  `GET <base>/balance`.** The endpoint the panel was built on (`/usage`) had
  stopped answering the `limits` object it decoded — it now answers the
  request/token/cost time series Ollama documents — so every read was rejected
  as malformed and both surfaces showed their failure states ("云端用量 / 读取用量失败。",
  "额度不可用"). The endpoint that does report an allowance is `/balance`:
  per window, how much is *left* (`remaining_percent`), when it resets
  (`resets_at`), and the purchased balance behind it. The panel now reads that,
  converts the remaining share into the consumed fraction its meters draw, and
  shows whichever windows the plan actually has (session / weekly / monthly) —
  membership is the endpoint's answer, so a monthly window needs no plugin
  change.
- Deletes the per-model "usage sources" section, and the `models` field from
  the channel's wire window. The retired shape carried per-window model counts;
  the current contract has none (Ollama lists breakdowns by model and API key
  as "coming soon"), so the section could never render again. Nothing
  user-visible is lost, and a field that no endpoint sends is the exact
  phantom-contract class this release removes.
- Clamps a remaining reading just outside 0–100 instead of dropping the window
  (`100.4` is a percentage's rounding artefact, not a missing window), and
  keeps a window the endpoint reports without a reset instant — its label then
  falls back to the documented cadence (session 5h, weekly 7d, monthly 30d).
- Adds `scripts/check-live-allowance.mjs` (`pnpm run check:live`): it drives the
  real endpoint through the host decode, the wire projection, and the browser
  half's own decoder, and prints each window's remaining share. Every unit test
  in this repository pins a mock, and a mock is written from the same assumption
  as the code it feeds — which is how this drift went unnoticed while the suite
  stayed green. It needs the key and the network, so it stays out of `pnpm check`.
- **Migration: none for a deployment that uses this plugin.** The provider, the
  settings namespace, the credential reference, and both UI seats are unchanged;
  the panel simply reads the endpoint that reports an allowance. A third-party
  reader of this plugin's channel (`/ollama-cloud` + `usage/read`) must stop
  requiring the window's `models` field — nothing else about the wire shape moved.
- Also deleted with the retired shape: the reset-instant spellings it used to
  answer (`reset_at`, `reset`, `resetsAt`, epoch seconds and milliseconds,
  `reset_after_seconds`). The current contract answers `resets_at` as an ISO
  instant, and a window that carries no instant at all keeps the documented
  cadence (ADR 0006, decision 4).
- The wire window is now `{ usage, resetsAt? }`, which is why this is a minor
  release rather than a patch: a third-party reader of this plugin's channel
  should re-read the type.
- Design rationale, the live evidence, and the rejected alternatives (reading
  `/api/usage` too, or as a fallback; surfacing `purchased.balance_usd` here):
  [ADR 0006](docs/adr/0006-allowance-from-balance.md). It supersedes the
  endpoint assumption in ADR 0003, whose placement and channel decisions stand.

## 0.3.0 — 2026-10-03

- **The catalog now updates itself.** At mount — and then on a configurable
  interval (default: daily) — the plugin asks the configured endpoint what it
  serves (`GET /api/tags` + `POST /api/show`) and adopts the answer for the
  running session, so a model Ollama adds, retires, or re-levels no longer
  waits for a plugin release. Adopting a catalog moves the revision the
  connection reader memoizes on, which is how the new model list *and* every
  model's thinking levels reach the route — and any surface that lists this
  provider's models — without a restart.
- Caches that answer at `<DSH home>/cache/dsh-ollama-cloud/catalog.json`
  (atomic writes, validated on read, one endpoint at a time), so the first
  model list of any boot — and an offline boot — is the endpoint's last answer
  rather than the shipped snapshot. The snapshot is demoted to two jobs:
  display names for ids it already knew, and the fallback before any fetch has
  succeeded.
- Separates the three `/api/show` outcomes. A described model gets its
  metadata; a model the endpoint answers `404`/`410` for is retired from the
  catalog even while its own listing still names it; a model whose detail
  request merely *failed* stays listed with what the listing said, because one
  slow request must not hide a real model for a whole interval. An empty
  listing is refused outright — a model picker with nothing in it cannot be
  recovered from.
- Adds `autoRefresh` (default `true`) and `refreshMinutes` (default `1440`; `0`
  refreshes at mount only) to the plugin configuration. Both are re-read on
  every tick, and the refresh being off still ticks on an idle cadence — no
  network, just two configuration reads — so switching it back on is honored
  without a reload.
- The test suite no longer touches the developer's harness home: it runs every
  test against a throwaway `DSH_HOME` (`vitest.config.ts` + `tests/setup.ts`),
  which the catalog cache made necessary and which the suite now depends on.
- Design rationale, including the rejected alternatives:
  [ADR 0005](docs/adr/0005-live-endpoint-catalog.md).

## 0.2.3 — 2026-09-30

- Keeps this half's stylesheet across a hot reload. The client module system
  claims *every* untagged `<style>` in the document for whichever factory
  materializes next, and deletes a plugin's claimed tags when that plugin is
  replaced — so an untagged sheet appended by this plugin belonged to whoever
  loaded next and died with *their* rebuild. The symptom is silent and confusing:
  the new markup renders with no styling at all (a bare button reading
  "Ollama Cloud 额度剩余 89.8%每 5 小时重置" instead of a progress bar). The
  element is now tagged with this package's own id, which is the convention the
  official client preset uses for its emitted styles, and a head observer
  re-appends it if anything removes it anyway.

## 0.2.2 — 2026-09-30

- Redraws the sidebar quota row as a progress bar: label and percentage on one
  line, the bar under it. The bar fills with the remaining share and takes the
  severity hue from it (`ok` / `warn` / `critical`), so it agrees with the
  "remaining" label instead of pointing the other way; the reset line moves into
  the button's hover title, and the collapsed 56px rail keeps only the mini bar
  and its number.

## 0.2.1 — 2026-09-29

- Fixes every chat request failing instantly with `Cannot read properties of
  undefined (reading 'length')` on DSH `0.2.0-rc.2`. The harness moved to pi-ai
  0.87, which carries the prompt and the tool declarations inside the
  transcript; this package was built against pi-ai 0.85, whose request
  estimator has no `system` branch, so the failure happened while building the
  request — before any network I/O — on the first stream of every turn.
- Aligns `@earendil-works/pi-ai` with the generation the `0.2.0-rc.2` harness
  declares (`^0.87.1`) and normalizes the request context at the route's own
  boundary (idempotent), so one release serves both harness generations. A 0.87
  build on an older harness no longer silently drops the system prompt and
  every tool declaration — the mirror image of the same defect.
- Adds `scripts/check-pi-ai-alignment.mjs` (wired into `pnpm check` and into a
  scheduled `pi-ai-drift` workflow that probes the registry's `next` channel),
  which fails when this package's declared pi-ai range and the harness's admit
  no common version, plus a best-effort mount-time warning that names the same
  drift where the installation can still be reached. Rationale and rejected
  alternatives: [ADR 0004](docs/adr/0004-pi-ai-generation-alignment.md).
- Declares compatibility with DSH `0.2.0-rc.2`.

## 0.2.0 — 2026-09-29

- Adds the browser half: an Ollama Cloud usage card inside the official Models
  page row (`settings.models.provider-card`) and a compact remaining-quota row
  in the sidebar footer.
- Reads account usage from `GET <base>/usage` through a host-side connection
  channel (`/ollama-cloud`), so the API key never reaches the browser. A local
  or self-hosted endpoint's 404 renders as "does not report cloud usage", and
  the last good snapshot keeps showing.
- Adds a write-only API-key field to the card, storing values through the
  harness credentials seam under the configured reference.
- Repairs the composition's `connection` row (`inject: [webRuntime, webServer]`)
  from the bundle patch, which is what lets the usage channel mount on the
  desktop composition.

## 0.1.0 — 2026-09-29

First release.

- Registers the `ollama-cloud` provider route with chat delegated to the
  official `@deepseek-ai/dsh-llm-pi-ai` adapter on Ollama's OpenAI-compatible
  `/v1` surface.
- Ships a curated catalog of the 17 models Ollama Cloud served on 2026-09-29,
  each with the thinking levels its own `/api/show` metadata reports and the
  default effort that metadata declares.
- Publishes per-model reasoning metadata to the harness, so the composer and
  `/model` selector offer an Effort control that adjusts real capability.
- Adds `llm/discoverModels` support backed by `/api/tags` + `/api/show`.
- Registers Ollama's web search and fetch endpoints as `ctx.web` providers.
- Resolves credentials through the harness credentials seam (`OLLAMA_API_KEY`
  by default, environment fallback, empty reference for local servers).
