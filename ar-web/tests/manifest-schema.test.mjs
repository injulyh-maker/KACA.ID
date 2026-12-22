import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const contract = fs.readFileSync(new URL("../KACA-CLOUD-AR-API-CONTRACT.md", import.meta.url), "utf8");
const client = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
const config = fs.readFileSync(new URL("../config.example.js", import.meta.url), "utf8");
const cloud = fs.readFileSync(new URL("../../cloud_control/ar_cloud.py", import.meta.url), "utf8");
const server = fs.readFileSync(new URL("../../cloud_control/server.py", import.meta.url), "utf8");

test("WebAR and Cloud backend share the v2 manifest contract", () => {
  for (const source of [client, contract, cloud]) {
    assert.ok(source.includes("kaca-ar-manifest/v2"));
    assert.ok(source.includes("target_aspect_ratio"));
    if (source === contract || source === client || source === cloud) assert.ok(source.includes("media_asset"));
  }
  assert.ok(client.includes("/api/ar/v1/"));
  assert.ok(cloud.includes("/api/ar/v1/{ar_id}/manifest"));
});

test("WebAR media URLs are served from KACA Cloud, not Google Drive", () => {
  assert.ok(client.includes("https://kacastudio.id"));
  assert.ok(client.includes("target.mind"));
  assert.ok(client.includes("live-photo.webm"));
  assert.ok(client.includes("live-photo.mp4"));
  assert.ok(!client.includes("googleapis.com/drive"));
  assert.ok(!client.includes("driveMediaUrl"));
  assert.ok(!client.includes("driveApiKey"));
});

test("Cloud AR writes are booth-authenticated and assets are isolated", () => {
  assert.ok(cloud.includes("Depends(agent_auth)"));
  assert.ok(cloud.includes('"ar-assets"'));
  assert.ok(cloud.includes("sha256"));
  assert.ok(cloud.includes("os.replace"));
  assert.ok(cloud.includes("status='published'"));
  assert.ok(server.includes("attach_ar_cloud"));
  // The response policy lives in the isolated AR adapter and is invoked by
  // the Cloud middleware; don't pin this test to an inline assignment in server.py.
  assert.ok(server.includes("apply_cloud_response_policy("));
  assert.ok(cloud.includes("def apply_cloud_response_policy("));
  assert.ok(cloud.includes('"cross-origin" if is_public_ar else "same-origin"'));
});

test("Cloud AR publishes only complete asset sets and supports WebM ranges", () => {
  for (const asset of ["target.jpg", "target.mind", "live-photo.webm", "live-photo.mp4"]) {
    assert.ok(cloud.includes(asset));
  }
  assert.ok(cloud.includes("Content-Range"));
  assert.ok(cloud.includes("Accept-Ranges"));
  assert.ok(cloud.includes("status='published'"));
});

test("browser config contains no Google API key or OAuth credentials", () => {
  assert.ok(config.includes("cloudOrigin"));
  assert.doesNotMatch(config, /apiKey|client_secret|refresh_token|access_token/i);
});
