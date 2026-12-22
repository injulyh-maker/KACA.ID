# KACA.ID AR Photo — Cloud Beta

Status: **UJI COBA / BETA**  
Tanggal: 21 Desember 2026  
Branch: `feature/kaca-ar-web-beta`

## Arsitektur yang digunakan

KACA.ID AR Photo memakai **KACA Cloud VPS sebagai penyimpanan aset dan API**, sedangkan halaman WebAR di-host secara statis melalui GitHub Pages.

Google Drive tetap dipakai oleh alur arsip foto/sesi lama sesuai pengaturan booth. Google Drive **bukan** penyimpanan aset AR pada implementasi beta ini. Modul publisher Drive lama tidak dipanggil oleh alur AR baru.

Komponen:
- Windows KACA Studio: mengambil hasil foto final dan Live Photo, mengompilasi target MindAR, meminta persetujuan operator, lalu menerbitkan paket AR ke KACA Cloud.
- KACA Cloud: menyimpan aset pada direktori terisolasi `KACA_CLOUD_DATA_DIR/ar-assets`, mencatat metadata di tabel `ar_assets`, dan menyajikan manifest serta media publik hanya untuk AR berstatus `published`.
- WebAR: halaman statis GitHub Pages membaca manifest v2, memuat target MindAR dan WebM/MP4 dari KACA Cloud, lalu menampilkan video di atas foto cetak.
- Android: aplikasi tablet kini memakai kontrak manifest/URL Cloud yang sama untuk publikasi awal; pengujian perangkat fisik dan deployment Cloud produksi masih terbuka.

## Alur publikasi Windows

1. Hasil foto final dan Live Photo sesi harus sudah tersedia di backend lokal.
2. Operator memberikan persetujuan eksplisit untuk publikasi AR. Tanpa persetujuan, aset tidak dikirim.
3. Renderer mengompilasi foto target dengan MindAR Image Compiler.
4. Cloud Agent membuat draft melalui `POST /api/agent/ar/v1/drafts`.
5. Booth mengunggah `target.jpg`, `target.mind`, dan `live-photo.webm` menggunakan autentikasi booth.
6. Cloud memvalidasi ukuran, format dasar, kepemilikan draft, dan checksum.
7. Draft hanya dapat diterbitkan jika ketiga aset lengkap dan checksum cocok.
8. QR berisi URL GitHub Pages dengan parameter `?ar=<ar_id>` dibuat setelah Cloud mengonfirmasi status `published`.

Publikasi AR adalah proses tambahan. Kegagalan kompilasi, jaringan, atau upload AR tidak boleh menghentikan hasil cetak, QR lama, atau upload arsip sesi biasa.

## API Cloud

- `POST /api/agent/ar/v1/drafts` — membuat draft dengan rasio target.
- `PUT /api/agent/ar/v1/drafts/{ar_id}/assets/{asset_name}` — upload aset dengan autentikasi booth.
- `POST /api/agent/ar/v1/drafts/{ar_id}/publish` — verifikasi semua aset dan menerbitkan paket.
- `DELETE /api/agent/ar/v1/drafts/{ar_id}` — menghapus draft yang belum diterbitkan.
- `GET /api/ar/v1/{ar_id}/manifest` — manifest publik hanya untuk paket terbit.
- `GET/HEAD /api/ar/v1/{ar_id}/assets/{asset_name}` — menyajikan aset terbit, termasuk HTTP Range untuk WebM.

Aset yang didukung:
- `target.jpg`: maksimal 20 MiB.
- `target.mind`: maksimal 50 MiB.
- `live-photo.webm` (Windows) atau `live-photo.mp4` (Android): maksimal 150 MiB.

Satu paket hanya boleh memiliki satu varian video (WebM atau MP4); kuota total per booth adalah 2 GiB untuk draft dan paket terbit. CORS dibatasi untuk origin GitHub Pages KACA.ID. Endpoint tulis memerlukan kredensial booth; URL publik hanya dapat membaca paket yang telah diterbitkan.

## Privasi dan keamanan

- Tidak ada token booth, OAuth secret, atau kredensial server di halaman WebAR.
- Aset AR publik dapat dibaca siapa pun yang memperoleh QR/URL; operator harus menyetujui publikasi.
- Folder arsip Google Drive lama tidak disentuh oleh API AR.
- Direktori AR Cloud terpisah dari media galeri lama.
- Draft yang gagal diunggah dibersihkan oleh agent Windows; aset publik tidak dapat ditimpa melalui endpoint draft setelah diterbitkan.
- Deployment Cloud memerlukan backup, ruang disk memadai, HTTPS, dan pemantauan. Jangan menyalin direktori AR ke lokasi publik lain.

## Status implementasi

