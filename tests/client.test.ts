import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { decodeBalanceResponse } from '../src/usage.js'
import { toWireUsage } from '../src/rpc.js'
import type { Translate } from './helpers.js'
import { cardSeat, loadBundle, mountClient, sidebarSeat, translatorFor } from './helpers.js'

const { id: registrationId, module: bundle } = loadBundle()
const { internals } = bundle
const t: Translate = translatorFor(bundle)
const tZh: Translate = (key, params) => {
  const template = internals.COPY.zh[key] ?? key
  return params === undefined
    ? template
    : template.replace(/\{(\w+)\}/gu, (_match, name: string) => params[name] ?? '')
}

/** One reply the RPC stub answers with. */
function rpcStub(reply: unknown) {
  return { call: async () => reply }
}

describe('bundle contract', () => {
  it('registers under the package name and exports the loader shape', () => {
    expect(registrationId).toBe('dsh-ollama-cloud')
    expect(bundle.name).toBe('dsh-ollama-cloud-client')
    // `connection` is declared, not merely looked up: reads must run against a
    // mounted channel, and the seats re-render when the service arrives.
    expect(bundle.inject).toEqual(['slots', 'locale', 'connection'])
    expect(typeof bundle.apply).toBe('function')
  })

  it('occupies both seats, the locale copy, and one stylesheet', () => {
    const mount = mountClient(bundle, rpcStub({ ok: true, value: { status: 'unsupported' } }), t)
    expect(mount.registered).toEqual(['settings.models.provider-card', 'sidebar.footer.action'])
    expect(mount.seats[0]?.options).toMatchObject({ key: 'llm-ollama-cloud' })
    expect(mount.seats[1]?.options).toMatchObject({ id: 'llm-ollama-cloud' })
    expect(mount.styles).toEqual(['dsh-ollama-cloud-styles'])
  })

  it('tags its stylesheet with its own module id so a neighbour cannot claim it', () => {
    // The module system's claim sweep takes *every* untagged <style> for the
    // plugin materializing next, and deletes a plugin's claimed tags when that
    // plugin is hot-replaced — so an untagged sheet here dies with a neighbour's
    // reload, which reads as "new markup, no styling at all".
    const mount = mountClient(bundle, rpcStub({ ok: true, value: { status: 'unsupported' } }), t)
    expect(mount.styleElements[0]?.attributes['data-plugin']).toBe(internals.STYLE_OWNER)
    expect(internals.STYLE_OWNER).toBe(registrationId)
    expect(mount.styleElements[0]?.textContent).toBe(internals.CSS)
  })

  it('re-appends its stylesheet when something removes it', () => {
    let notify: (() => void) | undefined
    class FakeObserver {
      constructor(callback: () => void) {
        notify = callback
      }
      observe() {}
      disconnect() {
        notify = undefined
      }
    }
    const mount = mountClient(bundle, rpcStub({ ok: true, value: { status: 'unsupported' } }), t, {
      globals: { MutationObserver: FakeObserver },
    })
    const element = mount.styleElements[0]
    expect(element?.isConnected).toBe(true)
    element?.remove()
    expect(element?.isConnected).toBe(false)
    // The observer fires long after the mount, so it needs a head to re-append into.
    vi.stubGlobal('document', {
      head: { appendChild: (target: { isConnected: boolean }) => { target.isConnected = true } },
    })
    notify?.()
    vi.unstubAllGlobals()
    expect(element?.isConnected).toBe(true)
  })
})

