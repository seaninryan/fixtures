# Postponed Fixtures Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep fixtures the league has marked postponed (any non-quiet FAI status) out of the announcement, the cards (by default) and the pending-results list, list them visibly instead, and warn when one squad has two live games at the same kick-off.

**Architecture:** A new pure module `src/lib/status.js` owns the rule (`isOff`, `offStatus`), the side list (`offFixtures`) and the clash detector (`clashes`). Existing pure modules (`announce.js`, `pending.js`, `cardRows.js`) consult it, and the components only render and store. Everything happens at read time: no scan, JSON or data-repo change. Spec: `docs/superpowers/specs/2026-12-22-postponed-fixtures-design.md`.

**Tech Stack:** React 18 + Vite, Vitest (node env, SSR smoke tests via `renderToStaticMarkup`).

**Before any command:** `export PATH="$HOME/.nvm/versions/node/v20.20.2/bin:$PATH"` (system Node 14 silently breaks Vitest).

---

## File structure

- Create `src/lib/status.js`: the off rule, the side list, the clashes. Pure.
- Create `test/status.test.js`.
- Modify `src/lib/announce.js`: drop off fixtures in `announceLines`.
- Modify `src/lib/pending.js`: skip off fixtures in `pendingFixtures`.
- Modify `src/lib/cardRows.js`: `meta.offStatus` on fixture rows; new `cardLeaveOff`.
- Modify `src/components/AnnouncementTab.jsx`: the "Not included" list and the clash warning.
- Modify `src/components/GraphicsTab.jsx`: the `cards.includeOff` store, the effective left-off set, and the row label.
- Modify tests: `test/announce.test.js`, `test/pending.test.js`, `test/cardRows.test.js`, `test/components.test.jsx`.
- Modify `CLAUDE.md`: one invariant line, plus `status.js` in the architecture list.

---

### Task 1: `status.js`, the off rule

**Files:**
- Create: `src/lib/status.js`
- Test: `test/status.test.js`

- [ ] **Step 1: Write the failing test**

```js
// test/status.test.js
import { describe, it, expect } from "vitest";
import { isOff, offStatus } from "../src/lib/status.js";

const fai = (over = {}) => ({
  fid: "fai:52005193", teamId: "fai:61270", date: "2026-12-20", time: "11:00",
  isHome: true, ourTeam: "Craughwell United Juniors", opponent: "Athenry FC",
  venue: "Craughwell", competition: "Mens Premier League", comment: "", ...over,
});
const galway = (over = {}) => ({
  fid: "123", teamId: "235380", date: "2026-12-20", time: "11:00", isHome: true,
  ourTeam: "Craughwell United", opponent: "St Bernards", venue: "Craughwell",
  competition: "GFA Boys U14", comment: "", ...over,
});

describe("isOff / offStatus", () => {
  it("an FAI fixture with no status note is on", () => {
    expect(isOff(fai())).toBe(false);
    expect(offStatus(fai())).toBe("");
  });

  it("an FAI fixture the league marks POSTPONED is off", () => {
    expect(isOff(fai({ comment: "POSTPONED" }))).toBe(true);
    expect(offStatus(fai({ comment: "POSTPONED" }))).toBe("POSTPONED");
  });

  // Fail toward not posting: the side list keeps a wrong guess visible.
  it("an FAI status never seen before also counts as off", () => {
    expect(isOff(fai({ comment: "ABANDONED" }))).toBe(true);
  });

  // Galway comments are admin free text and have never carried a status.
  it("a Galway fixture is never off, whatever its comment says", () => {
    expect(isOff(galway({ comment: "Postponed" }))).toBe(false);
    expect(isOff(galway({ comment: "Moved from 13/1 as agreed (25/11)" }))).toBe(false);
  });

  it("a missing or blank comment is on", () => {
    expect(isOff(fai({ comment: undefined }))).toBe(false);
    expect(isOff(fai({ comment: "  " }))).toBe(false);
    expect(isOff(null)).toBe(false);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run test/status.test.js`
Expected: FAIL, cannot resolve `../src/lib/status.js`.

- [ ] **Step 3: Implement**

