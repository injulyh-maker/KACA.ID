import hashlib
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from cloud_control.release_version import (
    ReleaseVersionError, filename_version, read_installer_metadata,
)

class ReleaseVersionTests(unittest.TestCase):
    def test_build_filename(self):
        self.assertEqual(filename_version("KACA-ID-Setup-0.9.109-build.435-x64.exe"), "0.9.109-build.435")

    def test_legacy_filename(self):
        self.assertEqual(filename_version("KACA-ID-Setup-0.9.88-x64.exe"), "0.9.88")

    def test_unknown_name_rejected(self):
        with self.assertRaises(ReleaseVersionError):
            filename_version("setup-latest.exe")

    def test_header_and_digest(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "staged_upload.tmp"
            data = b"MZ" + b"not-a-real-PE-fixture"
            path.write_bytes(data)
            with patch("cloud_control.release_version._pe_product_version", return_value=None):
                result = read_installer_metadata(path, "KACA-ID-Setup-0.9.109-build.435-x64.exe")
            self.assertEqual(result["version"], "0.9.109-build.435")
            self.assertEqual(result["sha256"], hashlib.sha256(data).hexdigest())
            self.assertEqual(result["size_bytes"], len(data))

    def test_wrong_file_header(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "fake.exe"
            path.write_bytes(b"not-windows")
            with self.assertRaises(ReleaseVersionError):
                read_installer_metadata(path, "KACA-ID-Setup-0.9.109-build.435-x64.exe")

if __name__ == "__main__":
    unittest.main()
