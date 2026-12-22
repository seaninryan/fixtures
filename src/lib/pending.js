// Pure. Games whose kick-off has passed but whose result has not arrived.
//
// Derived at READ time from the snapshot and the results store, with nothing persisted.
// The reason it works at all: the league's endpoint returns only upcoming fixtures, so
// a played game leaves the feed - but every fixture window starts at `today`, "All"
// included, so a past-dated fixture still sitting in latest.json is filtered out of the
// Fixtures tab while having no result to show under Results. That hole is about 16 hours
// wide for an evening kick-off, and this fills it.
//
// Once a run happens after the game, the fixture leaves the snapshot. The scan now
// carries such games in `snapshot.awaiting` (see awaiting.js) until their result lands,
// and the caller passes that list here as `awaiting`.
import { resultWindowRange } from "./window.js";
import { resolveTeams, fillLabelGaps } from "./teams.js";
import { squadColor } from "./squadColors.js";
import { shortDate } from "./announce.js";
import { opponentName } from "./opponents.js";
import { isOff } from "./status.js";

// How far back a pending game is still worth showing. The snapshot holds what the league
// still lists and `awaiting` holds played games the scan carries forward; this bounds a
// fixture stranded with a past date. Must agree with AWAITING_DAYS in awaiting.js.
const PENDING_WINDOW = "Last 14 days";

const HH_MM = /^\d{2}:\d{2}$/;

// String comparison throughout, which is only valid for zero-padded 24-hour times. All
// 14 distinct times in the live snapshot are strict HH:MM, but a single "9:00" would
// compare ABOVE "18:30" and make a morning game look permanently unplayed - so an
// unrecognised time falls back to the date alone. That reports not-yet-kicked-off for
// today and picks the game up tomorrow: late, never wrong.
export function hasKickedOff(fixture, now) {
  if (fixture.date < now.date) return true;
  if (fixture.date > now.date) return false;
  if (!HH_MM.test(fixture.time) || !HH_MM.test(now.time)) return false;
  return fixture.time <= now.time;
}

// `now` is {date, time} from clock.js - the club's local clock, not UTC.
// `awaiting` is the snapshots' carried list. The snapshot's copy of a fid wins: it is
// the league's current word on that game.
export function pendingFixtures(fixtures, results, now, awaiting = []) {
  // Identity is fid, never a name or a date: a result for another game on the same day
  // must not clear this one.
  const scored = new Set((results ?? []).map((r) => r.fid));
  const floor = resultWindowRange(PENDING_WINDOW, now.date).from;
  const byFid = new Map();
  for (const f of [...(awaiting ?? []), ...(fixtures ?? [])]) byFid.set(f.fid, f);
  return [...byFid.values()]
    // A postponed game is not waiting for a result - see status.js.
    .filter((f) => f.date >= floor && hasKickedOff(f, now) && !scored.has(f.fid) && !isOff(f))
    // Newest day first, then by squad so the same squad lands in the same place, then
    // fid to make the order TOTAL - the list never depends on how the caller sorted.
    // The same rule roundupLines follows.
    .sort((a, b) =>
      b.date.localeCompare(a.date) ||
      String(a.teamId).localeCompare(String(b.teamId)) ||
      String(a.fid).localeCompare(String(b.fid)));
}

// Mirrors roundupLines' shape - {kind, text, teamId, color} - so the tab renders these
// through the same swatch markup. Every line is a `pending` line carrying a colour;
// unlike the round-up there are no day or blank lines to interleave.
export function pendingLines(fixtures, results, config, now, awaiting = []) {
  const chosen = pendingFixtures(fixtures, results, now, awaiting);
  if (chosen.length === 0) return [];

  // Resolved over EVERY fixture, never over `chosen`. deriveLabels shows the A/B letter
  // only when the club runs more than one side at that age and gender, so resolving over
  // a one-game pending list silently renames "U14A Boys" to "U14 Boys". The pending list
  // is a filtered subset and therefore exactly the shape that causes this. It has
  // happened three times. NEVER pass `chosen` here.
  const { labels } = resolveTeams(fixtures ?? [], config);
  // An awaiting game's squad may have left the fixture list entirely (its last game of
  // the season). Config still names it - see fillLabelGaps. Never resolve over `chosen`.
  fillLabelGaps(labels, config, chosen.map((f) => f.teamId));

  return chosen.map((f) => ({
    kind: "pending",
    // v / @ and the date format both come from announce.js, so a pending line and a
    // fixture line read the same way.
    text: `${labels[f.teamId] ?? f.ourTeam} ${f.isHome ? "v" : "@"} ${opponentName(f.opponent, config)}` +
      ` — ${shortDate(f.date)}, ${f.time}`,
    teamId: f.teamId,
    color: squadColor(f.teamId, config).bg,
  }));
}
