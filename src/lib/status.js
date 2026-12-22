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
