// Run: node --test src/lib/events.test.js
import assert from "node:assert/strict";
import test from "node:test";
import { pickPoster, splitEvents } from "./events.js";

const show = (title, status, sort_date, extra = {}) => ({ title, status, sort_date, date: "", location: "Sin", ...extra });

test("keeps the next show out of the upcoming list and orders both lists", () => {
  const { next, upcoming, past } = splitEvents([
    show("later", "upcoming", "2027-03-01"), show("undated", "upcoming", null), show("next", "upcoming", "2027-01-01"),
    show("old", "past", "2026-01-01"), show("recent", "past", "2026-12-01"),
  ]);
  assert.equal(next.title, "next");
  assert.deepEqual(upcoming.map((e) => e.title), ["later", "undated"]);
  assert.deepEqual(past.map((e) => e.title), ["recent", "old"]);
  assert.equal(splitEvents([]).next, null);
});

test("prefers a photo from the same venue, with its photographer", () => {
  const past = [show("Sin", "past", "2026-05-01", { photographer_name: "Sam" }), show("Core", "past", "2026-06-01", { location: "Core" })];
  const galleries = [
    { event_name: "Core", event_date: "2026-06-01", cover: { photo_url: "core.jpg" } },
    { event_name: "Sin", event_date: "2026-05-01", cover: { photo_url: "sin.jpg" } },
  ];
  assert.deepEqual(pickPoster({ location: "Sin" }, past, galleries), { url: "sin.jpg", credit: "Sam" });
  assert.deepEqual(pickPoster({ location: "New venue" }, past, galleries), { url: "core.jpg", credit: null });
  assert.equal(pickPoster({ location: "Sin" }, past, []), null);
});

test("does not mix up two shows on the same date", () => {
  const past = [show("Sin", "past", "2026-03-21"), show("Kong", "past", "2026-03-21", { location: "Kong" })];
  const galleries = [
    { event_name: "Kong", event_date: "2026-03-21", cover: { photo_url: "kong.jpg" } },
    { event_name: "Sin", event_date: "2026-03-21", cover: { photo_url: "sin.jpg" } },
  ];
  assert.equal(pickPoster({ location: "Sin" }, past, galleries).url, "sin.jpg");
});