```js
// src/lib/status.js
// Pure. Is a fixture actually going ahead?
//
// FAI Connect's liveStatus reaches a fixture only as its `comment`: statusComment in
// faiConnect.js blanks the quiet statuses (SCHEDULED, PLAYED) and keeps anything else.
// So a non-empty comment on an FAI fixture IS a league status saying the game is not
// on as listed. POSTPONED is the only one seen so far; an unknown one counts as off on
// purpose, because posting a game that is not happening is the failure this guards
// (issue #11), and every off game is listed on the Fixtures tab so a wrong guess shows.
//
// Galway FA comments are admin free text ("Home KO SUN 10AM", "Moved from 13/1 as
// agreed") and have never carried a status, so a Galway fixture is never off.
//
// Read time only. Off fixtures stay in the scan, the stored JSON and diff.js: dropping
// one there would raise a CANCELLED alert for a game that is merely postponed.

const isFai = (fixture) => String(fixture?.fid ?? "").startsWith("fai:");

// -> the league's own word for why the game is off, "" when it is on.
export function offStatus(fixture) {
  if (!fixture || !isFai(fixture)) return "";
  return String(fixture.comment ?? "").trim();
}

export function isOff(fixture) {
  return offStatus(fixture) !== "";
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `npx vitest run test/status.test.js`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/status.js test/status.test.js
git commit -m "feat: a rule for fixtures the league says are not going ahead"
```

---

### Task 2: `offFixtures` and `clashes`

**Files:**
- Modify: `src/lib/status.js`
- Test: `test/status.test.js`

- [ ] **Step 1: Write the failing tests** (append to `test/status.test.js`, and extend its import to `{ isOff, offStatus, offFixtures, clashes, byKickoff }`)

```js
describe("offFixtures", () => {
  const today = "2026-12-15"; // a Tuesday; "Next 7 days" runs to the 21st

  it("returns only off fixtures inside the window, in kick-off order", () => {
    const list = [
      fai({ fid: "fai:3", date: "2026-12-20", time: "14:00", comment: "POSTPONED" }),
      fai({ fid: "fai:1", date: "2026-12-20", time: "11:00", comment: "POSTPONED" }),
      fai({ fid: "fai:2", date: "2026-12-19", time: "11:00" }),                       // on
      fai({ fid: "fai:4", date: "2027-01-09", time: "14:00", comment: "POSTPONED" }), // outside
    ];
    expect(offFixtures(list, "Next 7 days", today).map((f) => f.fid)).toEqual(["fai:1", "fai:3"]);
  });

  it("copes with a missing list", () => {
    expect(offFixtures(undefined, "All", today)).toEqual([]);
  });
});

describe("clashes", () => {
  const today = "2027-01-04";

  it("groups one squad's games at the same date and time", () => {
    const a = fai({ fid: "fai:1", date: "2027-01-09", time: "14:00" });
    const b = fai({ fid: "fai:2", date: "2027-01-09", time: "14:00", isHome: false });
    expect(clashes([b, a], "All", today)).toEqual([[a, b]]);
  });

  it("does not group different squads at the same kick-off", () => {
    const a = fai({ fid: "fai:1", date: "2027-01-09", time: "14:00" });
    const b = fai({ fid: "fai:2", teamId: "fai:87946", date: "2027-01-09", time: "14:00" });
    expect(clashes([a, b], "All", today)).toEqual([]);
  });

  // The 9 Jan case: a postponed placeholder beside a real game is not a clash.
  it("ignores a game that is off", () => {
    const a = fai({ fid: "fai:1", date: "2027-01-09", time: "14:00" });
    const b = fai({ fid: "fai:2", date: "2027-01-09", time: "14:00", comment: "POSTPONED" });
    expect(clashes([a, b], "All", today)).toEqual([]);
  });

  it("ignores games outside the window", () => {
    const a = fai({ fid: "fai:1", date: "2027-02-06", time: "14:00" });
    const b = fai({ fid: "fai:2", date: "2027-02-06", time: "14:00" });
    expect(clashes([a, b], "Next 7 days", today)).toEqual([]);
  });
});

describe("byKickoff", () => {
  it("orders by date, time, then fid, so the order is total", () => {
    const x = [fai({ fid: "fai:2" }), fai({ fid: "fai:1" }), fai({ fid: "fai:0", date: "2026-12-19" })];
    expect(x.sort(byKickoff).map((f) => f.fid)).toEqual(["fai:0", "fai:1", "fai:2"]);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run test/status.test.js`
Expected: FAIL, `offFixtures` / `clashes` / `byKickoff` are not functions.

