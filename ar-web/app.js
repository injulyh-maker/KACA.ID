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

function cloudAssetUrl(kind) {
  if (!SAFE_AR_ID.test(arId)) throw new Error("ID AR pada QR tidak valid.");
  if (!["target.mind", "live-photo.mp4"].includes(kind)) throw new Error("Jenis aset AR tidak valid.");
  return `${CLOUD_ORIGIN}/api/ar/v1/${encodeURIComponent(arId)}/assets/${kind}`;
}

async function loadManifest() {
  if (!SAFE_AR_ID.test(arId)) throw new Error("QR tidak menyertakan ID AR KACA.ID yang valid.");
  const response = await fetch(`${CLOUD_ORIGIN}/api/ar/v1/${encodeURIComponent(arId)}/manifest`, {
    cache: "no-store",
    credentials: "omit",
    headers: { "Accept": "application/json" }
  });
  if (!response.ok) throw new Error(`Data AR KACA Cloud tidak dapat dibaca (HTTP ${response.status}).`);
  const manifest = await response.json();
  if (manifest.schema !== "kaca-ar-manifest/v2") throw new Error("Versi manifest AR Cloud tidak didukung.");
  if (manifest.ar_id !== arId) throw new Error("ID AR pada manifest tidak cocok.");
  const ratio = Number(manifest.target_aspect_ratio);
  if (!Number.isFinite(ratio) || ratio <= 0.1 || ratio > 10) throw new Error("Rasio foto target pada manifest tidak valid.");
  return manifest;
}

async function startExperience() {
  button.disabled = true;
  status("Mengambil data AR dari KACA Cloud…");
  let mindar;
  let video;
  try {
    const manifest = await loadManifest();
    const targetUrl = cloudAssetUrl("target.mind");
    const videoUrl = cloudAssetUrl("live-photo.mp4");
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
if (!SAFE_AR_ID.test(arId)) status("Buka halaman ini melalui QR AR KACA.ID.");
else { button.disabled = false; status("Siap memuat AR Photo dari KACA Cloud."); }
