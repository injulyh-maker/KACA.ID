# KACA.ID AR Beta — Google Drive Only (Opsi A)

Status: **UJI COBA / BETA**  
Tanggal rancangan: 21 Desember 2026  
Branch: `feature/kaca-ar-web-beta`

## Keputusan arsitektur

AR Photo memakai Google Drive sebagai penyimpanan media dan metadata. Sistem AR tidak memakai database/API AR di Cloud VPS. WebAR adalah aplikasi web statis; file statis dapat diterbitkan melalui GitHub Pages atau hosting statis lain. Hosting halaman web tetap diperlukan, tetapi bukan VPS dan bukan tempat penyimpanan media.

## Alur

1. KACA Studio Windows atau KACA Android membuat ID AR unik untuk satu hasil cetak.
2. Aplikasi mengunggah foto target, video/Live Photo, target MindAR (`.mind`), dan `manifest.json` ke folder AR di Google Drive.
3. Aplikasi membagikan **hanya file yang memang perlu dibaca pengunjung** (manifest, target, target MindAR, dan video) dengan izin Reader. Folder induk tidak dibuat publik.
4. QR dicetak/ditampilkan dengan URL WebAR yang membawa ID file manifest.
5. Browser membuka aplikasi WebAR statis, membaca manifest dari Drive, meminta izin kamera, memuat target MindAR, lalu menampilkan video di atas foto cetak.

## Batas keamanan dan privasi

- Tidak ada Client Secret, refresh token, atau kredensial booth yang ditanam di HTML/JavaScript.
- API key browser bukan rahasia; wajib dibatasi berdasarkan HTTP referrer dan hanya mengizinkan Google Drive API.
- Jangan membagikan folder event atau folder sesi secara publik. Beri izin hanya pada file AR yang dipilih untuk dibagikan.
- Setiap file publik dapat diakses siapa pun yang memperoleh URL/ID. Pemilik studio harus memberi persetujuan sebelum membuat AR publik.
- Untuk hasil privat, diperlukan autentikasi pengunjung atau layanan token; hal tersebut di luar cakupan Opsi A murni.
- Google Drive bukan CDN. Uji CORS, streaming video, kuota API, ukuran file, dan batas unduhan pada perangkat nyata sebelum rilis.
- Jangan menghapus/mengubah jalur QR, Live Photo, atau upload Drive lama. Integrasi AR harus berupa proses tambahan yang gagal secara aman tanpa menghentikan cetak.

## Struktur folder yang disarankan

```
KACA STUDIO/
  AR/
    Studio_<studio-id>/
      2026/
        AR_<ar-id>/
          manifest.json
          target.jpg
          target.mind
          live-photo.mp4
```

Folder tetap privat. Berbagi Reader dilakukan per file, bukan pada folder induk.

## Format manifest v1

```json
{
  "schema": "kaca-ar-manifest/v1",
  "ar_id": "ar_...",
  "title": "KACA.ID AR Photo",
  "created_at": "2026-12-21T00:00:00Z",
  "target_file_id": "GOOGLE_DRIVE_FILE_ID",
  "target_mind_file_id": "GOOGLE_DRIVE_FILE_ID",
  "video_file_id": "GOOGLE_DRIVE_FILE_ID",
  "media_type": "video/mp4",
  "playback": { "autoplay": true, "muted": true, "loop": true }
}
```

ID file adalah referensi Drive, bukan kredensial OAuth. Manifest tidak boleh memuat email pelanggan, token akun, atau data pribadi yang tidak dibutuhkan.

## Fase implementasi

1. **WebAR prototype:** halaman statis membaca manifest Drive, meminta kamera, memuat target MindAR, dan menampilkan video.
2. **Drive publishing:** integrasi upload file AR, manifest, izin Reader per file, dan QR.
3. **Windows:** pemicu pembuatan AR setelah hasil foto siap; upload AR berjalan di latar belakang.
4. **Android:** memakai kontrak manifest/folder/QR yang sama.
5. **QR dan hasil cetak:** QR AR menjadi jalur tambahan; QR hasil foto dan Live Photo lama tetap utuh.
6. **Validasi beta:** uji kamera, kompatibilitas browser, CORS, streaming, kuota, privasi, dan kegagalan jaringan.

## Kriteria selesai beta

- Scan QR membuka halaman AR tanpa login ke KACA Cloud.
- Browser hanya membaca file yang ditunjuk manifest.
- Target cetak dikenali dan video muncul pada bidang foto.
- File biasa dan folder Drive tidak menjadi publik secara tidak sengaja.
- Kegagalan AR tidak menghambat sesi, cetak, QR lama, atau upload Live Photo.
- Uji pada Chrome Android dan Chrome desktop; Safari/iOS diuji terpisah.

## Status saat ini

Branch beta dan backup pra-AR tersedia. Scaffold WebAR dibuat terpisah dari jalur produksi. Belum ada integrasi upload/permission otomatis ke Windows/Android dan belum ada pengujian akun Google Drive nyata.


## Pembaruan Windows Automatic AR Photo Beta 0.9.127

- Windows mengambil `output.jpg` final dari backend lokal dan menjalankan MindAR Image Compiler otomatis di renderer saat operator menekan tombol publikasi AR.
- Tidak ada pemilih file `.mind` atau proses unduh/unggah target manual.
- Persetujuan publik tetap wajib secara eksplisit per sesi sebelum foto target dan Live Photo dipublikasikan.
- Paket AR tetap berada di folder AR terpisah. Jalur upload sesi lama untuk `Photos/`, `Final_Results/`, `Live_Photos/`, GIF, Original, dan Hasil Frame tidak diubah oleh fitur ini.
- Kompilasi dan upload AR dilakukan setelah hasil sesi tampil; tidak menjadi prasyarat antrean cetak. Bila gagal, hasil cetak, QR lama, dan Live Photo biasa tetap dapat digunakan.
- WebAR membutuhkan hosting statis HTTPS (GitHub Pages direncanakan) dan Google Drive API key publik yang dibatasi pada domain Pages dan Drive API. API key belum dapat diisi otomatis oleh repository; harus disediakan melalui konfigurasi hosting.
- Status: integrasi otomatis Windows beta; belum diuji dengan Google Drive nyata, printer, foto cetak, atau kamera HP.


## GitHub Pages deployment

- Static WebAR di-deploy dari `ar-web/` melalui GitHub Actions workflow `.github/workflows/deploy-kaca-ar-pages.yml`.
- URL project default: `https://injulyh-maker.github.io/KACA.ID/`.
- Repository Pages harus disetel ke **GitHub Actions**.
- Repository Actions secret `KACA_AR_DRIVE_API_KEY` harus berisi API key Drive yang dibatasi pada Google Drive API dan referrer `https://injulyh-maker.github.io/*`.
- API key hanya untuk akses browser ke file Drive yang memang dibagikan publik; OAuth secret/refresh token tidak pernah ditanam pada halaman.