- [ ] **Step 3: Implement** (append to `src/lib/status.js`, and add `import { windowPredicate } from "./window.js";` at the top under the header comment)

```js
// The announcement's order. The fid tiebreak makes it TOTAL, so no list here depends on
// how the caller happened to sort.
export function byKickoff(a, b) {
  return a.date.localeCompare(b.date) ||
    a.time.localeCompare(b.time) ||
    String(a.fid).localeCompare(String(b.fid));
}

// The window's off fixtures: what the Fixtures tab lists as "not included".
export function offFixtures(fixtures, windowName, today) {
  const inWindow = windowPredicate(windowName, today);
  return (fixtures ?? []).filter((f) => inWindow(f) && isOff(f)).sort(byKickoff);
}

// Groups of 2+ games that are ON, for one squad, at one date and time, in the window.
// A squad cannot play twice at once, so one of them is probably not happening. Only a
// warning: nothing is dropped, because the data cannot say which one.
export function clashes(fixtures, windowName, today) {
  const inWindow = windowPredicate(windowName, today);
  const groups = new Map();
  for (const f of fixtures ?? []) {
    if (!inWindow(f) || isOff(f)) continue;
    const key = `${f.teamId}|${f.date}|${f.time}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(f);
  }
  return [...groups.values()]
    .filter((g) => g.length > 1)
    .map((g) => g.sort(byKickoff))
    .sort((a, b) => byKickoff(a[0], b[0]));
}
```

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run test/status.test.js`
Expected: PASS. ("Next 7 days" is `today` to `today + 6`, so 15 Dec covers 19–20 Dec and not 9 Jan.)

- [ ] **Step 5: Commit**

```bash
git add src/lib/status.js test/status.test.js
git commit -m "feat: list a window's off fixtures and same-kick-off clashes"
```

---

### Task 3: The announcement drops off fixtures

**Files:**
- Modify: `src/lib/announce.js` (the `announceLines` filter/sort, around lines 68–80)
- Test: `test/announce.test.js`

