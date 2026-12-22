import * as THREE from "three";
import { MindARThree } from "mindar-image-three";

const $ = (id) => document.getElementById(id);
const button = $("start");
const statusNode = $("status");
const stage = $("ar-stage");
const params = new URLSearchParams(location.search);
const arId = params.get("ar") || params.get("id") || "";
const CLOUD_ORIGIN = "https://kacastudio.id";
const SAFE_AR_ID = /^[A-Za-z0-9_-]{8,100}$/;

function status(message) { statusNode.textContent = message; }

function cameraErrorMessage(error) {
  const name = error?.name || "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
    return "Izin kamera ditolak. Izinkan Camera untuk situs KACA.ID melalui pengaturan situs browser, lalu muat ulang halaman.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "Kamera tidak ditemukan. Pastikan perangkat memiliki kamera dan tidak sedang dinonaktifkan.";
  }
  if (name === "NotReadableError" || name === "TrackStartError" || name === "AbortError") {
    return "Kamera sedang digunakan aplikasi lain atau gagal dibuka. Tutup aplikasi kamera lain, lalu coba lagi.";
  }
  if (name === "OverconstrainedError" || name === "ConstraintNotSatisfiedError") {
    return "Kamera tidak mendukung pengaturan yang diminta browser. Coba gunakan browser terbaru.";
  }
  return error?.message || "Browser gagal mengakses kamera.";
}

function checkCameraSupport() {
  if (!window.isSecureContext || (location.protocol !== "https:" && location.hostname !== "localhost")) {
    throw new Error("Kamera membutuhkan halaman HTTPS. Buka halaman AR melalui alamat HTTPS KACA.ID.");
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Browser ini tidak menyediakan akses kamera. Gunakan Chrome atau Safari versi terbaru melalui HTTPS.");
  }
}

function cameraErrorMessage(error) {
  const name = error?.name || "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
    return "Izin kamera ditolak. Izinkan Camera untuk situs KACA.ID melalui pengaturan situs browser, lalu muat ulang halaman.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "Kamera tidak ditemukan. Pastikan perangkat memiliki kamera dan tidak sedang dinonaktifkan.";
  }
  if (name === "NotReadableError" || name === "TrackStartError" || name === "AbortError") {
    return "Kamera sedang digunakan aplikasi lain atau gagal dibuka. Tutup aplikasi kamera lain, lalu coba lagi.";
  }
  if (name === "OverconstrainedError" || name === "ConstraintNotSatisfiedError") {
    return "Kamera tidak mendukung pengaturan yang diminta browser. Coba gunakan browser terbaru.";
  }
  return error?.message || "Browser gagal mengakses kamera.";
}

function cloudAssetUrl(kind) {
  if (!SAFE_AR_ID.test(arId)) throw new Error("ID AR pada QR tidak valid.");
  if (!["target.mind", "live-photo.webm", "live-photo.mp4"].includes(kind)) throw new Error("Jenis aset AR tidak valid.");
  return `${CLOUD_ORIGIN}/api/ar/v1/${encodeURIComponent(arId)}/assets/${kind}`;
}

async function loadManifest() {
  if (!SAFE_AR_ID.test(arId)) throw new Error("QR tidak menyertakan ID AR KACA.ID yang valid.");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(`${CLOUD_ORIGIN}/api/ar/v1/${encodeURIComponent(arId)}/manifest`, {
      cache: "no-store", credentials: "omit", headers: { "Accept": "application/json" }, signal: controller.signal
    });
    if (!response.ok) throw new Error(`Data AR KACA Cloud tidak dapat dibaca (HTTP ${response.status}).`);
    const manifest = await response.json();
    if (manifest.schema !== "kaca-ar-manifest/v2") throw new Error("Versi manifest AR Cloud tidak didukung.");
    if (manifest.ar_id !== arId) throw new Error("ID AR pada manifest tidak cocok.");
    const ratio = Number(manifest.target_aspect_ratio);
    if (!Number.isFinite(ratio) || ratio <= 0.1 || ratio > 10) throw new Error("Rasio foto target pada manifest tidak valid.");
    if (!["live-photo.webm", "live-photo.mp4"].includes(manifest.media_asset)) throw new Error("Format video AR pada manifest tidak didukung.");
    return manifest;
  } catch (error) {
    if (error.name === "AbortError") throw new Error("Koneksi ke KACA Cloud terlalu lama. Periksa koneksi internet dan coba lagi.");
    if (error instanceof TypeError) throw new Error("KACA Cloud tidak dapat dihubungi. Periksa koneksi atau konfigurasi API AR Cloud.");
    throw error;
  } finally { clearTimeout(timeout); }
}

async function startExperience() {
  button.disabled = true;
  button.textContent = "Memeriksa kamera…";
  status("Meminta izin kamera perangkat…");
  let mindar;
  let video;
  try {
    checkCameraSupport();
    status("Dukungan kamera tersedia. Mengambil data AR dari KACA Cloud…");
    const manifest = await loadManifest();
    video = document.createElement("video");
    video.crossOrigin = "anonymous";
    video.src = cloudAssetUrl(manifest.media_asset);
    video.loop = manifest.playback?.loop !== false;
    video.muted = manifest.playback?.muted !== false;
    video.playsInline = true;
    video.setAttribute("playsinline", "");
    video.preload = "auto";

    mindar = new MindARThree({
      container: stage,
      imageTargetSrc: cloudAssetUrl("target.mind"),
      uiLoading: "no", uiScanning: "no", uiError: "no"
    });
    const { renderer, scene, camera } = mindar;
    const anchor = mindar.addAnchor(0);
    const texture = new THREE.VideoTexture(video);
    texture.encoding = THREE.sRGBEncoding;
    const material = new THREE.MeshBasicMaterial({ map: texture });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1 / manifest.target_aspect_ratio), material);
    anchor.group.add(plane);
    anchor.onTargetFound = () => {
      status("Foto dikenali. Memutar AR Photo…");
      video.play().catch(() => status("Foto dikenali. Sentuh layar untuk memulai video."));
    };
    anchor.onTargetLost = () => { status("Arahkan kamera kembali ke foto cetak."); video.pause(); };
    status("Membuka kamera AR…");
    try {
      await mindar.start();
    } catch (cameraError) {
      throw new Error(cameraErrorMessage(cameraError));
    }
    $("intro").classList.add("hidden");
    status("Kamera aktif. Arahkan ke foto cetak KACA.ID.");
    renderer.setAnimationLoop(() => renderer.render(scene, camera));
  } catch (error) {
    console.error("KACA AR start failed:", error);
    if (video) { video.pause(); video.removeAttribute("src"); video.load(); }
    if (mindar) { try { mindar.stop(); } catch (_) {} }
    status(error?.message || "AR tidak dapat dimulai.");
    button.disabled = false;
    button.textContent = "Coba lagi";
  }
}

button.addEventListener("click", startExperience);
if (!SAFE_AR_ID.test(arId)) {
  button.disabled = true;
  button.textContent = "QR AR tidak valid";
  status("Buka halaman ini melalui QR AR KACA.ID yang diterbitkan dari booth.");
} else {
  button.disabled = false;
  button.textContent = "Mulai AR Photo";
  status("Konfigurasi siap. Tekan Mulai AR Photo untuk mengaktifkan kamera.");
}
window.KACA_AR_READY?.();