describe('usage decoding', () => {
  it('accepts the host wire shape and keeps window order', () => {
    expect(internals.decodeUsageReply({
      status: 'ok',
      usage: {
        fetchedAt: '2026-09-29T15:00:00.000Z',
        weekly: { usage: 0.4 },
        monthly: { usage: 0.891, resetsAt: '2026-10-01T00:00:00.000Z' },
      },
    })).toEqual({
      status: 'ok',
      usage: {
        fetchedAt: '2026-09-29T15:00:00.000Z',
        windows: [
          { id: 'monthly', usedFraction: 0.891, resetsAt: '2026-10-01T00:00:00.000Z' },
          { id: 'weekly', usedFraction: 0.4 },
        ],
      },
    })
  })

  it('turns the real /balance body into an exhausted effective snapshot', () => {
    const snapshot = decodeBalanceResponse({
      included: {
        session: { remaining_percent: 100, resets_at: '2026-12-20T17:00:00Z' },
        weekly: { remaining_percent: 0, resets_at: '2026-12-21T00:00:00Z' },
      },
      purchased: { balance_usd: 0 },
    }, 'https://ollama.com/api/balance', Date.parse('2026-12-20T15:26:32Z'))
    const decoded = internals.decodeUsageReply({
      status: 'ok',
      usage: toWireUsage(snapshot),
    }) as { usage: { windows: Array<Record<string, unknown>> } }
    expect(decoded).toMatchObject({
      usage: {
        windows: [
          { id: 'session', usedFraction: 0, resetsAt: '2026-12-20T17:00:00.000Z' },
          { id: 'weekly', usedFraction: 1, resetsAt: '2026-12-21T00:00:00.000Z' },
        ],
      },
    })
    expect(internals.quotaSummary(decoded.usage.windows)).toMatchObject({ usedFraction: 1, remaining: 0 })
  })

  it('passes the unsupported marker through and refuses malformed values', () => {
    expect(internals.decodeUsageReply({ status: 'unsupported' })).toEqual({ status: 'unsupported' })
    expect(internals.decodeUsageReply({ status: 'ok', usage: {} })).toBeUndefined()
    expect(internals.decodeUsageReply({ status: 'ok', usage: { fetchedAt: 1 } })).toBeUndefined()
    expect(internals.decodeUsageReply({ status: 'ok', usage: { fetchedAt: 'x', monthly: { usage: -1 } } }))
      .toBeUndefined()
    // A reset instant that is not a string is no instant: the window keeps its
    // number and the panel falls back to the cadence it documents.
    expect(internals.decodeUsageReply({
      status: 'ok',
      usage: { fetchedAt: 'x', monthly: { usage: 0.1, resetsAt: 7 } },
    })).toEqual({ status: 'ok', usage: { fetchedAt: 'x', windows: [{ id: 'monthly', usedFraction: 0.1 }] } })
    expect(internals.decodeUsageReply(undefined)).toBeUndefined()
  })
})

