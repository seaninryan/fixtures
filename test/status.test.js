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
