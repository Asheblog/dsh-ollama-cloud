/**
 * dsh-ollama-cloud — browser half.
 *
 * Two seats in the host's own surfaces, no separate page and no other client
 * package involved:
 *
 * - `settings.models.provider-card` (keyed by this plugin's settings
 *   namespace): the Ollama Cloud usage card inside the Models page row, with
 *   one meter per billing window, the write-only API-key field, and a refresh
 *   control.
 * - `sidebar.footer.action`: a compact remaining-quota progress bar
 *   (label + percentage on one line, the bar under it) that expands into the
 *   same window detail, refreshed on mount and on an interval. The collapsed
 *   rail keeps a mini bar with no text.
 *
 * Everything credentialed happens on the host: this half only calls the
 * plugin's own connection channel (`/ollama-cloud`) and never sees the key.
 * Styling uses host theme tokens exclusively, so light/dark and any future
 * re-theming apply without this file changing.
 *
 * Written by hand in the loader's lazy-factory format; `scripts/build-client.mjs`
 * copies it into `lib/client.js`. `internals` is exported for the tests that
 * pin the pure helpers.
 */
window.__ModuleLoader__.load({
  id: 'dsh-ollama-cloud',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** RPC channel and endpoints registered by the host half. */
    const RPC_CHANNEL = '/ollama-cloud'
    const USAGE_ENDPOINT = 'usage/read'
    const CREDENTIAL_STATUS_ENDPOINT = 'credential/status'
    const CREDENTIAL_SET_ENDPOINT = 'credential/set'

    /** Slots this half occupies. */
    const CARD_SLOT = 'settings.models.provider-card'
    const SIDEBAR_SLOT = 'sidebar.footer.action'

    /** Loader row id, which is also the settings namespace the card is keyed by. */
    const SETTINGS_NAMESPACE = 'llm-ollama-cloud'

    const LOCALE_NAMESPACE = 'plugin.ollama-cloud'
    /** Id of the single stylesheet this half owns. */
    const STYLE_ELEMENT_ID = 'dsh-ollama-cloud-styles'
    /**
     * Module-system owner id stamped on that stylesheet.
     *
     * The client module system claims *every* untagged `<style>` in the document
     * for whichever factory materializes next (its `claimStyles` sweep has no
     * memory of which plugin created which tag) and deletes a plugin's claimed
     * tags when that plugin is hot-replaced. An untagged stylesheet appended here
     * therefore belongs to whoever loads next and dies with their next reload —
     * observed as "the new markup renders with no styling at all". Tagging is the
     * same convention the official tsdown preset uses for its emitted styles, and
     * it keeps this element out of that sweep.
     */
    const STYLE_OWNER = 'dsh-ollama-cloud'

    /** A snapshot younger than this answers without another round trip. */
    const FRESH_MS = 5 * 60 * 1000
    /** Sidebar polling cadence while the row is mounted. */
    const POLL_MS = 15 * 60 * 1000
    /**
     * Sidebar polling cadence while the last read failed.
     *
     * A failure is usually transient — a reset socket, a 502 from something in
     * front of the endpoint — and the row keeps reading "unavailable" until a
     * read lands. Waiting a whole cadence would leave a wrong answer on screen
     * for a quarter of an hour, so a failed row retries on this one, which is
     * also the rate the endpoint's own documentation recommends.
     */
    const RETRY_MS = 60 * 1000
    /** Window display order in the card and expanded panel. */
    const WINDOW_ORDER = ['monthly', 'session', 'weekly']
    /**
     * Which windows gate each window's usable allowance. A session cannot be
     * used once the weekly or monthly allowance is exhausted, while an
     * exhausted session leaves the weekly meter itself unchanged. Broader
     * windows come first so a tie without a disclosed reset falls back to the
     * broadest binding cadence.
     */
    const WINDOW_GATES = {
      monthly: ['monthly'],
      weekly: ['monthly', 'weekly'],
      session: ['monthly', 'weekly', 'session'],
    }
    /** Remaining percentages at or under this point flip the meter's severity. */
    const WARN_REMAINING = 20
    /** Fallback reset cadences when the endpoint discloses no reset instant. */
    const FALLBACK_RESET = { session: { hours: 5 }, weekly: { days: 7 }, monthly: { days: 30 } }

    const COPY = {
      zh: {
        usageTitle: '云端用量',
        usageRefresh: '刷新',
        usageRefreshing: '刷新中…',
        usageMonthly: '月度用量',
        usageSession: '会话用量',
        usageWeekly: '周用量',
        usageRemaining: '剩余 {percent}%',
        usageResetsAt: '{time} 重置',
        usageResetsEveryHours: '每 {count} 小时重置',
        usageResetsEveryDays: '每 {count} 天重置',
        usageUpdatedAt: '更新于 {time}',
        usageUnsupported: '此端点不上报云端用量。',
        usageNeedsRestart: '用量将在宿主重新加载本插件后出现（请重启 dsh）。',
        usageUnreachable: '无法读取 Ollama Cloud 用量，请检查网络与 API 地址。',
        usageCredential: 'Ollama Cloud 拒绝了当前 API Key，请检查下方密钥。',
        usageFailed: '读取用量失败。',
        usageLoading: '正在读取用量…',
        usageKeyTitle: 'API Key',
        usageKeyPlaceholder: '粘贴 Ollama Cloud API Key',
        usageKeySave: '保存',
        usageKeySaving: '保存中…',
        usageKeyConfigured: '已配置',
        usageKeyMissing: '未配置',
        usageKeyFailed: '保存失败：{message}',
        usageLimitedByMonthly: '受月度用量约束',
        usageLimitedByWeekly: '受周用量约束',
        usageExhaustedByMonthly: '月度用量已用尽',
        usageExhaustedByWeekly: '周用量已用尽',
        usageExhausted: '额度已用尽',
        usageSidebarLabel: 'Ollama Cloud 额度',
        usageSidebarUnavailable: '额度不可用',
        usageSidebarHint: '点击查看分窗口用量',
      },
      en: {
        usageTitle: 'Cloud usage',
        usageRefresh: 'Refresh',
        usageRefreshing: 'Refreshing…',
        usageMonthly: 'Monthly usage',
        usageSession: 'Session usage',
        usageWeekly: 'Weekly usage',
        usageRemaining: '{percent}% left',
        usageResetsAt: 'Resets at {time}',
        usageResetsEveryHours: 'Resets every {count} hours',
        usageResetsEveryDays: 'Resets every {count} days',
        usageUpdatedAt: 'Updated {time}',
        usageUnsupported: 'This endpoint does not report cloud usage.',
        usageNeedsRestart: 'Usage appears after the running host reloads this plugin (restart dsh).',
        usageUnreachable: 'Could not reach Ollama Cloud usage. Check the network and API URL.',
        usageCredential: 'Ollama Cloud refused the current API key; check the key below.',
        usageFailed: 'Reading usage failed.',
        usageLoading: 'Reading usage…',
        usageKeyTitle: 'API key',
        usageKeyPlaceholder: 'Paste the Ollama Cloud API key',
        usageKeySave: 'Save',
        usageKeySaving: 'Saving…',
        usageKeyConfigured: 'Configured',
        usageKeyMissing: 'Not configured',
        usageKeyFailed: 'Save failed: {message}',
        usageLimitedByMonthly: 'Limited by monthly usage',
        usageLimitedByWeekly: 'Limited by weekly usage',
        usageExhaustedByMonthly: 'Monthly limit reached',
        usageExhaustedByWeekly: 'Weekly limit reached',
        usageExhausted: 'Quota exhausted',
        usageSidebarLabel: 'Ollama Cloud quota',
        usageSidebarUnavailable: 'Quota unavailable',
        usageSidebarHint: 'Open the per-window usage',
      },
    }

    /**
     * Stylesheet for both seats. Host tokens only (`--dsw-alias-*` for colour
     * and ink, `--dsw-radius-*` for corners), so it follows the host theme; the
     * unfilled meter track is the fill's own hue at low alpha, which keeps the
     * severity readable across the whole bar.
     */
    const CSS = `
.dshoc-root { display: flex; flex-direction: column; gap: 10px; padding: 10px 0 2px; }
.dshoc-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.dshoc-title { font-size: 13px; line-height: 18px; color: var(--dsw-alias-label-primary); margin: 0; font-weight: 500; }
.dshoc-hint { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); margin: 0; }
.dshoc-error { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); margin: 0; }
.dshoc-button { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); background: transparent;
  border: 1px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-sm); padding: 2px 8px; cursor: pointer; }
.dshoc-button:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dshoc-button:disabled { cursor: default; opacity: 0.6; }
.dshoc-windows { display: flex; flex-direction: column; gap: 8px; }
.dshoc-window { display: flex; flex-direction: column; gap: 4px; }
.dshoc-window-line { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.dshoc-window-label { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.dshoc-window-value { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-primary);
  font-variant-numeric: tabular-nums; }
.dshoc-meter { height: 6px; border-radius: 999px; overflow: hidden; }
.dshoc-meter-track { height: 100%; width: 100%; border-radius: 999px; color: var(--dsw-alias-state-business-primary);
  background: color-mix(in oklab, currentColor 16%, transparent); }
.dshoc-meter-track[data-severity="warn"] { color: var(--dsw-alias-state-warn-primary); }
.dshoc-meter-track[data-severity="critical"] { color: var(--dsw-alias-state-error-primary); }
.dshoc-meter-fill { height: 100%; background: currentColor; border-radius: 999px; transition: width 200ms ease; }
.dshoc-skeleton { height: 6px; border-radius: 999px; background: var(--dsw-alias-bg-skeleton); }
.dshoc-key { display: flex; flex-direction: column; gap: 4px; border-top: 1px solid var(--dsw-alias-border-l2); padding-top: 8px; }
.dshoc-key-line { display: flex; align-items: center; gap: 6px; }
.dshoc-key-input { flex: 1; min-width: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-sm); padding: 2px 8px; }
.dshoc-key-state { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
.dshoc-foot { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-caption); }
.dshoc-sidebar { display: flex; flex-direction: column; gap: 6px; width: 100%; min-width: 0; }
.dshoc-sidebar-button { display: flex; flex-direction: column; gap: 5px; width: 100%; min-width: 0; text-align: left;
  background: transparent; border: 0; border-radius: var(--dsw-radius-sm); padding: 6px 8px; cursor: pointer;
  color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 18px; }
.dshoc-sidebar-button:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dshoc-sidebar-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; min-width: 0; }
.dshoc-sidebar-label { color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis;
  white-space: nowrap; }
.dshoc-sidebar-button:hover .dshoc-sidebar-label { color: var(--dsw-alias-label-primary); }
.dshoc-sidebar-value { flex: none; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-primary);
  white-space: nowrap; }
.dshoc-bar { display: block; height: 6px; width: 100%; border-radius: 999px; overflow: hidden;
  color: var(--dsw-alias-state-business-primary);
  background: color-mix(in oklab, currentColor 16%, transparent); }
.dshoc-bar[data-severity="warn"] { color: var(--dsw-alias-state-warn-primary); }
.dshoc-bar[data-severity="critical"] { color: var(--dsw-alias-state-error-primary); }
.dshoc-bar[data-severity="none"] { color: var(--dsw-alias-label-tertiary); }
.dshoc-bar[data-loading="true"] { color: transparent; background: var(--dsw-alias-bg-skeleton); }
.dshoc-bar-fill { display: block; height: 100%; border-radius: 999px; background: currentColor;
  transition: width 240ms ease; }
.dshoc-sidebar-hint-line { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-caption);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshoc-rail { display: flex; flex-direction: column; align-items: center; gap: 3px; width: 100%; }
.dshoc-rail-button { display: flex; flex-direction: column; align-items: center; gap: 4px; width: 100%;
  background: transparent; border: 0; border-radius: var(--dsw-radius-sm); padding: 5px 0; cursor: pointer;
  color: var(--dsw-alias-label-secondary); }
.dshoc-rail-button:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dshoc-rail-bar { width: 26px; height: 4px; }
.dshoc-rail-value { font-size: 10px; line-height: 12px; color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums; }
.dshoc-sidebar-panel { border: 1px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1); padding: 8px 10px; }
`

    /** Translate one window id into its copy key. */
    function windowCopyKey(id) {
      if (id === 'monthly') return 'usageMonthly'
      if (id === 'session') return 'usageSession'
      return 'usageWeekly'
    }

    /**
     * The poll cadence one state asks for: the short one while the last read
     * failed, the regular one otherwise.
     * @param state - the store's snapshot.
     * @returns milliseconds until the next poll.
     */
    function pollIntervalFor(state) {
      return state.status === 'error' ? RETRY_MS : POLL_MS
    }

    /**
     * The machine diagnostic behind one failure — stable code plus the host's
     * own message — as a hover title.
     *
     * The visible copy stays localized and actionable; this exists because a
     * screenshot of a failure is how most of them arrive, and "reading usage
     * failed" alone does not say whether the endpoint answered 502, the
     * credential was refused, or the reply could not be decoded. It carries no
     * secret: the host's messages name a URL and a status.
     * @param state - the store's snapshot.
     * @returns the title text, or undefined when nothing failed.
     */
    function diagnosticOf(state) {
      if (state.status !== 'error') return undefined
      const code = typeof state.code === 'string' && state.code.length > 0 ? state.code : 'unknown'
      const message = typeof state.error === 'string' && state.error.length > 0 ? state.error : ''
      return message.length === 0 ? code : code + ': ' + message
    }

    /** Whether `value` is a plain object. */
    function isRecord(value) {
      return value !== null && typeof value === 'object' && !Array.isArray(value)
    }

    /**
     * Decode one `usage/read` reply, whose shape is the host's
     * `WireUsageSnapshot` (`fetchedAt` plus optional `session`/`weekly`/`monthly`
     * objects). The host is trusted more than a provider is, but the reply
     * still crosses a process boundary: anything that does not match the
     * contract is refused rather than rendered.
     * @param value - decoded RPC value.
     * @returns the snapshot, the unsupported marker, or undefined.
     */
    function decodeUsageReply(value) {
      if (!isRecord(value)) return undefined
      if (value.status === 'unsupported') return { status: 'unsupported' }
      if (value.status !== 'ok' || !isRecord(value.usage) || typeof value.usage.fetchedAt !== 'string') return undefined
      const windows = []
      for (const id of WINDOW_ORDER) {
        const candidate = value.usage[id]
        if (candidate === undefined) continue
        if (!isRecord(candidate)) return undefined
        if (typeof candidate.usage !== 'number' || !Number.isFinite(candidate.usage) || candidate.usage < 0) {
          return undefined
        }
        windows.push({
          id,
          usedFraction: candidate.usage,
          ...typeof candidate.resetsAt === 'string' ? { resetsAt: candidate.resetsAt } : {},
        })
      }
      return { status: 'ok', usage: { fetchedAt: value.usage.fetchedAt, windows } }
    }

    /** Remaining share of a window as a 0..100 percentage, rounded to a tenth. */
    function remainingPercent(usedFraction) {
      const remaining = 100 * (1 - usedFraction)
      return Math.min(100, Math.max(0, Math.round(remaining * 10) / 10))
    }

    /** Severity for one meter; the numeric label always states the value too. */
    function severityOf(remaining) {
      if (remaining <= 0) return 'critical'
      if (remaining <= WARN_REMAINING) return 'warn'
      return 'ok'
    }

    /** One instant as a short local clock time. */
    function formatClock(iso) {
      const parsed = new Date(iso)
      if (Number.isNaN(parsed.getTime())) return undefined
      const hours = String(parsed.getHours()).padStart(2, '0')
      const minutes = String(parsed.getMinutes()).padStart(2, '0')
      return `${hours}:${minutes}`
    }

    /** Reset label for one window: the disclosed instant, or the documented cadence. */
    function resetLabelOf(window, t) {
      const clock = typeof window.resetsAt === 'string' ? formatClock(window.resetsAt) : undefined
      if (clock !== undefined) return t('usageResetsAt', { time: clock })
      const fallback = FALLBACK_RESET[window.id]
      if (fallback === undefined) return undefined
      return fallback.hours === undefined
        ? t('usageResetsEveryDays', { count: String(fallback.days) })
        : t('usageResetsEveryHours', { count: String(fallback.hours) })
    }

    /** A window's reset instant in milliseconds, when it disclosed a valid one. */
    function resetTimeOf(window) {
      if (typeof window.resetsAt !== 'string') return undefined
      const parsed = Date.parse(window.resetsAt)
      return Number.isNaN(parsed) ? undefined : parsed
    }

    /**
     * Effective allowance across gating windows: the tightest consumed
     * fraction wins, and when several windows tie, the reset that comes last
     * decides when access resumes. A window without a disclosed reset keeps the
     * fallback cadence of whichever binding window governs it.
     */
    function effectiveQuota(gates) {
      if (gates.length === 0) return undefined
      let usedFraction = gates[0].usedFraction
      for (const gate of gates) {
        if (gate.usedFraction > usedFraction) usedFraction = gate.usedFraction
      }
      const binding = gates.filter((gate) => gate.usedFraction === usedFraction)
      // A binding window whose reset is unknown must not be given a narrower
      // window's known clock: the broader window may stay shut longer. Fall
      // back to the broadest binding window's documented cadence instead.
      const unknownReset = binding.find((candidate) => resetTimeOf(candidate) === undefined)
      let gate = unknownReset
      if (gate === undefined) {
        gate = binding[0]
        let latest = resetTimeOf(gate)
        for (const candidate of binding) {
          const at = resetTimeOf(candidate)
          if (at === undefined) continue
          if (latest === undefined || at > latest) {
            gate = candidate
            latest = at
          }
        }
      }
      return { usedFraction, remaining: remainingPercent(usedFraction), gate }
    }

    /**
     * Effective allowance across every window the endpoint reported: what the
     * sidebar's single meter can honestly call "left". The first window present
     * is not enough: a full session is still unusable when the week is spent.
     */
    function quotaSummary(windows) {
      const gates = WINDOW_GATES.session
        .map((id) => windows.find((window) => window.id === id))
        .filter((window) => window !== undefined)
      return effectiveQuota(gates)
    }

    /**
     * Effective allowance of one meter. It is capped by itself and every
     * broader window; `blockedBy` names a broader window that is consuming the
     * allowance faster, so the row can explain why its own number is not the
     * one that applies.
     */
    function windowQuota(windows, id) {
      const own = windows.find((window) => window.id === id)
      const gateIds = WINDOW_GATES[id]
      if (own === undefined || gateIds === undefined) return undefined
      const gates = gateIds
        .map((gateId) => windows.find((window) => window.id === gateId))
        .filter((window) => window !== undefined)
      const quota = effectiveQuota(gates)
      if (quota === undefined) return undefined
      const blockedBy = quota.gate.id !== own.id ? quota.gate.id : undefined
      return blockedBy === undefined ? quota : { ...quota, blockedBy }
    }

    /**
     * Copy key for a broader window that is limiting another row. "Limit
     * reached" is reserved for an exhausted cap; a partially used broader
     * window constrains the row without having reached its limit.
     */
    function blockerCopyKey(id, exhausted) {
      if (id === 'monthly') return exhausted ? 'usageExhaustedByMonthly' : 'usageLimitedByMonthly'
      if (id === 'weekly') return exhausted ? 'usageExhaustedByWeekly' : 'usageLimitedByWeekly'
      return undefined
    }

    /** One meter's hint: why it is capped, plus when the binding window resets. */
    function windowHintOf(windows, id, t) {
      const quota = windowQuota(windows, id)
      if (quota === undefined) return undefined
      const parts = []
      if (quota.blockedBy !== undefined) {
        const key = blockerCopyKey(quota.blockedBy, quota.remaining <= 0)
        if (key !== undefined) parts.push(t(key))
      }
      const reset = resetLabelOf(quota.gate, t)
      if (reset !== undefined) parts.push(reset)
      return parts.length === 0 ? undefined : parts.join(' · ')
    }

    /** The sidebar summary's hint: exhaustion, plus the reset that lifts it. */
    function summaryHintOf(summary, t) {
      if (summary === undefined) return undefined
      const parts = []
      if (summary.remaining <= 0) parts.push(t('usageExhausted'))
      const reset = resetLabelOf(summary.gate, t)
      if (reset !== undefined) parts.push(reset)
      return parts.length === 0 ? undefined : parts.join(' · ')
    }

    /** One shared snapshot store: both seats read it, either can refresh it. */
    const store = (() => {
      let state = {
        status: 'idle',
        usage: undefined,
        error: undefined,
        code: undefined,
        updatedAt: undefined,
        refreshing: false,
      }
      const listeners = new Set()
      let inFlight
      let lastReadAt = 0
      const emit = () => {
        for (const listener of listeners) listener()
      }
      const set = (patch) => {
        state = Object.assign({}, state, patch)
        emit()
      }
      return {
        getSnapshot: () => state,
        subscribe(listener) {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
        async read(rpc, options) {
          const force = options !== undefined && options.force === true
          if (rpc === undefined) {
            set({ status: 'error', error: 'unavailable', code: 'unavailable', refreshing: false })
            return undefined
          }
          if (inFlight !== undefined) return inFlight
          if (!force && state.status === 'ready' && Date.now() - lastReadAt < FRESH_MS) return undefined
          set({ refreshing: true })
          inFlight = (async () => {
            try {
              const result = await rpc.call(RPC_CHANNEL, USAGE_ENDPOINT, {})
              if (result === undefined || result.ok !== true) {
                const failure = result !== undefined && result.error !== undefined ? result.error : {}
                warn(failure.code, failure.message)
                set({ status: 'error', error: failure.message, code: failure.code, refreshing: false })
                return
              }
              const decoded = decodeUsageReply(result.value)
              if (decoded === undefined) {
                warn('invalid-reply', 'the host answered with a snapshot this half cannot decode')
                set({ status: 'error', error: 'invalid usage snapshot', code: 'invalid-reply', refreshing: false })
                return
              }
              lastReadAt = Date.now()
              if (decoded.status === 'unsupported') {
                set({ status: 'unsupported', error: undefined, code: undefined, refreshing: false })
                return
              }
              set({
                status: 'ready',
                usage: decoded.usage,
                error: undefined,
                code: undefined,
                updatedAt: new Date(),
                refreshing: false,
              })
            } catch (error) {
              const message = error instanceof Error ? error.message : String(error)
              warn('transport', message)
              set({ status: 'error', error: message, code: 'transport', refreshing: false })
            } finally {
              inFlight = undefined
            }
          })()
          return inFlight
        },
      }
    })()

    /** Subscribe one component to the store. */
    function useStore() {
      return React.useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
    }

    /** Report one failure detail to the console; the UI shows localized copy. */
    function warn(code, message) {
      console.warn('[dsh-ollama-cloud]', code, message)
    }

    /** Resolve the RPC client lazily, so a late connection service is honored. */
    function rpcOf(ctx) {
      const connection = ctx.get('connection')
      return connection === undefined ? undefined : connection.rpc
    }

    /**
     * Failure copy for one store state. Copy is always the locale's; the host's
     * own message is a diagnostic and goes to the console instead of a
     * localized page.
     */
    function failureText(state, t) {
      if (state.code === 'unavailable' || state.code === 'unknown-endpoint') return t('usageNeedsRestart')
      if (state.code === 'INVALID_CREDENTIAL') return t('usageCredential')
      if (state.code === 'transport') return t('usageUnreachable')
      return t('usageFailed')
    }

    /** Copy for an empty panel: the state decides, and copy is always localized. */
    function panelEmptyText(state, t) {
      if (state.status === 'unsupported') return t('usageUnsupported')
      if (state.status === 'error') return failureText(state, t)
      return t('usageLoading')
    }

    /** One meter with its always-visible numeric label. */
    function Meter(props) {
      const quota = props.quota
      const remaining = quota.remaining
      const severity = severityOf(remaining)
      const hintId = React.useId()
      return h(
        'div',
        { className: 'dshoc-window' },
        h(
          'div',
          { className: 'dshoc-window-line' },
          h('span', { className: 'dshoc-window-label' }, props.label),
          h('span', { className: 'dshoc-window-value' }, props.valueText),
        ),
        h(
          'div',
          {
            className: 'dshoc-meter',
            role: 'img',
            'aria-label': props.label + ': ' + props.valueText,
            'aria-describedby': props.hint === undefined ? undefined : hintId,
          },
          h(
            'div',
            { className: 'dshoc-meter-track', 'data-severity': severity },
            h('div', { className: 'dshoc-meter-fill', style: { width: String(100 - remaining) + '%' } }),
          ),
        ),
        props.hint === undefined ? null : h('p', { className: 'dshoc-hint', id: hintId }, props.hint),
      )
    }

    /** The API-key field: write-only, so it starts empty and reports state beside it. */
    function KeyField(props) {
      const t = props.t
      const [value, setValue] = React.useState('')
      const [state, setState] = React.useState({ status: 'idle' })
      const configured = props.configured === true
      async function save() {
        if (value.length === 0 || state.status === 'saving') return
        const rpc = props.rpc()
        if (rpc === undefined) {
          setState({ status: 'failed', message: t('usageNeedsRestart') })
          return
        }
        setState({ status: 'saving' })
        const result = await props.saveCredential(rpc, value)
        if (result !== undefined && result.ok === true) {
          setValue('')
          setState({ status: 'saved' })
          props.onSaved()
          return
        }
        const message = result !== undefined && result.error !== undefined ? result.error.message : t('usageFailed')
        setState({ status: 'failed', message })
      }
      return h(
        'div',
        { className: 'dshoc-key' },
        h(
          'div',
          { className: 'dshoc-key-line' },
          h('span', { className: 'dshoc-window-label' }, t('usageKeyTitle')),
          h('input', {
            className: 'dshoc-key-input',
            type: 'password',
            autoComplete: 'new-password',
            'aria-label': t('usageKeyTitle'),
            placeholder: t('usageKeyPlaceholder'),
            value,
            onChange: (event) => setValue(event.target.value),
          }),
          h(
            'button',
            {
              type: 'button',
              className: 'dshoc-button',
              disabled: value.length === 0 || state.status === 'saving',
              onClick: save,
            },
            state.status === 'saving' ? t('usageKeySaving') : t('usageKeySave'),
          ),
        ),
        h(
          'span',
          { className: 'dshoc-key-state' },
          state.status === 'failed'
            ? t('usageKeyFailed', { message: state.message })
            : configured ? t('usageKeyConfigured') : t('usageKeyMissing'),
        ),
      )
    }

    /** The Models-page card. */
    function UsageCard(props) {
      const t = props.t
      const state = useStore()
      const [credential, setCredential] = React.useState(undefined)
      React.useEffect(() => {
        const rpc = rpcOf(props.ctx)
        if (rpc === undefined) return undefined
        let cancelled = false
        rpc.call(RPC_CHANNEL, CREDENTIAL_STATUS_ENDPOINT, {}).then(
          (result) => {
            if (!cancelled && result !== undefined && result.ok === true) setCredential(result.value)
          },
          () => {},
        )
        return () => {
          cancelled = true
        }
      }, [props.ctx])
      React.useEffect(() => {
        void store.read(rpcOf(props.ctx))
      }, [props.ctx])

      const windows = state.usage === undefined ? [] : state.usage.windows
      const body = []
      if (state.status === 'idle' || (state.status === 'ready' && windows.length === 0)) {
        body.push(h('div', { className: 'dshoc-windows', key: 'skeleton' }, h('div', { className: 'dshoc-skeleton' })))
      } else if (state.status === 'unsupported') {
        // Retained numbers stay, and the state is still stated: a snapshot the
        // endpoint no longer reports must not pass for a current one.
        body.push(h('p', { className: 'dshoc-hint', key: 'unsupported' }, t('usageUnsupported')))
      } else if (state.status === 'error' && windows.length === 0) {
        body.push(
          h('p', { className: 'dshoc-error', key: 'error', title: diagnosticOf(state) }, failureText(state, t)),
        )
      }
      if (windows.length > 0) {
        body.push(
          h(
            'div',
            { className: 'dshoc-windows', key: 'windows' },
            windows.map((window) => {
              const quota = windowQuota(windows, window.id)
              if (quota === undefined) return null
              return h(Meter, {
                key: window.id,
                quota,
                label: t(windowCopyKey(window.id)),
                valueText: t('usageRemaining', { percent: String(quota.remaining) }),
                hint: windowHintOf(windows, window.id, t),
              })
            }),
          ),
        )
      }
      const configured = credential !== undefined
        ? credential.configured === true
        : props.keyConfigured === true

      return h(
        'section',
        { className: 'dshoc-root', 'aria-label': t('usageTitle') },
        h(
          'div',
          { className: 'dshoc-head' },
          h('h3', { className: 'dshoc-title' }, t('usageTitle')),
          h(
            'button',
            {
              type: 'button',
              className: 'dshoc-button',
              disabled: state.refreshing === true,
              onClick: () => void store.read(rpcOf(props.ctx), { force: true }),
            },
            state.refreshing === true ? t('usageRefreshing') : t('usageRefresh'),
          ),
        ),
        body,
        h(KeyField, {
          t,
          configured,
          rpc: () => rpcOf(props.ctx),
          saveCredential: (rpc, value) => rpc.call(RPC_CHANNEL, CREDENTIAL_SET_ENDPOINT, { value }),
          onSaved: () => setCredential({ configured: true, writable: true }),
        }),
        state.updatedAt === undefined
          ? null
          : h(
              'span',
              { className: 'dshoc-foot' },
              t('usageUpdatedAt', { time: formatClock(state.updatedAt.toISOString()) ?? '' }),
            ),
      )
    }

    /**
     * The sidebar quota row: one line of text over a remaining-quota progress
     * bar, expanding into the per-window detail. The bar fills with what is
     * *left*, so a shrinking bar and the severity hue agree with the "remaining"
     * label; the collapsed rail keeps the bar alone.
     */
    function SidebarQuota(props) {
      const t = props.t
      const state = useStore()
      const [open, setOpen] = React.useState(false)
      React.useEffect(() => {
        const rpc = rpcOf(props.ctx)
        void store.read(rpc)
        // Re-created whenever the status changes, so a failed row polls on the
        // short cadence and a recovered one goes back to the regular interval.
        const timer = setInterval(
          () => void store.read(rpc, { force: true }),
          pollIntervalFor(store.getSnapshot()),
        )
        return () => clearInterval(timer)
      }, [props.ctx, state.status])

      const windows = state.usage === undefined ? [] : state.usage.windows
      // An endpoint that reports no allowance — and has never reported one —
      // has nothing to meter: the row would read "Quota unavailable" on every
      // poll while offering no control, and the Models card already says why.
      // A row that lost the surface *after* a good read keeps its numbers, so
      // this hides the dead row, not a stale one (issue #1).
      if (state.status === 'unsupported' && windows.length === 0) return null
      const summary = quotaSummary(windows)
      const remaining = summary === undefined ? undefined : summary.remaining
      const severity = remaining === undefined ? 'none' : severityOf(remaining)
      const valueText = remaining === undefined
        ? t('usageSidebarUnavailable')
        : t('usageRemaining', { percent: String(remaining) })
      const label = t('usageSidebarLabel')
      const accessible = label + ': ' + valueText
      const hint = summaryHintOf(summary, t)
      const accessibleWithHint = hint === undefined ? accessible : accessible + ' · ' + hint
      // `wide` is false in the 56px rail, where the text would not fit.
      const rail = props.wide === false

      const bar = h(
        'span',
        {
          className: rail ? 'dshoc-bar dshoc-rail-bar' : 'dshoc-bar',
          role: 'img',
          'aria-label': accessible,
          'data-severity': severity,
          'data-loading': remaining === undefined ? 'true' : undefined,
        },
        h('span', { className: 'dshoc-bar-fill', style: { width: String(remaining ?? 0) + '%' } }),
      )

      if (rail) {
        return h(
          'div',
          { className: 'dshoc-rail' },
          h(
            'button',
            {
              type: 'button',
              className: 'dshoc-rail-button',
              'aria-expanded': open,
              'aria-label': accessibleWithHint,
              title: accessibleWithHint,
              onClick: () => setOpen(!open),
            },
            bar,
            h('span', { className: 'dshoc-rail-value' }, remaining === undefined ? '—' : String(remaining) + '%'),
          ),
          open ? h(SidebarQuotaPanel, { t, state, windows, ctx: props.ctx }) : null,
        )
      }

      return h(
        'div',
        { className: 'dshoc-sidebar' },
        h(
          'button',
          {
            type: 'button',
            className: 'dshoc-sidebar-button',
            'aria-expanded': open,
            title: t('usageSidebarHint'),
            onClick: () => setOpen(!open),
          },
          h(
            'span',
            { className: 'dshoc-sidebar-head' },
            h('span', { className: 'dshoc-sidebar-label' }, label),
            h('span', { className: 'dshoc-sidebar-value' }, valueText),
          ),
          bar,
          hint === undefined ? null : h('span', { className: 'dshoc-sidebar-hint-line' }, hint),
        ),
        open ? h(SidebarQuotaPanel, { t, state, windows, ctx: props.ctx }) : null,
      )
    }

    /** The expanded half of the sidebar row: every window plus a refresh control. */
    function SidebarQuotaPanel(props) {
      const { t, state, windows, ctx } = props
      return h(
        'div',
        { className: 'dshoc-sidebar-panel' },
        h(
          'div',
          { className: 'dshoc-head' },
          h('span', { className: 'dshoc-window-label' }, t('usageTitle')),
          h(
            'button',
            {
              type: 'button',
              className: 'dshoc-button',
              disabled: state.refreshing === true,
              onClick: () => void store.read(rpcOf(ctx), { force: true }),
            },
            state.refreshing === true ? t('usageRefreshing') : t('usageRefresh'),
          ),
        ),
        windows.length > 0
          ? windows.map((window) => {
              const quota = windowQuota(windows, window.id)
              if (quota === undefined) return null
              return h(Meter, {
                key: window.id,
                quota,
                label: t(windowCopyKey(window.id)),
                valueText: t('usageRemaining', { percent: String(quota.remaining) }),
                hint: windowHintOf(windows, window.id, t),
              })
            })
          : h('p', { className: 'dshoc-hint', title: diagnosticOf(state) }, panelEmptyText(state, t)),
        state.status === 'unsupported' && windows.length > 0
          ? h('p', { className: 'dshoc-hint' }, t('usageUnsupported'))
          : null,
      )
    }

    /**
     * Install this half's one stylesheet.
     *
     * The element is tagged with {@link STYLE_OWNER} so the module system's
     * document-wide claim sweep leaves it alone, and a head observer re-asserts
     * it if anything removes it anyway — the failure is silent (markup without
     * styling) and costs a page reload to notice, so it is worth the five lines.
     * @returns the effect disposer.
     */
    function installStyles() {
      const style = document.createElement('style')
      style.id = STYLE_ELEMENT_ID
      style.setAttribute('data-plugin', STYLE_OWNER)
      style.textContent = CSS
      document.head.appendChild(style)
      if (typeof MutationObserver !== 'function') return () => style.remove()
      const observer = new MutationObserver(() => {
        if (style.isConnected === true) return
        document.head.appendChild(style)
      })
      observer.observe(document.head, { childList: true })
      return () => {
        observer.disconnect()
        style.remove()
      }
    }

    const name = 'dsh-ollama-cloud-client'
    // `connection` is declared rather than merely looked up: the card's reads
    // must run against a mounted channel, and the slot owner re-renders when
    // the service finally arrives.
    const inject = ['slots', 'locale', 'connection']

    /**
     * Register both seats and this half's one stylesheet.
     * @param ctx - the client context.
     */
    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(LOCALE_NAMESPACE, COPY), 'dsh-ollama-cloud: locale')
      ctx.effect(installStyles, 'dsh-ollama-cloud: styles')
      const t = ctx.locale.bind(LOCALE_NAMESPACE)

      ctx.slots.inject(CARD_SLOT, () =>
        ctx.slots.register({ name: CARD_SLOT, key: SETTINGS_NAMESPACE }, (props) =>
          h(UsageCard, Object.assign({}, props, { t, ctx })),
        ),
      )
      ctx.slots.inject(SIDEBAR_SLOT, () =>
        ctx.slots.register({ name: SIDEBAR_SLOT, id: SETTINGS_NAMESPACE, order: 0 }, (props) =>
          h(SidebarQuota, Object.assign({}, props, { t, ctx })),
        ),
      )
    }

    return {
      name,
      inject,
      apply,
      internals: {
        COPY,
        CSS,
        SETTINGS_NAMESPACE,
        // Exposed for the tests that pin the store's state machine.
        store,
        STYLE_ELEMENT_ID,
        STYLE_OWNER,
        WINDOW_ORDER,
        decodeUsageReply,
        diagnosticOf,
        failureText,
        formatClock,
        POLL_MS,
        pollIntervalFor,
        quotaSummary,
        SidebarQuotaPanel,
        remainingPercent,
        resetLabelOf,
        RETRY_MS,
        severityOf,
        summaryHintOf,
        windowCopyKey,
        windowHintOf,
        windowQuota,
      },
    }
  },
})
