(() => {
  const fileInput = document.getElementById("target-file");
  const preview = document.getElementById("preview");
  const emptyPreview = document.getElementById("empty-preview");
  const meta = document.getElementById("image-meta");
  const compileButton = document.getElementById("compile");
  const status = document.getElementById("status");
  const progressBar = document.getElementById("progress-bar");
  const download = document.getElementById("download");
  let selectedFile = null;
  let previewUrl = null;
  let busy = false;

  const setStatus = (message) => { status.textContent = message; };
  const setProgress = (value) => {
    const safe = Math.max(0, Math.min(100, Number(value) || 0));
    progressBar.style.width = safe + "%";
  };

  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0] || null;
    selectedFile = null;
    compileButton.disabled = true;
    download.hidden = true;
    setProgress(0);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    preview.removeAttribute("src");
    preview.hidden = true;
    emptyPreview.hidden = false;
    if (!file) { meta.textContent = "Belum ada foto dipilih."; return; }
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setStatus("Format tidak didukung. Pilih JPG, PNG, atau WEBP.");
      fileInput.value = "";
      return;
    }
    previewUrl = URL.createObjectURL(file);
    preview.onload = () => {
      if (preview.naturalWidth < 320 || preview.naturalHeight < 320) {
        selectedFile = null;
        compileButton.disabled = true;
        setStatus("Resolusi foto terlalu kecil. Gunakan foto minimal 320 × 320 piksel.");
        return;
      }
      selectedFile = file;
      compileButton.disabled = false;
      emptyPreview.hidden = true;
      meta.textContent = file.name + " · " + preview.naturalWidth + " × " + preview.naturalHeight + " px · " + (file.size / 1048576).toFixed(2) + " MB";
      setStatus("Foto siap dikompilasi.");
    };
    preview.onerror = () => setStatus("Foto tidak dapat dibaca oleh browser.");
    preview.src = previewUrl;
    preview.hidden = false;
  });

  compileButton.addEventListener("click", async () => {
    if (busy || !selectedFile) return;
    const Compiler = window.MINDAR?.IMAGE?.Compiler;
    if (typeof Compiler !== "function") {
      setStatus("Library MindAR gagal dimuat. Periksa koneksi internet lalu muat ulang halaman.");
      return;
    }
    busy = true;
    compileButton.disabled = true;
    download.hidden = true;
    setProgress(0);
    setStatus("Menyiapkan foto untuk kompilasi…");
    let imageUrl;
    try {
      imageUrl = URL.createObjectURL(selectedFile);
      const image = new Image();
      image.src = imageUrl;
      await image.decode();
      const compiler = new Compiler();
      await compiler.compileImageTargets([image], (progress) => {
        setProgress(progress);
        setStatus("Mengompilasi fitur target: " + Number(progress).toFixed(1) + "%");
      });
      const buffer = await compiler.exportData();
      if (!buffer || !buffer.byteLength) throw new Error("Compiler tidak menghasilkan data target.");
      const blob = new Blob([buffer], { type: "application/octet-stream" });
      const outputUrl = URL.createObjectURL(blob);
      download.href = outputUrl;
      download.download = (selectedFile.name.replace(/\.[^.]+$/, "") || "kaca-ar-target") + ".mind";
      download.hidden = false;
      setProgress(100);
      setStatus("Berhasil. Unduh berkas .mind, lalu pasangkan dengan foto target yang sama.");
    } catch (error) {
      console.error("KACA AR target compilation failed", error);
      setStatus(error?.message || "Kompilasi gagal. Coba foto target lain.");
    } finally {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
      busy = false;
      compileButton.disabled = !selectedFile;
    }
  });
})();
