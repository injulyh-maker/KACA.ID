# Cloud installer release version — integration guide

Problem: Production Cloud /cloud release rows continue to display `0.9.88`
for different uploaded EXE files. The version field should be determined on the
**server**, not inherited from a previous release or supplied by the browser.

**This helper is not deployed to the production VPS.** The production project
(`/opt/kaca-id/KACA-ID-PUBLIC-VPS`) contains `cloud_control/web/cloud.html`
and a separate upload endpoint, neither of which is present in this GitHub tree.
Inspect those files before integrating the helper.

After the upload completes into a private temporary file:

```python
from cloud_control.release_version import read_installer_metadata
metadata = read_installer_metadata(staged_path, original_filename)
# Use metadata["version"] for the database release version and UI response.
# Use metadata["sha256"] for the checksum; metadata["size_bytes"] for the size.
# Do not use client form version, previous release version or a hard-coded default.
```

- Preserve existing draft/publish lifecycle, authentication, quota, download URL
  controls and storage paths. Update both release creation and replacement flows.
- Prefer installing `pefile` on the server to compare the EXE's embedded
  ProductVersion with the filename. Without pefile the version is inferred only
  from the filename; do not claim it is binary-verified.
- Existing duplicate 0.9.88 records must be **reprocessed from their actual
  stored EXEs** before updating their versions. Never rewrite metadata blindly.
- Present the derived version as read-only; show validation errors for ambiguous
  filenames, and handle exact-version duplicate drafts explicitly.
- Check download page and checksum after integration, and keep a backup of the
  production database before any migration.

Testing:
`python -m unittest discover -s cloud_control/tests -p 'test_release_version.py'`.
