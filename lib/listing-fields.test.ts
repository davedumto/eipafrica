import { describe, expect, it } from "vitest";
import { buildListingQueryString, formatUrgency, validateTimeFields } from "./listing-fields";

describe("formatUrgency", () => {
  // Local noon avoids any timezone pushing a date-only comparison across a
  // day boundary, which a UTC midnight/late-evening timestamp could do.
  const now = new Date(2026, 5, 15, 12, 0, 0);
  function at(daysFromNow: number): Date {
    return new Date(2026, 5, 15 + daysFromNow, 12, 0, 0);
  }

  it("returns null when there is no deadline", () => {
    expect(formatUrgency(null, now)).toBeNull();
  });

  it("flags a past deadline as overdue", () => {
    expect(formatUrgency(at(-5), now)).toEqual({ label: "Closed", level: "overdue" });
  });

  it("flags today as urgent", () => {
    expect(formatUrgency(at(0), now)).toEqual({ label: "Closes today", level: "urgent" });
  });

  it("flags tomorrow as urgent", () => {
    expect(formatUrgency(at(1), now)).toEqual({ label: "Closes tomorrow", level: "urgent" });
  });

  it("flags 3 days out as urgent", () => {
    expect(formatUrgency(at(3), now)).toEqual({ label: "Closes in 3 days", level: "urgent" });
  });

  it("flags 4 to 14 days out as soon", () => {
    expect(formatUrgency(at(4), now)).toEqual({ label: "Closes in 4 days", level: "soon" });
    expect(formatUrgency(at(14), now)).toEqual({ label: "Closes in 14 days", level: "soon" });
  });

  it("flags beyond 14 days as normal", () => {
    expect(formatUrgency(at(15), now)).toEqual({ label: "Closes in 15 days", level: "normal" });
  });
});

describe("validateTimeFields", () => {
  it("passes when nothing is required and all fields are empty", () => {
    expect(
      validateTimeFields({}, { startDate: null, deadlineAt: null, durationDays: null }),
    ).toBeNull();
  });

  it("rejects a missing required field", () => {
    const error = validateTimeFields(
      { deadlineAt: "required" },
      { startDate: null, deadlineAt: null, durationDays: null },
    );
    expect(error).toMatch(/End date \/ deadline/);
  });

  it("passes when a required field is present", () => {
    expect(
      validateTimeFields(
        { deadlineAt: "required" },
        { startDate: null, deadlineAt: "2026-07-01T00:00:00Z", durationDays: null },
      ),
    ).toBeNull();
  });

  it("rejects a start date after the end date", () => {
    const error = validateTimeFields(
      {},
      { startDate: "2026-07-10T00:00:00Z", deadlineAt: "2026-07-01T00:00:00Z", durationDays: null },
    );
    expect(error).toMatch(/Start date must be before/);
  });

  it("passes when start date is before the end date", () => {
    expect(
      validateTimeFields(
        {},
        { startDate: "2026-07-01T00:00:00Z", deadlineAt: "2026-07-10T00:00:00Z", durationDays: 5 },
      ),
    ).toBeNull();
  });
});

describe("buildListingQueryString", () => {
  const base = {
    q: "solar",
    type: ["tender-procurement-request"],
    sector: [],
    country: ["NG", "KE"],
    stage: [],
    sort: "closing",
  };

  it("round-trips single- and multi-value params", () => {
    const qs = buildListingQueryString(base);
    const params = new URLSearchParams(qs.slice(1));
    expect(params.get("q")).toBe("solar");
    expect(params.get("sort")).toBe("closing");
    expect(params.getAll("type")).toEqual(["tender-procurement-request"]);
    expect(params.getAll("country")).toEqual(["NG", "KE"]);
  });

  it("omits sort when it is the default 'newest'", () => {
    const qs = buildListingQueryString({ ...base, sort: "newest" });
    expect(qs).not.toContain("sort=");
  });

  it("toggling a value already present removes only that value", () => {
    const qs = buildListingQueryString(base, { toggle: { key: "country", value: "NG" } });
    const params = new URLSearchParams(qs.slice(1));
    expect(params.getAll("country")).toEqual(["KE"]);
  });

  it("toggling a value not present adds it without touching other multi-value params", () => {
    const qs = buildListingQueryString(base, { toggle: { key: "type", value: "asset-for-sale" } });
    const params = new URLSearchParams(qs.slice(1));
    expect(params.getAll("type")).toEqual(["tender-procurement-request", "asset-for-sale"]);
    expect(params.getAll("country")).toEqual(["NG", "KE"]);
  });

  it("overrides clear a single-value param when set to undefined", () => {
    const qs = buildListingQueryString(base, { overrides: { q: undefined } });
    const params = new URLSearchParams(qs.slice(1));
    expect(params.has("q")).toBe(false);
  });
});
