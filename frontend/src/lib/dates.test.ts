import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { formatDate, formatDateTime, formatShortDate, setTeamTimeZone, todayIso } from "./dates";

afterEach(() => {
  vi.unstubAllEnvs();
});

const ZONES = ["America/Los_Angeles", "America/New_York", "UTC", "Asia/Tokyo", "Asia/Kolkata", "Pacific/Auckland"];

describe("plain dates", () => {
  it("read as written", () => {
    expect(formatDate("2026-10-31")).toBe("Oct 31, 2026");
    expect(formatShortDate("2026-10-31")).toBe("Oct 31");
  });

  it.each(ZONES)("don't shift near midnight in %s", (zone) => {
    vi.stubEnv("TZ", zone);
    expect(formatDate("2026-01-01")).toBe("Jan 1, 2026");
    expect(formatDate("2026-12-31")).toBe("Dec 31, 2026");
  });
});

describe("times", () => {
  it("show as local time", () => {
    vi.stubEnv("TZ", "America/New_York");
    expect(formatDateTime("2026-10-31T19:20:00Z")).toBe("Oct 31, 3:20 PM");
  });

  it("show as local time on the other side of the world", () => {
    vi.stubEnv("TZ", "Asia/Tokyo");
    expect(formatDateTime("2026-10-31T19:20:00Z")).toBe("Nov 1, 4:20 AM");
  });
});

describe("todayIso", () => {
  describe.each(["Asia/Tokyo", "America/Los_Angeles", "UTC"])("with the browser in %s", (zone) => {
    beforeEach(() => {
      vi.stubEnv("TZ", zone);
      setTeamTimeZone("America/New_York");
    });

    it.each([
      ["2026-11-01T03:00:00Z", "2026-10-31"],
      ["2026-11-01T03:59:59Z", "2026-10-31"],
      ["2026-11-01T04:00:00Z", "2026-11-01"],
      ["2026-11-02T04:59:59Z", "2026-11-01"], // The clocks have gone back, so midnight is an hour later.
      ["2026-11-02T05:00:00Z", "2026-11-02"],
      ["2027-01-01T04:59:59Z", "2026-12-31"],
      ["2027-03-15T03:59:59Z", "2027-03-14"], // And forward again.
      ["2027-03-15T04:00:00Z", "2027-03-15"],
    ])("at %s is %s, the team's date", (now, today) => {
      expect(todayIso(new Date(now))).toBe(today);
    });
  });

  it("follows whichever zone the backend names", () => {
    setTeamTimeZone("Asia/Tokyo");
    expect(todayIso(new Date("2026-11-01T03:00:00Z"))).toBe("2026-11-01");
    expect(todayIso(new Date("2026-11-01T15:00:00Z"))).toBe("2026-11-02");
  });

  it("is the browser's own date until the team's zone is known", async () => {
    vi.resetModules();
    const fresh = await import("./dates");
    vi.stubEnv("TZ", "America/Los_Angeles");
    expect(fresh.todayIso(new Date("2026-11-01T06:00:00Z"))).toBe("2026-10-31");
  });
});
