package id.kaca.tablet;

import android.Manifest;
import androidx.activity.ComponentActivity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.view.Gravity;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.camera.core.ImageCapture;
import androidx.camera.core.ImageCaptureException;
import androidx.camera.view.video.AudioConfig;
import androidx.camera.video.MediaStoreOutputOptions;
import androidx.camera.video.Recording;
import androidx.camera.video.VideoRecordEvent;
import androidx.camera.view.CameraController;
import androidx.camera.view.LifecycleCameraController;
import androidx.camera.view.PreviewView;
import androidx.core.content.ContextCompat;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.Executor;

/** Native paired still + short video capture. One CameraX controller owns preview, still and video. */
public final class AndroidLivePhotoActivity extends ComponentActivity {
    static final String EXTRA_IMAGE_URI = "kaca.live.image_uri";
    static final String EXTRA_VIDEO_URI = "kaca.live.video_uri";
    private static final int CAMERA_PERMISSION = 741;
    private static final long LIVE_CLIP_MILLIS = 2200L;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Executor mainExecutor = command -> runOnUiThread(command);
    private LifecycleCameraController camera;
    private Recording recording;
    private PreviewView preview;
    private TextView status;
    private Button shutter;
    private Button cancelButton;
    private boolean captureInProgress;
    private boolean liveVideoSupported = true;
    private Uri imageUri;
    private Uri videoUri;
    private boolean imageDone, videoDone, failed, stopping;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        buildScreen();
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) startCamera();
        else requestPermissions(new String[]{Manifest.permission.CAMERA}, CAMERA_PERMISSION);
    }

    private void buildScreen() {
        FrameLayout root = new FrameLayout(this);
        preview = new PreviewView(this);
        preview.setImplementationMode(PreviewView.ImplementationMode.COMPATIBLE);
        preview.setScaleType(PreviewView.ScaleType.FILL_CENTER);
        root.addView(preview, new FrameLayout.LayoutParams(-1, -1));
        LinearLayout controls = new LinearLayout(this);
        controls.setOrientation(LinearLayout.VERTICAL);
        controls.setGravity(Gravity.CENTER);
        controls.setPadding(24, 18, 24, 28);
        controls.setBackgroundColor(0x99000000);
        status = new TextView(this);
        status.setTextColor(0xFFFFFFFF);
        status.setTextSize(15);
        status.setGravity(Gravity.CENTER);
        status.setText("Siapkan kamera untuk Live Photo");
        controls.addView(status, new LinearLayout.LayoutParams(-1, -2));
        shutter = new Button(this);
        shutter.setText("AMBIL LIVE PHOTO");
        shutter.setAllCaps(false);
        shutter.setEnabled(false);
        shutter.setOnClickListener(v -> capturePair());
        LinearLayout.LayoutParams bp = new LinearLayout.LayoutParams(-1, -2);
        bp.topMargin = 12;
        controls.addView(shutter, bp);
        cancelButton = new Button(this);
        cancelButton.setText("Kembali");
        cancelButton.setAllCaps(false);
        cancelButton.setOnClickListener(v -> { setResult(RESULT_CANCELED); finish(); });
        controls.addView(cancelButton, new LinearLayout.LayoutParams(-1, -2));
        FrameLayout.LayoutParams panel = new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM);
        root.addView(controls, panel);
        setContentView(root);
    }

    private void configureCamera(boolean withVideo) {
        camera = new LifecycleCameraController(this);
        camera.setEnabledUseCases(withVideo
                ? CameraController.IMAGE_CAPTURE | CameraController.VIDEO_CAPTURE
                : CameraController.IMAGE_CAPTURE);
        camera.setImageCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY);
        String facing = getIntent().getStringExtra("camera_facing");
        camera.setCameraSelector(("front".equalsIgnoreCase(facing) || "user".equalsIgnoreCase(facing))
                ? androidx.camera.core.CameraSelector.DEFAULT_FRONT_CAMERA
                : androidx.camera.core.CameraSelector.DEFAULT_BACK_CAMERA);
        preview.setController(camera);
        preview.setScaleX(getSharedPreferences("kaca_tablet", MODE_PRIVATE).getBoolean("mirror_preview", false) ? -1f : 1f);
        camera.bindToLifecycle(this);
    }

    private void startCamera() {
        try {
            configureCamera(true);
            liveVideoSupported = true;
            status.setText("Kamera siap. Foto dan klip pendek akan diambil bersamaan.");
            shutter.setText("AMBIL LIVE PHOTO");
            shutter.setEnabled(true);
        } catch (Exception pairedError) {
            if (camera != null) { try { camera.unbind(); } catch (Exception ignored) {} camera = null; }
            try {
                configureCamera(false);
                liveVideoSupported = false;
                status.setText("Perangkat ini hanya mendukung foto. Live Photo tidak tersedia pada kamera ini.");
                shutter.setText("AMBIL FOTO");
                shutter.setEnabled(true);
            } catch (Exception stillError) {
                status.setText("Kamera tidak dapat dimulai: " + safeMessage(stillError));
                shutter.setEnabled(false);
            }
        }
    }

    private void capturePair() {
        if (camera == null || recording != null || stopping || failed) return;
        shutter.setEnabled(false);
        cancelButton.setEnabled(false);
        captureInProgress = true;
        status.setText("Mengambil foto dan merekam Live Photo...");
        String stamp = new SimpleDateFormat("yyyyMMdd-HHmmss-SSS", Locale.ROOT).format(new Date());
        ContentValues imageValues = new ContentValues();
        imageValues.put(MediaStore.Images.Media.DISPLAY_NAME, "KACA-LIVE-" + stamp + ".jpg");
        imageValues.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
        imageValues.put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/KACA-ID/Originals");
        ImageCapture.OutputFileOptions imageOptions = new ImageCapture.OutputFileOptions.Builder(
                getContentResolver(), MediaStore.Images.Media.EXTERNAL_CONTENT_URI, imageValues).build();
        ContentValues videoValues = new ContentValues();
        videoValues.put(MediaStore.Video.Media.DISPLAY_NAME, "KACA-LIVE-" + stamp + ".mp4");
        videoValues.put(MediaStore.Video.Media.MIME_TYPE, "video/mp4");
        videoValues.put(MediaStore.Video.Media.RELATIVE_PATH, "Movies/KACA-ID/LivePhotos");
        MediaStoreOutputOptions videoOptions = new MediaStoreOutputOptions.Builder(
                getContentResolver(), MediaStore.Video.Media.EXTERNAL_CONTENT_URI)
                .setContentValues(videoValues).build();
        if (!liveVideoSupported) {
            videoDone = true;
            status.setText("Kamera siap mengambil foto. Live Photo tidak didukung pada perangkat ini.");
            takeStill(imageOptions);
            return;
        }
        try {
            recording = camera.startRecording(videoOptions, AudioConfig.AUDIO_DISABLED, mainExecutor, event -> {
                if (!(event instanceof VideoRecordEvent.Finalize)) return;
                VideoRecordEvent.Finalize result = (VideoRecordEvent.Finalize) event;
                recording = null;
                Uri finalizedUri = result.getOutputResults().getOutputUri();
                if (failed || result.hasError()) {
                    if (finalizedUri != null) getContentResolver().delete(finalizedUri, null, null);
                    if (!failed) {
                        liveVideoSupported = false;
                        videoDone = true;
                        status.setText("Perekaman video tidak didukung kamera ini. Foto tetap disimpan tanpa Live Photo.");
                        finishIfReady();
                    }
                    return;
                }
                videoUri = finalizedUri;
                if (videoUri == null || videoUri.toString().isEmpty()) {
                    liveVideoSupported = false;
                    videoDone = true;
                    status.setText("Kamera hanya menghasilkan foto; Live Photo tidak tersedia.");
                    finishIfReady();
                    return;
                }
                videoDone = true;
                publishVideo();
                finishIfReady();
            });
        } catch (Exception e) {
            liveVideoSupported = false;
            videoDone = true;
            try {
                camera.setEnabledUseCases(CameraController.IMAGE_CAPTURE);
                shutter.setText("AMBIL FOTO");
                status.setText("Video tidak didukung kamera ini. Foto tetap diambil.");
                takeStill(imageOptions);
            } catch (Exception stillError) {
                fail("Kamera gagal mengambil foto: " + safeMessage(stillError));
            }
            return;
        }
        takeStill(imageOptions);
        handler.postDelayed(this::stopClip, LIVE_CLIP_MILLIS);
    }

    private void takeStill(ImageCapture.OutputFileOptions imageOptions) {
        camera.takePicture(imageOptions, mainExecutor, new ImageCapture.OnImageSavedCallback() {
            @Override public void onImageSaved(ImageCapture.OutputFileResults output) {
                imageUri = output.getSavedUri();
                if (imageUri == null) { fail("Kamera tidak mengembalikan file foto."); return; }
                imageDone = true;
                finishIfReady();
            }
            @Override public void onError(ImageCaptureException exception) {
                fail("Pengambilan foto gagal: " + safeMessage(exception));
            }
        });
    }

    private void stopClip() {
        if (recording == null || stopping) return;
        stopping = true;
        status.setText("Menyelesaikan klip Live Photo...");
        try { recording.stop(); }
        catch (Exception e) { fail("Klip Live Photo tidak dapat dihentikan: " + safeMessage(e)); }
    }

    private void publishVideo() {
        try {
            ContentValues values = new ContentValues();
            values.put(MediaStore.Video.Media.IS_PENDING, 0);
            getContentResolver().update(videoUri, values, null, null);
        } catch (Exception e) {
            if (videoUri != null) getContentResolver().delete(videoUri, null, null);
            videoUri = null;
            liveVideoSupported = false;
            videoDone = true;
            status.setText("Foto tetap disimpan; klip Live Photo tidak dapat dipublikasikan.");
        }
    }

    private void finishIfReady() {
        if (failed || !imageDone || !videoDone) return;
        captureInProgress = false;
        Intent result = new Intent();
        result.putExtra(EXTRA_IMAGE_URI, imageUri.toString());
        if (videoUri != null) result.putExtra(EXTRA_VIDEO_URI, videoUri.toString());
        setResult(RESULT_OK, result);
        finish();
    }

    private void fail(String message) {
        if (failed) return;
        failed = true;
        status.setText(message);
        if (recording != null) { try { recording.stop(); } catch (Exception ignored) {} recording = null; }
        shutter.setEnabled(true);
        cancelButton.setEnabled(true);
        captureInProgress = false;
        if (imageUri != null) getContentResolver().delete(imageUri, null, null);
        if (videoUri != null) getContentResolver().delete(videoUri, null, null);
        imageUri = null;
        videoUri = null;
        handler.postDelayed(() -> {
            if (!isFinishing()) {
                failed = false; imageDone = false; videoDone = false; stopping = false;
                status.setText("Coba lagi. Foto dan video akan diambil dalam satu sesi kamera.");
            }
        }, 1800);
    }

    private String safeMessage(Throwable error) {
        String value = error == null ? "" : error.getMessage();
        return value == null || value.trim().isEmpty() ? "kesalahan kamera" : value;
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == CAMERA_PERMISSION && results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) startCamera();
        else if (requestCode == CAMERA_PERMISSION) status.setText("Izin kamera diperlukan untuk mengambil Live Photo.");
    }

    @Override public void onBackPressed() {
        if (captureInProgress) {
            status.setText("Tunggu sampai foto dan klip Live Photo selesai disimpan.");
            return;
        }
        super.onBackPressed();
    }

    @Override protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (recording != null) { try { recording.stop(); } catch (Exception ignored) {} recording = null; }
        if (camera != null) { camera.unbind(); camera = null; }
        super.onDestroy();
    }
}
