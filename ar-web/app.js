import * as THREE from "three";
import { MindARThree } from "mindar-image-three";

const $ = (id) => document.getElementById(id);
const button = $("start");
const statusNode = $("status");
const stage = $("ar-stage");
const params = new URLSearchParams(location.search);
const manifestId = params.get("manifest");
const apiKey = window.KACA_AR_CONFIG?.driveApiKey || "";

function status(message) { statusNode.textContent = message; }

function driveMediaUrl(fileId) {
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(String(fileId || ""))) {
    throw new Error("ID file Google Drive pada manifest tidak valid.");
  }
  return `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&key=${encodeURIComponent(apiKey)}`;
}

async function loadManifest() {
  if (!manifestId) throw new Error("QR tidak menyertakan ID manifest AR.");
  if (!apiKey || apiKey.includes("REPLACE_WITH")) {
    throw new Error("API key Google Drive belum dikonfigurasi pada config.js.");
  }
  const response = await fetch(driveMediaUrl(manifestId), { cache: "no-store" });
  if (!response.ok) throw new Error(`Manifest Drive tidak dapat dibaca (HTTP ${response.status}). Pastikan file dibagikan sebagai Reader.`);
  const manifest = await response.json();
  if (manifest.schema !== "kaca-ar-manifest/v1") throw new Error("Versi manifest AR tidak didukung.");
  if (!manifest.target_mind_file_id || !manifest.video_file_id) throw new Error("Manifest belum memiliki target MindAR dan video.");
  const ratio = Number(manifest.target_aspect_ratio);
  if (!Number.isFinite(ratio) || ratio <= 0.1 || ratio > 10) throw new Error("Rasio foto target pada manifest tidak valid.");
  return manifest;
}

async function startExperience() {
  button.disabled = true;
  status("Mengambil data AR dari Google Drive…");
  let mindar;
  let video;
  try {
    const manifest = await loadManifest();
    const targetUrl = driveMediaUrl(manifest.target_mind_file_id);
    const videoUrl = driveMediaUrl(manifest.video_file_id);
    video = document.createElement("video");
    video.src = videoUrl;
    video.crossOrigin = "anonymous";
    video.loop = manifest.playback?.loop !== false;
    video.muted = manifest.playback?.muted !== false;
    video.playsInline = true;
    video.setAttribute("playsinline", "");
    video.preload = "auto";

    mindar = new MindARThree({ container: stage, imageTargetSrc: targetUrl, uiLoading: "no", uiScanning: "no", uiError: "no" });
    const { renderer, scene, camera } = mindar;
    const anchor = mindar.addAnchor(0);
    const texture = new THREE.VideoTexture(video);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({ map: texture });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1 / manifest.target_aspect_ratio), material);
    anchor.group.add(plane);
    anchor.onTargetFound = () => {
      status("Foto dikenali. Memutar AR Photo…");
      video.play().catch(() => status("Foto dikenali. Sentuh layar untuk memulai video."));
    };
    anchor.onTargetLost = () => { status("Arahkan kamera kembali ke foto cetak."); video.pause(); };
    await mindar.start();
    $("intro").classList.add("hidden");
    status("Kamera aktif. Arahkan ke foto cetak KACA.ID.");
    renderer.setAnimationLoop(() => renderer.render(scene, camera));
  } catch (error) {
    if (video) { video.pause(); video.removeAttribute("src"); video.load(); }
    if (mindar) { try { mindar.stop(); } catch (_) {} }
    status(error?.message || "AR tidak dapat dimulai.");
    button.disabled = false;
  }
}

button.addEventListener("click", startExperience);
if (!manifestId) status("Buka halaman ini melalui QR AR KACA.ID.");
else if (!apiKey || apiKey.includes("REPLACE_WITH")) status("Konfigurasi API key diperlukan sebelum uji Drive.");
else { button.disabled = false; status("Siap memuat AR Photo dari Google Drive."); }