describe('pure helpers', () => {
  it('turns a consumed fraction into a remaining percentage', () => {
    expect(internals.remainingPercent(0.891)).toBe(10.9)
    expect(internals.remainingPercent(0)).toBe(100)
    expect(internals.remainingPercent(1.2)).toBe(0)
  })

  it('grades severity from the remaining share', () => {
    expect(internals.severityOf(10.9)).toBe('warn')
    expect(internals.severityOf(20)).toBe('warn')
    expect(internals.severityOf(20.1)).toBe('ok')
    expect(internals.severityOf(0)).toBe('critical')
  })

  it('labels resets from the disclosed instant or the documented cadence', () => {
    expect(internals.resetLabelOf({ id: 'session', resetsAt: '2026-09-29T15:00:00.000Z' }, t))
      .toMatch(/^Resets at \d\d:\d\d$/u)
    expect(internals.resetLabelOf({ id: 'session' }, t)).toBe('Resets every 5 hours')
    expect(internals.resetLabelOf({ id: 'weekly' }, t)).toBe('Resets every 7 days')
    expect(internals.resetLabelOf({ id: 'monthly' }, t)).toBe('Resets every 30 days')
    expect(internals.resetLabelOf({ id: 'other' }, t)).toBeUndefined()
  })

  it('formats a clock time and refuses garbage', () => {
    expect(internals.formatClock('2026-09-29T15:04:05.000Z')).toMatch(/^\d\d:\d\d$/u)
    expect(internals.formatClock('nope')).toBeUndefined()
  })

  it('reports the effective allowance from the tightest window, not the first', () => {
    const session = { id: 'session', usedFraction: 0, resetsAt: '2026-12-20T17:00:00.000Z' }
    const weekly = { id: 'weekly', usedFraction: 1, resetsAt: '2026-12-21T00:00:00.000Z' }
    const summary = internals.quotaSummary([session, weekly])
    expect(summary).toMatchObject({ usedFraction: 1, remaining: 0 })
    expect(summary.gate).toBe(weekly)
    expect(internals.quotaSummary([])).toBeUndefined()

    // Ties wait for the later reset: access cannot resume until every binding
    // window has rolled over.
    const exhausted = { ...session, usedFraction: 1, resetsAt: '2026-12-25T00:00:00.000Z' }
    expect(internals.quotaSummary([exhausted, weekly]).gate).toBe(exhausted)

    // A less-used window never hides a tighter one.
    const monthly = { id: 'monthly', usedFraction: 0.6, resetsAt: '2026-12-31T00:00:00.000Z' }
    expect(internals.quotaSummary([session, monthly])).toMatchObject({ usedFraction: 0.6, remaining: 40 })

    // A missing or invalid reset on a binding broader window uses that
    // window's documented cadence, never a narrower window's known clock.
    const noResetWeekly = { id: 'weekly', usedFraction: 1 }
    const unknownSummary = internals.quotaSummary([{ ...session, usedFraction: 1 }, noResetWeekly])
    expect(unknownSummary?.gate).toBe(noResetWeekly)
    expect(internals.summaryHintOf(unknownSummary, t)).toBe('Quota exhausted · Resets every 7 days')
    const badMonthly = { id: 'monthly', usedFraction: 1, resetsAt: 'whenever' }
    const badSummary = internals.quotaSummary([
      { ...session, usedFraction: 1 }, weekly, badMonthly,
    ])
    expect(badSummary?.gate).toBe(badMonthly)
    expect(internals.summaryHintOf(badSummary, t)).toBe('Quota exhausted · Resets every 30 days')

    // Over-range wire readings clamp to zero remaining in the effective layer.
    expect(internals.quotaSummary([{ id: 'weekly', usedFraction: 1.2 }]))
      .toMatchObject({ usedFraction: 1.2, remaining: 0 })
  })

  it('lets larger windows gate smaller ones without rewriting the larger number', () => {
    const session = { id: 'session', usedFraction: 0, resetsAt: '2026-12-20T17:00:00.000Z' }
    const weekly = { id: 'weekly', usedFraction: 1, resetsAt: '2026-12-21T00:00:00.000Z' }
    const sessionQuota = internals.windowQuota([session, weekly], 'session')
    expect(sessionQuota).toMatchObject({ usedFraction: 1, remaining: 0, blockedBy: 'weekly' })
    expect(sessionQuota.gate).toBe(weekly)
    expect(internals.windowQuota([session, weekly], 'weekly'))
      .toMatchObject({ usedFraction: 1, remaining: 0 })

    // An exhausted session does not make the weekly window unusable: its own
    // remaining share stays what /balance reported.
    const rawWeekly = { id: 'weekly', usedFraction: 0.3 }
    const weeklyQuota = internals.windowQuota(
      [{ id: 'session', usedFraction: 1 }, rawWeekly],
      'weekly',
    )
    expect(weeklyQuota).toMatchObject({ usedFraction: 0.3, remaining: 70 })
    expect(weeklyQuota.blockedBy).toBeUndefined()

    // A monthly cap binds the weekly and session rows beneath it.
    const monthly = { id: 'monthly', usedFraction: 0.9 }
    expect(internals.windowQuota([monthly, rawWeekly], 'weekly'))
      .toMatchObject({ remaining: 10, blockedBy: 'monthly' })
    expect(internals.windowQuota([weekly], 'session')).toBeUndefined()
  })

  it('distinguishes a partial broader constraint from an exhausted limit', () => {
    const session = { id: 'session', usedFraction: 0.2, resetsAt: '2026-12-20T17:00:00.000Z' }
    const weekly = { id: 'weekly', usedFraction: 0.4, resetsAt: '2026-12-21T00:00:00.000Z' }
    expect(internals.windowQuota([session, weekly], 'session'))
      .toMatchObject({ remaining: 60, blockedBy: 'weekly' })
    expect(internals.windowHintOf([session, weekly], 'session', t))
      .toBe('Limited by weekly usage · Resets at ' + internals.formatClock(weekly.resetsAt))
    expect(internals.windowHintOf([session, weekly], 'session', tZh))
      .toBe('受周用量约束 · ' + internals.formatClock(weekly.resetsAt) + ' 重置')
    expect(internals.windowHintOf([session, weekly], 'weekly', t))
      .toBe('Resets at ' + internals.formatClock(weekly.resetsAt))

    const exhausted = { id: 'weekly', usedFraction: 1, resetsAt: weekly.resetsAt }
    expect(internals.windowHintOf([session, exhausted], 'session', t))
      .toBe('Weekly limit reached · Resets at ' + internals.formatClock(weekly.resetsAt))
    expect(internals.windowHintOf([session, exhausted], 'session', tZh))
      .toBe('周用量已用尽 · ' + internals.formatClock(weekly.resetsAt) + ' 重置')

    // Equal readings still attribute the row to the broader window when it
    // decided the reset that lifts the cap.
    const tiedWeek = { id: 'weekly', usedFraction: 0.3, resetsAt: '2026-12-21T00:00:00.000Z' }
    const tiedSession = { id: 'session', usedFraction: 0.3, resetsAt: '2026-12-20T17:00:00.000Z' }
    const tied = internals.windowQuota([tiedSession, tiedWeek], 'session')
    expect(tied).toMatchObject({ remaining: 70, blockedBy: 'weekly' })
    expect(tied?.gate).toBe(tiedWeek)
  })

  it('maps every failure onto localized copy, never the host message', () => {
    const en = internals.COPY.en
    expect(internals.failureText({ code: 'unavailable' }, t)).toBe(en.usageNeedsRestart)
    expect(internals.failureText({ code: 'unknown-endpoint', message: 'unknown Ollama Cloud endpoint: x' }, t))
      .toBe(en.usageNeedsRestart)
    expect(internals.failureText({ code: 'INVALID_CREDENTIAL' }, t)).toBe(en.usageCredential)
    expect(internals.failureText({ code: 'transport', error: 'could not reach https://x' }, t)).toBe(en.usageUnreachable)
    expect(internals.failureText({ code: 'invalid-reply' }, t)).toBe(en.usageFailed)
    expect(internals.failureText({}, t)).toBe(en.usageFailed)
  })

  it('maps window ids onto copy keys', () => {
    expect(internals.windowCopyKey('monthly')).toBe('usageMonthly')
    expect(internals.windowCopyKey('session')).toBe('usageSession')
    expect(internals.windowCopyKey('weekly')).toBe('usageWeekly')
  })

  it('asks for a sooner poll while the last read failed', () => {
    // A failed read must not leave the row reading "unavailable" for a whole
    // cadence: the row that failed retries on the short interval, and goes back
    // to the long one as soon as a read lands.
    expect(internals.pollIntervalFor({ status: 'error' })).toBe(internals.RETRY_MS)
    expect(internals.pollIntervalFor({ status: 'ready' })).toBe(internals.POLL_MS)
    expect(internals.pollIntervalFor({ status: 'idle' })).toBe(internals.POLL_MS)
    expect(internals.pollIntervalFor({ status: 'unsupported' })).toBe(internals.POLL_MS)
    expect(internals.RETRY_MS).toBeLessThan(internals.POLL_MS)
  })
})

