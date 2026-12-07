#!/usr/bin/env python3
"""Idempotent, fail-closed installer of Super Admin cleanup API on actual VPS server.

Requires cloud_control/admin_storage.py copied first. Does NOT enable deletion.
The operation needs BOTH environment variables AND a verified offsite backup.
Use only in the production source directory; image rebuild occurs separately.
"""
from pathlib import Path
from datetime import datetime, timezone
import os, shutil, tempfile

ROOT=Path("cloud_control")
TARGET=ROOT/"server.py"
STORAGE=ROOT/"admin_storage.py"
MARKER="KACA_SUPERADMIN_CLEANUP_EXTENSION_V1"
BLOCK="""

# KACA_SUPERADMIN_CLEANUP_EXTENSION_V1
# Fail closed; requires KACA_CLOUD_ENABLE_ADMIN_PURGE=1 AND
# KACA_CLOUD_ADMIN_PURGE_BACKUP_VERIFIED=1 via Docker container env.
from cloud_control.admin_storage import attach_admin_storage as _attach_booth_cleanup
_attach_booth_cleanup(
    app,
    data=DATA,
    transaction=transaction,
    closing_sql=closing_sql,
    admin_auth=admin_auth,
    audit=audit,
    unix=unix,
)
"""

def main():
    for path in (TARGET, STORAGE):
        if not path.is_file():
            raise SystemExit("BLOCKED: missing "+str(path))
    old=TARGET.read_text(encoding="utf-8")
    if MARKER in old:
        print("ALREADY INSTALLED: no changes")
        return
    if "KACA_STUDIO_PRODUCTION_EXTENSION_V1" not in old:
        raise SystemExit("BLOCKED: production analytics extension missing")
    for required in ("from cloud_control.web_gallery import attach_gallery",
                     "from . import security_auth as mfa_tools"):
        if required not in old:
            raise SystemExit("BLOCKED: production security/gallery integration changed: "+required)
    if 'KACA_CLOUD_ADMIN_PURGE_BACKUP_VERIFIED' not in STORAGE.read_text(encoding="utf-8"):
        raise SystemExit("BLOCKED: admin_storage.py does not have the dual fail-closed gate")
    new=old+BLOCK
    compile(new,str(TARGET),"exec")
    private=ROOT/".studio-backups"
    private.mkdir(exist_ok=True,mode=0o700)
    os.chmod(private,0o700)
    backup=private/("server.py.before-cleanup-"+
                     datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")+".bak")
    shutil.copy2(TARGET,backup)
    fd,temp=tempfile.mkstemp(dir=ROOT,prefix=".server-cleanup-")
    try:
        os.fchmod(fd,TARGET.stat().st_mode&0o777)
        with os.fdopen(fd,"w",encoding="utf-8") as out:
            out.write(new)
            out.flush()
            os.fsync(out.fileno())
        os.replace(temp,TARGET)
    finally:
        if os.path.exists(temp):
            os.unlink(temp)
    print("PATCH INSTALLED - DELETION STILL DISABLED BY DEFAULT")
    print("ROLLBACK CODE:",backup)
if __name__=="__main__":
    main()
