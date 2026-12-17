# Phase 3 — Flexible frame photo editor

## Scope
Implement photo placement controls for the uploaded transparent PNG frame without changing the frame asset itself or the Windows application.

## Operator controls
- Photo zoom/scale: 50–200%, default 100%.
- Horizontal offset: -50 to +50, default 0.
- Vertical offset: -50 to +50, default 0.
- Reset placement and save placement.
- Values are persisted locally on the Android tablet and passed through the validated native bridge.

## Rendering contract
- Preserve the captured source/original photo unchanged.
- Render the transformed photo beneath the transparent PNG frame.
- Keep the output canvas dimensions and aspect ratio unchanged.
- Clamp all values on both JavaScript and Kotlin sides.
- Default settings must reproduce current output (100% scale, 0 horizontal, 0 vertical).
- Do not apply collage-slot zoom/pan settings to the single-photo frame editor; these are separate controls.

## Acceptance tests
1. Default settings produce the same framing as the current Android baseline.
2. Zoom in/out changes only the rendered result, not the saved original.
3. Horizontal and vertical movement work independently and remain clamped.
4. Frame PNG remains fixed above the photo and preserves alpha transparency.
5. Reset restores exact defaults; saved values survive app restart.
6. Missing frame, invalid PNG, malformed values and low-memory failures do not crash the session.
7. Verify portrait and landscape sources, then compare exported JPEG dimensions and EXIF/orientation behavior.

## Release gate
Static checks and debug APK build are necessary but not sufficient. Validate output on an actual Android device before marking Phase 3 complete. Keep Windows Build #672 untouched.