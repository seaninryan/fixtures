# Sponsor Logo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Draw the Win a House Galway logo on a white plate at the bottom of every Graphics-tab card, on by default, with a per-card switch that gives the space back to the rows.

**Architecture:** `cardLayout.js` (pure) gains a logo slot per shape and threads a `logoFor(key)` predicate through layout. With the logo on, the row area ends above the plate, and the card gets a plate `box` op plus a new `logo` op. Every card carries `logoKey`, the date range of the layout unit it came from, so the key survives reflow. `cardCanvas.js` loads and size-checks the logo and draws the `logo` op. `GraphicsTab.jsx` stores the off-keys in localStorage `cards.noLogo` and renders a checkbox under each preview. Spec: `docs/superpowers/specs/2026-12-23-sponsor-logo-design.md`.

**Tech Stack:** React 18 + Vite, Vitest (node env, SSR smoke tests via `renderToStaticMarkup`).

**Before any command:** `export PATH="$HOME/.nvm/versions/node/v20.20.2/bin:$PATH"` (system Node 14 silently breaks Vite and Vitest).

**Already done:** the asset is committed at `public/cards/winahouse-galway.png` (800×476 RGBA).

**Back-compat:** `layoutCards`'s new `logoFor` defaults to `() => false`, which means no logo anywhere. Every existing call and test therefore lays out exactly as today, and that is also the spec's "logo off is identical" guarantee. Only GraphicsTab passes a real predicate, and its default makes the logo on.

---

## File structure

- Modify `src/lib/cardLayout.js`: `LOGO`, `logoSlot`, `logoBottom` per shape, threading `logo` through `buildCard`/`paginate`/`build`/`cardsFor`/`layoutCards`, `logoKey` on cards, and `liveNoLogo`.
- Modify `test/cardLayout.test.js`.
- Modify `src/components/cardCanvas.js`: `logoUrl`, `loadLogo`, and drawing the `logo` op.
- Modify `src/components/GraphicsTab.jsx`: the `cards.noLogo` state, prune and toggle, `layoutAll` with `logoFor`, the checkbox in `CardPreview`, and the logo in `downloadAll`.
- Modify `test/components.test.jsx`.
- Modify `CLAUDE.md`: one line in the Graphics bullet, and one invariant.

---

### Task 1: Logo slot and layout threading (`cardLayout.js`)

**Files:**
- Modify: `src/lib/cardLayout.js`
- Test: `test/cardLayout.test.js`

- [ ] **Step 1: Write the failing tests.** Append to `test/cardLayout.test.js`, and extend the import with `logoSlot, LOGO`:

```js
describe("sponsor logo", () => {
  const on = () => true;
  const logoOps = (card) => card.ops.filter((o) => o.op === "logo");
  const boxes = (card) => card.ops.filter((o) => o.op === "box");

  it("is off unless asked for, so existing layouts are unchanged", () => {
    const [card] = lay();
    expect(logoOps(card)).toEqual([]);
    expect(card.logo).toBe(false);
  });

  for (const kind of ["fixtures", "results"]) {
    for (const shape of ["4x5", "4x3"]) {
      it(`draws a plate and the logo at the slot on ${kind} ${shape}`, () => {
        const [card] = lay({ kind, shape, logoFor: on });
        const slot = logoSlot(SHAPES[shape]);
        expect(card.logo).toBe(true);
        expect(logoOps(card)).toEqual([{ op: "logo", x: slot.x, y: slot.y, w: slot.w, h: slot.h }]);
        const plate = boxes(card).find((b) => b.y === slot.plate.y);
        expect(plate).toMatchObject({ x: slot.plate.x, w: slot.plate.w, h: slot.plate.h, stroke: null });
        expect(plate.fill).toMatch(/^rgba\(255, 255, 255/);
      });
    }
  }

  it("keeps the logo's aspect, centred, inside the card", () => {
    for (const shape of ["4x5", "4x3"]) {
      const s = SHAPES[shape];
      const slot = logoSlot(s);
      expect(slot.w).toBe(200);
      expect(slot.h).toBe(Math.round(200 * LOGO.h / LOGO.w));
      expect(slot.x + slot.w / 2).toBe(s.w / 2);
      expect(slot.plate.y + slot.plate.h).toBeLessThanOrEqual(s.h);
    }
  });

  it("ends every row box at least 24px above the plate", () => {
    for (const shape of ["4x5", "4x3"]) {
      const cards = layoutCards({ kind: "fixtures", rows: rows(12, "2026-10-31"), mode: "auto",
        shape, measure: approxMeasure, logoFor: on });
      const slot = logoSlot(SHAPES[shape]);
      for (const card of cards) {
        for (const b of boxes(card)) {
          if (b.y === slot.plate.y) continue; // the plate itself
          expect(b.y + b.h).toBeLessThanOrEqual(slot.plate.y - 24 + 0.001);
        }
      }
    }
  });

  // The point of the switch: a day too busy for one card with the logo fits without it.
  it("a day that splits with the logo fits on one card without it", () => {
    let n = 1;
    const make = (logoFor) => layoutCards({ kind: "fixtures", rows: rows(n, "2026-10-31"),
      mode: "auto", shape: "4x5", measure: approxMeasure, logoFor });
    while (make(on).length === 1 && n < 40) n += 1;
    expect(make(on).length).toBe(2);
    expect(make(() => false).length).toBe(1);
  });

  it("gives every part of a split unit the unit's key, the same on both shapes", () => {
    const busy = rows(30, "2026-10-31");
    const keys = ["4x5", "4x3"].flatMap((shape) => layoutCards({ kind: "fixtures", rows: busy,
      mode: "auto", shape, measure: approxMeasure, logoFor: on }).map((c) => c.logoKey));
    expect(keys.length).toBeGreaterThan(2);
    expect(new Set(keys)).toEqual(new Set(["fixtures:2026-10-31|2026-10-31"]));
  });

  it("in auto, keys the whole window when it fits and each day when it splits", () => {
    const two = [row(1, "2026-10-31"), row(2, "2026-11-01")];
    const whole = layoutCards({ kind: "results", rows: two, mode: "auto", shape: "4x5",
      measure: approxMeasure });
    expect(whole.map((c) => c.logoKey)).toEqual(["results:2026-10-31|2026-11-01"]);
    const many = [...rows(9, "2026-10-31"), ...rows(9, "2026-11-01").map((r) => ({ ...r, id: `b${r.id}` }))];
    const perDay = layoutCards({ kind: "fixtures", rows: many, mode: "auto", shape: "4x5",
      measure: approxMeasure });
    expect(new Set(perDay.map((c) => c.logoKey)))
      .toEqual(new Set(["fixtures:2026-10-31|2026-10-31", "fixtures:2026-11-01|2026-11-01"]));
  });

  it("asks logoFor about the unit's key and obeys it per unit", () => {
    const many = [...rows(9, "2026-10-31"), ...rows(9, "2026-11-01").map((r) => ({ ...r, id: `b${r.id}` }))];
    const off = new Set(["fixtures:2026-10-31|2026-10-31"]);
    const cards = layoutCards({ kind: "fixtures", rows: many, mode: "perDay", shape: "4x5",
      measure: approxMeasure, logoFor: (k) => !off.has(k) });
    for (const c of cards) expect(c.logo).toBe(!off.has(c.logoKey));
    expect(cards.some((c) => c.logo)).toBe(true);
    expect(cards.some((c) => !c.logo)).toBe(true);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run test/cardLayout.test.js -t "sponsor logo"`
Expected: FAIL. `logoSlot` and `LOGO` are not exported, and `card.logo` / `card.logoKey` are undefined.

- [ ] **Step 3: Implement in `src/lib/cardLayout.js`**

3a. Add `logoBottom` to each shape, and document it in the comment above `SHAPES`:

```js
// `logoBottom` is the gap under the sponsor logo's own bottom edge - see logoSlot.
export const SHAPES = {
  "4x5": { w: 1080, h: 1350, region: { x: 80, y: 395, w: 920, h: 905 }, logoBottom: 28 },
  "4x3": {
    w: 1448, h: 1086,
    region: { x: 400, y: 115, w: 900, h: 815 },
    body: { x: 274, w: 900, top: 360 },
    heading: { x: 364, w: 720, rule: false, joinDay: true },
    logoBottom: 20,
  },
};
```

3b. After `headingRegion`, add:

```js
// The sponsor logo (issue #12): the owner's PNG, refused by cardCanvas at any other size.
export const LOGO = { w: 800, h: 476, src: "winahouse-galway.png" };
const LOGO_W = 200;
// White behind it on EVERY card: the logo's charcoal "galway" vanishes on the navy
// fixtures card, and the logo gets lost in the results card's football border.
const PLATE = { padX: 26, padY: 12, r: 18, fill: "rgba(255, 255, 255, 0.94)" };
// Rows stop this far above the plate.
const LOGO_GAP = 24;

// -> {x, y, w, h, plate: {x, y, w, h}, rowsBottom}: the logo centred at the card's foot.
export function logoSlot(shape) {
  const w = LOGO_W;
  const h = Math.round((LOGO_W * LOGO.h) / LOGO.w);
  const x = (shape.w - w) / 2;
  const y = shape.h - shape.logoBottom - h;
  const plate = { x: x - PLATE.padX, y: y - PLATE.padY, w: w + 2 * PLATE.padX, h: h + 2 * PLATE.padY };
  return { x, y, w, h, plate, rowsBottom: plate.y - LOGO_GAP };
}

// The logo switch's key: the date range of the LAYOUT UNIT a card came from, never the
// card's own range. A unit can reflow into fewer parts once its logo is off, and a key on
// each part would then change under the owner's click. Shape-free, so one setting covers
// "Download both shapes".
function unitKey(kind, groups) {
  return `${kind}:${groups[0].date}|${groups[groups.length - 1].date}`;
}
```

3c. `buildCard` takes `logo` and uses it. Change its signature and three places:

```js
function buildCard(kind, groups, shapeName, measure, part, logo = false) {
```

Replace `const avail = region.y + region.h - top;` with:

```js
  // With the logo on, rows stop above its plate (on 4:3 the region already ends higher).
  const slot = logo ? logoSlot(shape) : null;
  const bottom = slot ? Math.min(region.y + region.h, slot.rowsBottom) : region.y + region.h;
  const avail = bottom - top;
```

After the `for (const g of groups) {...}` loop and before `const from = ...`, add:

```js
  if (slot) {
    ops.push({ op: "box", ...slot.plate, r: PLATE.r, fill: PLATE.fill, stroke: null });
    ops.push({ op: "logo", x: slot.x, y: slot.y, w: slot.w, h: slot.h });
  }
```

Add `logo: Boolean(logo)` to the returned object, after `scale: s`.

3d. Thread `logo` through `paginate`, `build` and `cardsFor`:

```js
function paginate(kind, groups, shapeName, measure, logo) {
  ...
    if (current.length && !buildCard(kind, groupByDate(trial), shapeName, measure, [99, 99], logo)) {
  ...
}

function build(kind, pages, shapeName, measure, logo) {
  const cards = pages.map((p, i) => buildCard(kind, p, shapeName, measure, [i + 1, pages.length], logo));
  return cards.every(Boolean) ? cards : null;
}

// One layout unit -> its cards, every one carrying the unit's logo key.
function cardsFor(kind, groups, shapeName, measure, logoFor) {
  const logoKey = unitKey(kind, groups);
  const logo = Boolean(logoFor(logoKey));
  const whole = buildCard(kind, groups, shapeName, measure, null, logo);
  if (whole) return [{ ...whole, logoKey }];
  const pages = paginate(kind, groups, shapeName, measure, logo);
  const cards = build(kind, balance(pages), shapeName, measure, logo) ?? build(kind, pages, shapeName, measure, logo);
  if (!cards) throw new Error("cardLayout: a single row does not fit at the floor scale");
  return cards.map((c) => ({ ...c, logoKey }));
}
```

