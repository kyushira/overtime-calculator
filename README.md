# Salary & OT Calculator

Next.js (App Router) + React + TypeScript + Tailwind. No backend; settings and inputs persist in localStorage.

```bash
npm install
npm run dev      # http://localhost:5280
npm test         # calculation, calendar and migration tests
npm run build
```

## Structure

| Path | Purpose |
|---|---|
| `src/types/payroll.ts` | Domain types (rules, CPF, inputs, results, calendar entries) |
| `src/utils/defaults.ts` | **Factory pay rules — edit here when rules change** |
| `src/utils/payroll.ts` | Rates, CPF, gross/net calculation, target-mode solver |
| `src/utils/earned.ts` | Which shifts have finished, and pay earned so far |
| `src/utils/cycle.ts` | Salary / OT / payday cycle dates |
| `src/utils/dayLog.ts` | Pick-dates calendar: tap / hold states, quick buttons, totals, old-entry migration |
| `src/utils/validation.ts` | Input parsing & error messages |
| `src/utils/migrate.ts` | Upgrades settings saved by older versions |
| `src/hooks/usePayrollForm.ts` | Raw form strings → validated input → result (live) |
| `src/hooks/useNow.ts` | Current time, refreshed each minute and on return to the app |
| `src/hooks/useTab.ts` | Active tab (URL hash + localStorage) |
| `src/hooks/useMotion.ts` | Number tween + tap "pop" (respects reduced motion) |
| `src/components/` | UI only (no payroll maths) |

## Device sync

Devices sharing a code sync one encrypted bundle through the Worker in `worker/`. Every upload first
checks the online copy: only this device changed → upload; only the online copy changed → load it;
both changed → the app asks which copy to keep, and overwrites nothing until answered. The rules are
`decideSync` in `src/sync/syncModel.ts`; the steps are in `src/sync/syncEngine.ts`.

The Worker also refuses an upload based on an out-of-date copy (`baseUpdatedAt`). That needs the
updated Worker to be deployed; the app works with the old one, with a slightly wider race window.
Known limit: Cloudflare KV has no atomic write and can serve stale reads for about a minute, so two
devices uploading within that time can still overwrite each other. Closing that needs a different
store (for example a Durable Object).

## How pay is calculated (formula basis)

Everything is **hours × hourly rate × multiplier**:

| Item | Formula (defaults) |
|---|---|
| Hourly rate | 12 × 3000 ÷ (52 × 44) = 15.7343 |
| Weekday OT | hrs × hourly × 1.5 (e.g. 6 h = 141.61) |
| Saturday shift | 8.75 h × hourly × 1.5 = 206.51 |
| Sunday / rest day | 8.75 h × hourly × 2 = 275.35 |
| Public holiday worked | same as Sunday: 275.35, on its own "Public holiday 2x" line |
| Public holiday finish time (optional) | hrs × hourly × 1 (6:30 = 0.75 h, 7:00 = 1.25 h, 7:30 = 1.75 h), on its own "Public holiday extension" line |
| Shift allowance | $15 × (normal + Saturday + Sunday + public-holiday shifts) |
| CPF | floor(20% × gross) |
| Net | gross − CPF − MBF 5.00 − Mendaki 5.00 |

Default month (22 normal shifts, no OT): gross 3430.00, CPF 686, net 2734.00.

The app previously also offered a "payslip-calibrated" basis; it was removed. Saved settings from that
version still load (the payslip block is dropped).

## Pick dates mode

The calendar is the OT cycle (14th of the previous month → 13th of the payout month).

| Day | Tap cycles through | Counts as |
|---|---|---|
| Weekday | off → worked → +1h OT → off (short OT = Settings "OT hours (short)", default 1) | 1 normal shift (+ short OT hours) |
| Sat / Sun | off ↔ worked | 1 Saturday / Sunday OT shift |
| Any day, **hold ~450ms** | opens the day menu (below) | depends on the option chosen |

**Hold menu** (opens above the day; closes on an outside tap, Escape, scroll or the × button):

- **One OT choice per weekday.** A weekday has either +1h / +1¼h OT or an **OT until** finish time (6:30, 6:45, 7:00, 7:30, 8:00, paid at 1.5x), never both. The latest choice wins; **No OT** clears both. Saved days that held both keep the finish time.
- **+1¼ hr OT** (long OT = Settings "OT hours (long)", default 1.25). Weekdays only; disabled on Sat/Sun. Toggles the day to worked + long OT hours, counted as 1 normal shift.
- **Public holiday (2x)**. Toggles "public holiday worked" (blue, "PH") on any day. Counts as 1 public-holiday shift, paid like a Sunday, not as a normal shift.
- **Public holiday finish time.** On a PH day the menu offers 6:30, 7:00 or 7:30 AM, or no extra hours (ends 5:45 AM, the default). Extra hours are paid at the normal rate and count towards OT hours. Pick dates mode only; Enter totals and Target never add them.
- **Clear day**. Shown only when the day already has a state.

Tapping a day in the PH or long-OT state clears it to off. Choosing the option a day already has also clears it. In Pick dates mode "Normal shifts worked" is locked and auto-counted. Quick buttons:
All weekdays worked, All Sundays, All Saturdays, Clear cycle. Switching back to "Enter totals" copies the
calendar totals into the typed fields (which include "Public holiday shifts").

**Assumption:** normal shifts are counted over the same 14th → 13th window as OT.

Old saved calendars are migrated: entries without a status (weekday = OT hours) and `ot` entries with free
hours map to whichever OT state (1h / 1.25h) is closest; weekend entries become worked.

## Earned so far

On the Calculator tab in Pick dates mode the big number is **Earned so far**: take-home pay from the full
monthly basic and transport allowance, plus only the shifts that have **finished**, less CPF and deductions.
Below it, **All marked shifts** is the full-cycle net, with the number of shifts still to come.
The gross, CPF and other-deduction figures (labelled **If all worked** until then), other tabs, Home and Budgeting use the full-cycle total. Enter totals
mode has no dates, so it shows only the month total.

A shift starts 8:00 PM on its date and is finished the next morning at 5:45 AM plus its paid extra hours
(finish time, +1h / +1¼h from Settings, or 6:30 on Sat / Sun), in the device's local time.
Logic: `src/utils/earned.ts`.

## Target mode

Finds the minimum OT (Sundays → Saturdays → weekday OT) to reach a net goal. The base is fixed from Settings
and ignores the Calculator tab and the calendar: 22 normal shifts (`targetNormalShifts`) with basic + transport +
shift allowance, no OT, weekends or public holidays, and deductions = CPF + the fixed Settings deductions only.
Public holidays are never added, and PHs already entered on the calendar are not in the base. Each added
Saturday or Sunday also earns one shift allowance; weekday OT hours do not.

## Layout

A summary card (net or earned so far, then gross, CPF, other deductions) sits at the top of the Calculator and
scrolls with the page; once it is out of view a slim bar is fixed at the top. Other pay tabs pin a one-line strip.
Tabs: Calculator, Breakdown, Target, Settings. Bottom tab bar on phones, left sidebar on desktop (≥1024px).
