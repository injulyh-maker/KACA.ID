# Persiapan Google Drive untuk KACA.ID AR Beta

Dokumen ini untuk uji coba manual. Jangan gunakan akun Google pribadi utama jika ingin menguji alur izin berbagi; buat folder khusus beta.

## 1. Google Cloud

1. Buat/pilih Google Cloud Project khusus KACA AR Beta.
2. Aktifkan Google Drive API.
3. Buat API key untuk aplikasi web.
4. Batasi API key ke Google Drive API.
5. Batasi HTTP referrer ke domain HTTPS tempat WebAR dipasang (dan localhost hanya untuk pengembangan).
6. Jangan membuat OAuth Client Secret atau refresh token tersedia di browser.

## 2. Folder dan file

Buat folder uji privat bernama `KACA STUDIO/AR-BETA/AR_TEST_001`. Simpan:
- `manifest.json`
- `target.jpg`: foto cetak yang dipakai sebagai image target.
- `target.mind`: target yang dikompilasi oleh MindAR Image Target Compiler.
- `live-photo.mp4`: video overlay.

Jangan membagikan folder induk. Pada setiap file yang dibutuhkan pengunjung, tambahkan General access: Anyone with the link, role Viewer. Ini membuat file tersebut dapat dibaca siapa pun yang memiliki ID/link; jangan masukkan foto pelanggan tanpa persetujuan.

## 3. Manifest

Gunakan `kaca-ar-manifest-v1.schema.json`. Contoh:

```json
{
  "schema": "kaca-ar-manifest/v1",
  "ar_id": "ar_test_00001",
  "title": "KACA.ID AR Photo Beta",
  "created_at": "2026-12-21T00:00:00Z",
  "target_file_id": "DRIVE_FILE_ID_TARGET_JPG",
  "target_mind_file_id": "DRIVE_FILE_ID_TARGET_MIND",
  "video_file_id": "DRIVE_FILE_ID_VIDEO",
  "media_type": "video/mp4",
  "target_aspect_ratio": 1.7777778,
  "playback": { "autoplay": true, "muted": true, "loop": true }
}
```

Unggah manifest sebagai file JSON dan bagikan file itu sebagai Viewer. Salin ID file manifest dari URL Drive.

## 4. Buka WebAR

Salin `config.example.js` menjadi `config.js`, isi API key yang sudah dibatasi, lalu hosting folder `ar-web` melalui HTTPS.

Buka:
`https://DOMAIN-WEBAR/?manifest=ID_FILE_MANIFEST`

Izinkan kamera. Browser harus berada pada HTTPS atau localhost. Arahkan kamera ke foto cetak yang sama persis dengan target.

## 5. Pemeriksaan

- Pastikan manifest berhasil dibaca.
- Pastikan file `.mind` dan MP4 dapat diunduh melalui Drive API dari origin WebAR (CORS).
- Pastikan video dapat didekode browser dan autoplay muted.
- Uji Chrome Android dan desktop terlebih dahulu.
- Uji Safari/iOS secara terpisah.
- Catat HTTP status, ukuran file, waktu muat, dan perilaku saat koneksi lambat.

Jika Google Drive menolak CORS, kuota, atau media range/streaming, hentikan uji publik dan evaluasi metode distribusi media. Jangan menyiasati dengan membuka folder pelanggan secara publik.

## Catatan

File `.mind` adalah target image yang sudah dikompilasi. Tahap beta saat ini belum membuat file tersebut secara otomatis dari foto cetak. Generator target dan upload/permission otomatis masuk fase integrasi berikutnya.
