import ast
import os
import json
import time
import shutil
import tempfile
import difflib
from pathlib import Path
from typing import AsyncGenerator, Dict, Type, TypeVar
import httpx
from dotenv import load_dotenv
from git import Repo
from pydantic import BaseModel
from openai import OpenAI
from google import genai
from google.genai import types

from models import (
    PatchRequest,
    ParsedVoiceIntent,
    PipelineEvent,
    ReproTestPlan,
    FixPatchPlan,
)
from ast_indexer import ASTIndexer
from sandbox import DockerSandbox

def _gemini_clean_schema(schema_or_cls):
    raw = schema_or_cls.model_json_schema() if hasattr(schema_or_cls, "model_json_schema") else schema_or_cls
    def _strip(obj):
        if isinstance(obj, dict):
            return {k: _strip(v) for k, v in obj.items() if k != "default"}
        if isinstance(obj, list):
            return [_strip(i) for i in obj]
        return obj
    return _strip(raw)


T = TypeVar("T", bound=BaseModel)


class VeriPatchOrchestrator:
    def __init__(self):
        env_path = Path(__file__).resolve().parent / ".env"
        load_dotenv(env_path, override=True)
        self.sandbox = DockerSandbox()
        groq_key = os.getenv("GROQ_API_KEY", "").strip()
        gemini_key = os.getenv("GEMINI_API_KEY", "").strip()

        if groq_key:
            self.provider = "groq"
            self.groq_client = OpenAI(
                api_key=groq_key,
                base_url="https://api.groq.com/openai/v1",
            )
            self.model = "llama-3.3-70b-versatile"
        else:
            self.provider = "gemini"
            self.gemini_client = genai.Client(api_key=gemini_key)
            self.model = "gemini-3.5-flash-lite"

    def _generate_structured(
        self, prompt: str, schema: Type[T], temperature: float = 0.1
    ) -> T:
        if self.provider == "groq":
            schema_json = json.dumps(schema.model_json_schema())
            resp = self.groq_client.chat.completions.create(
                model=self.model,
                temperature=temperature,
                response_format={"type": "json_object"},
                messages=[
                    {
                        "role": "system",
                        "content": f"Return ONLY valid JSON matching this JSON Schema:\n{schema_json}",
                    },
                    {"role": "user", "content": prompt},
                ],
            )
            return schema.model_validate_json(resp.choices[0].message.content)

        last_err = None
        for attempt in range(5):
            try:
                resp = self.gemini_client.models.generate_content(
                    model=self.model,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        response_mime_type="application/json",
                        response_schema=_gemini_clean_schema(schema),
                        temperature=temperature,
                    ),
                )
                return schema.model_validate_json(resp.text)
            except Exception as err:
                last_err = err
                err_str = str(err)
                if "503" in err_str or "429" in err_str or "UNAVAILABLE" in err_str:
                    time.sleep(1.5 * (attempt + 1))
                    continue
                raise
        raise last_err

    def parse_wispr_dictation(
        self, raw_speech: str, default_repo: str = ""
    ) -> PatchRequest:
        prompt = (
            "Extract structured repository and bug parameters from this voice-dictated engineering brief.\n"
            f"Default repo URL if none spoken: {default_repo}\n"
            "If base_branch is not mentioned, use 'main'. If test_command is not mentioned, use 'pytest'.\n"
            "Normalize spoken GitHub URLs (e.g., 'github dot com slash user slash repo' -> 'https://github.com/user/repo').\n\n"
            f"Spoken brief:\n{raw_speech}"
        )
        parsed = self._generate_structured(prompt, ParsedVoiceIntent, temperature=0.0)
        data = parsed.model_dump()
        if not (data.get("repo_url") or "").strip():
            data["repo_url"] = (default_repo or "").strip() or "https://github.com/reshevk/veripatch-demo-bug"
        if not (data.get("base_branch") or "").strip():
            data["base_branch"] = "main"
        if not (data.get("test_command") or "").strip():
            data["test_command"] = "pytest"
        return PatchRequest(**data)

    async def run(self, req: PatchRequest) -> AsyncGenerator[PipelineEvent, None]:
        work_dir = tempfile.mkdtemp(prefix="veripatch_")
        try:
            # 1. Clone Repository (and emit structured intent for UI)
            yield PipelineEvent(
                stage="CLONING",
                message=f"Cloning {req.repo_url} ({req.base_branch})...",
                meta={
                    "intent": {
                        "repo_url": req.repo_url,
                        "base_branch": req.base_branch,
                        "bug_report": req.bug_report,
                        "test_command": req.test_command,
                        "auto_create_pr": req.auto_create_pr,
                        "model": self.model,
                    }
                },
            )
            repo = Repo.clone_from(
                req.repo_url, work_dir, branch=req.base_branch, depth=1
            )

            # 2. AST Symbol Indexing
            yield PipelineEvent(
                stage="INDEXING_AST",
                message="Parsing Python AST with tree-sitter...",
            )
            indexer = ASTIndexer(work_dir)
            repo_lang = indexer.detect_language()
            if req.test_command.strip() == "pytest":
                lang_cmds = {
                    "javascript": "node --test test_bug_fix.mjs",
                    "go": "go test -v ./...",
                    "rust": "cargo test",
                    "cpp": "g++ -std=c++17 -I. test_bug_fix.cpp -o /tmp/vp_cpp_test && /tmp/vp_cpp_test",
                    "java": "javac $(find . -name '*.java') && java BugFixTest",
                }
                req.test_command = lang_cmds.get(repo_lang, "pytest")
            symbols = indexer.index_repository()
            symbol_map = "\n".join(
                f"- {s.file_path}:{s.start_line}-{s.end_line} | {s.kind} `{s.name}` ({s.signature})"
                for s in symbols[:120]
            )
            yield PipelineEvent(
                stage="INDEXING_AST",
                message=f"Indexed {len(symbols)} AST symbols across repository.",
                log_output=symbol_map,
                meta={
                    "symbols": [s.model_dump() for s in symbols[:120]],
                    "symbol_count": len(symbols),
                },
            )

            # 3 & 4. Generate Reproduction Test + Verify FAIL Loop (Prevents pytest.raises false positives)
            candidate_paths = list(dict.fromkeys(s.file_path for s in symbols[:20]))
            preview_files = indexer.read_files(candidate_paths[:5])
            preview_blob = "\n\n".join(
                f"=== {k} ===\n{v}" for k, v in preview_files.items()
            )

            if "AUTO_DISCOVER" in (req.bug_report or "") or "no bug report" in (req.bug_report or "").lower() or len((req.bug_report or "").strip()) < 15:
                if preview_blob.strip():
                    discovered = self._generate_structured(
                        "Inspect these source files from the repository and identify ONE real, reproducible bug present in the code "
                        "(such as division by zero, null/undefined dereference, reversed discount/math logic, negative total, or missing edge-case check). "
                        "Populate bug_report with a concrete 2-sentence engineering bug description naming the exact file, function name, bug-triggering input, and expected post-fix output.\n\n"
                        + preview_blob,
                        type(req),
                        temperature=0.0,
                    )
                    if discovered.bug_report and "AUTO_DISCOVER" not in discovered.bug_report:
                        req.bug_report = discovered.bug_report
                        yield PipelineEvent(
                            stage="INDEXING_AST",
                            message=f"Autonomously discovered defect: {req.bug_report}",
                            meta={
                                "intent": {
                                    "repo_url": req.repo_url,
                                    "base_branch": req.base_branch,
                                    "bug_report": req.bug_report,
                                    "test_command": req.test_command,
                                    "auto_create_pr": req.auto_create_pr,
                                    "model": self.model,
                                }
                            },
                        )

            repro_plan = None
            if repro_plan and getattr(repro_plan, "file_path", ""):
                fp = repro_plan.file_path.strip()
                if fp.endswith(".py") and req.test_command.startswith("node --test"):
                    req.test_command = f"pytest {fp}"
                elif fp.endswith((".mjs", ".js")) and req.test_command.startswith("pytest"):
                    req.test_command = f"node --test {fp}"
                elif fp.endswith(".cpp") and not fp.endswith("test_bug_fix.cpp"):
                    req.test_command = f"g++ -std=c++17 -I. {fp} -o /tmp/vp_cpp_test && /tmp/vp_cpp_test"

            fail_code = 0
            fail_logs = ""
            sandbox_mode = "Local Venv Sandbox"
            repro_feedback = ""

            for repro_round in range(1, 3):
                yield PipelineEvent(
                    stage="GENERATING_REPRO_TEST",
                    message=(
                        "Synthesizing failing reproduction test..."
                        if repro_round == 1
                        else "Refining reproduction test so it asserts expected post-fix behavior..."
                    ),
                )

                if repo_lang == "go":
                    repro_prompt = (
                        f"Bug report:\n{req.bug_report}\n\n"
                        f"Repository AST symbol index:\n{symbol_map}\n\n"
                        f"Source files:\n{preview_blob}\n\n"
                        "CRITICAL RULES (Go `go test`):\n"
                        "1. Set test_file_path to 'bug_fix_test.go' in the same package as the target file.\n"
                        "2. Write standard `testing` package assertions (`func TestBugFix(t *testing.T)`) that FAIL on current buggy code (`t.Fatalf(...)`) and PASS once fixed.\n"
                        f"{repro_feedback}"
                    )
                elif repo_lang == "rust":
                    repro_prompt = (
                        f"Bug report:\n{req.bug_report}\n\n"
                        f"Repository AST symbol index:\n{symbol_map}\n\n"
                        f"Source files:\n{preview_blob}\n\n"
                        "CRITICAL RULES (Rust `cargo test`):\n"
                        "1. Set test_file_path to 'tests/bug_fix_test.rs'.\n"
                        "2. Write a `#[test]` function asserting the expected post-fix output so `cargo test` FAILS on buggy code and PASSES once fixed.\n"
                        f"{repro_feedback}"
                    )
                elif repo_lang == "cpp":
                    repro_prompt = (
                        f"Bug report:\n{req.bug_report}\n\n"
                        f"Repository AST symbol index:\n{symbol_map}\n\n"
                        f"Source files:\n{preview_blob}\n\n"
                        "CRITICAL RULES (C/C++ `g++`):\n"
                        "1. Set test_file_path to 'test_bug_fix.cpp'.\n"
                        "2. Include the target header/source (avoid duplicate `main()` symbols) and use `<cassert>` `assert(...)` in `int main()` so the binary aborts with non-zero exit code on buggy output and exits 0 once fixed.\n"
                        f"{repro_feedback}"
                    )
                elif repo_lang == "java":
                    repro_prompt = (
                        f"Bug report:\n{req.bug_report}\n\n"
                        f"Repository AST symbol index:\n{symbol_map}\n\n"
                        f"Source files:\n{preview_blob}\n\n"
                        "CRITICAL RULES (Java `javac` + `java`):\n"
                        "1. Set test_file_path to 'BugFixTest.java' (default package, `public class BugFixTest`).\n"
                        "2. In `public static void main(String[] args)`, throw `new AssertionError(...)` if buggy output occurs and exit 0 when fixed.\n"
                        f"{repro_feedback}"
                    )
                elif repo_lang == "javascript":
                    repro_prompt = (
                        f"Bug report:\n{req.bug_report}\n\n"
                        f"Repository AST symbol index:\n{symbol_map}\n\n"
                        f"Source files:\n{preview_blob}\n\n"
                        "CRITICAL RULES (JavaScript / Node built-in test runner):\n"
                        "1. Set test_file_path to 'test_bug_fix.mjs'.\n"
                        "2. Import `test` from `'node:test'` and `assert` from `'node:assert/strict'`, and import the target function from its relative ES module path (e.g., `import { fn } from './path/file.js';`).\n"
                        "3. Assert the EXPECTED CORRECT post-fix behavior so `node --test test_bug_fix.mjs` FAILS on the current buggy code and PASSES once fixed.\n"
                        f"{repro_feedback}"
                    )
                else:
                    repro_prompt = (
                        f"Bug report:\n{req.bug_report}\n\n"
                        f"Repository AST symbol index:\n{symbol_map}\n\n"
                        f"Source files:\n{preview_blob}\n\n"
                        "CRITICAL RULES:\n"
                        "1. Assert the EXPECTED CORRECT post-fix behavior (e.g., `assert calculate_discount(0, 10) == 0.0` and `assert calculate_discount(100, 20) == 80.0`).\n"
                        "2. DO NOT use `pytest.raises(...)` to expect the bug's crash—the test MUST FAIL on the current buggy code and PASS once fixed.\n"
                        "3. Use clean top-level imports (e.g., `from calculator import ...`). If the target file imports third-party packages not installed in the runner (like `flask`), either target pure helper functions or stub missing modules in `sys.modules` before importing so pytest does not fail with exit code 2 collection error.\n""4. NEVER use `MagicMock` or `Mock` for objects whose string/XML/JSON output is asserted—either use the real library or write a tiny lightweight stub class that returns real strings/dicts.\n"
                        f"{repro_feedback}"
                    )

                last_syntax_err = ""
                candidate_plan = None
                for _ in range(3):
                    attempt_prompt = repro_prompt
                    if last_syntax_err:
                        attempt_prompt += (
                            f"\nYour previous test_code had a Python SyntaxError: {last_syntax_err}. "
                            "Write valid Python syntax."
                        )
                    cand = self._generate_structured(
                        attempt_prompt, ReproTestPlan, temperature=0.0
                    )
                    if repo_lang != "python":
                        candidate_plan = cand
                        break
                    try:
                        ast.parse(cand.test_code)
                        candidate_plan = cand
                        break
                    except SyntaxError as syn_err:
                        last_syntax_err = f"{syn_err.msg} at line {syn_err.lineno}: {syn_err.text}"

                if candidate_plan is None:
                    yield PipelineEvent(
                        stage="FAILED",
                        message=f"Generated reproduction test had invalid Python syntax: {last_syntax_err}",
                    )
                    return

                repro_plan = candidate_plan
                test_path = Path(work_dir) / repro_plan.test_file_path
                test_path.parent.mkdir(parents=True, exist_ok=True)
                test_path.write_text(repro_plan.test_code, encoding="utf-8")

                yield PipelineEvent(
                    stage="GENERATING_REPRO_TEST",
                    message=f"Generated {repro_plan.test_file_path} targeting {', '.join(repro_plan.target_files)}",
                    meta={
                        "repro_test": {
                            "file_path": repro_plan.test_file_path,
                            "code": repro_plan.test_code,
                            "reasoning": repro_plan.reasoning,
                            "target_files": repro_plan.target_files,
                        }
                    },
                )

                yield PipelineEvent(
                    stage="VERIFYING_FAIL",
                    message=f"Running `{req.test_command}` in isolated sandbox to confirm bug reproduction...",
                )
                fail_code, fail_logs = self.sandbox.run_tests(work_dir, req.test_command)
                sandbox_mode = (
                    "Local Venv Sandbox"
                    if fail_logs.startswith("[Local Venv Sandbox]")
                    else "Docker Container"
                )

                if fail_code in (2, 4, 5, 126, 127):
                    yield PipelineEvent(
                        stage="FAILED",
                        message=f"Test runner setup/collection error (exit code {fail_code}).",
                        log_output=fail_logs,
                        meta={"sandbox_mode": sandbox_mode},
                    )
                    return

                if fail_code != 0:
                    break

                repro_feedback = (
                    f"\nPREVIOUS ATTEMPT PASSED UNEXPECTEDLY ON BUGGY CODE:\n{repro_plan.test_code}\n"
                    "Remove any `pytest.raises(...)` or assertions matching the buggy output. "
                    "Assert the desired fixed output so pytest FAILS on the unmodified repository."
                )

            if fail_code == 0 or repro_plan is None:
                yield PipelineEvent(
                    stage="FAILED",
                    message="Reproduction test passed unexpectedly before patching; aborting to avoid false positive.",
                    log_output=fail_logs,
                    meta={"sandbox_mode": sandbox_mode},
                )
                return

            yield PipelineEvent(
                stage="VERIFYING_FAIL",
                message=f"Bug reproduced (exit code {fail_code}). Entering self-healing patch loop...",
                log_output=fail_logs,
                meta={"sandbox_mode": sandbox_mode, "fail_exit_code": fail_code},
            )

            # 5 & 6. Multi-File Patch + Self-Correction Retry Loop (Max 3 Attempts)
            original_files: Dict[str, str] = indexer.read_files(repro_plan.target_files)
            last_failure_logs = fail_logs
            fix_plan = None
            unified_diff = ""
            pass_logs = ""
            verified = False
            final_attempt = 1

            for attempt in range(1, 4):
                final_attempt = attempt
                yield PipelineEvent(
                    stage="GENERATING_FIX",
                    message=f"Attempt {attempt}/3: Synthesizing multi-file patch from AST context + sandbox trace...",
                    meta={"attempt": attempt, "max_attempts": 3},
                )
                files_blob = "\n\n".join(
                    f"=== FILE: {k} ===\n{v}" for k, v in original_files.items()
                )
                fix_prompt = (
                    f"Bug report:\n{req.bug_report}\n\n"
                    f"Failing reproduction test ({repro_plan.test_file_path}):\n{repro_plan.test_code}\n\n"
                    f"Latest sandbox test failure output:\n{last_failure_logs}\n\n"
                    f"Original source files:\n{files_blob}\n\n"
                    "Return complete corrected file contents in `patches` so all tests pass without breaking existing behavior."
                )
                fix_plan = self._generate_structured(
                    fix_prompt, FixPatchPlan, temperature=0.1
                )

                diff_chunks = []
                file_pairs = []
                for fp in fix_plan.patches:
                    target_abs = Path(work_dir) / fp.target_file
                    orig_text = original_files.get(
                        fp.target_file,
                        target_abs.read_text(encoding="utf-8")
                        if target_abs.exists()
                        else "",
                    )
                    target_abs.parent.mkdir(parents=True, exist_ok=True)
                    target_abs.write_text(fp.updated_file_content, encoding="utf-8")

                    file_pairs.append(
                        {
                            "file_path": fp.target_file,
                            "before": orig_text,
                            "after": fp.updated_file_content,
                        }
                    )
                    diff_chunks.append(
                        "".join(
                            difflib.unified_diff(
                                orig_text.splitlines(keepends=True),
                                fp.updated_file_content.splitlines(keepends=True),
                                fromfile=f"a/{fp.target_file}",
                                tofile=f"b/{fp.target_file}",
                            )
                        )
                    )

                unified_diff = "\n".join(chunk for chunk in diff_chunks if chunk)

                yield PipelineEvent(
                    stage="VERIFYING_PASS",
                    message=f"Attempt {attempt}/3: Running `{req.test_command}` in sandbox to verify FAIL -> PASS...",
                    diff=unified_diff,
                    meta={
                        "attempt": attempt,
                        "max_attempts": 3,
                        "file_pairs": file_pairs,
                        "commit_message": fix_plan.commit_message,
                    },
                )
                pass_code, pass_logs = self.sandbox.run_tests(
                    work_dir, req.test_command
                )
                if pass_code == 0:
                    verified = True
                    break

                last_failure_logs = pass_logs
                yield PipelineEvent(
                    stage="VERIFYING_PASS",
                    message=f"Attempt {attempt}/3 failed (exit code {pass_code}). Feeding traceback back to LLM...",
                    log_output=pass_logs,
                    diff=unified_diff,
                    meta={"attempt": attempt, "max_attempts": 3},
                )

            if not verified or fix_plan is None:
                yield PipelineEvent(
                    stage="FAILED",
                    message="Patch could not pass sandbox verification after 3 attempts.",
                    log_output=pass_logs,
                    diff=unified_diff,
                )
                return

            # 7. Optional GitHub PR Creation
            pr_url = None
            if req.auto_create_pr and os.getenv("GITHUB_TOKEN"):
                yield PipelineEvent(
                    stage="OPENING_PR",
                    message="Pushing verified branch and opening GitHub PR...",
                )
                pr_url = await self._open_github_pr(repo, req, fix_plan, pass_logs)

            yield PipelineEvent(
                stage="COMPLETED",
                message="Verified FAIL -> PASS patch ready!",
                log_output=pass_logs,
                diff=unified_diff,
                pr_url=pr_url,
                meta={
                    "attempt": final_attempt,
                    "max_attempts": 3,
                    "sandbox_mode": sandbox_mode,
                    "commit_message": fix_plan.commit_message,
                },
            )
        except Exception as exc:
            yield PipelineEvent(
                stage="FAILED",
                message=f"Pipeline error: {exc}",
            )
        finally:
            shutil.rmtree(work_dir, ignore_errors=True)

    async def _open_github_pr(
        self, repo: Repo, req: PatchRequest, fix_plan: FixPatchPlan, test_logs: str
    ) -> str:
        token = os.environ["GITHUB_TOKEN"]
        branch_name = f"veripatch/fix-{os.urandom(3).hex()}"
        repo.git.checkout("-b", branch_name)
        repo.git.add(A=True)
        repo.index.commit(fix_plan.commit_message)

        authed_url = req.repo_url.replace(
            "https://", f"https://x-access-token:{token}@"
        )
        repo.remote("origin").set_url(authed_url)
        repo.remote("origin").push(branch_name)

        repo_clean = req.repo_url.rstrip("/")
        if repo_clean.endswith(".git"):
            repo_clean = repo_clean[:-4]
        parts = repo_clean.split("/")
        owner, repo_name = parts[-2], parts[-1]

        pr_body = (
            f"{fix_plan.pr_body}\n\n"
            "### Sandbox Verification (`FAIL -> PASS`)\n"
            f"```text\n{test_logs[-1500:]}\n```"
        )
        async with httpx.AsyncClient() as client:
            resp = await client.post(
                f"https://api.github.com/repos/{owner}/{repo_name}/pulls",
                headers={
                    "Authorization": f"Bearer {token}",
                    "Accept": "application/vnd.github+json",
                },
                json={
                    "title": fix_plan.pr_title,
                    "head": branch_name,
                    "base": req.base_branch,
                    "body": pr_body,
                },
            )
            resp.raise_for_status()
            return resp.json()["html_url"]
