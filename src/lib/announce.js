// Pure. The club's announcement text.
//
// Imported by BOTH the site and scripts/check.mjs, so what you copy out of the app and
// what an email quotes can never drift apart.
import { windowPredicate, windowRange } from "./window.js";
import { resolveTeams } from "./teams.js";
import { squadColor } from "./squadColors.js";
import { opponentName } from "./opponents.js";
import { isOff, byKickoff } from "./status.js";

export const CLUB_TITLE = "CRAUGHWELL UNITED";
export const HOME_VENUE = "Craughwell";


const DAYS = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
const DAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE",
  "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const asDate = (iso) => new Date(`${iso}T00:00:00Z`);

// "2026-08-29" -> "SATURDAY 29 AUGUST"
function dayHeading(iso) {
  const d = asDate(iso);
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

// "2026-08-29" -> "Sat 29 Aug"
//
// Exported for pending.js, which prints the same format. One builder, so the two
// cannot drift. Date is applied only to a date-only string in UTC - never to a
// kick-off, which would move it by an hour for half the year.
export function shortDate(iso) {
  const d = asDate(iso);
  return `${DAYS_SHORT[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS_SHORT[d.getUTCMonth()]}`;
}

// v / @ already tells you whose ground it is. The ground is only worth naming when a
// HOME game is somewhere other than home - the case that actually strands people.
// Exported so the social cards apply the identical rule.
export function venueNote(fixture) {
  return fixture.isHome && fixture.venue && fixture.venue !== HOME_VENUE
    ? ` (at ${fixture.venue})`
    : "";
}

// `config` supplies opponent renames; without it names are still cleaned by default.
export function formatFixtureLine(fixture, labels, config) {
  const label = labels[fixture.teamId] ?? fixture.ourTeam;
  const versus = fixture.isHome ? "v" : "@";
  // No leading whitespace. This text gets pasted into WhatsApp and Facebook, where an
  // indented line can be treated as preformatted and is a nuisance to strip on a phone.
  // The site indents fixture lines in CSS instead, so the look survives and the copy is
  // clean. The gap between the time and the squad is alignment, not indentation.
  return `${fixture.time}  ${label} ${versus} ${opponentName(fixture.opponent, config)}${venueNote(fixture)}`;
}

// The announcement as a list of lines, one entry per rendered line.
//
// The site renders these so it can put a squad's colour BESIDE a fixture rather than
// inside it: a swatch in the gutter is not text, so it cannot be copied into a WhatsApp
// message as a stray emoji. `announce()` below is just these lines joined, which is what
// keeps the copied text and the emailed text from ever drifting apart - there is one
// builder, not two.
//
// Line kinds: title | subtitle | blank | day | fixture | note.
// Only a `fixture` line carries `teamId` and `color`.
export function announceLines(fixtures, config, windowName, today) {
  const all = fixtures ?? [];
  const inWindow = windowPredicate(windowName, today);
  const { from, to } = windowRange(windowName, today);
  const chosen = all
    .filter(inWindow)
    // A game the league says is not going ahead (POSTPONED) is never announced - see
    // status.js. The Fixtures tab lists what was left out, so nothing vanishes silently.
    // Labels below still resolve over `all`, off games included.
    .filter((f) => !isOff(f))
    // byKickoff's fid tiebreak makes the order TOTAL, so the announcement never depends
    // on how the caller happened to sort.
    .sort(byKickoff);

  const lines = [
    { kind: "title", text: CLUB_TITLE },
    {
      kind: "subtitle",
      text: windowName === "All"
        ? "All upcoming fixtures"
        : `${shortDate(from)} - ${shortDate(to)}`,
    },
  ];

  if (chosen.length === 0) {
    lines.push({ kind: "blank", text: "" });
    lines.push({ kind: "note", text: "No fixtures in this window." });
    return lines;
  }

  // Resolved over EVERY fixture, not just the windowed ones: deriveLabels decides
  // whether to show the A/B letter by counting the club's squads at that age and
  // gender, and that count must not change with the window.
  const { labels } = resolveTeams(all, config);

  // ONE chronological list, both sources interleaved. The reader is a club member
  // pasting this into a WhatsApp group: which back-end system a fixture came from is
  // plumbing, and a Saturday reads better as a Saturday than as two of them.
  //
  // `labels` above came from resolveTeams over the whole union, and that is load-bearing
  // however these lines are grouped: deriveLabels decides whether to show the A/B letter
  // by COUNTING the club's squads at that age and gender in the list it is given, so
  // announcing each source separately would silently rename "U14A Boys" to "U14 Boys".
  // That bug has appeared three times here. Keep this ONE announceLines call over the
  // union - never one call per source.
  let currentDay = null;
  for (const fixture of chosen) {
    if (fixture.date !== currentDay) {
      currentDay = fixture.date;
      lines.push({ kind: "blank", text: "" });
      lines.push({ kind: "day", text: dayHeading(currentDay) });
    }
    lines.push({
      kind: "fixture",
      text: formatFixtureLine(fixture, labels, config),
      teamId: fixture.teamId,
      color: squadColor(fixture.teamId, config).bg,
    });
  }

  return lines;
}

// The plain text: what Copy puts on the clipboard and what the alert email quotes.
export function announce(fixtures, config, windowName, today) {
  return announceLines(fixtures, config, windowName, today)
    .map((line) => line.text)
    .join("\n");
}
