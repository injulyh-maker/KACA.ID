# Android feature parity matrix

Status meanings:
- **implemented_partial**: some code exists, but not Windows parity or not verified on all target devices.
- **planned**: implementation and acceptance tests remain.
- **hardware_validation**: code path exists; physical device/model validation is mandatory.
- **not_supported_yet**: no equivalent Android implementation verified.
- **shared_cloud_dependency**: relies on existing Cloud API; Android end-to-end contract still needs verification.

| Domain | Feature | Current status | Required acceptance |
|---|---|---|---|
| Operator UI | Windows visual shell / responsive Android layout | implemented_partial | Compare all menus on phone/tablet portrait/landscape |
| Operator UI | Dashboard, navigation, settings | implemented_partial | No missing Windows settings or dead controls |
| Licensing | Device-bound offline Ed25519 license | implemented_partial | Cloud activation, expiry, clock rollback and device transfer tests |
| Sessions | Session lifecycle, timer, slots, retake, duplicate arbitrary slot | not_supported_yet | Match Windows state transitions and persistence |
| Events | Event setup and per-event configuration | not_supported_yet | CRUD, reopen, recover and validate |
| Frames | Multi-slot layouts, frame library and preview | implemented_partial | PNG/JPG assets, alpha, scaling and multi-frame golden tests |
| Camera | Built-in Android camera | implemented_partial | CameraX/Camera2 preview, select, focus, exposure, reconnect |
| Camera | DSLR standard USB PTP capture | hardware_validation | Test supported models/firmware; unsupported models fail safely |
| Camera | DSLR vendor control / Live View / settings | not_supported_yet | Per-vendor SDK approval and hardware validation |
| Media | Original high-resolution photo | implemented_partial | Preserve source dimensions and EXIF policy |
| Media | Filter, text overlay and final composition | not_supported_yet | Match Windows output with golden-image tests |
| Media | GIF | not_supported_yet | Frame timing, size, playback and memory tests |
| Media | Live Photo WebM/video | not_supported_yet | Capture, encode, upload, playback and lifecycle tests |
| Output | QR and share page | not_supported_yet | Link available at correct stage; all media downloadable |
| Printing | Android Print Framework PDF | implemented_partial | Driver, paper size, crop/fit and completion state |
| Printing | USB/OTG direct printer | hardware_validation | Vendor driver/SDK or supported print service |
| Printing | Wi-Fi/LAN/IPP | hardware_validation | Discovery, auth, media selection and job status |
| Printing | Bluetooth printer | hardware_validation | Vendor protocol/SDK and job status |
| Printing | Primary + secondary auto-print queue | not_supported_yet | Independent acknowledgements, retries and no duplicate billing |
| Business | QRIS, voucher, discounts and payment flow | not_supported_yet | Match Windows and Cloud transaction rules |
| Cloud | Session metadata sync | implemented_partial | Idempotent sync, no data loss on interrupted response |
| Cloud | Original/final/GIF/Live media upload | not_supported_yet | Resumable upload, checksums, retry and retention |
| Cloud | Reports, archive and booth controls | shared_cloud_dependency | Verify authorized APIs and Android UI parity |
| Reliability | Recovery after repeated sessions / app lifecycle | not_supported_yet | 20+ consecutive sessions and process recreation |
| Release | Signed APK/AAB, update and rollback | not_supported_yet | Protected signing and release rehearsal |

No item marked hardware_validation is certified until the matrix contains a dated physical test result.
