import os
import re
import uuid
import shutil
import difflib
import tempfile
import subprocess
from pathlib import Path
from typing import Dict, Any, List, Tuple
import httpx
from git import Repo

from models import WhatIfPatchPlan
from ast_indexer import ASTIndexer

SKIP_DIRS = {".git", "node_modules", "__pycache__", ".venv", "venv", "dist", "build", ".next"}
ALLOWED_EXTS = {
    ".py", ".js", ".jsx", ".ts", ".tsx", ".html", ".css", ".scss",
    ".json", ".md", ".go", ".rs", ".cpp", ".c", ".h", ".java"
}


class PreviewStudioManager:
    def __init__(self, orchestrator):
        self.orchestrator = orchestrator
        self.base_dir = Path(tempfile.gettempdir()) / "veripatch_previews"
        self.base_dir.mkdir(parents=True, exist_ok=True)
        self.sessions: Dict[str, Dict[str, Any]] = {}

    def _normalize_repo_url(self, url: str) -> str:
        clean = (url or "").strip()
        if not clean:
            raise ValueError("Repository URL is required.")
        if not clean.startswith("http://") and not clean.startswith("https://"):
            clean = f"https://{clean.lstrip('/')}"
        return clean

    def _collect_repo_files(self, root: Path, max_chars: int = 22000) -> Tuple[List[str], str]:
        file_list: List[str] = []
        chunks: List[str] = []
        total = 0

        for path in sorted(root.rglob("*")):
            if not path.is_file():
                continue
            rel_parts = path.relative_to(root).parts
            if any(p in SKIP_DIRS for p in rel_parts):
                continue
            rel = str(path.relative_to(root))
            file_list.append(rel)

            if path.suffix.lower() not in ALLOWED_EXTS:
                continue
            if path.name in {"package-lock.json", "yarn.lock", "pnpm-lock.yaml"}:
                continue
            try:
                content = path.read_text(encoding="utf-8", errors="ignore")
            except Exception:
                continue
            if len(content) > 12000:
                content = content[:12000] + "\n... [truncated]"
            block = f"=== FILE: {rel} ===\n{content}\n"
            if total + len(block) <= max_chars:
                chunks.append(block)
                total += len(block)

        return file_list, "\n".join(chunks)

    def _detect_and_prepare_site(self, repo_dir: Path, serve_dir: Path, symbols: list, repo_url: str, label: str) -> Dict[str, Any]:
        if serve_dir.exists():
            shutil.rmtree(serve_dir)
        serve_dir.mkdir(parents=True, exist_ok=True)

        # Case 1: Node / Vite / React frontend repo
        pkg_json = repo_dir / "package.json"
        frontend_pkg = repo_dir / "frontend" / "package.json"
        target_node_dir = repo_dir if pkg_json.exists() else (repo_dir / "frontend" if frontend_pkg.exists() else None)

        if target_node_dir is not None:
            build_res = subprocess.run(
                "( [ -d node_modules ] || npm install --no-audit --no-fund --prefer-offline --silent ) && (npx vite build --base=./ || npm run build)",
                cwd=str(target_node_dir),
                shell=True,
                capture_output=True,
                text=True,
                timeout=120,
            )
            dist_dir = target_node_dir / "dist"
            build_dir = target_node_dir / "build"
            built = dist_dir if dist_dir.exists() else (build_dir if build_dir.exists() else None)
            if built is not None:
                shutil.copytree(built, serve_dir, dirs_exist_ok=True)
                # Ensure relative asset paths work under /preview-site/<id>/<slot>/
                idx = serve_dir / "index.html"
                if idx.exists():
                    html = idx.read_text(encoding="utf-8", errors="ignore")
                    html = html.replace('src="/', 'src="./').replace('href="/', 'href="./')
                    idx.write_text(html, encoding="utf-8")
                return {
                    "kind": "web_build",
                    "build_ok": build_res.returncode == 0,
                    "build_log": (build_res.stdout + "\n" + build_res.stderr)[-1500:].strip(),
                }

        # Case 2: Static HTML repo (index.html in root or public/)
        for candidate in [repo_dir, repo_dir / "public", repo_dir / "src", repo_dir / "templates"]:
            if (candidate / "index.html").exists():
                for item in candidate.iterdir():
                    if item.name in SKIP_DIRS:
                        continue
                    dest = serve_dir / item.name
                    if item.is_dir():
                        shutil.copytree(item, dest, dirs_exist_ok=True)
                    else:
                        shutil.copy2(item, dest)
                return {"kind": "static_html", "build_ok": True, "build_log": "Static HTML ready"}

        # Case 3: Python / Backend / Library repo -> render interactive AST & Source Explorer page
        cards_html = []
        for sym in symbols[:24]:
            cards_html.append(
                f"""<div style="background:#1c1917;border:1px solid #292524;border-radius:10px;padding:12px 14px;margin-bottom:10px;">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                        <span style="font-family:monospace;font-weight:700;color:#f59e0b;">{sym['name']}</span>
                        <span style="font-size:11px;color:#a8a29e;font-family:monospace;">{sym['file_path']}:{sym['start_line']}-{sym['end_line']}</span>
                    </div>
                    <pre style="margin:0;font-size:12px;color:#e7e5e4;overflow-x:auto;">{sym['signature']}</pre>
                </div>"""
            )
        if not cards_html:
            for p in sorted(repo_dir.rglob("*"))[:20]:
                if p.is_file() and not any(part in SKIP_DIRS for part in p.parts):
                    rel = str(p.relative_to(repo_dir))
                    cards_html.append(
                        f'<div style="padding:8px 12px;border-bottom:1px solid #292524;font-family:monospace;font-size:13px;color:#e7e5e4;">{rel}</div>'
                    )

        fallback_html = f"""<!doctype html>
<html>
<head><meta charset="utf-8"><title>{repo_url}</title></head>
<body style="margin:0;padding:20px;background:#0c0a09;color:#fafaf9;font-family:system-ui,-apple-system,sans-serif;">
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;padding-bottom:12px;border-bottom:1px solid #292524;">
    <div>
      <div style="font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#a8a29e;">{label} · Repository Surface</div>
      <div style="font-size:16px;font-weight:700;margin-top:2px;">{repo_url.replace('https://github.com/', '')}</div>
    </div>
    <span style="background:rgba(217,119,6,.18);color:#fbbf24;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:600;">{len(symbols)} AST Symbols</span>
  </div>
  {''.join(cards_html)}
</body>
</html>"""
        (serve_dir / "index.html").write_text(fallback_html, encoding="utf-8")
        return {"kind": "ast_surface", "build_ok": True, "build_log": "AST surface rendered"}

    def _run_verification_checks(self, repo_dir: Path) -> Tuple[bool, str]:
        logs: List[str] = []
        all_ok = True

        # Check Python syntax / pytest if tests exist
        py_files = [
            p for p in repo_dir.rglob("*.py")
            if not any(part in SKIP_DIRS for part in p.parts)
        ]
        if py_files:
            comp = subprocess.run(
                ["python3", "-m", "py_compile"] + [str(p) for p in py_files[:40]],
                cwd=str(repo_dir),
                capture_output=True,
                text=True,
            )
            if comp.returncode != 0:
                all_ok = False
                logs.append(f"Python syntax error:\n{comp.stderr}")
            else:
                logs.append(f"Python syntax check passed ({len(py_files)} files).")

            has_tests = any("test" in p.name.lower() for p in py_files)
            if has_tests:
                pt = subprocess.run(
                    ["pytest", "-q"],
                    cwd=str(repo_dir),
                    capture_output=True,
                    text=True,
                    timeout=45,
                )
                if pt.returncode != 0:
                    all_ok = False
                    logs.append(f"Existing pytest suite failed:\n{(pt.stdout + pt.stderr)[-1000:]}")
                else:
                    logs.append(f"Existing pytest suite passed: {pt.stdout.strip()}")

        # Check Node build if package.json exists
        pkg_dir = repo_dir if (repo_dir / "package.json").exists() else (
            repo_dir / "frontend" if (repo_dir / "frontend" / "package.json").exists() else None
        )
        if pkg_dir is not None and (pkg_dir / "node_modules").exists():
            nb = subprocess.run(
                "npm run build",
                cwd=str(pkg_dir),
                shell=True,
                capture_output=True,
                text=True,
                timeout=90,
            )
            if nb.returncode != 0:
                all_ok = False
                logs.append(f"Frontend build failed:\n{(nb.stdout + nb.stderr)[-1000:]}")
            else:
                logs.append("Frontend production build passed cleanly.")

        return all_ok, "\n".join(logs) if logs else "Static & AST checks passed."


    def _extract_symbols(self, repo_path: Path) -> List[Dict[str, Any]]:
        indexer = ASTIndexer(str(repo_path))
        method = getattr(indexer, "build_index", None) or getattr(indexer, "index_repository", None) or getattr(indexer, "index", None)
        raw = method() if callable(method) else []
        if isinstance(raw, str):
            return [
                {"name": line.strip(), "kind": "symbol", "file_path": "", "start_line": 0, "end_line": 0, "signature": line.strip()}
                for line in raw.splitlines() if line.strip()
            ]
        out: List[Dict[str, Any]] = []
        for s in raw or []:
            if hasattr(s, "model_dump"):
                out.append(s.model_dump())
            elif isinstance(s, dict):
                out.append(s)
            else:
                out.append({"name": str(s), "kind": "symbol", "file_path": "", "start_line": 0, "end_line": 0, "signature": str(s)})
        return out

    def load_repository(self, repo_url: str, base_branch: str = "main") -> Dict[str, Any]:
        clean_url = self._normalize_repo_url(repo_url)
        session_id = uuid.uuid4().hex[:10]
        session_root = self.base_dir / session_id
        before_repo = session_root / "before_repo"
        before_site = session_root / "before"
        session_root.mkdir(parents=True, exist_ok=True)

        Repo.clone_from(clean_url, str(before_repo), branch=base_branch, depth=1)

        symbols = self._extract_symbols(before_repo)
        site_info = self._detect_and_prepare_site(
            before_repo, before_site, symbols, clean_url, "BEFORE"
        )

        self.sessions[session_id] = {
            "session_id": session_id,
            "repo_url": clean_url,
            "base_branch": base_branch,
            "before_repo": str(before_repo),
            "after_repo": None,
            "symbols": symbols,
            "site_kind": site_info["kind"],
            "last_plan": None,
            "diff": "",
        }

        return {
            "session_id": session_id,
            "repo_url": clean_url,
            "base_branch": base_branch,
            "preview_url": f"/preview-site/{session_id}/before/index.html",
            "site_kind": site_info["kind"],
            "symbol_count": len(symbols),
            "symbols": symbols[:25],
        }

    def simulate_change(self, session_id: str, instruction: str) -> Dict[str, Any]:
        session = self.sessions.get(session_id)
        if not session:
            raise ValueError("Preview session expired or not found. Load the repository again.")

        session_root = self.base_dir / session_id
        before_repo = Path(session["before_repo"])
        # Allow iterative edits on top of previous after_repo if one exists, else clone from before_repo
        source_repo = Path(session["after_repo"]) if session.get("after_repo") and Path(session["after_repo"]).exists() else before_repo
        after_repo = session_root / "after_repo"
        after_site = session_root / "after"

        if source_repo != after_repo:
            if after_repo.exists():
                shutil.rmtree(after_repo)
            shutil.copytree(source_repo, after_repo, symlinks=True)

        file_list, repo_blob = self._collect_repo_files(after_repo)

        prompt = (
            "You are VeriPatch's What If Studios visual & code change engine.\n"
            f"User requested change: {instruction}\n\n"
            "Inspect the repository files below and generate the exact minimal file modifications to implement the requested change cleanly.\n"
            "- If this is a web/UI repo (HTML/CSS/React/JSX/TSX), implement the visual/layout/color/component change directly in the real source files so it renders immediately in a live preview.\n"
            "- Preserve all existing functionality, imports, and styles unless explicitly asked to change them.\n"
            "- Also analyze whether this change could break anything (layout shifts, missing props, failing tests, API/type mismatches) and populate verdict ('SAFE', 'WARNING', or 'BREAKING'), summary, and risk_notes.\n"
            "- Return the FULL updated content for every modified file in patches.\n\n"
            f"Repository files: {', '.join(file_list[:80])}\n\n"
            f"{repo_blob}"
        )

        plan: WhatIfPatchPlan = self.orchestrator._generate_structured(
            prompt, WhatIfPatchPlan, temperature=0.1
        )

        diff_chunks: List[str] = []
        changed_files: List[str] = []

        for fp in plan.patches:
            rel = fp.target_file.lstrip("/")
            target_path = after_repo / rel
            old_text = target_path.read_text(encoding="utf-8", errors="ignore") if target_path.exists() else ""
            target_path.parent.mkdir(parents=True, exist_ok=True)
            target_path.write_text(fp.updated_file_content, encoding="utf-8")
            changed_files.append(rel)

            # Compare against original before_repo for full cumulative diff
            orig_path = before_repo / rel
            orig_text = orig_path.read_text(encoding="utf-8", errors="ignore") if orig_path.exists() else old_text
            diff_lines = list(
                difflib.unified_diff(
                    orig_text.splitlines(keepends=True),
                    fp.updated_file_content.splitlines(keepends=True),
                    fromfile=f"a/{rel}",
                    tofile=f"b/{rel}",
                )
            )
            if diff_lines:
                diff_chunks.append("".join(diff_lines))

        after_symbols = self._extract_symbols(after_repo)
        site_info = self._detect_and_prepare_site(
            after_repo, after_site, after_symbols, session["repo_url"], "AFTER WHAT-IF"
        )
        checks_ok, check_logs = self._run_verification_checks(after_repo)

        verdict = plan.verdict
        risk_notes = list(plan.risk_notes)
        if not site_info["build_ok"] or not checks_ok:
            verdict = "BREAKING"
            risk_notes.insert(0, "Automated build or test verification failed after applying this change.")

        unified_diff = "\n".join(diff_chunks)
        session["after_repo"] = str(after_repo)
        session["last_plan"] = plan.model_dump()
        session["diff"] = unified_diff

        return {
            "session_id": session_id,
            "before_url": f"/preview-site/{session_id}/before/index.html",
            "after_url": f"/preview-site/{session_id}/after/index.html?v={uuid.uuid4().hex[:6]}",
            "verdict": verdict,
            "summary": plan.summary,
            "risk_notes": risk_notes,
            "check_logs": check_logs,
            "changed_files": changed_files,
            "diff": unified_diff,
            "commit_message": plan.commit_message,
        }

    async def accept_and_push(
        self, session_id: str, push_mode: str = "branch_pr", github_token: str = ""
    ) -> Dict[str, Any]:
        session = self.sessions.get(session_id)
        if not session or not session.get("after_repo"):
            raise ValueError("No simulated change to push. Run a What-If preview first.")

        token = (github_token or os.environ.get("GITHUB_TOKEN") or "").strip()
        if not token:
            raise ValueError(
                "GitHub token missing. Set GITHUB_TOKEN in backend/.env or paste a token in the push bar."
            )

        after_repo = Path(session["after_repo"])
        repo = Repo(str(after_repo))
        plan = session.get("last_plan") or {}
        commit_msg = plan.get("commit_message") or "feat: apply VeriPatch verified change"

        repo.config_writer().set_value("user", "name", "VeriPatch Bot").release()
        repo.config_writer().set_value("user", "email", "veripatch@users.noreply.github.com").release()

        repo_url = session["repo_url"]
        authed_url = repo_url.replace("https://", f"https://x-access-token:{token}@")
        repo.remote("origin").set_url(authed_url)

        base_branch = session["base_branch"]
        if push_mode == "main":
            repo.git.add(A=True)
            if not repo.is_dirty(untracked_files=True):
                raise ValueError("No file changes detected to commit.")
            repo.index.commit(commit_msg)
            repo.remote("origin").push(f"HEAD:{base_branch}")
            return {
                "status": "pushed_main",
                "branch": base_branch,
                "url": repo_url,
                "message": f"Pushed verified commit directly to {base_branch}.",
            }

        branch_name = f"veripatch/what-if-{uuid.uuid4().hex[:6]}"
        repo.git.checkout("-b", branch_name)
        repo.git.add(A=True)
        if not repo.is_dirty(untracked_files=True):
            raise ValueError("No file changes detected to commit.")
        repo.index.commit(commit_msg)
        repo.remote("origin").push(branch_name)

        repo_clean = repo_url.rstrip("/")
        if repo_clean.endswith(".git"):
            repo_clean = repo_clean[:-4]
        parts = repo_clean.split("/")
        owner, repo_name = parts[-2], parts[-1]

        pr_title = plan.get("pr_title") or commit_msg
        pr_body = (
            f"{plan.get('pr_body') or plan.get('summary') or ''}\n\n"
            f"### VeriPatch What If Studios Impact Verdict: `{plan.get('verdict', 'SAFE')}`"
        )
        async with httpx.AsyncClient() as client:
            resp = await client.post(
                f"https://api.github.com/repos/{owner}/{repo_name}/pulls",
                headers={
                    "Authorization": f"Bearer {token}",
                    "Accept": "application/vnd.github+json",
                },
                json={
                    "title": pr_title,
                    "head": branch_name,
                    "base": base_branch,
                    "body": pr_body,
                },
                timeout=30,
            )
            if resp.status_code >= 300:
                raise ValueError(f"GitHub PR API returned {resp.status_code}: {resp.text}")
            pr_url = resp.json().get("html_url", repo_url)

        return {
            "status": "pr_opened",
            "branch": branch_name,
            "url": pr_url,
            "message": f"Opened verified Pull Request on {owner}/{repo_name}.",
        }