describe('the refreshing state', () => {
  it('reports refreshing while a read is in flight, and says so on the control', () => {
    // The panel's third state in the original report was this one: a read that
    // never came back. It is a state, not a hang — the control is disabled and
    // the label changes — so it is pinned here rather than left to inspection.
    const { module: instance } = loadBundle()
    const mount = mountClient(instance, rpcStub({ ok: true, value: { status: 'unsupported' } }), translatorFor(instance))
    void instance.internals.store.read({ call: () => new Promise(() => {}) }, { force: true })

    expect(instance.internals.store.getSnapshot()).toMatchObject({ refreshing: true })
    const markup = renderToStaticMarkup(cardSeat(mount)({ provider: {}, keyConfigured: true }))
    expect(markup).toContain('Refreshing…')
    expect(markup).toContain('disabled=""')
  })

  it('clears refreshing on every settled outcome', async () => {
    const replies = [
      { ok: true, value: { status: 'unsupported' } },
      { ok: true, value: { status: 'ok', usage: { fetchedAt: 'x', session: { usage: 0.1 } } } },
      { ok: false, error: { code: 'OLLAMA_USAGE_FAILED', message: 'malformed', details: {} } },
      undefined,
    ]
    for (const reply of replies) {
      const { module: instance } = loadBundle()
      await instance.internals.store.read({ call: async () => reply }, { force: true })
      expect(instance.internals.store.getSnapshot()).toMatchObject({ refreshing: false })
    }
  })
})

