# Android release gates

## Internal debug build
- Static source checks pass.
- Gradle debug APK builds.
- No secrets or signing credentials are embedded.
- Unsupported hardware/features are clearly labelled.

## Candidate release
- Every feature in the parity matrix has an implementation and an acceptance test, or is explicitly documented as a product limitation.
- Camera and printer combinations in the supported-device list have physical pass evidence.
- Repeated-session, lifecycle, memory, storage and offline-sync tests pass.
- Cloud APIs use HTTPS and enforce the same authorization and booth boundaries as Windows.
- Print completion is based on driver/service acknowledgement; retries are idempotent.
- Media upload retries do not duplicate or lose files.
- License verification, expiry, clock rollback and device binding pass.
- App permissions follow least privilege; WebView bridge exposes only validated methods and trusted local content.
- Crash and diagnostic logs do not expose passwords, license secrets, tokens or private images.

## Public release
- Protected release keystore and signing configuration.
- VersionCode/versionName incremented and displayed correctly.
- Signed APK/AAB verified; install/update/rollback tested.
- Privacy notice, support instructions and device compatibility list published.
- Debug artifacts are never described as production releases.

A successful GitHub Actions build is a compile/static-check result only, not hardware certification.
