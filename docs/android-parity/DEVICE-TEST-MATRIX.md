# Android device and hardware validation matrix

Fill in actual model, firmware, Android version, date, tester and evidence. Never convert "detected" into "supported" without a successful end-to-end test.

| Device class | Android/API | Camera | Printer | Test result | Evidence / notes |
|---|---|---|---|---|---|
| Phone | TBD | Built-in rear/front | Wi-Fi | Not tested | |
| Tablet | TBD | Built-in rear/front | Wi-Fi | Not tested | |
| Android kiosk/box | TBD | USB UVC | USB/OTG | Not tested | |
| Tablet + DSLR | TBD | DSLR PTP model/firmware TBD | Wi-Fi | Not tested | |
| Tablet + DSLR | TBD | Canon vendor SDK model TBD | USB/OTG | Not tested | |
| Tablet + DSLR | TBD | Nikon vendor SDK model TBD | Bluetooth printer | Not tested | |
| Tablet + DSLR | TBD | Sony vendor SDK model TBD | Network/IPP | Not tested | |

## Mandatory test sequence
1. Clean install, permission denial and permission grant.
2. Activate license, disable internet, reboot, verify offline operation and expiry behavior.
3. Capture 20 consecutive sessions with all intended slots.
4. Retake an arbitrary slot, duplicate a non-final slot, cancel and resume.
5. Disconnect/reconnect camera during preview and during capture.
6. Generate original, framed, text, GIF and Live outputs; compare pixels, dimensions, playback and memory.
7. Print one and multiple copies; verify paper fit, crop, printer acknowledgement, retry and secondary printer.
8. Disable network during upload/sync; force-stop app; restore network; verify idempotent recovery and no missing/duplicate files.
9. Rotate screen, background/foreground, lock/unlock, low-storage and low-memory conditions.
10. Record logs, screenshots, model/firmware, app build and exact reproduction steps.
