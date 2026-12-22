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

import { windowPredicate } from "./window.js";

const isFai = (fixture) => String(fixture?.fid ?? "").startsWith("fai:");

// -> the league's own word for why the game is off, "" when it is on.
export function offStatus(fixture) {
  if (!fixture || !isFai(fixture)) return "";
  return String(fixture.comment ?? "").trim();
}

export function isOff(fixture) {
  return offStatus(fixture) !== "";
}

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
