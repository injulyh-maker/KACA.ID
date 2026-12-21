import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const schema = JSON.parse(fs.readFileSync(new URL("../kaca-ar-manifest-v1.schema.json", import.meta.url), "utf8"));

test("manifest schema is versioned and rejects unknown fields", () => {
  assert.equal(schema.properties.schema.const, "kaca-ar-manifest/v1");
  assert.equal(schema.additionalProperties, false);
  assert.ok(schema.required.includes("target_mind_file_id"));
  assert.ok(schema.required.includes("video_file_id"));
  assert.ok(schema.required.includes("target_aspect_ratio"));
});

test("manifest file IDs have bounded safe syntax", () => {
  const id = schema.properties.target_file_id;
  assert.equal(id.minLength, 10);
  assert.equal(id.maxLength, 200);
  assert.match(id.pattern, /^\^\[A-Za-z0-9_-/);
});

test("browser config contains no OAuth client secret or refresh token", () => {
  const config = fs.readFileSync(new URL("../config.example.js", import.meta.url), "utf8");
  assert.match(config, /driveApiKey/);
  assert.doesNotMatch(config, /client_secret|refresh_token|access_token/i);
});
