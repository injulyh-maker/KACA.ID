import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const contract = fs.readFileSync(new URL("../KACA-CLOUD-AR-API-CONTRACT.md", import.meta.url), "utf8");
const client = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
const config = fs.readFileSync(new URL("../config.example.js", import.meta.url), "utf8");

test("WebAR uses the versioned KACA Cloud manifest contract", () => {
  assert.ok(client.includes("kaca-ar-manifest/v2"));
  assert.ok(client.includes("target_aspect_ratio"));
  assert.ok(client.includes("/api/ar/v1/"));
  assert.ok(contract.includes("kaca-ar-manifest/v2"));
});

test("WebAR media URLs are served from KACA Cloud, not Google Drive", () => {
  assert.ok(client.includes("https://kacastudio.id"));
  assert.ok(client.includes("target.mind"));
  assert.ok(client.includes("live-photo.mp4"));
  assert.ok(!client.includes("googleapis.com/drive"));
  assert.ok(!client.includes("driveMediaUrl"));
  assert.ok(!client.includes("driveApiKey"));
});

test("browser config contains no Google API key or OAuth credentials", () => {
  assert.ok(config.includes("cloudOrigin"));
  assert.doesNotMatch(config, /apiKey|client_secret|refresh_token|access_token/i);
});