describe('rendered seats', () => {
  const READY = {
    status: 'ok',
    usage: {
      fetchedAt: '2026-09-29T15:00:00.000Z',
      monthly: { usage: 0.891, resetsAt: '2026-10-01T00:00:00.000Z' },
      session: { usage: 0.25 },
    },
  }

  /** One isolated bundle instance seeded with one full RPC reply, rendered as the card. */
  async function cardMarkupAfter(reply: unknown): Promise<string> {
    const { module: instance } = loadBundle()
    const rpc = rpcStub(reply)
    await instance.internals.store.read(rpc, { force: true })
    const mount = mountClient(instance, rpc, translatorFor(instance))
    return renderToStaticMarkup(cardSeat(mount)({ provider: {}, keyConfigured: true }))
  }

  it('renders meters and the key field once the snapshot is ready', async () => {
    const markup = await cardMarkupAfter({ ok: true, value: READY })
    expect(markup).toContain('Cloud usage')
    expect(markup).toContain('Monthly usage')
    expect(markup).toContain('10.9% left')
    expect(markup).toContain('data-severity="warn"')
    expect(markup).toContain('type="password"')
    expect(markup).toContain('Configured')
    expect(markup).toContain('aria-label="Monthly usage: 10.9% left"')
  })

  it('renders the unsupported, restart, credential, and transport states when there is nothing to show', async () => {
    expect(await cardMarkupAfter({ ok: true, value: { status: 'unsupported' } }))
      .toContain('This endpoint does not report cloud usage.')
    expect(await cardMarkupAfter({
      ok: false,
      error: { code: 'unknown-endpoint', message: 'unknown Ollama Cloud endpoint: usage/read', details: {} },
    })).toContain('Usage appears after the running host reloads this plugin')
    expect(await cardMarkupAfter({ ok: false, error: { code: 'INVALID_CREDENTIAL', message: 'refused', details: {} } }))
      .toContain('Ollama Cloud refused the current API key')
    expect(await cardMarkupAfter({
      ok: false,
      error: { code: 'transport', message: 'could not reach https://x', details: {} },
    })).toContain('Could not reach Ollama Cloud usage')
  })

  it('carries the machine diagnostic on a failure, so a screenshot is diagnosable', async () => {
    const markup = await cardMarkupAfter({
      ok: false,
      error: { code: 'OLLAMA_USAGE_FAILED', message: 'https://ollama.com/api/balance answered 502', details: {} },
    })
    expect(markup).toContain('Reading usage failed.')
    expect(markup).toContain('title="OLLAMA_USAGE_FAILED: https://ollama.com/api/balance answered 502"')
  })

  it('keeps the last snapshot while stating that it is no longer supported', async () => {    const { module: instance } = loadBundle()
    const mount = mountClient(instance, rpcStub(READY), translatorFor(instance))
    await instance.internals.store.read(rpcStub({ ok: true, value: READY }), { force: true })
    await instance.internals.store.read(rpcStub({ ok: true, value: { status: 'unsupported' } }), { force: true })

    const markup = renderToStaticMarkup(cardSeat(mount)({ provider: {}, keyConfigured: true }))
    // Both facts, at once: the numbers are the last good read, and the state
    // says the endpoint no longer reports them.
    expect(markup).toContain('10.9% left')
    expect(markup).toContain('This endpoint does not report cloud usage.')
  })

  it('hides the row when the endpoint reports no cloud usage and never did', async () => {
    // Issue #1: a local (or otherwise allowance-less) endpoint left the row
    // reading "Quota unavailable" on every poll with no control under it.
    // Nothing to meter is not a failure, and the Models card states the reason.
    const { module: instance } = loadBundle()
    const rpc = rpcStub({ ok: true, value: { status: 'unsupported' } })
    await instance.internals.store.read(rpc, { force: true })
    const mount = mountClient(instance, rpc, translatorFor(instance))
    expect(renderToStaticMarkup(sidebarSeat(mount)({ wide: true }))).toBe('')
    expect(renderToStaticMarkup(sidebarSeat(mount)({ wide: false }))).toBe('')
  })

  it('keeps the row on a last-good snapshot after the endpoint stops reporting', async () => {
    // The rule above is about an endpoint with nothing to show — not about
    // deleting numbers the account already received.
    const { module: instance } = loadBundle()
    const rpc = rpcStub({ ok: true, value: READY })
    await instance.internals.store.read(rpc, { force: true })
    const mount = mountClient(instance, rpc, translatorFor(instance))
    await instance.internals.store.read(rpcStub({ ok: true, value: { status: 'unsupported' } }), { force: true })
    const markup = renderToStaticMarkup(sidebarSeat(mount)({ wide: true }))
    expect(markup).toContain('Ollama Cloud quota')
    expect(markup).toContain('10.9% left')
  })

  it('renders the sidebar row with the remaining share and no panel until opened', async () => {
    const { module: instance } = loadBundle()
    const rpc = rpcStub({ ok: true, value: READY })
    await instance.internals.store.read(rpc, { force: true })
    const mount = mountClient(instance, rpc, translatorFor(instance))
    const markup = renderToStaticMarkup(sidebarSeat(mount)({ wide: true }))
    expect(markup).toContain('Ollama Cloud quota')
    expect(markup).toContain('10.9% left')
    expect(markup).toContain('aria-expanded="false"')
    expect(markup).not.toContain('dshoc-sidebar-panel')
  })

  it('draws the remaining share as a progress bar sized and graded by the primary window', async () => {
    const { module: instance } = loadBundle()
    const rpc = rpcStub({ ok: true, value: READY })
    await instance.internals.store.read(rpc, { force: true })
    const mount = mountClient(instance, rpc, translatorFor(instance))
    const markup = renderToStaticMarkup(sidebarSeat(mount)({ wide: true }))
    // The monthly window is primary at 89.1% consumed: 10.9% left fills the bar
    // and grades it `warn`, and the label states the same number.
    expect(markup).toContain('class="dshoc-bar"')
    expect(markup).toContain('style="width:10.9%"')
    expect(markup).toContain('data-severity="warn"')
    expect(markup).toContain('role="img"')
    expect(markup).toContain('aria-label="Ollama Cloud quota: 10.9% left"')
    expect(markup).toContain('Resets at')
    expect(markup).not.toContain('dshoc-rail-bar')
  })

  it('shows the effective quota, not a 100% session under an exhausted week', async () => {
    // Captured from GET https://ollama.com/api/balance on 2026-12-20: the
    // session window reports 100% left while the weekly window reports 0%.
    const blocked = {
      status: 'ok',
      usage: {
        fetchedAt: '2026-12-20T15:26:32.000Z',
        session: { usage: 0, resetsAt: '2026-12-20T17:00:00.000Z' },
        weekly: { usage: 1, resetsAt: '2026-12-21T00:00:00.000Z' },
      },
    }
    const { module: instance } = loadBundle()
    const rpc = rpcStub({ ok: true, value: blocked })
    await instance.internals.store.read(rpc, { force: true })
    const mount = mountClient(instance, rpc, translatorFor(instance))
    const markup = renderToStaticMarkup(sidebarSeat(mount)({ wide: true }))
    const clock = instance.internals.formatClock('2026-12-21T00:00:00.000Z')
    expect(markup).toContain('0% left')
    expect(markup).not.toContain('100% left')
    expect(markup).toContain('style="width:0%"')
    expect(markup).toContain('data-severity="critical"')
    expect(markup).toContain('aria-label="Ollama Cloud quota: 0% left"')
    expect(markup).toContain('Quota exhausted')
    expect(markup).toContain('Resets at ' + clock)
  })

  it('marks the session meter as blocked by the weekly limit instead of 100% left', async () => {
    const blocked = {
      status: 'ok',
      usage: {
        fetchedAt: '2026-12-20T15:26:32.000Z',
        session: { usage: 0, resetsAt: '2026-12-20T17:00:00.000Z' },
        weekly: { usage: 1, resetsAt: '2026-12-21T00:00:00.000Z' },
      },
    }
    const { module: instance } = loadBundle()
    const rpc = rpcStub({ ok: true, value: blocked })
    await instance.internals.store.read(rpc, { force: true })
    const mount = mountClient(instance, rpc, translatorFor(instance))
    const markup = renderToStaticMarkup(cardSeat(mount)({ provider: {}, keyConfigured: true }))
    const clock = instance.internals.formatClock('2026-12-21T00:00:00.000Z')
    expect(markup).toContain('aria-label="Session usage: 0% left"')
    expect(markup).toContain('aria-label="Weekly usage: 0% left"')
    expect(markup).toContain('Weekly limit reached')
    expect(markup).toContain('aria-describedby=')
    expect(markup).toContain('Resets at ' + clock)
    expect(markup).not.toContain('100% left')
    expect(markup).not.toContain('Limited by weekly usage')
  })

  it('says limited by, not limit reached, while the weekly window still has allowance', async () => {
    const partial = {
      status: 'ok',
      usage: {
        fetchedAt: '2026-12-20T15:26:32.000Z',
        session: { usage: 0.2, resetsAt: '2026-12-20T17:00:00.000Z' },
        weekly: { usage: 0.4, resetsAt: '2026-12-21T00:00:00.000Z' },
      },
    }
    const { module: instance } = loadBundle()
    const rpc = rpcStub({ ok: true, value: partial })
    await instance.internals.store.read(rpc, { force: true })
    const mount = mountClient(instance, rpc, translatorFor(instance))
    const markup = renderToStaticMarkup(cardSeat(mount)({ provider: {}, keyConfigured: true }))
    expect(markup).toContain('aria-label="Session usage: 60% left"')
    expect(markup).toContain('Limited by weekly usage')
    expect(markup).not.toContain('Weekly limit reached')
  })

  it('renders the opened sidebar panel from the same effective numbers', async () => {
    const blocked = {
      status: 'ok',
      usage: {
        fetchedAt: '2026-12-20T15:26:32.000Z',
        session: { usage: 0, resetsAt: '2026-12-20T17:00:00.000Z' },
        weekly: { usage: 1, resetsAt: '2026-12-21T00:00:00.000Z' },
      },
    }
    const { module: instance } = loadBundle()
    await instance.internals.store.read(rpcStub({ ok: true, value: blocked }), { force: true })
    const snapshot = instance.internals.store.getSnapshot()
    const windows = (snapshot.usage as { windows: Array<Record<string, unknown>> }).windows
    const markup = renderToStaticMarkup(React.createElement(instance.internals.SidebarQuotaPanel, {
      t: translatorFor(instance),
      state: snapshot,
      windows,
      ctx: {},
    }))
    expect(markup).toContain('Cloud usage')
    expect(markup).toContain('aria-label="Session usage: 0% left"')
    expect(markup).toContain('Weekly limit reached')
    expect(markup).not.toContain('100% left')
  })

  it('shows an exhausted rail with the exhaustion and reset in its accessible name', async () => {
    const blocked = {
      status: 'ok',
      usage: {
        fetchedAt: '2026-12-20T15:26:32.000Z',
        session: { usage: 0, resetsAt: '2026-12-20T17:00:00.000Z' },
        weekly: { usage: 1, resetsAt: '2026-12-21T00:00:00.000Z' },
      },
    }
    const { module: instance } = loadBundle()
    const rpc = rpcStub({ ok: true, value: blocked })
    await instance.internals.store.read(rpc, { force: true })
    const mount = mountClient(instance, rpc, translatorFor(instance))
    const markup = renderToStaticMarkup(sidebarSeat(mount)({ wide: false }))
    const clock = instance.internals.formatClock('2026-12-21T00:00:00.000Z')
    expect(markup).toContain('style="width:0%"')
    expect(markup).toContain('data-severity="critical"')
    expect(markup).toContain('0%')
    expect(markup).toContain('aria-label="Ollama Cloud quota: 0% left · Quota exhausted · Resets at ' + clock + '"')
    expect(markup).not.toContain('100%')
  })

  it('keeps only the mini bar and its number in the collapsed rail', async () => {
    const { module: instance } = loadBundle()
    const rpc = rpcStub({ ok: true, value: READY })
    await instance.internals.store.read(rpc, { force: true })
    const mount = mountClient(instance, rpc, translatorFor(instance))
    const markup = renderToStaticMarkup(sidebarSeat(mount)({ wide: false }))
    expect(markup).toContain('dshoc-rail-bar')
    expect(markup).toContain('style="width:10.9%"')
    expect(markup).toContain('10.9%')
    // Text would not fit the 56px rail, so the label and reset hint are
    // carried by the button's accessible name/title instead.
    expect(markup).not.toContain('dshoc-sidebar-head')
    expect(markup).not.toContain('dshoc-sidebar-hint-line')
    expect(markup).toContain('aria-label="Ollama Cloud quota: 10.9% left · Resets at ')
  })

  it('shows a neutral, empty bar while no window has been read yet', async () => {
    // A refusal is not "nothing to report": the row stays, because the next
    // poll can land. Only an endpoint with no allowance surface goes away.
    const { module: instance } = loadBundle()
    const rpc = rpcStub({
      ok: false,
      error: { code: 'transport', message: 'could not reach https://x', details: {} },
    })
    await instance.internals.store.read(rpc, { force: true })
    const mount = mountClient(instance, rpc, translatorFor(instance))
    const markup = renderToStaticMarkup(sidebarSeat(mount)({ wide: true }))
    expect(markup).toContain('data-severity="none"')
    expect(markup).toContain('data-loading="true"')
    expect(markup).toContain('style="width:0%"')
    expect(markup).toContain('Quota unavailable')
  })
})
