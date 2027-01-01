import test from "node:test";
import assert from "node:assert/strict";
import { createId } from "../lib/id.ts";

test("creates valid room IDs", () => {
  const pattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  assert.match(createId(), pattern);
  assert.notEqual(createId(), createId());
});
