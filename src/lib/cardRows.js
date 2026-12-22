// src/lib/cardRows.js
// Pure. One fixture or result -> one card row: what to write, and which parts are bold.
//
// The rule for bold is the owner's: OUR squad and OUR score, never the opponent's. The
// side a score sits on comes from isHome (home team first, the football convention),
// never from a team letter - a wrong letter publishes every score backwards.
import { resolveTeams, fillLabelGaps } from "./teams.js";
import { venueNote } from "./announce.js";
import { opponentName } from "./opponents.js";
import { offStatus } from "./status.js";

// Labels for a card. `fixtures` must be the FULL list (both sources), never the window:
// deriveLabels shows the A/B letter only when the club runs more than one side at that
// age and gender, so resolving over a filtered subset silently renames squads. This bug
// has appeared three times. `teamIds` only fills GAPS - squads that have left the list.
export function cardLabels(fixtures, config, teamIds) {
  const { labels } = resolveTeams(fixtures ?? [], config);
  return fillLabelGaps(labels, config, teamIds);
}

const labelOf = (item, labels) => labels[item.teamId] ?? item.ourTeam;

// `hideVenue` lists fids whose "(at Venue)" the owner dropped from the CARD: the feed's
// venue can be wrong (FAI listed a home game "at Kiltullagh,") and there is no way to fix
// it upstream. Browser-only, like Leave off - the announcement and email keep the note.
export function fixtureRows(fixtures, labels, config, hideVenue) {
  const hidden = new Set(Array.isArray(hideVenue) ? hideVenue : []);
  return (fixtures ?? []).map((f) => {
    const label = labelOf(f, labels);
    const versus = f.isHome ? "v" : "@";
    const opponent = opponentName(f.opponent, config);
    const id = String(f.fid);
    const note = venueNote(f);
    const venueHidden = note !== "" && hidden.has(id);
    return {
      id,
      date: f.date,
      time: f.time,
      chip: f.time,
      segments: [
        { text: label, bold: true },
        { text: ` ${versus} ${opponent}${venueHidden ? "" : note}`, bold: false },
      ],
      meta: {
        label, versus, opponentRaw: f.opponent, opponent, score: null, editable: true,
        venueNote: note, venueHidden, offStatus: offStatus(f),
      },
    };
  });
}

export function resultRows(results, labels, config) {
  return (results ?? []).map((r) => {
    const label = labelOf(r, labels);
    // A hand-entered result is shown exactly as the owner typed it.
    const opponent = r.manual ? r.opponent : opponentName(r.opponent, config);
    const segments = r.isHome
      ? [{ text: `${label} ${r.ourScore}`, bold: true },
         { text: `-${r.theirScore} ${opponent}`, bold: false }]
      : [{ text: `${opponent} ${r.theirScore}-`, bold: false },
         { text: `${r.ourScore} ${label}`, bold: true }];
    // Results carry no kick-off time; "" sorts them by fid within a day. Hand-entered
    // ones may carry the fixture's time, which then orders them correctly.
    return {
      id: String(r.fid), date: r.date, time: r.time ?? "", chip: null, segments,
      // score is ours-first regardless of home/away: a label for the owner, not card text.
      meta: {
        label, versus: r.isHome ? "v" : "@", opponentRaw: r.opponent, opponent,
        score: `${r.ourScore}-${r.theirScore}`, editable: !r.manual,
      },
    };
  });
}

// The key a put-back is stored under: fid AND date. COMET keeps the fid when it re-dates
// a postponed game, so a bare fid would carry the owner's "put it back" for one date over
// to a later postponement on another, and that game would reach a card unchosen.
export function includeKey(row) {
  return `${row.id}|${row.date}`;
}

// The ids actually left off a card: the owner's Leave off ticks, plus every row the
// league says is off (POSTPONED) that the owner has not put back. Off is the DEFAULT so
// a postponed game cannot reach a card by accident (issue #11); `includeOff` exists
// because the league's flag can be stale. Browser-only, like Leave off.
// rows: card rows; leftOff: ids without the kind prefix; includeOff: includeKey()s.
export function cardLeaveOff(rows, leftOff, includeOff) {
  const included = new Set(Array.isArray(includeOff) ? includeOff : []);
  const off = new Set(Array.isArray(leftOff) ? leftOff : []);
  for (const row of rows ?? []) {
    if (row.meta?.offStatus && !included.has(includeKey(row))) off.add(row.id);
  }
  return [...off];
}
