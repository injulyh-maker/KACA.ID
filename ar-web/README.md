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