| Area | Status |
|---|---|
| WebAR membaca manifest v2 dari KACA Cloud | Implementasi tersedia; perlu tes perangkat nyata |
| Cloud API dan penyimpanan aset terisolasi | Implementasi tersedia; perlu tes deployment VPS |
| Windows target compilation + Cloud publishing | Integrasi awal tersedia; perlu uji end-to-end |
| Persetujuan publikasi | Tersedia di alur Windows; perlu validasi UI dan kegagalan |
| Android memakai kontrak Cloud yang sama | Integrasi awal tersedia: foto target, rekam video, persetujuan, kompilasi MindAR, upload MP4 dan QR layar; perlu tes perangkat nyata |
| Kamera Android/WebAR dan pencetakan QR | Jalur cetak ulang QR AR tersedia; perlu uji kamera dan printer fisik |
| Regresi QR, Live Photo, Drive, dan printer lama | Belum dinyatakan lulus |

## Gerbang rilis beta

Build installer beta tidak dianggap siap hanya karena workflow build berhasil. Rilis memerlukan:
1. Unit/integration test Cloud API lulus (10 pengujian otomatis saat ini).
2. WebAR syntax, kontrak manifest, dan deploy Pages lulus.
3. Windows build dan tes regresi yang relevan lulus.
4. Alur Windows dan Android: hasil sesi → consent → target compile → upload → publish → QR tervalidasi.
5. Android: scan QR → buka WebAR → izin kamera → deteksi foto → video tampil.
6. QR lama, Live Photo, upload arsip Drive, dan cetak tetap berfungsi.
7. Deployment Cloud diuji setelah backup dan verifikasi kapasitas penyimpanan.

**Tidak ada perubahan pada `main` atau VPS produksi selama fase beta tanpa backup dan persetujuan deployment terpisah.**


### Pembaruan integrasi Android dan WebM/MP4

- Android tablet kini memiliki alur awal: ambil foto, rekam video AR, centang persetujuan publik, kompilasi target MindAR, upload foto/target/video MP4 ke KACA Cloud, lalu tampilkan QR setelah publikasi.
- Windows memakai Live Photo WebM; Android memakai MP4 dari kamera sistem. Manifest v2 menyebut `media_asset`, sehingga WebAR memilih format yang sesuai.
- Belum dilakukan uji kamera, jaringan, dan pemindaian QR pada tablet/HP fisik. QR AR dibuat sebagai salinan cetak terpisah setelah publikasi; cetak otomatis awal dan file hasil digital tidak diubah.

## Pemeriksaan kompatibilitas source produksi (read-only)

Jangan menebak jenis database atau menyalin modul ke VPS hanya karena source beta memiliki nama helper yang sama. Untuk memeriksa arsip source produksi yang sudah diekstrak secara lokal, jalankan dari folder repository beta:

```bash
python tools/check_ar_production_compat.py --root "D:/path/KACA-ID-PUBLIC-VPS"
```

Probe ini hanya membaca `cloud_control/server.py` dan `cloud_control/ar_cloud.py`, menghitung SHA-256 source, serta memeriksa indikator SQLite/PostgreSQL, ekspresi DATA/DB, helper transaksi, autentikasi agent, dan registrasi AR. Probe tidak membuka database, membaca `.env`, menghubungi VPS, mencetak kredensial, atau mengubah file.

- `PRELIMINARY COMPATIBILITY PASS` hanya berarti kontrak source dasar cocok; bukan izin deployment.
- `REVIEW` berarti fingerprint source berbeda dari arsip yang sebelumnya ditinjau atau route AR sudah terdaftar. Bandingkan source dan hindari duplikasi route.
- `BLOCKED` berarti backend database/helper belum teridentifikasi atau prasyarat tidak lengkap.

Simpan output probe tanpa mengirim file database, `.env`, private key, token, atau nilai header booth. Jalankan pada arsip source produksi, bukan pada branch beta.

## Catatan deployment VPS produksi — blocker wajib diselesaikan

Modul `cloud_control/ar_cloud.py` saat ini dipasang pada `cloud_control/server.py`, yaitu implementasi referensi yang memakai SQLite dan `KACA_CLOUD_DATA_DIR`. Ini cukup untuk unit/integration test terisolasi, tetapi **belum boleh diasumsikan cocok dengan API produksi**.

Repository menyediakan `deploy/preflight-cloud-production.sh` yang secara eksplisit menghentikan deployment bila mendeteksi stack PostgreSQL + `cloud-api`, dan melarang penggantian stack tersebut dengan server SQLite referensi. Karena itu:
- Jangan mengganti container/API produksi dengan `cloud_control/server.py`.
- Jangan menjalankan migrasi SQLite atau menyalin file database referensi ke VPS.
- Porting endpoint AR ke backend produksi harus memakai autentikasi booth, koneksi PostgreSQL, transaction helper, dan kebijakan storage yang memang dipakai layanan aktif.
- Backup dan preflight read-only wajib dilakukan sebelum deployment. Sampai adapter produksi selesai dan diuji, endpoint `https://kacastudio.id/api/ar/v1/...` belum dinyatakan tersedia.

Status ini adalah blocker rilis end-to-end, bukan alasan untuk mengubah server produksi secara spekulatif.