- [ ] **Step 1: Write the failing tests** (append to `test/announce.test.js`; the file's `f()` helper builds a Galway fixture on 2026-08-29 with team `235380`)

```js
describe("announceLines - games the league says are off", () => {
  const today = "2026-08-25";
  const off = (over = {}) => f({ fid: "fai:9", comment: "POSTPONED", ...over });

  it("leaves a postponed FAI fixture out of the text", () => {
    const text = announce([f(), off({ opponent: "Athenry" })], config, "Next 7 days", today);
    expect(text).toContain("St Bernards");
    expect(text).not.toContain("Athenry");
  });

  it("says there are no fixtures when every game in the window is off", () => {
    const text = announce([off()], config, "Next 7 days", today);
    expect(text).toContain("No fixtures in this window.");
  });

  // Labels resolve over EVERY fixture handed in, off ones included. The sibling squad's
  // only game being postponed must not rename "U14A Boys" to "U14 Boys".
  it("keeps the A/B letter when the sibling squad's only game is off", () => {
    const fixtures = [
      f({ fid: "1", teamId: "235380", ourTeam: "Craughwell United A" }),
      f({ fid: "fai:2", teamId: "254061", ourTeam: "Craughwell United B", comment: "POSTPONED" }),
    ];
    const text = announce(fixtures, config, "Next 7 days", today);
    expect(text).toContain("U14A Boys");
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run test/announce.test.js -t "off"`
Expected: the first two FAIL (Athenry is printed, and there is no "No fixtures" note). The third may already pass. It is a guard.

- [ ] **Step 3: Implement.** In `src/lib/announce.js` add `import { isOff, byKickoff } from "./status.js";` with the other imports, and replace the `chosen` block:

```js
  const chosen = all
    .filter(inWindow)
    // A game the league says is not going ahead (POSTPONED) is never announced - see
    // status.js. The Fixtures tab lists what was left out, so nothing vanishes silently.
    // Labels below still resolve over `all`, off games included.
    .filter((f) => !isOff(f))
    // byKickoff's fid tiebreak makes the order TOTAL, so the announcement never depends
    // on how the caller happened to sort.
    .sort(byKickoff);
```

- [ ] **Step 4: Run the announce tests**

Run: `npx vitest run test/announce.test.js`
Expected: all PASS, old and new.

- [ ] **Step 5: Commit**

```bash
git add src/lib/announce.js test/announce.test.js
git commit -m "fix: never announce a fixture the league has postponed"
```

---

### Task 4: Pending results skip off fixtures

**Files:**
- Modify: `src/lib/pending.js` (`pendingFixtures`)
- Test: `test/pending.test.js`

- [ ] **Step 1: Write the failing test** (append; the file's `fixture()` helper is a Galway game on 2026-09-02 18:30)

```js
describe("pendingFixtures - games the league says are off", () => {
  const now = { date: "2026-09-05", time: "10:00" };

  it("does not wait for a result from a postponed game", () => {
    const off = fixture({ fid: "fai:1", comment: "POSTPONED" });
    expect(pendingFixtures([off], [], now)).toEqual([]);
  });

  // A carried awaiting entry is the previous fixture object, comment and all.
  it("does not wait for a postponed game carried in awaiting", () => {
    const off = fixture({ fid: "fai:1", comment: "POSTPONED" });
    expect(pendingFixtures([], [], now, [off])).toEqual([]);
  });

  it("still waits for an ordinary played game", () => {
    expect(pendingFixtures([fixture()], [], now).map((f) => f.fid)).toEqual(["1"]);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run test/pending.test.js -t "off"`
Expected: the first two FAIL, each returning one fixture.

- [ ] **Step 3: Implement.** In `src/lib/pending.js` add `import { isOff } from "./status.js";` and change the filter in `pendingFixtures`:

```js
    // A postponed game is not waiting for a result - see status.js.
    .filter((f) => f.date >= floor && hasKickedOff(f, now) && !scored.has(f.fid) && !isOff(f))
```

- [ ] **Step 4: Run**

Run: `npx vitest run test/pending.test.js`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/pending.js test/pending.test.js
git commit -m "fix: a postponed game is not listed as awaiting a result"
```

---

### Task 5: Card rows carry the status; off rows are left off by default

**Files:**
- Modify: `src/lib/cardRows.js`
- Test: `test/cardRows.test.js`

- [ ] **Step 1: Write the failing tests** (append; extend the import to include `cardLeaveOff`)

```js
describe("fixture rows for games the league says are off", () => {
  it("carry the league's status in meta", () => {
    const row = fixtureRows([fx({ fid: "fai:1", comment: "POSTPONED" })], labels)[0];
    expect(row.meta.offStatus).toBe("POSTPONED");
    expect(fixtureRows([fx()], labels)[0].meta.offStatus).toBe("");
  });
});

describe("cardLeaveOff", () => {
  const rows = fixtureRows([
    fx({ fid: "1" }),
    fx({ fid: "fai:2", comment: "POSTPONED" }),
  ], labels);

  it("leaves an off row off by default", () => {
    expect(cardLeaveOff(rows, [], [])).toEqual(["fai:2"]);
  });

  it("puts an off row back when the owner included it", () => {
    expect(cardLeaveOff(rows, [], ["fai:2"])).toEqual([]);
  });

  it("keeps the owner's ordinary leave-offs", () => {
    expect(cardLeaveOff(rows, ["1"], ["fai:2"])).toEqual(["1"]);
  });

  it("ignores result rows, which carry no status", () => {
    const r = resultRows([rs({ fid: "fai:2" })], labels);
    expect(cardLeaveOff(r, [], [])).toEqual([]);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run test/cardRows.test.js`
Expected: FAIL, `offStatus` is undefined and `cardLeaveOff` is not a function.

- [ ] **Step 3: Implement.** In `src/lib/cardRows.js`:

Add `import { offStatus } from "./status.js";` with the other imports.

In `fixtureRows`, add `offStatus: offStatus(f),` to `meta` (after `venueHidden`).

Append:

```js
// The ids actually left off a card: the owner's Leave off ticks, plus every row the
// league says is off (POSTPONED) that the owner has not put back. Off is the DEFAULT so
// a postponed game cannot reach a card by accident (issue #11); `includeOff` exists
// because the league's flag can be stale. Browser-only, like Leave off.
// rows: card rows; leftOff / includeOff: ids without the kind prefix.
export function cardLeaveOff(rows, leftOff, includeOff) {
  const included = new Set(Array.isArray(includeOff) ? includeOff : []);
  const off = new Set(Array.isArray(leftOff) ? leftOff : []);
  for (const row of rows ?? []) {
    if (row.meta?.offStatus && !included.has(row.id)) off.add(row.id);
  }
  return [...off];
}
```

- [ ] **Step 4: Run**

Run: `npx vitest run test/cardRows.test.js`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/cardRows.js test/cardRows.test.js
git commit -m "feat: card rows for postponed games are left off by default"
```

---

### Task 6: Graphics tab wiring

**Files:**
- Modify: `src/components/GraphicsTab.jsx`
- Test: `test/components.test.jsx` (an SSR smoke test)

- [ ] **Step 1: Write the failing smoke test** (inside the existing `describe("GraphicsTab")`, which defines `now`). The off game shares 29 Aug with the ordinary one, so it is slotted under that card as a left-off row:

```jsx
it("marks a postponed fixture in the row list as the league's call, left off", () => {
  const off = { ...fixtures[0], fid: "fai:1", comment: "POSTPONED", opponent: "Athenry" };
  const html = renderToStaticMarkup(
    <GraphicsTab fixtures={[...fixtures, off]} awaiting={[]} results={{ results: [] }}
                 config={config} today="2026-08-25" now={now} />,
  );
  expect(html).toContain("POSTPONED (league)");
  expect(html).toMatch(/<li class="off">(?:(?!<\/li>).)*Athenry/s);
});

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run test/components.test.jsx -t "postponed"`
Expected: FAIL, the text is not present.

- [ ] **Step 3: Implement.** In `src/components/GraphicsTab.jsx`:

1. Import `cardLeaveOff` from `../lib/cardRows.js` (extend the existing import).
2. Next to `LS_LEAVE_OFF`, add:
   ```js
   // Postponed fixtures the owner put back on the cards - see cardLeaveOff. Fixture ids
   // only, no kind prefix: results carry no league status.
   const LS_INCLUDE_OFF = "cards.includeOff";
   ```
3. State, next to `hideVenue`: `const [includeOff, setIncludeOff] = useState([]);`. In the existing `useEffect`, add `setIncludeOff(readLs(LS_INCLUDE_OFF));`.
4. Replace the `off` memo so it folds in the league's off rows:
   ```js
   const off = useMemo(() => {
     const prefix = `${lower}:`;
     const ticked = leaveOff.filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length));
     return cardLeaveOff(allRows, ticked, includeOff);
   }, [leaveOff, lower, allRows, includeOff]);
   ```
5. Replace `toggleRow` so a postponed row flips the include list instead:
   ```js
   // A row the league says is off flips `includeOff` (off is its default); any other row
   // flips the ordinary Leave off tick. Putting a postponed row back also clears a stale
   // Leave off tick, so one click always puts it on the card.
   const toggleRow = (id) => {
     const row = allRows.find((r) => r.id === id);
     if (!row?.meta.offStatus) return toggleLeaveOff(leaveKey(id));
     const including = !includeOff.includes(id);
     const next = including ? [...includeOff, id] : includeOff.filter((x) => x !== id);
     setIncludeOff(next);
     writeLs(LS_INCLUDE_OFF, next);
     if (including && leaveOff.includes(leaveKey(id))) toggleLeaveOff(leaveKey(id));
   };
   ```
6. In `CardRows`, after the venue-note span inside `.who`, add:
   ```jsx
   {row.meta.offStatus ? <span className="dim"> — {row.meta.offStatus} (league)</span> : null}
   ```

- [ ] **Step 4: Run the component tests and the build**

Run: `npx vitest run test/components.test.jsx && npm run build`
Expected: PASS, and the build succeeds (the build catches JSX errors the tests cannot).

- [ ] **Step 5: Commit**

```bash
git add src/components/GraphicsTab.jsx test/components.test.jsx
git commit -m "feat: postponed games start off the cards, with a way back on"
```

---

### Task 7: Fixtures tab, the "Not included" list and the clash warning

**Files:**
- Modify: `src/components/AnnouncementTab.jsx`
- Test: `test/components.test.jsx`

- [ ] **Step 1: Write the failing tests** (inside the existing `describe("AnnouncementTab")`)

```jsx
it("lists a postponed game it left out, with the league's word", () => {
  const off = { ...fixtures[0], fid: "fai:1", comment: "POSTPONED", opponent: "Athenry", time: "14:00" };
  const html = renderToStaticMarkup(
    <AnnouncementTab fixtures={[...fixtures, off]} config={config} today="2026-08-25" />,
  );
  expect(html).toContain("the league lists as postponed");
  expect(html).toMatch(/Athenry[^<]*POSTPONED/);
});

it("warns when one squad has two live games at the same kick-off", () => {
  const twin = { ...fixtures[0], fid: "2", opponent: "Mervue" };
  const html = renderToStaticMarkup(
    <AnnouncementTab fixtures={[...fixtures, twin]} config={config} today="2026-08-25" />,
  );
  expect(html).toContain("Same squad, same kick-off");
  expect(html).toContain("Mervue");
});

it("shows neither note when nothing is off or clashing", () => {
  const html = renderToStaticMarkup(
    <AnnouncementTab fixtures={fixtures} config={config} today="2026-08-25" />,
  );
  expect(html).not.toContain("postponed");
  expect(html).not.toContain("Same squad");
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run test/components.test.jsx -t "AnnouncementTab"`
Expected: the first two FAIL.

- [ ] **Step 3: Implement.** In `src/components/AnnouncementTab.jsx`:

Add `import { offFixtures, clashes } from "../lib/status.js";`.

After the `upcomingHidden` / `labels` lines (which already resolve over every fixture, hidden ones included), add:

```jsx
  // Games the league says are not going ahead, left out of the text by announceLines -
  // see status.js. Listed so a stale or unexpected status can never drop a real game
  // silently.
  const offInWindow = offFixtures(fixtures, windowName, today);
  // A squad cannot play twice at once: one of these is probably not happening.
  const clashGroups = clashes(fixtures, windowName, today);
```

Right after the existing `{n > 0 && (...dupnote...)}` block, add:

```jsx
      {offInWindow.length > 0 && (
        <div className="dim dupnote">
          <p>Not included - the league lists as postponed:</p>
          <ul>
            {offInWindow.map((f) => (
              <li key={f.fid}>{`${shortDate(f.date)} ${formatFixtureLine(f, labels, config)} — ${f.comment}`}</li>
            ))}
          </ul>
        </div>
      )}
      {clashGroups.length > 0 && (
        <div className="card warn">
          <p>Same squad, same kick-off - check which is on before posting:</p>
          <ul>
            {clashGroups.map((g) => (
              <li key={g.map((f) => f.fid).join("|")}>
                {`${shortDate(g[0].date)}: ${g.map((f) => formatFixtureLine(f, labels, config)).join(" / ")}`}
              </li>
            ))}
          </ul>
        </div>
      )}
```

Note the copy "the league lists as postponed" covers any off status. The status word itself is printed on each line, so an unexpected one (ABANDONED) still reads correctly.

- [ ] **Step 4: Run the tests and the build**

Run: `npx vitest run test/components.test.jsx && npm run build`
Expected: PASS and a clean build.

- [ ] **Step 5: Commit**

```bash
git add src/components/AnnouncementTab.jsx test/components.test.jsx
git commit -m "feat: Fixtures tab lists postponed games left out and same-time clashes"
```

---

### Task 8: Docs and the full check

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: Add `status.js` to the Architecture list** (after the `pending.js` bullet):

```markdown
- `status.js` — is a fixture going ahead? An FAI fixture whose `comment` (its non-quiet
  `liveStatus`) is non-empty is OFF: left out of the announcement and the pending list,
  off the cards by default (`cards.includeOff` puts one back), and listed on the Fixtures
  tab. Also `clashes`, one squad's two live games at the same kick-off.
```

- [ ] **Step 2: Add the invariant** (at the end of the Invariants list):

```markdown
- **A game the league says is off is never posted, and never silently.** Read time only:
  off fixtures stay in the scan and `diff.js`, so a POSTPONED still alerts as a NOTE and
  is never diffed as CANCELLED. Every off game in the window is listed on the Fixtures
  tab. An unknown FAI status counts as off on purpose. Galway comments are free text and
  never make a fixture off.
```

- [ ] **Step 3: Full suite and build**

Run: `npm test && npm run build`
Expected: every suite passes and the build succeeds. Quote the summary line.

- [ ] **Step 4: Offline end-to-end sanity check**

Run: `FIXTURES_HTML_FILE=test/fixtures/club2960.html FAI_MATCHES_FILE=test/fixtures/fai-capture.json node scripts/check.mjs --dry-run`
Expected: same behaviour as on `main` (the scan is unchanged). It must exit 0 with no new errors.

- [ ] **Step 5: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: postponed fixtures are never posted"
```