3e. `layoutCards` takes `logoFor`:

```js
// -> [{ops, scale, width, height, fileName, logo, logoKey, ...}]
// `logoFor(key)` says whether a unit's card shows the sponsor logo. The default is NO logo,
// so a caller that does not ask lays out exactly as before; the Graphics tab passes its own.
export function layoutCards({ kind, rows, mode = "auto", shape, measure: raw, logoFor = () => false }) {
  if (!rows?.length) return [];
  const measure = checked(raw);
  const groups = groupByDate(rows);
  if (mode === "perDay") return groups.flatMap((g) => cardsFor(kind, [g], shape, measure, logoFor));
  if (mode === "single") return cardsFor(kind, groups, shape, measure, logoFor);
  // auto: one card if everything fits WITHOUT shrinking - judged with the whole window's own
  // logo setting; otherwise a card per day.
  const key = unitKey(kind, groups);
  const whole = buildCard(kind, groups, shape, measure, null, Boolean(logoFor(key)));
  if (whole && whole.scale === 1) return [{ ...whole, logoKey: key }];
  if (groups.length === 1) return cardsFor(kind, groups, shape, measure, logoFor);
  return groups.flatMap((g) => cardsFor(kind, [g], shape, measure, logoFor));
}
```

- [ ] **Step 4: Run all cardLayout tests**

Run: `npx vitest run test/cardLayout.test.js`
Expected: all PASS, the 38 existing tests included. If an existing test uses `toEqual` on a whole card object and now fails only on the new `logo: false` / `logoKey` fields, add those fields to its expected value. Never remove an assertion.

- [ ] **Step 5: Commit**

```bash
git add src/lib/cardLayout.js test/cardLayout.test.js
git commit -m "feat: lay out the sponsor logo and its plate at each card's foot"
```

---

### Task 2: Pruning the stored switch (`liveNoLogo`)

**Files:**
- Modify: `src/lib/cardLayout.js`
- Test: `test/cardLayout.test.js`

- [ ] **Step 1: Write the failing test** (append; add `liveNoLogo` to the import)

```js
describe("liveNoLogo", () => {
  const today = "2026-12-23";

  it("keeps a key whose card ends within the last 14 days or later", () => {
    const keep = ["fixtures:2026-12-09|2026-12-09", "results:2026-12-20|2026-12-21", "fixtures:2027-01-09|2027-01-10"];
    expect(liveNoLogo(keep, today)).toEqual(keep);
  });

  it("drops a key whose card ended more than 14 days ago", () => {
    expect(liveNoLogo(["fixtures:2026-12-01|2026-12-08"], today)).toEqual([]);
  });

  it("drops a malformed entry rather than keeping it forever", () => {
    expect(liveNoLogo(["junk", 7, null, "fixtures:2026-12-20"], today)).toEqual([]);
    expect(liveNoLogo(undefined, today)).toEqual([]);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run test/cardLayout.test.js -t "liveNoLogo"`
Expected: FAIL, `liveNoLogo` is not a function.

- [ ] **Step 3: Implement.** Add `import { addDays } from "./window.js";` under the header comment of `cardLayout.js`, and append:

```js
// Stored "logo off" keys for cards that ended this long ago are pruned on load, so the
// list in localStorage cannot grow forever. Matches the hand-entered results' horizon.
export const NO_LOGO_DAYS = 14;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function liveNoLogo(keys, today) {
  const floor = addDays(today, -NO_LOGO_DAYS);
  return (Array.isArray(keys) ? keys : []).filter((k) => {
    const to = typeof k === "string" ? k.split("|")[1] : undefined;
    return typeof to === "string" && ISO_DATE.test(to) && to >= floor;
  });
}
```

- [ ] **Step 4: Run**

