# KACA.ID WebAR — Beta

Aplikasi web statis untuk membuka pengalaman AR Photo melalui Google Drive. Tidak memerlukan API/database AR di Cloud VPS.

## Konfigurasi WebAR

Salin `config.example.js` menjadi `config.js`, lalu isi API key Google yang dibatasi:
- API restriction: Google Drive API saja.
- Website/referrer restriction: domain hosting WebAR yang benar.
- Jangan pernah menaruh OAuth Client Secret atau refresh token di browser.

## Kompilasi foto target

Buka `target-compiler.html` melalui static server (localhost/HTTPS), pilih foto cetak final, lalu tekan **Kompilasi target**. Setelah selesai, unduh berkas `.mind`. Proses ini menggunakan MindAR Image Compiler di browser; halaman tidak mengunggah foto ke layanan compiler.

Gunakan foto final yang sama persis dengan hasil cetak. Target yang terlalu polos, blur, berulang, atau memiliki area kosong luas dapat sulit dilacak. Hasil kompilasi tetap harus diuji pada foto cetak fisik.

## Uji WebAR

Jalankan static server dari root repository, lalu buka `ar-web/index.html`. Untuk akses kamera, browser membutuhkan HTTPS atau localhost.

URL uji:
`https://HOST/ar-web/?manifest=DRIVE_MANIFEST_FILE_ID`

Manifest harus berupa JSON `kaca-ar-manifest/v1`. File manifest, target JPG, target MindAR, dan video harus dapat dibaca publik satu per satu. Jangan membagikan folder induk.

## Batas beta

Generator target lokal sudah tersedia. Upload Drive dan izin Reader tersedia sebagai modul backend terpisah, tetapi alur otomatis dari sesi Windows/Android, pembuatan QR, dan integrasi UI belum selesai. Uji CORS, streaming video, kamera perangkat, dan kualitas tracking nyata masih diperlukan. Jangan gunakan untuk produksi.

## Integrasi Windows KACA Studio (beta)

Pada layar Hasil Sesi Windows tersedia panel **AR Photo Beta**. Alur manual saat ini:

1. Pastikan Live Photo MP4 dan JPG final sesi sudah selesai.
2. Buka `target-compiler.html`, pilih JPG final yang sama persis dengan hasil cetak, lalu unduh `.mind`.
3. Kembali ke layar Hasil Sesi KACA Studio dan pilih file `.mind`.
4. Isi alamat WebAR HTTPS (domain hosting statis) dan ID Studio.
5. Centang persetujuan publik hanya jika pelanggan/operator menyetujui aset target dan Live Photo dapat diakses publik. Tanpa centang, file tetap privat dan QR publik tidak dibuat.
6. Tekan **Upload & Buat QR AR**. Backend lokal mengunggah empat file (foto target, target `.mind`, Live Photo MP4, manifest) ke namespace AR terpisah di Google Drive.

Endpoint lokal yang dipakai UI adalah `POST /api/session/{session_id}/ar/publish`. Endpoint hanya menerima sesi yang sudah selesai, file target dibatasi 24 MB, dan unggahan tidak masuk ke antrean upload QR/Live Photo lama. Proses publikasi ini dipanggil setelah sesi selesai dan tidak menjadi prasyarat cetak.

Batasan saat ini:
- Pembuatan `.mind` masih langkah manual melalui compiler browser.
- UI Windows beta menampilkan QR sebagai tautan setelah upload; belum ada QR overlay di frame cetak.
- Fitur belum terintegrasi ke Android.
- Belum dilakukan pengujian dengan akun Drive nyata, kamera/target cetak fisik, atau perangkat Android.
