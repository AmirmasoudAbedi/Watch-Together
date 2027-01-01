import test from "node:test";
import assert from "node:assert/strict";
import { parseVideo, validPlayback, position } from "../lib/video.ts";

test("recognizes supported video links", () => {
  for (const url of [
    "https://www.youtube.com/watch?v=abcdefghijk",
    "https://youtu.be/abcdefghijk",
    "https://youtube.com/shorts/abcdefghijk",
    "https://www.youtube.com/embed/abcdefghijk",
  ]) assert.deepEqual(parseVideo(url), { kind: "youtube", url: "abcdefghijk" });
  assert.deepEqual(parseVideo("https://example.com/movie.webm?token=abc"), {
    kind: "file", url: "https://example.com/movie.webm?token=abc",
  });
  assert.equal(parseVideo("https://example.com/movie.MP4")?.kind, "file");
  assert.deepEqual(parseVideo("https://example.com/movie.MKV?token=abc"), {
    kind: "file", url: "https://example.com/movie.MKV?token=abc",
  });
});

test("rejects unsupported or malformed links", () => {
  for (const url of ["hello", "javascript:alert(1)", "https://example.com/page",
    "https://youtube.com/watch?v=short", "https://user:pass@example.com/movie.mp4"]) {
    assert.equal(parseVideo(url), null);
  }
});

test("validates snapshots and advances playing positions", () => {
  const state = { source: { kind: "youtube", url: "abcdefghijk" }, playing: true,
    time: 12, at: Date.now() - 2000, revision: 1 };
  assert.equal(validPlayback(state), true);
  assert.equal(validPlayback({ ...state, time: -1 }), false);
  assert.equal(validPlayback({ ...state, source: { kind: "file", url: "javascript:bad" } }), false);
  assert.ok(position(state) >= 14 && position(state) < 15);
  assert.equal(position({ ...state, playing: false }), 12);
});
