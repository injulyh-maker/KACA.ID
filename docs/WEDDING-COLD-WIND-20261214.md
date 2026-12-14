# Wedding Cold Wind filter integration (2026-12-14)

Source supplied by user: `01_Wedding_Cold Wind.xmp` and `01_Wedding_Cold Wind.lrtemplate` inside `01_Wedding_Cold Wind(1).zip`.

The new `wedding-cold-wind` selection applies a camera-safe, nondestructive **OpenCV approximation** of the Adobe Camera Raw preset. Original photographs remain unchanged. It is available both as a default filter under the filter settings and as a selectable filter in the photo-session filter panel.

Source settings used:
- ToneCurvePV2012: (1,36), (60,57), (126,133), (255,255).
- ToneCurvePV2012Blue: (0,0), (122,130), (255,255).
- Saturation -5, Vibrance +17, Contrast +5.
- Highlights -10, Shadows +32, Whites -7, Blacks +19.
- Hue Green +20, Hue Aqua -2.
- Saturation Yellow -13, Green -22.
- Luminance Orange -4, Green -27, Aqua -3, Blue -18.
- Split-toning and Adobe Standard camera profile cannot be reproduced identically by OpenCV. The source preset's sharpening/noise and proprietary process version also differ.

Validation required on Windows:
1. Capture at least 6 photos and confirm that the photo tray is one scrollable horizontal row.
2. Use both the touch keyboard and physical keyboard to input `KUNTULR` and `N R N R`; confirm no letters disappear.
3. Compare Wedding Cold Wind browser preview with finalized JPG and physical print, preferably against Adobe Lightroom rendered reference.
4. Confirm original JPGs are unchanged and all other filters still render as before.
