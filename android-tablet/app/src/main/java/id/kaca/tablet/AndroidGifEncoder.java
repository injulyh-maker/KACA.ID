package id.kaca.tablet;

import android.content.ContentResolver;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.net.Uri;

import org.json.JSONArray;

import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.IOException;

/**
 * Small dependency-free GIF89a writer for Android photo sessions.
 * Uses a fixed 3-3-2 RGB palette and clear-code-per-pixel LZW.
 * This favors predictable compatibility and bounded memory over compression ratio.
 */
final class AndroidGifEncoder {
    private static final int MAX_DIMENSION = 480;
    private AndroidGifEncoder() {}

    static void write(ContentResolver resolver, JSONArray sourceUris, File output) throws Exception {
        if (sourceUris == null || sourceUris.length() < 2 || sourceUris.length() > 12) {
            throw new IOException("GIF memerlukan 2 sampai 12 foto asli.");
        }
        Bitmap first = decode(resolver, Uri.parse(sourceUris.getString(0)), MAX_DIMENSION);
        if (first == null) throw new IOException("Foto pertama tidak dapat dibaca.");
        int width = first.getWidth();
        int height = first.getHeight();
        first.recycle();
        if (width < 1 || height < 1) throw new IOException("Dimensi foto tidak valid.");

        File parent = output.getParentFile();
        if (parent != null && !parent.exists() && !parent.mkdirs()) {
            throw new IOException("Folder GIF tidak dapat dibuat.");
        }
        try (BufferedOutputStream out = new BufferedOutputStream(new FileOutputStream(output))) {
            writeHeader(out, width, height);
            for (int i = 0; i < sourceUris.length(); i++) {
                Bitmap source = decode(resolver, Uri.parse(sourceUris.getString(i)), MAX_DIMENSION);
                if (source == null) throw new IOException("Foto slot " + (i + 1) + " tidak dapat dibaca.");
                Bitmap frame = fit(source, width, height);
                source.recycle();
                try {
                    writeFrame(out, frame, width, height);
                } finally {
                    frame.recycle();
                }
            }
            out.write(0x3B);
            out.flush();
        } catch (Exception e) {
            // A failed generation must never leave a partial GIF that looks complete.
            // Caller writes to a temporary file and removes it on failure.
            throw e;
        }
    }

    private static Bitmap decode(ContentResolver resolver, Uri uri, int maxDimension) throws Exception {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        try (InputStream in = resolver.openInputStream(uri)) {
            if (in == null) throw new IOException("URI foto tidak dapat dibuka: " + uri);
            BitmapFactory.decodeStream(in, null, bounds);
        }
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw new IOException("Format foto tidak dikenal.");
        int sample = 1;
        while (Math.max(bounds.outWidth / sample, bounds.outHeight / sample) > maxDimension * 2) sample *= 2;
        BitmapFactory.Options opts = new BitmapFactory.Options();
        opts.inSampleSize = sample;
        opts.inPreferredConfig = Bitmap.Config.ARGB_8888;
        try (InputStream in = resolver.openInputStream(uri)) {
            if (in == null) throw new IOException("URI foto tidak dapat dibuka: " + uri);
            Bitmap bitmap = BitmapFactory.decodeStream(in, null, opts);
            if (bitmap == null) throw new IOException("Dekode foto gagal.");
            int largest = Math.max(bitmap.getWidth(), bitmap.getHeight());
            if (largest > maxDimension) {
                float scale = (float) maxDimension / largest;
                Bitmap scaled = Bitmap.createScaledBitmap(bitmap,
                    Math.max(1, Math.round(bitmap.getWidth() * scale)),
                    Math.max(1, Math.round(bitmap.getHeight() * scale)), true);
                if (scaled != bitmap) bitmap.recycle();
                bitmap = scaled;
            }
            return bitmap;
        }
    }

    private static Bitmap fit(Bitmap source, int width, int height) {
        Bitmap frame = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(frame);
        canvas.drawColor(Color.WHITE);
        float scale = Math.min((float) width / source.getWidth(), (float) height / source.getHeight());
        float w = source.getWidth() * scale, h = source.getHeight() * scale;
        float left = (width - w) / 2f, top = (height - h) / 2f;
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        canvas.drawBitmap(source, null, new RectF(left, top, left + w, top + h), paint);
        return frame;
    }

    private static void writeHeader(BufferedOutputStream out, int width, int height) throws IOException {
        out.write(new byte[]{'G','I','F','8','9','a'});
        writeShort(out, width);
        writeShort(out, height);
        out.write(0xF7); // global 256-color table, 8-bit color resolution
        out.write(0); out.write(0);
        for (int i = 0; i < 256; i++) {
            int r = (i >> 5) & 7, g = (i >> 2) & 7, b = i & 3;
            out.write((r * 255 + 3) / 7);
            out.write((g * 255 + 3) / 7);
            out.write((b * 255 + 1) / 3);
        }
        // Netscape loop extension: infinite playback.
        out.write(new byte[]{0x21,(byte)0xFF,0x0B,'N','E','T','S','C','A','P','E','2','.','0',0x03,0x01,0x00,0x00,0x00});
    }

    private static void writeFrame(BufferedOutputStream out, Bitmap bitmap, int width, int height) throws IOException {
        out.write(new byte[]{0x21,(byte)0xF9,0x04,0x04,0x32,0x00,0x00,0x00}); // disposal=1, 500ms
        out.write(0x2C);
        writeShort(out, 0); writeShort(out, 0);
        writeShort(out, width); writeShort(out, height);
        out.write(0); // use global palette
        out.write(8); // LZW minimum code size
        writeLzwPixels(out, bitmap, width, height);
    }

    private static void writeLzwPixels(BufferedOutputStream out, Bitmap bitmap, int width, int height) throws IOException {
        ByteArrayOutputStream packed = new ByteArrayOutputStream();
        int bitBuffer = 0, bitCount = 0;
        int[] pixels = new int[width];
        for (int y = 0; y < height; y++) {
            bitmap.getPixels(pixels, 0, width, 0, y, width, 1);
            for (int x = 0; x < width; x++) {
                int color = pixels[x];
                int index = (((color >> 16) & 0xE0)) |
                            ((((color >> 8) & 0xE0) >> 3)) |
                            ((color & 0xFF) >> 6);
                bitBuffer |= (256 << bitCount); bitCount += 9;
                while (bitCount >= 8) { packed.write(bitBuffer & 0xFF); bitBuffer >>>= 8; bitCount -= 8; }
                bitBuffer |= (index << bitCount); bitCount += 9;
                while (bitCount >= 8) { packed.write(bitBuffer & 0xFF); bitBuffer >>>= 8; bitCount -= 8; }
            }
        }
        bitBuffer |= (257 << bitCount); bitCount += 9;
        while (bitCount >= 8) { packed.write(bitBuffer & 0xFF); bitBuffer >>>= 8; bitCount -= 8; }
        if (bitCount > 0) packed.write(bitBuffer & 0xFF);
        byte[] data = packed.toByteArray();
        int offset = 0;
        while (offset < data.length) {
            int count = Math.min(255, data.length - offset);
            out.write(count); out.write(data, offset, count); offset += count;
        }
        out.write(0);
    }

    private static void writeShort(BufferedOutputStream out, int value) throws IOException {
        out.write(value & 0xFF); out.write((value >> 8) & 0xFF);
    }
}
