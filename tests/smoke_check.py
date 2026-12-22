#!/usr/bin/env python3
"""
Static & structural integrity verification for Papa Lolo Laundry.
Checks:
1. Required directory layout & rescued static assets exist.
2. Zero inline JS event handlers remain in index.html.
3. Local asset links in index.html exist on disk.
4. All ES Module relative imports resolve to existing files and exported symbols.
5. All byId('...') references in src/ exist in index.html.
"""
from __future__ import annotations

from collections import Counter
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
INDEX_HTML = ROOT / "index.html"
SRC_DIR = ROOT / "src"

REQUIRED_PATHS = [
    "index.html",
    "preview.html",
    "manifest.webmanifest",
    "vercel.json",
    ".vercelignore",
    "README.md",
    ".gitignore",
    ".editorconfig",
    "capacitor.config.json",
    "docs/ARCHITECTURE.md",
    "docs/AUDIT_NOTES.md",
    "docs/SECURITY_AUDIT.md",
    "public/styles/main.css",
    "public/styles/print.css",
    "public/vendor/xlsx.full.min.js",
    "public/assets/icons/app-icon-foreground.png",
    "public/assets/icons/app-icon.webp",
    "public/assets/splash/splash.png",
    "src/main.js",
    "src/core/security.js",
    "src/data/apiClient.js",
    "src/data/repositories/auditRepository.js",
    "src/services/accountingService.js",
    "tests/accounting-test.html",
    "tests/accounting-test.js",
    "tools/dev_server.py",
    "tools/android-preview/preview.css",
    "tools/android-preview/preview.js",
]

IMPORT_RE = re.compile(
    r"import\s+\{([^}]+)\}\s+from\s+['\"](\.[^'\"]+)['\"]", re.MULTILINE
)
EXPORT_DECL_RE = re.compile(
    r"export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z_$][A-Za-z0-9_$]*)"
)
BY_ID_RE = re.compile(r"\bbyId\(\s*['\"]([A-Za-z0-9_-]+)['\"]\s*\)")
HTML_ID_RE = re.compile(r"\bid=['\"]([A-Za-z0-9_-]+)['\"]")
INLINE_HANDLER_RE = re.compile(r"\son(?:click|submit|change|input|keydown|keypress|keyup|load|error)=", re.IGNORECASE)
LOCAL_ASSET_RE = re.compile(r"(?:src|href)=['\"]((?!https?://|data:|#)[^'\"]+)['\"]")


def check_required_paths(errors: list[str]) -> None:
    for rel in REQUIRED_PATHS:
        if not (ROOT / rel).exists():
            errors.append(f"Missing required path: {rel}")


def check_html(errors: list[str]) -> set[str]:
    html = INDEX_HTML.read_text(encoding="utf-8")

    inline_matches = INLINE_HANDLER_RE.findall(html)
    if inline_matches:
        errors.append(f"Found inline JS event handlers in index.html: {inline_matches}")

    for asset in LOCAL_ASSET_RE.findall(html):
        if not (ROOT / asset).exists():
            errors.append(f"Missing local asset referenced by index.html: {asset}")

    all_ids = HTML_ID_RE.findall(html)
    dup_ids = [k for k, v in Counter(all_ids).items() if v > 1]
    if dup_ids:
        errors.append(f"Duplicate element IDs in index.html: {dup_ids}")

    id_set = set(all_ids)
    for attr in ("data-tab", "data-bottom-tab", "data-fab-view", "data-subtab-target", "data-jump-tab", "data-jump-view"):
        for target_id in re.findall(attr + r'=["\']([^"\']+)["\']', html):
            if target_id not in id_set:
                errors.append(f"{attr} target '{target_id}' not found in index.html")

    return id_set


def collect_exports(js_file: pathlib.Path) -> set[str]:
    text = js_file.read_text(encoding="utf-8")
    return set(EXPORT_DECL_RE.findall(text))


