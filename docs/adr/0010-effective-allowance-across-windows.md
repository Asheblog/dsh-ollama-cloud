# ADR 0010 — Effective allowance is the tightest gating window, not the first one

Status: accepted (2026-12-20)

Extends [ADR 0006](0006-allowance-from-balance.md); the endpoint, credentials,
wire shape and UI seats are unchanged.

## Context

`GET <base>/balance` reports each included billing window independently as a
remaining percentage. A live read on 2026-12-20 returned:

```json
{
  "included": {
    "session": { "remaining_percent": 100, "resets_at": "2026-12-20T17:00:00Z" },
    "weekly": { "remaining_percent": 0, "resets_at": "2026-12-21T00:00:00Z" }
  },
  "purchased": { "balance_usd": 0 }
}
```

At the same moment Ollama's own usage page said "Weekly limit reached" and
"100% used" for the week: the session was unusable. The panel nevertheless
showed `剩余 100%` in the sidebar (bar full, blue, reset at the session's
01:00) and `会话用量 剩余 100%` in the expanded card, because the sidebar
picked the first window present in display order (monthly → session → weekly)
and treated its raw number as the account's allowance. A truthful raw reading
of one window is not a truthful answer to "how much can I use now?".

## Decision

1. **Keep the raw wire snapshot unchanged.** `usage/read` still serves
   `fetchedAt` plus each window's raw consumed fraction and `resetsAt`. The host
   and the ecosystem's Ollama usage readers are not rewritten; the effective
   value is derived in the browser half from those readings.
2. **Larger allowance windows gate smaller ones.** In the client, monthly gates
   weekly and session; weekly gates session; session gates only itself. A
   window's effective consumed fraction is the maximum across its gating
   windows. Thus an exhausted week makes the session read 0% left, while an
   exhausted session leaves the weekly window's own number untouched.
3. **The sidebar summary is the effective allowance across all reported
   windows.** The tightest reported window wins. When several windows tie for
   the tightest reading, the reset that comes last is shown: access cannot
   resume until every equally binding window has rolled over. If any binding
   window has no valid `resets_at`, the broadest such binding window's
   documented cadence is used instead of letting a narrower window's known
   clock stand in for an unknown broader reset.
4. **Each meter shows its effective remaining share.** A narrower window
   constrained by a broader one names that constraint — `受周用量约束` /
   `Limited by weekly usage`, likewise for monthly — alongside the reset that
   governs it. Only when the effective share reaches zero does it say
   `周用量已用尽` / `Weekly limit reached` (monthly likewise); the summary names
   exhaustion when the effective share is zero. Meter descriptions and the rail
   button's accessible name carry the same hint. No view reports a positive
   usable share under an exhausted binding window.
5. **The live endpoint check exercises the same rule.** `pnpm run check:live`
   prints each raw window and the effective summary, and fails if the effective
   share exceeds any raw window.

## Consequences

- The sidebar and both card seats report 0% and the weekly reset for the
  captured response above; the existing wire contract, provider setup and
  credential handling are unchanged.
- A session-only cap still shows only the session's own reset, and a weekly
  window with allowance left is never dragged down by a session cap.
- The gating hierarchy is modelled from Ollama's observed session/weekly
  behaviour; if a plan introduces an independent cap with different semantics,
  `WINDOW_GATES` in `client/client.js` must learn it before that plan can be
  described correctly.
- Rejected: flattening the effective share on the host wire (breaks the raw
  snapshot other readers decode, and loses which window caused the cap);
  fixing only the sidebar summary (the expanded session meter would still say
  100%); treating every window as gating every other window (an exhausted
  session would falsely blank the weekly meter).
