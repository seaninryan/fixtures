# Postponed fixtures are not posted - design

Issue #11. 2026-12-22.

## Problem

Twice the owner posted a Junior Men fixture that was not going to be played. One is
certain: Athenry (H) on Sat 20 Dec, `fai:52005193`. FAI Connect marked it `POSTPONED` on
10 Dec, but the announcement and the Graphics cards still showed it as an ordinary
fixture.

The cause is ours. FAI's `liveStatus` reaches a fixture only as its `comment`
(`statusComment` in `faiConnect.js`), and a comment is read in one place: the change
alert ("League note: ..."). The announcement, the Fixtures tab, the cards and the
pending-results list all ignore it.

The owner's rule: **we only care that the game is happening.** COMET sometimes moves a
postponed game to a new, unconfirmed date with the status back at `SCHEDULED` (Galway
Hibs to 24 Oct). That case is out of scope: no data marks it, and the owner does not want
"rearranged" tracking.

## The rule - `src/lib/status.js`

```js
isOff(fixture) -> boolean
offStatus(fixture) -> string   // the league's word, "" when not off
```

A fixture is **off** when it is an FAI fixture (`fid` starts with `fai:`) and its
`comment` is non-empty. `statusComment` already blanks the quiet statuses (`SCHEDULED`,
`PLAYED`), so any comment left on an FAI fixture is a non-quiet status. POSTPONED is the
only one seen so far. An unknown status counts as off on purpose: posting a phantom
fixture is the failure we are fixing, and the side list (below) keeps a wrong guess
visible.

A Galway fixture is never off. Its comment is admin free text ("Home KO SUN 10AM",
"Moved from 13/1 as agreed"), and in the whole history of `latest.json` it has never
said postponed or cancelled. Matching words in free text would guess wrong sooner than
it would help.

The rule runs at read time. The scan, the stored JSON and the data repo do not change.
Change detection is untouched: a status change still raises a NOTE alert.

## Where it applies

1. **`announceLines`** drops off fixtures after windowing. Labels still resolve over the
   full list it is handed, off games included (the A/B-letter invariant). If every
   fixture in the window is off, the window reads "No fixtures in this window."
2. **`offFixtures(fixtures, windowName, today)`** (in `status.js`) returns the window's
   off fixtures, sorted like the announcement. The Fixtures tab lists them under the
   announcement: "Not included - the league says these are not going ahead", one line each,
   in the format `formatFixtureLine` uses, plus the date and the status in the league's
   own word. It sits beside the existing "hidden as duplicate" list, and labels resolve
   over all fixtures, as there.
3. **Graphics cards.** In the row list, an off fixture's row is marked with its status
   (e.g. "POSTPONED (league)") and is left off the card by default. A toggle on that row
   puts it back. The override is a new localStorage list, `cards.includeOff`, keyed on
   fid and date (COMET keeps the fid when it re-dates a game, so a put-back must not
   follow it to a new date). It affects fixtures cards only and is browser-only, like Leave off. If the row
   is put back, the ordinary Leave off toggle works on it as usual. Off rows are worked
   out in `cardRows.js` / `cardSections.js` (pure, tested); `GraphicsTab.jsx` only
   stores the list.
4. **Pending results.** `pendingFixtures` skips off fixtures, including carried
   `awaiting` entries (an awaiting entry is the previous fixture object, so it keeps
   its comment). A postponed game whose date has passed is not waiting for a result.

## Clash warning

`clashes(fixtures, windowName, today)` in `status.js` returns groups of two or more
fixtures that are not off, share a `teamId`, `date` and `time`, and fall in the window.
The Fixtures tab shows one warning line for each group, naming both games: "Same squad,
same kick-off - check which is on". This is informational only: nothing is dropped. Off
fixtures are left out first, so a postponed placeholder that clashes with a real game
(9 Jan) raises no warning.

## Not changing

- `diff.js`, the scans, the email body, `results.json`, the Form tab.
- `combine.js`: off-ness is a property of the fixture, not a source merge. Keeping it
  out of `combine` means Squads and Changes see the raw feed, as now.

## Testing

- `status.test.js`:
  - `isOff` and `offStatus`: quiet FAI fixture (empty comment), POSTPONED, an unknown
    status, a Galway fixture whose comment is "Postponed" (not off), missing comment.
  - `offFixtures`: windowing and order.
  - `clashes`: same squad/date/time; different squad; one of the pair off; out of window.
- `announce.test.js`: an off fixture is dropped; a window where every fixture is off
  says "No fixtures"; the A/B label survives when the squad's sibling has only off
  fixtures in the window.
- `pending.test.js`: an off fixture and an off awaiting entry are not pending.
- Card rows: an off fixture is left off by default and comes back when its fid is in
  `includeOff`.
- SSR smoke test of `AnnouncementTab` with an off fixture and a clash.