def check_js_modules(html_ids: set[str], errors: list[str]) -> int:
    js_files = sorted(SRC_DIR.rglob("*.js"))
    export_cache: dict[pathlib.Path, set[str]] = {}

    for js_file in js_files:
        text = js_file.read_text(encoding="utf-8")
        rel_file = js_file.relative_to(ROOT)

        # 1. Verify relative ES imports & symbols
        for raw_names, rel_target in IMPORT_RE.findall(text):
            target = (js_file.parent / rel_target).resolve()
            if not target.exists():
                errors.append(f"{rel_file}: broken import '{rel_target}'")
                continue

            if target not in export_cache:
                export_cache[target] = collect_exports(target)

            exports = export_cache[target]
            for token in raw_names.split(","):
                cleaned = token.strip()
                if not cleaned:
                    continue
                orig_name = cleaned.split(" as ")[0].strip()
                if orig_name not in exports:
                    errors.append(
                        f"{rel_file}: imported symbol '{orig_name}' not exported by '{rel_target}'"
                    )

        # 2. Verify all byId('...') references exist in index.html
        for dom_id in BY_ID_RE.findall(text):
            if dom_id not in html_ids:
                errors.append(f"{rel_file}: byId('{dom_id}') not found in index.html")

        # 3. Enforce layer boundary: localStorage only allowed inside src/data/
        if not str(rel_file).startswith("src/data/") and "localStorage" in text:
            errors.append(f"{rel_file}: direct localStorage access violates data-layer boundary")

    return len(js_files)


def check_preview(errors: list[str]) -> None:
    preview_html = (ROOT / "preview.html").read_text(encoding="utf-8")
    preview_js = (ROOT / "tools/android-preview/preview.js").read_text(encoding="utf-8")

    inline_matches = INLINE_HANDLER_RE.findall(preview_html)
    if inline_matches:
        errors.append(f"Found inline JS event handlers in preview.html: {inline_matches}")

    for asset in LOCAL_ASSET_RE.findall(preview_html):
        if not (ROOT / asset).exists():
            errors.append(f"Missing local asset referenced by preview.html: {asset}")

    preview_ids = set(HTML_ID_RE.findall(preview_html))
    for dom_id in re.findall(r"document\.getElementById\(\s*['\"]([A-Za-z0-9_-]+)['\"]\s*\)", preview_js):
        if dom_id not in preview_ids:
            errors.append(f"tools/android-preview/preview.js: getElementById('{dom_id}') not found in preview.html")


def check_security_policies(errors: list[str]) -> None:
    html = INDEX_HTML.read_text(encoding="utf-8")
    if 'http-equiv="Content-Security-Policy"' not in html:
        errors.append("index.html: missing Content-Security-Policy meta tag")

    if "admin / 123" in html:
        errors.append("index.html: found exposed default credentials hint")

    storage_src = (ROOT / "src/data/storage/storageAdapter.js").read_text(encoding="utf-8")
    if "password: '123'" in storage_src or 'password: "123"' in storage_src:
        errors.append("storageAdapter.js: found hardcoded weak default password")

    excel_src = (ROOT / "src/services/excelService.js").read_text(encoding="utf-8")
    raw_sheet_calls = re.findall(r"XLSXLib\.utils\.aoa_to_sheet\(", excel_src)
    if len(raw_sheet_calls) != 1:
        errors.append(
            f"excelService.js: expected exactly 1 sanitized aoa_to_sheet wrapper call, found {len(raw_sheet_calls)}"
        )

    # Validate Vercel & PWA JSON configs
    for json_file in ("vercel.json", "manifest.webmanifest", "capacitor.config.json"):
        try:
            data = json.loads((ROOT / json_file).read_text(encoding="utf-8"))
            if json_file == "vercel.json":
                if data.get("outputDirectory") != ".":
                    errors.append("vercel.json: outputDirectory must be '.' because public/ directory exists at root")
                for rw in data.get("rewrites", []):
                    dest = rw.get("destination", "").lstrip("/")
                    if dest and not (ROOT / dest).exists():
                        errors.append(f"vercel.json: rewrite destination '/{dest}' does not exist")
            if json_file == "manifest.webmanifest":
                for ic in data.get("icons", []):
                    src = ic.get("src", "").lstrip("/")
                    if src and not (ROOT / src).exists():
                        errors.append(f"manifest.webmanifest: icon '{src}' does not exist")
        except Exception as exc:
            errors.append(f"{json_file}: invalid JSON ({exc})")


def main() -> int:
    errors: list[str] = []
    check_required_paths(errors)
    html_ids = check_html(errors)
    check_preview(errors)
    check_security_policies(errors)
    js_count = check_js_modules(html_ids, errors)

    if errors:
        print("FAILED smoke checks:")
        for err in errors:
            print(f"  - {err}")
        return 1

    print(
        f"PASSED all smoke checks! "
        f"({js_count} ES modules verified, {len(html_ids)} DOM IDs matched, 0 inline JS handlers, 0 broken imports)"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
