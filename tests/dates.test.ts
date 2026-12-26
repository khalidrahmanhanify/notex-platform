/**
 * Studio's date fields (apps/studio/src/dates.ts): what someone types becomes
 * a plain day, "YYYY-MM-DD", never shifted by a timezone.
 *
 *   pnpm test
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { dateToDay, dayToDate, parseDay, prettyDay } from "../apps/studio/src/dates.ts";

const now = new Date(2026, 11, 26);

test("a date can be typed the ways people write them", () => {
  for (const typed of ["2026-08-24", "24/8/2026", "24.08.2026", "24-8-2026", "24 Aug 2026", "24 august 2026", "Aug 24, 2026", " 24  aug  2026 "]) {
    assert.equal(parseDay(typed, now), "2026-08-24", typed);
  }
});

test("without a year it is this year's, and a two-digit year is this century's", () => {
  assert.equal(parseDay("24 aug", now), "2026-08-24");
  assert.equal(parseDay("24/8", now), "2026-08-24");
  assert.equal(parseDay("24/8/25", now), "2025-08-24");
});

test("today and yesterday are understood", () => {
  assert.equal(parseDay("today", now), "2026-12-26");
  assert.equal(parseDay("Yesterday", now), "2026-12-25");
});

test("something that isn't a day is refused, not guessed", () => {
  for (const typed of ["", "soon", "31/2/2026", "2026-13-01", "24 foo 2026", "0/8/2026", "99"]) {
    assert.equal(parseDay(typed, now), null, typed);
  }
});

test("a day goes to the calendar and back unchanged, whatever the timezone", () => {
  for (const day of ["2026-01-01", "2026-03-21", "2026-12-31", "2024-02-29"]) assert.equal(dateToDay(dayToDate(day)!), day);
  assert.equal(dayToDate(""), undefined);
  assert.equal(prettyDay("2026-08-24"), "24 Aug 2026");
  assert.equal(prettyDay(""), "");
});
