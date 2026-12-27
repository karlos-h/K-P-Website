// Run: node --test src/lib/tiktok.test.js
import assert from "node:assert/strict";
import test from "node:test";
import { formatViews, parseViews, topByViews } from "./tiktok.js";

test("reads plain and shortened view counts", () => {
  assert.equal(parseViews("817"), 817);
  assert.equal(parseViews("131.9K"), 131900);
  assert.equal(parseViews("1.2M"), 1200000);
  assert.equal(parseViews(undefined), 0);
});

test("puts the most viewed first and drops unsafe or broken links", () => {
  const post = (id, playCount, video_url = "https://t.co/v") => ({ id, playCount, video_url, thumbnail_url: "https://t.co/i" });
  const top = topByViews([post("a", "900"), post("b", "2K"), post("c", "5M", "javascript:alert(1)"), post("d", "1K")], 2);
  assert.deepEqual(top.map((p) => p.id), ["b", "d"]);
  assert.deepEqual(topByViews(undefined, 6), []);
});

test("shortens view counts for display", () => assert.equal(formatViews(51600), "51.6K"));
