"""KACA.ID installer release metadata derived from the uploaded EXE.

Use this in the production upload endpoint *after* the temporary upload has
finished and *before* writing its database record. Never accept the browser's
version field as authoritative.
"""
from __future__ import annotations
from pathlib import Path
import hashlib
import re

_NAME = re.compile(
    r"^KACA[-_. ]?ID[-_. ]?Setup[-_. ]?v?(?P<version>[0-9]+\.[0-9]+\.[0-9]+"
    r"(?:-build\.[0-9]+)?)[-_. ]?x64\.exe$", re.IGNORECASE
)
_VERSION = re.compile(r"^[0-9]+\.[0-9]+\.[0-9]+(?:-build\.[0-9]+)?$", re.IGNORECASE)


class ReleaseVersionError(ValueError):
    pass


def filename_version(filename: str) -> str:
    """Recognize KACA-ID-Setup-0.9.109-build.435-x64.exe and legacy names."""
    match = _NAME.fullmatch(Path(filename).name)
    if not match:
        raise ReleaseVersionError(
            "Nama installer tidak mengandung versi KACA.ID yang valid. "
            "Contoh: KACA-ID-Setup-0.9.109-build.435-x64.exe"
        )
    return match.group("version").lower()


def _pe_product_version(executable: Path) -> str | None:
    """Read Windows ProductVersion if pefile is installed on the Cloud server.

    A PE numeric file version can omit the prerelease/build suffix; the base
    version must still agree with the filename.
    """
    try:
        import pefile
    except ImportError:
        return None
    try:
        pe = pefile.PE(str(executable), fast_load=True)
        try:
            pe.parse_data_directories(
                directories=[pefile.DIRECTORY_ENTRY["IMAGE_DIRECTORY_ENTRY_RESOURCE"]]
            )
            for info in getattr(pe, "FileInfo", []):
                for item in info if isinstance(info, list) else [info]:
                    for table in getattr(item, "StringTable", []):
                        for key, value in table.entries.items():
                            key = key.decode("utf-8", "replace") if isinstance(key, bytes) else str(key)
                            if key.lower() in ("productversion", "fileversion"):
                                value = value.decode("utf-8", "replace") if isinstance(value, bytes) else str(value)
                                found = re.search(r"\d+\.\d+\.\d+(?:-build\.\d+)?", value)
                                if found:
                                    return found.group(0).lower()
            return None
        finally:
            pe.close()
    except (OSError, ValueError, pefile.PEFormatError) as exc:
        raise ReleaseVersionError(f"Installer Windows tidak dapat dibaca: {exc}") from exc


def read_installer_metadata(path: str | Path, original_filename: str | None = None) -> dict:
    """Return canonical release metadata, rejecting mismatched PE versions.

    The upload endpoint must enforce authentication, size quotas, unique upload
    paths, atomic commits and draft/published-state permissions separately.
    """
    executable = Path(path)
    if not executable.is_file():
        raise ReleaseVersionError("Berkas installer yang diunggah tidak ditemukan.")
    release_version = filename_version(original_filename or executable.name)
    with executable.open("rb") as reader:
        if reader.read(2) != b"MZ":
            raise ReleaseVersionError("File yang diunggah bukan executable Windows (MZ).")
        reader.seek(0)
        digest = hashlib.file_digest(reader, "sha256").hexdigest()
    embedded = _pe_product_version(executable)
    if embedded:
        filename_base = release_version.split("-build.")[0]
        embedded_base = embedded.split("-build.")[0]
        if filename_base != embedded_base:
            raise ReleaseVersionError(
                f"Versi internal EXE ({embedded}) tidak cocok dengan nama file ({release_version})."
            )
        if "-build." in embedded and release_version != embedded:
            raise ReleaseVersionError(
                f"Build internal EXE ({embedded}) tidak cocok dengan nama file ({release_version})."
            )
    return {
        "version": release_version,
        "filename": original_filename or executable.name,
        "sha256": digest,
        "size_bytes": executable.stat().st_size,
        "version_source": "pe+filename" if embedded else "filename",
    }
