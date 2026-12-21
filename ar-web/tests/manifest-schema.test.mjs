import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const contract = fs.readFileSync(new URL("../KACA-CLOUD-AR-API-CONTRACT.md", import.meta.url), "utf8");
const client = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
const config = fs.readFileSync(new URL("../config.example.js", import.meta.url), "utf8");

test("WebAR uses the versioned KACA Cloud manifest contract", () => {
  assert.match(client, /kaca-ar-manifest\\/v2/);
  assert.match(client, /target_aspect_ratio/);
  assert.match(client, /api\\/ar\\/v1\\/.*\\/manifest/);
  assert.match(contract, /kaca-ar-manifest\\/v2/);
});

test("WebAR media URLs are served from KACA Cloud, not Google Drive", () => {
  assert.match(client, /https:\\/\\/kacastudio\\.id/);
  assert.match(client, /target\\.mind/);
  assert.match(client, /live-photo\\.mp4/);
  assert.doesNotMatch(client, /googleapis\\.com\\/drive|driveMediaUrl|driveApiKey/);
});

test("browser config contains no Google API key or OAuth credentials", () => {
  assert.match(config, /cloudOrigin/);
  assert.doesNotMatch(config, /apiKey|client_secret|refresh_token|access_token/i);
});
