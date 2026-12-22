// test/status.test.js
import { describe, it, expect } from "vitest";
import { isOff, offStatus, offFixtures, clashes, byKickoff } from "../src/lib/status.js";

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
