#!/usr/bin/env python3
"""Read-only compatibility probe for the KACA.ID production Cloud AR adapter.

This tool only parses source files and computes a source SHA-256. It does not
import the Cloud app, open the database, read .env files, contact the VPS,
create directories, write files, or print credentials.
"""
from __future__ import annotations

import argparse
import ast
import hashlib
from pathlib import Path
import re
import sys

REVIEWED_SERVER_SHA256 = "2525cbca5a23210c639387760568a018d043228a8706423e8654dd91bdf60776"
REQUIRED_HELPERS = {"transaction", "closing_sql", "agent_auth", "unix", "audit"}


def read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def top_level_names(tree: ast.Module) -> set[str]:
    names: set[str] = set()
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            names.add(node.name)
        elif isinstance(node, (ast.Assign, ast.AnnAssign)):
            targets = node.targets if isinstance(node, ast.Assign) else [node.target]
            for target in targets:
                if isinstance(target, ast.Name):
                    names.add(target.id)
    return names


def assignment_expression(tree: ast.Module, wanted: str) -> str | None:
    for node in tree.body:
        if isinstance(node, ast.Assign):
            if any(isinstance(t, ast.Name) and t.id == wanted for t in node.targets):
                return ast.unparse(node.value)
        elif isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name):
            if node.target.id == wanted:
                return ast.unparse(node.value)
    return None


def imported_modules(tree: ast.Module) -> set[str]:
    found: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            found.update(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module:
            found.add(node.module)
    return found


def called_names(tree: ast.Module) -> set[str]:
    return {
        node.func.id for node in ast.walk(tree)
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name)
    }


def route_paths(tree: ast.Module) -> set[str]:
    found: set[str] = set()
    for node in ast.walk(tree):
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        for dec in node.decorator_list:
            if isinstance(dec, ast.Call) and isinstance(dec.func, ast.Attribute):
                if isinstance(dec.func.value, ast.Name) and dec.func.value.id == "app":
                    if dec.args and isinstance(dec.args[0], ast.Constant) and isinstance(dec.args[0].value, str):
                        found.add(dec.args[0].value)
    return found


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path.cwd(),
                        help="Extracted KACA-ID-PUBLIC-VPS source root")
    parser.add_argument("--ar-cloud", type=Path, default=None,
                        help="Beta ar_cloud.py path (defaults to <root>/cloud_control/ar_cloud.py)")
    parser.add_argument("--expected-server-sha256", default=REVIEWED_SERVER_SHA256,
                        help="Reviewed production server.py SHA-256")
    args = parser.parse_args()

    root = args.root.resolve()
    server_path = root / "cloud_control" / "server.py"
    ar_path = (args.ar_cloud or (root / "cloud_control" / "ar_cloud.py")).resolve()
    if not server_path.is_file():
        print("BLOCKED: cloud_control/server.py not found under --root")
        return 2
    if not ar_path.is_file():
        print(f"BLOCKED: beta ar_cloud.py not found at {ar_path}")
        return 2

    server_source = read_text(server_path)
    ar_source = read_text(ar_path)
    try:
        server_tree = ast.parse(server_source, filename=str(server_path))
        ar_tree = ast.parse(ar_source, filename=str(ar_path))
    except SyntaxError as exc:
        print(f"BLOCKED: Python syntax error at {exc.filename}:{exc.lineno}")
        return 2

    digest = hashlib.sha256(server_path.read_bytes()).hexdigest()
    names = top_level_names(server_tree)
    modules = imported_modules(server_tree)
    calls = called_names(server_tree)
    routes = route_paths(server_tree)

    sqlite_signals = (
        "sqlite3" in modules
        or "sqlite3.connect" in server_source
        or "cloud.sqlite3" in server_source
    )
    postgres_signals = any(
        token in modules or token in server_source.lower()
        for token in ("psycopg", "asyncpg", "postgresql")
    )
    db_expression = assignment_expression(server_tree, "DB")
    data_expression = assignment_expression(server_tree, "DATA")
    helper_missing = sorted(REQUIRED_HELPERS - names)
    has_ar_registration = "attach_ar_cloud" in calls
    ar_attach_exists = "attach_ar_cloud" in ar_source and "def attach_ar_cloud" in ar_source
    expected_match = bool(args.expected_server_sha256) and digest.lower() == args.expected_server_sha256.lower()

    print("KACA.ID production AR compatibility probe — READ ONLY")
    print(f"Source root: {root}")
    print(f"server.py SHA-256: {digest}")
    print("Reviewed source fingerprint: MATCH" if expected_match else "Reviewed source fingerprint: DIFFERENT (review source diff before integration)")
    print(f"DATA expression: {data_expression or 'not found'}")
    print(f"DB expression: {db_expression or 'not found'}")
    print(f"Database signals: SQLite={sqlite_signals}, PostgreSQL={postgres_signals}")
    print("Required production helpers: " + (", ".join(sorted(REQUIRED_HELPERS & names)) or "none"))
    print("Missing helpers: " + (", ".join(helper_missing) if helper_missing else "none"))
    print(f"Booth agent authentication dependency: {'present' if 'agent_auth' in names else 'missing'}")
    print(f"AR attach function in ar_cloud.py: {'present' if ar_attach_exists else 'missing'}")
    print(f"AR routes already registered in server.py: {'yes' if has_ar_registration else 'no'}")
    print(f"Existing public AR route paths: {sum(1 for p in routes if p.startswith('/api/ar/'))}")

    if sqlite_signals == postgres_signals:
        print("RESULT: BLOCKED — database backend is ambiguous or not detected.")
        return 3
    if helper_missing or not data_expression or not ar_attach_exists:
        print("RESULT: BLOCKED — production adapter prerequisites are incomplete.")
        return 3
    if has_ar_registration:
        print("RESULT: REVIEW — AR registration already exists; check duplicate routes before applying anything.")
        return 4
    if not expected_match:
        print("RESULT: REVIEW — source differs from the previously reviewed fingerprint; compare current source before integration.")
        return 4
    print("RESULT: PRELIMINARY COMPATIBILITY PASS — source contract appears compatible.")
    print("This is not deployment approval. Run isolated integration tests and review the exact diff first.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
