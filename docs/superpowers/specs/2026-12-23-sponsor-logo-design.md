# Sponsor logo on the cards - design

Issue #12. 2026-12-23.

## What

The Win a House Galway logo goes at the bottom of every Graphics-tab card, on by default,
with a switch per card so a busy card can give the space back to its rows. Logo only: no
web address text.

## Asset

The owner's PNG (800×476, transparent) goes in as `public/cards/winahouse-galway.png`.
It is loaded like a background and checked for exactly that size: a wrong export is
refused (the card preview shows the error and downloads stay disabled), never drawn
squashed.

## Placement - `cardLayout.js` (pure)

Each entry in `SHAPES` gains a `logo` slot: 200 px wide (height from the 800×476 aspect,
≈119 px), centred horizontally on the card, its bottom edge 28 px (4:5) / 20 px (4:3)
above the card's bottom. Behind it sits a **white rounded plate on every card**, fixtures
and results alike: the logo's charcoal "galway" is unreadable on the navy fixtures card,
and it gets lost in the results card's football border. Plate: 26 px horizontal and 12 px
vertical padding, 18 px radius, white at ~94% opacity.

When the logo is ON, the bottom of the row area moves up to 24 px above the top of the
plate. Fitting, scaling and splitting run against that shorter area. On 4:5 that costs
about 150 px, about one row at full size. On 4:3 the rows already stop at y 930, so the
cost is about 35 px. When the logo is OFF, the layout is identical to today's.

The logo is two plain-data ops, in order: `{op: "box"}` for the plate (the existing box
op) and a new `{op: "logo", x, y, w, h}`. `cardCanvas.js` draws `logo` with the loaded
image, the only code that touches it. There is no guide line: the red line in the mockup
was illustration only.

## The switch - one per card

Each card preview gets a "Sponsor logo" checkbox, ticked by default.

**Key.** `${kind}:${from}|${to}`, where from/to are the date range of the LAYOUT UNIT the
card came from, not of the card itself:

- Auto mode first tries the whole window as one unit (key = the whole window's range). If
  that fits at full size, that is the card. Otherwise each day is its own unit (key = that
  day).
- "One card" mode: one unit, the whole window. "Card per day": one unit per day.
- When a unit splits into parts ("1 of 2", "2 of 2"), every part shares the unit's key.

Keying on the unit rather than on each card keeps the key stable while turning the logo
off reflows the unit. A day split in two may then fit on one card, which is usually the
point. The key is the same for both shapes, so "Download both shapes" uses one setting. To
get a busy weekend onto a single card without the logo, the owner picks "One card" and
unticks it there. The existing mode buttons do this, so there is no hidden behaviour.

**Storage.** localStorage `cards.noLogo`, a list of keys (absent = logo on). Browser-only,
like Leave off. On load, entries whose `to` date is more than 14 days before today are
pruned, so the list cannot grow forever.

**Plumbing.** `layoutCards({..., noLogo})` takes the list. Each card it returns carries
`logoKey` and `logo` (boolean). The checkbox flips `logoKey` in the list.

## Not changing

The announcement, email, results store, Form tab, scan, and everything outside the Graphics tab.

## Testing (`cardLayout.test.js`, SSR in `components.test.jsx`)

- Logo on: the ops include a white plate box and a `logo` op at the shape's slot, for both
  kinds and both shapes. The last row box ends at least 24 px above the plate.
- Logo off: the ops are identical to the current layout (no logo or plate op, same rows).
- A day whose rows split into two cards with the logo on fits on one card when its key is
  in `noLogo`.
- Every part of a split unit carries the same `logoKey`. The key is the same for 4:5 and
  4:3, and in auto mode it is the whole window when that fits and the day otherwise.
- Pruning drops a key whose `to` is more than 14 days ago and keeps a recent one.
- SSR: a "Sponsor logo" checkbox renders, ticked, under a card preview.
- Manual check: render real cards in a scratch Vite harness and screenshot them with
  headless Chrome, both kinds and both shapes, logo on and off.
