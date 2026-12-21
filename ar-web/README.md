# KACA.ID WebAR — Beta

Aplikasi web statis untuk membuka pengalaman AR Photo melalui Google Drive. Tidak memerlukan API/database AR di Cloud VPS.

## Konfigurasi

Salin `config.example.js` menjadi `config.js`, lalu isi API key Google yang dibatasi:
- API restriction: Google Drive API saja.
- Website/referrer restriction: domain hosting WebAR yang benar.
- Jangan pernah menaruh OAuth Client Secret atau refresh token di sini.

## Uji lokal

Jalankan static server dari root repository, lalu buka `ar-web/index.html`. Untuk akses kamera, browser membutuhkan HTTPS atau localhost.

URL uji:
`https://HOST/ar-web/?manifest=DRIVE_MANIFEST_FILE_ID`

Manifest harus berupa JSON `kaca-ar-manifest/v1`. File manifest, target JPG, target MindAR, dan video harus dapat dibaca publik satu per satu. Jangan membagikan folder induk.

## Catatan

Ini scaffold beta. Fitur upload Drive, pemberian izin Reader, generator target .mind, QR publisher, dan integrasi Windows/Android belum diaktifkan. Jangan gunakan untuk produksi.
