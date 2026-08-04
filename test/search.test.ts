// Unit tests for the pure FTS5 query-building helper in src/search.ts.
// No db access, no model download.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildFtsMatchQuery } from "../src/search.js";

test("single term is quoted", () => {
  assert.equal(buildFtsMatchQuery("vector"), '"vector"');
});

test("multiple terms are quoted and OR-combined", () => {
  assert.equal(buildFtsMatchQuery("vector search"), '"vector" OR "search"');
});

test("extra whitespace between terms is collapsed", () => {
  assert.equal(buildFtsMatchQuery("vector    search"), '"vector" OR "search"');
});

test("double quotes inside a term are stripped so FTS5 syntax stays valid", () => {
  assert.equal(buildFtsMatchQuery('say "hello"'), '"say" OR "hello"');
});

test("empty string produces an empty match expression", () => {
  assert.equal(buildFtsMatchQuery(""), "");
});

test("whitespace-only string produces an empty match expression", () => {
  assert.equal(buildFtsMatchQuery("   "), "");
});
