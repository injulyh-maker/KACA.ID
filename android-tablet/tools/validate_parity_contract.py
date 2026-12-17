#!/usr/bin/env python3
"""Validate the Android runtime contract against the current native adapter baseline.

This is a contract/source sanity check, not a claim of hardware compatibility.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
contract_path = ROOT / "shared-contracts/android-runtime-v1.json"
contract = json.loads(contract_path.read_text(encoding="utf-8"))

assert contract["contract"] == "kaca.android.runtime"
assert contract["version"] == 1
assert contract["principles"]["hardwareCapabilitiesMustBeReported"] is True
assert contract["principles"]["unsupportedFeaturesMustFailExplicitly"] is True
assert contract["principles"]["neverClaimPrintCompletedBeforeDriverAcknowledgement"] is True

session = contract["session"]
assert {"session_id", "booth_id", "created_at", "status", "photo_slots"} <= set(session["required"])
assert len(session["statuses"]) == len(set(session["statuses"]))

media = contract["media"]
assert {"media_id", "session_id", "kind", "mime_type", "uri", "created_at"} <= set(media["required"])
assert set(media["kinds"]) == {"original", "framed", "text_render", "gif", "live_video"}

printing = contract["printJob"]
assert printing["acknowledgementRequiredForCompleted"] is True
assert printing["primaryAndSecondaryAreIndependentJobs"] is True
assert "completed" in printing["statuses"] and "failed" in printing["statuses"]

sync = contract["sync"]
assert sync["idempotencyKey"] == "operation_id"
assert sync["deletePendingOnlyAfterServerAcknowledgement"] is True

# Ensure that the currently advertised native capabilities have concrete source anchors.
main = (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/MainActivity.java").read_text(encoding="utf-8")
tablet = (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/TabletActivity.java").read_text(encoding="utf-8")
ptp = (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/UsbPtpCamera.java").read_text(encoding="utf-8")
printer = (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/AndroidPhotoPrinter.java").read_text(encoding="utf-8")
gallery = (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/CloudGalleryUploader.java").read_text(encoding="utf-8")
ui = (ROOT / "android-tablet/ui/android-ui.js").read_text(encoding="utf-8")
css = (ROOT / "android-tablet/ui/android-ui.css").read_text(encoding="utf-8")

checks = {
    "Android package includes the Windows Neo Blue theme and motion assets": (ROOT / "android-tablet/app/src/main/assets/www/neo-blue.css").is_file() and (ROOT / "android-tablet/app/src/main/assets/www/modern-ui-motion.js").is_file() and 'class="kaca-neo-blue"' in (ROOT / "android-tablet/app/src/main/assets/www/index.html").read_text(encoding="utf-8") and 'operator_gallery.js' not in (ROOT / "android-tablet/app/src/main/assets/www/index.html").read_text(encoding="utf-8"),
    "Android footer reads installed package version": "appVersion()" in tablet and "native?.appVersion?.()" in ui and "v0.9.97 Android early Cloud preview beta" not in ui,
    "device-bound offline license": "verifiedLicense()" in main and "Ed25519" in main,
    "Android activation stage diagnostics and Cloud-signed Ed25519 flow": "Cloud signs the offline Ed25519 license" in main and "activationResult(boolean ok,String detail)" in main and "KeyPairGenerator" not in main,
    "activation failure always re-enables the UI action": "Aktivasi gagal pada tahap" in main and "onActivation:(ok,msg)=>{const b=$('#licenseActivate');if(b)b.disabled=false;" in ui,
    "Android camera capture intent": "MediaStore.ACTION_IMAGE_CAPTURE" in main,
    "CameraX Live Photo dependencies": all(name in (ROOT / "android-tablet/app/build.gradle").read_text(encoding="utf-8") for name in ("camera-core:1.4.2", "camera-camera2:1.4.2", "camera-lifecycle:1.4.2", "camera-video:1.4.2", "camera-view:1.4.2")),
    "CameraX paired Live Photo capture screen": "class AndroidLivePhotoActivity" in (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/AndroidLivePhotoActivity.java").read_text(encoding="utf-8") and "camera.startRecording" in (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/AndroidLivePhotoActivity.java").read_text(encoding="utf-8") and "camera.takePicture" in (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/AndroidLivePhotoActivity.java").read_text(encoding="utf-8"),
    "CameraX gracefully falls back to still capture": "configureCamera(false)" in (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/AndroidLivePhotoActivity.java").read_text(encoding="utf-8") and "if (!liveVideoSupported)" in (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/AndroidLivePhotoActivity.java").read_text(encoding="utf-8") and 'pendingLiveVideoUri=(live==null||live.isEmpty())?null:Uri.parse(live)' in tablet,
    "Live Photo records a bounded silent clip": "LIVE_CLIP_MILLIS = 2200L" in (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/AndroidLivePhotoActivity.java").read_text(encoding="utf-8") and "AudioConfig.AUDIO_DISABLED" in (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/AndroidLivePhotoActivity.java").read_text(encoding="utf-8"),
    "Live Photo camera respects front/back setting": 'cameraFacing:settings.cameraFacing||"user"' in ui and 'putString("camera_facing",cameraFacing)' in tablet and '"user".equalsIgnoreCase(facing)' in (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/AndroidLivePhotoActivity.java").read_text(encoding="utf-8"),
    "Live Photo failed video is cleaned up": 'getContentResolver().delete(finalizedUri, null, null)' in (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/AndroidLivePhotoActivity.java").read_text(encoding="utf-8"),
    "Live Photo cannot be cancelled mid-write": "captureInProgress" in (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/AndroidLivePhotoActivity.java").read_text(encoding="utf-8") and "Tunggu sampai foto dan klip Live Photo selesai disimpan." in (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/AndroidLivePhotoActivity.java").read_text(encoding="utf-8"),
    "CameraX mirror preview preference is applied": 'getSharedPreferences("kaca_tablet", MODE_PRIVATE).getBoolean("mirror_preview", false)' in (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/AndroidLivePhotoActivity.java").read_text(encoding="utf-8") and 'mirrorPreview:!!settings.mirrorPreview' in ui,
    "Native config accepts bounded photo text and camera settings": "raw.length()>600" in tablet and 'cameraFacing:settings.cameraFacing||"user"' in ui,
    "Live Photo camera screen is registered": 'android:name=".AndroidLivePhotoActivity"' in (ROOT / "android-tablet/app/src/main/AndroidManifest.xml").read_text(encoding="utf-8"),
    "Live Photo availability is surfaced to session UI": "livePhotoAvailable=pendingLiveVideoUri!=null" in tablet and "onPhotoReady:async(base64,originalUri,mediaUri,livePhotoAvailable)" in ui and "slot.livePhotoAvailable=!!livePhotoAvailable" in ui,
    "Live Photo capture integrated with licensed Android flow": "LIVE_PHOTO_REQUEST" in tablet and "new Intent(this,AndroidLivePhotoActivity.class)" in tablet and "pendingLiveVideoUri=(live==null||live.isEmpty())?null:Uri.parse(live)" in tablet,
    "Live Photo MP4 is paired with photo session metadata": "pendingLiveVideoUri.toString()" in main and '"live_video_uri"' in main and '"live_video_mime_type","video/mp4"' in main,
    "Cloud archive detects MediaStore Live Photo by explicit MIME": 'item.optString("live_video_mime_type","")' in gallery and '"video/mp4".equals(liveMime)' in gallery,
    "Still preview uploads before GIF-complete archive": "CloudGalleryUploader.uploadPreview(this,item,prefs)" in main and "preview_uploaded" in main and "preview_uploaded" in gallery,
    "Cloud preview URL is available before archive completion": 'prefs.edit().putString("gallery_url_"+id,previewUrl).apply()' in main,
    "Preview upload reservation is reused for archive": 'item.optBoolean("gallery_reserved",false)' in gallery and 'item.optBoolean("preview_uploaded",false)' in gallery,
    "WebView preview releases camera before CameraX capture": "stopPreview();native.capture(activePhotoSession?.eventName||'')" in ui,

    "offline metadata queue": "persistQueue()" in main and '"/api/agent/sync"' in main,
    "Cloud metadata and media uploads use independent workers": "galleryWorker=Executors.newSingleThreadExecutor()" in main and "worker.execute(this::syncMetadataQueue)" in main and "galleryWorker.execute(this::syncGalleryQueue)" in main,
    "Gallery queue persistence and mutation are synchronized": "void persistGalleryQueue(){synchronized(galleryQueue)" in main and "synchronized(galleryQueue){galleryQueue.add(new JSONObject(item.toString()))" in main and "synchronized(galleryQueue){galleryQueue.add(videoJob);}" in tablet,
    "photo metadata preserves selected event": 'prefs.getString("capture_event_name","")' in main and '"event_name"' in main,
    "Cloud sync reports the built APK version": 'getPackageManager().getPackageInfo(getPackageName(),0).versionName' in main,
    "WebView native bridge": 'addJavascriptInterface(new Bridge(),"AndroidBooth")' in tablet,
    "USB PTP capture protocol": "INITIATE_CAPTURE=0x100E" in ptp and "GET_OBJECT=0x1009" in ptp,
    "Android Print Framework": "PrintManager" in printer and "PrintDocumentAdapter" in printer,
    "Android print layout follows negotiated Print Service media size": "newAttributes.getMediaSize()" in printer and "synchronized(pagePoints)" in printer and "new PdfDocument.PageInfo.Builder(outputW,outputH,1)" in printer,
    "Android print output respects negotiated printable margins": "newAttributes.getMinMargins()" in printer and "getLeftMils()" in printer and "getBottomMils()" in printer and "printableW=Math.max(1,outputW-marginLeft-marginRight)" in printer and "canvas.clipRect(printableLeft,printableTop,printableLeft+printableW,printableTop+printableH)" in printer,
    "Android print adapter honors requested page ranges": "android.print.PageRange[] pages" in printer and "requested.getStart()<=0&&requested.getEnd()>=0" in printer and "new android.print.PageRange[0]" in printer,
    "Cloud Gallery booth authentication": '"X-Booth-Id"' in gallery and '"X-Booth-Key"' in gallery,
    "Cloud Gallery opt-in storage": '"/api/agent/gallery/preferences"' in gallery and '"web".equals(storage)' in gallery,
    "Cloud Gallery reserve and raw upload": '"/reserve"' in gallery and '"/upload"' in gallery and '"image/jpeg"' in gallery and '"application/zip"' in gallery,
    "Cloud archive contains original and framed media": '"Photos/Foto_' in gallery and '"Final_Results/Hasil_Frame.jpg"' in gallery,
    "Cloud archive includes optional GIF": '"gif_uri"' in gallery and '"Final_Results/GIF_Originals.gif"' in gallery,
    "Cloud archive includes optional Live Photo MP4/WebM": '"live_video_uri"' in gallery and '"Live_Photos/Live_Photo_Frame.mp4"' in gallery and '"Live_Photos/Live_Photo_Frame.webm"' in gallery,
    "Optional media is size-limited and streamed into ZIP": "addOptionalAsset(ContentResolver resolver" in gallery and "150L*1024*1024" in gallery,
    "Cloud archive accepts app-private file URI for generated GIF": '"file".equals(scheme)' in gallery and '"content".equals(scheme)' in gallery and 'Uri.fromFile(target).toString()' in main,
    "Cloud upload streams archive from disk": "callFile(SharedPreferences prefs" in gallery and "copy(in,out)" in gallery,
    "Android operator UI": "function generalSettings()" in ui and "function devices()" in ui,
    "Android dashboard layout restored to the 0.9.106 CSS baseline": "KACA.ID Android 0.9.91" in css and "dashboard-mode .dash-camera-card" in css and "Android 0.9.109: retain the 0.9.106 dashboard layout" in css,
    "All non-dashboard menus have a visible independently scrollable main pane": "not(.dashboard-mode) .main" in css and "scrollbar-color:#8294b1 #171a22" in css and "::-webkit-scrollbar-thumb" in css,
    "Activation errors include nested Java exception causes": "current.getCause()" in main and "Aktivasi gagal pada tahap" in main,
    "Ed25519 verification uses explicit Bouncy Castle provider": 'KeyFactory.getInstance("Ed25519",ed25519Provider)' in main and 'Signature.getInstance("Ed25519",ed25519Provider)' in main and "new BouncyCastleProvider()" in main,
    "Bouncy Castle provider dependency is packaged": 'org.bouncycastle:bcprov-jdk18on:1.80' in (ROOT / "android-tablet/app/build.gradle").read_text(encoding="utf-8"),
    "License activation failure remains visible in the license status panel": "state.textContent=msg" in ui and "android-status-error" in ui,
    "multi-slot session workflow": "function startPhotoSession()" in ui and "function sessionReview()" in ui,
    "Android capture screen has a Windows-style session photo tray": "android-capture-gallery" in ui and "android-shot-gallery" in css and "SESSION PHOTOS" in ui,
    "Android session automatically advances slots and reviews after final photo": "if(next){activePhotoSession.currentSlot=next.index;persistPhotoSession();capture();}else{persistPhotoSession();sessionReview();}" in ui,
    "Android photo and Live Photo are one paired CameraX shutter": "camera.startRecording(videoOptions" in (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/AndroidLivePhotoActivity.java").read_text(encoding="utf-8") and "takeStill(imageOptions);" in (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/AndroidLivePhotoActivity.java").read_text(encoding="utf-8"),

    "arbitrary slot retake": "data-retake-slot" in ui and "activePhotoSession.currentSlot=Number(btn.dataset.retakeSlot)" in ui,
    "configurable session slot count": "id=\"photoSlots\"" in ui and "settings.photoSlots" in ui,
    "unfinished session recovery": "photoSessionKey" in ui and "resumeAndroidSession" in ui and "persistPhotoSession()" in ui,
    "session thumbnail persistence": "makeSessionThumbnail(lastPhoto)" in ui,
    "local event management": "function events()" in ui and "data-event-delete" in ui and "settings.activeEventId" in ui,
    "photo filter UI": "function filters()" in ui and "photoFilter" in ui,
    "native photo filter processing": "applyPhotoFilter(photo" in main and "photo_filter" in main,
    "validated native filter setting": "photoFilter" in tablet and "photo_filter" in tablet,
    "photo text editor UI": "function textEditor()" in ui and "data-page=\"textEditor\"" in ui,
    "native photo text rendering": "drawCustomerText(canvas,width,height)" in main and "photo_text" in main,
    "validated photo text options": "photoTextColor" in tablet and "photo_text_color" in tablet,
    "native multi-slot collage": "composePhotoSlots(String raw)" in main and "PHOTO_COMPOSITE" in main,
    "multi-slot composition bridge": "composeSession(String raw)" in tablet,
    "collage preview and print actions": "onCompositeReady(Uri uri,Bitmap bitmap)" in tablet and "window.kacaAndroid.onCompositeReady" in ui,
    "slot media URI tracking": "slot.mediaUri=mediaUri||''" in ui and "composeAndroidSession" in ui,
    "per-slot zoom and pan editor": "data-slot-zoom" in ui and "data-slot-x" in ui and "data-slot-y" in ui,
    "native per-slot crop rendering": "slot.optInt" in main and "offsetX*cellW" in main,
    "collage canvas ratio options": '"androidCanvasRatio"' in ui and 'canvasRatio' in main and '"9:16".equals(ratio)' in main,
    "collage gap and background options": '"androidCanvasGap"' in ui and '"androidCanvasBackground"' in ui and 'backgroundColor' in main and 'Math.min(60,request.optInt("gap",24))' in main,
    "frame placement controls": '"framePhotoScale"' in ui and '"framePhotoX"' in ui and '"framePhotoY"' in ui,
    "native frame placement configuration": '"frame_photo_scale"' in tablet and '"frame_photo_x"' in tablet and '"frame_photo_y"' in tablet,
    "native frame photo transform": 'Phase 3: transform the customer photo' in main and "frameScale/100f" in main and "frameX/100f" in main and "frameY/100f" in main,
    "frame PNG decoding is sampled to a bounded dimension before overlay": "frameBounds.inJustDecodeBounds=true" in main and "frameBounds.outWidth/frameSample>2400" in main and "frameBounds.outHeight/frameSample>2400" in main and "finally{frame.recycle();}" in main,
    "native Android frame library persists multiple named PNG assets": 'frame-library' in tablet and 'putString("frame_library"' in tablet and 'putString("active_frame_id"' in tablet and 'listFrames()' in tablet and 'selectFrame(String id)' in tablet and 'deleteFrame(String id)' in tablet,
    "Android Frame & Layout UI lists, selects and deletes saved frames": 'function frames()' in ui and 'native.listFrames()' in ui and 'native.saveFrame(framePreview' in ui and 'native.selectFrame(btn.dataset.frameSelect)' in ui and 'native.deleteFrame(btn.dataset.frameDelete)' in ui,
    "per-event frame assignments persist, activate at session start and clear when deleted": 'event_frame_assignments' in tablet and 'assignEventFrame(String eventId,String frameId)' in tablet and 'activateEventFrame(String eventId)' in tablet and 'native.assignEventFrame(select.dataset.eventFrame,select.value)' in ui and 'native.activateEventFrame(activePhotoSession.eventId)' in ui,
    "cloud sync stable operation IDs": '"operation_id"' in main and '"android-session:"' in main and '"entity_type"' in main,
    "cloud sync acknowledgement-safe queue": 'accepted_operation_ids' in main and 'accepted_session_ids' in main and "acknowledged.contains" in main and "it.remove()" in main and "Sisa antrean metadata" in main,
    "cloud session preview thumbnails": "thumbnailBase64(result)" in main and "thumbnailBase64(collage)" in main and '"thumb_b64"' in main and "out.size()>100000" in main,
    "Cloud Gallery QR and share UI": "showGalleryLinks()" in main and "showGalleryQr(String url)" in main and "BarcodeFormat.QR_CODE" in main and "Intent.ACTION_SEND" in main,
    "Cloud Gallery QR is saved and shared as PNG with its link": "saveGalleryQr(Bitmap qr)" in main and '"Pictures/KACA-ID/QR"' in main and "Intent.EXTRA_STREAM" in main and '"image/png"' in main and "ClipData.newUri" in main,
    "Cloud Gallery QR is reachable from WebView UI": "showGalleryLinks()" in tablet and "native.showGalleryLinks()" in ui and "cloudGalleryLinks" in ui,
    "Cloud Gallery QR shortcut is available on photo and collage result screens": 'id="cloudQr"' in ui and 'id="androidCompositeQr"' in ui,
    "QR library dependency": 'com.google.zxing:core:3.5.3' in (ROOT / "android-tablet/app/build.gradle").read_text(encoding="utf-8"),
    "Cloud Gallery VIDEO upload uses verified MP4 endpoint": '"VIDEO".equals(mode)' in gallery and '"&kind=video"' in gallery and '"video/mp4"' in gallery and '150L*1024*1024' in gallery,
    "Cloud Gallery reservation URL fallback handles empty upload URL": 'String url=uploaded.optString("url","");' in gallery and 'if(url.isEmpty())url=reserved.optString("url","");' in gallery,
    "Completed Android video capture enters persistent upload queue": 'galleryQueue.add(videoJob)' in tablet and 'persistGalleryQueue()' in tablet and 'sync();' in tablet and '"video_uri"' in tablet,
    "Photo slot preserves original and framed URIs separately": 'JSONObject.quote(source.toString())' in tablet and 'slot.originalUri=originalUri||' in ui and 'slot.mediaUri=mediaUri||' in ui,
    "Composed archive uses raw originals and framed collage": 'slot.optString("originalUri",slot.optString("uri",""))' in main and 'composedFramedUris.contains(pending.optString("framed_uri",""))' in main and 'originalUri:x.originalUri||' in ui,
    "Native GIF89a encoder uses bounded 2-12 frame source set": "new byte[]{'G','I','F','8','9','a'}" in (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/AndroidGifEncoder.java").read_text(encoding="utf-8") and 'sourceUris.length() < 2' in (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/AndroidGifEncoder.java").read_text(encoding="utf-8") and 'sourceUris.length() > 12' in (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/AndroidGifEncoder.java").read_text(encoding="utf-8"),
    "GIF frames are encoded at 500ms with 3-3-2 palette": '0x04,0x32,0x00,0x00,0x00' in (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/AndroidGifEncoder.java").read_text(encoding="utf-8") and 'writeLzwPixels' in (ROOT / "android-tablet/app/src/main/java/id/kaca/tablet/AndroidGifEncoder.java").read_text(encoding="utf-8"),
    "Composite session generates GIF asynchronously from originals": 'scheduleSessionGif(item.optString("id"),originalUris)' in main and 'AndroidGifEncoder.write(getContentResolver(),stableSources,temp)' in main and 'Uri.fromFile(target).toString()' in main,
    "GIF rendering is isolated from camera and Cloud worker": 'final ExecutorService mediaWorker=Executors.newSingleThreadExecutor();' in main and 'mediaWorker.execute(()->{' in main and 'worker.execute(()->{' in main,
    "Pending GIF blocks Cloud archive until ready and resumes after restart": '"pending".equals(item.optString("gif_status",""))' in main and 'resumePendingGifs();' in main and 'resultStatus="ready"' in main and 'updateGifQueueItem(id,completedUri,completedStatus)' in main,

}
failed = [name for name, ok in checks.items() if not ok]
if failed:
    raise SystemExit("Missing Android baseline implementation anchors: " + ", ".join(failed))

# Keep all platform-specific capabilities explicitly enumerable, even if not yet supported.
for group, capabilities in contract["capabilityGroups"].items():
    assert capabilities, f"Empty capability group: {group}"
    assert len(capabilities) == len(set(capabilities)), f"Duplicate capability: {group}"

print(f"Android runtime contract v{contract['version']} validated.")
print(f"{len(checks)} native baseline anchors verified.")
print("Reminder: source checks do not replace physical camera/printer certification.")