Run: `npx vitest run test/cardLayout.test.js`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/cardLayout.js test/cardLayout.test.js
git commit -m "feat: prune stale logo-off settings"
```

---

### Task 3: Drawing the logo (`cardCanvas.js`)

DOM-only code, which the node test environment cannot run. It is verified by the build here and by the screenshot harness in Task 5.

**Files:**
- Modify: `src/components/cardCanvas.js`

- [ ] **Step 1: Implement.** Change the import to `import { fontString, SHAPES, LOGO } from "../lib/cardLayout.js";` and add after `loadBackground`:

```js
export function logoUrl() {
  return `${import.meta.env.BASE_URL}cards/${LOGO.src}`;
}

// The sponsor logo, loaded once and shared by every card. Refused at the wrong size, like
// a background, rather than drawn squashed. A failure clears the cache so a reload of the
// tab can retry.
let logoPromise = null;
export function loadLogo() {
  if (!logoPromise) {
    logoPromise = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        if (img.naturalWidth !== LOGO.w || img.naturalHeight !== LOGO.h) {
          reject(new Error(`${LOGO.src} is ${img.naturalWidth}×${img.naturalHeight}, expected ${LOGO.w}×${LOGO.h}`));
        } else resolve(img);
      };
      img.onerror = () => reject(new Error(`Could not load ${logoUrl()}`));
      img.src = logoUrl();
    });
    logoPromise.catch(() => { logoPromise = null; });
  }
  return logoPromise;
}
```

Change `drawCard` to take the logo and draw its op:

```js
export function drawCard(canvas, card, background, logo = null) {
```

and inside the loop, before the `text` branch:

```js
    } else if (o.op === "logo") {
      if (!logo) throw new Error("drawCard: this card has a logo op but no logo image was loaded");
      ctx.drawImage(logo, o.x, o.y, o.w, o.h);
```

- [ ] **Step 2: Build**

Run: `npm run build`
Expected: success.

- [ ] **Step 3: Commit**

```bash
git add src/components/cardCanvas.js
git commit -m "feat: draw the sponsor logo, refusing a wrong-size export"
```

---

### Task 4: The per-card switch (`GraphicsTab.jsx`)

**Files:**
- Modify: `src/components/GraphicsTab.jsx`
- Test: `test/components.test.jsx`

- [ ] **Step 1: Write the failing SSR tests** inside the existing `describe("GraphicsTab")` (it defines `now`; `fixtures`/`config` are the file's top-level ones):

```jsx
it("shows a Sponsor logo switch under each card, on by default", () => {
  const html = renderToStaticMarkup(
    <GraphicsTab fixtures={fixtures} awaiting={[]} results={{ results: [] }}
                 config={config} today="2026-08-25" now={now} />,
  );
  expect(html).toMatch(/<input type="checkbox" checked=""[^>]*\/><span>Sponsor logo<\/span>/);
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run test/components.test.jsx -t "Sponsor logo"`
Expected: FAIL.

- [ ] **Step 3: Implement** in `src/components/GraphicsTab.jsx`:

1. Imports: add `loadLogo` to the `./cardCanvas.js` import, and `liveNoLogo` to the `../lib/cardLayout.js` import (find both with `grep -n "cardCanvas\|cardLayout" src/components/GraphicsTab.jsx`).
2. Constant, beside the other `LS_*`:
   ```js
   // Layout units whose cards drop the sponsor logo - see cardLayout's unitKey. Absent = on.
   const LS_NO_LOGO = "cards.noLogo";
   ```
3. `layoutAll` passes a predicate:
   ```js
   function layoutAll(kind, rows, mode, measure, noLogo) {
     const logoFor = (key) => !noLogo.includes(key);
     try {
       return { cardsByShape: Object.fromEntries(SHAPE_NAMES.map((s) =>
         [s, layoutCards({ kind, rows, mode, shape: s, measure, logoFor })])), error: null };
     } catch (e) {
       return { cardsByShape: Object.fromEntries(SHAPE_NAMES.map((s) => [s, []])), error: e.message };
     }
   }
   ```
4. `CardPreview` loads the logo only when the card has one, takes `onToggleLogo`, and renders the switch. Replace the effect's `loadBackground(kind, shape).then((bg) => {...})` chain with:
   ```js
   Promise.all([loadBackground(kind, shape), card.logo ? loadLogo() : null])
     .then(([bg, logo]) => {
       if (live && ref.current) { drawCard(ref.current, card, bg, logo); setError(null); setDrawn(true); }
     })
     .catch((e) => { if (live) setError(e.message); });
   ```
   Add `onToggleLogo` to its props. Inside the `<figure>`, after the existing Download button, add:
   ```jsx
   <label className="leave">
     <input type="checkbox" checked={card.logo} onChange={() => onToggleLogo(card.logoKey)} />
     <span>Sponsor logo</span>
   </label>
   ```
5. `downloadAll` loads the logo once if any card needs it:
   ```js
   async function downloadAll(kind, shapes, cardsByShape) {
     const needLogo = shapes.some((s) => cardsByShape[s].some((c) => c.logo));
     const logo = needLogo ? await loadLogo() : null;
     for (const shape of shapes) {
       const bg = await loadBackground(kind, shape);
       for (const card of cardsByShape[shape]) {
         const canvas = document.createElement("canvas");
         drawCard(canvas, card, bg, logo);
         await downloadCanvas(canvas, card.fileName);
       }
     }
   }
   ```
6. State and load, in the main component. Beside `includeOff`: `const [noLogo, setNoLogo] = useState([]);`. In the existing `useEffect` (which runs on `today`):
   ```js
   // Pruned in storage, not just in memory, like the hand-entered results.
   const storedNoLogo = readLs(LS_NO_LOGO);
   const keptNoLogo = liveNoLogo(storedNoLogo, today);
   if (keptNoLogo.length !== storedNoLogo.length) writeLs(LS_NO_LOGO, keptNoLogo);
   setNoLogo(keptNoLogo);
   ```
7. The layout memo passes it:
   ```js
   const { cardsByShape, error: layoutError } = useMemo(
     () => layoutAll(lower, rows, mode, measure, noLogo), [lower, rows, mode, measure, noLogo]);
   ```
8. Toggle, beside `toggleVenue`:
   ```js
   function toggleLogo(key) {
     const next = noLogo.includes(key) ? noLogo.filter((x) => x !== key) : [...noLogo, key];
     setNoLogo(next);
     writeLs(LS_NO_LOGO, next);
   }
   ```
9. Pass it to every preview: `<CardPreview kind={lower} shape={shape} card={card} fontsReady={fontsReady} onToggleLogo={toggleLogo} />`.

- [ ] **Step 4: Run tests and build**

Run: `npx vitest run test/components.test.jsx && npm run build`
Expected: PASS and a clean build.

- [ ] **Step 5: Commit**

```bash
git add src/components/GraphicsTab.jsx test/components.test.jsx
git commit -m "feat: a Sponsor logo switch under each card"
```

---

### Task 5: Docs, full check and visual check

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: CLAUDE.md.** In the `cardRows.js`, `cardLayout.js`, `manualResults.js` bullet, append:

```markdown
  The Win a House Galway sponsor logo (`public/cards/winahouse-galway.png`, 800×476, refused
  at any other size) sits on a white plate at every card's foot; rows stop above it. Its
  per-card switch is keyed on the LAYOUT UNIT's date range (`logoKey`), not the card's, so
  it survives reflow and covers both shapes; `layoutCards` defaults to no logo.
```

- [ ] **Step 2: Full suite and build**

Run: `npm test && npm run build`
Expected: everything passes. Quote the summary line.

- [ ] **Step 3: Visual check.** Make a scratch Vite harness (outside `src/`, in a temp dir with its own `index.html` + `main.js` that imports `../../src/lib/cardLayout.js`, `cardCanvas.js` and the fonts). Render a fixtures and a results card in both shapes with 4 rows, logo on and off. Screenshot with headless Chrome and look at the screenshots: the plate is centred at the foot, no row overlaps it, and logo off looks as it does today. Delete the harness afterwards. Report the screenshot paths.

- [ ] **Step 4: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: the sponsor logo on the cards"
```
