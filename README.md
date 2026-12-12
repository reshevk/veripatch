# VeriPatch
**Autonomous Bug Reproduction & Sandbox-Verified Patch Engine**

VeriPatch is a voice-first developer infrastructure engine that turns natural-language bug reports (dictated via **Wispr Flow** or typed) into **sandbox-verified GitHub Pull Requests**:
1. **AST Symbol Indexing (`tree-sitter`)**: Parses Python repositories into exact function/class definitions and line ranges.
2. **Reproduction Test Synthesis (Gemini Structured Outputs)**: Generates a failing `pytest` reproduction test targeting the reported bug.
3. **Isolated Docker Sandbox (`FAIL -> PASS` Gate)**: Runs the test suite inside a resource-capped Docker container first to prove the bug reproduces (`exit code != 0`), applies the generated patch, and re-runs tests to verify the fix (`exit code == 0`).
4. **Live SSE Telemetry & Automated GitHub PR**: Streams real-time stage updates and logs to the React Command Center and optionally opens a GitHub Pull Request with verification proof.

---

## Quick Start (Backend)

1. Ensure **Docker Desktop** is running.
2. Configure environment variables:
   ```bash
   cd veripatch/backend
   cp .env.example .env
   # Add your GEMINI_API_KEY (and optional GITHUB_TOKEN)
   ```
3. Install dependencies and start FastAPI:
   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   uvicorn main:app --reload --port 8000
   ```

## Quick Start (Frontend)
```bash
cd veripatch/frontend
npm install
npm run dev
```

## Wispr Flow Integration
- Focus the **Wispr Flow Command Bar** (`Cmd+K` / `Ctrl+K`) and hold your Wispr Flow hotkey (`Fn` on macOS) to dictate a natural engineering brief (repo URL, branch, bug description, and whether to open a PR).
- VeriPatch detects bulk voice injection and automatically starts the reproduction pipeline after a 2-second cancelable countdown (or immediately if you end with *"run it"* / *"execute patch"*).
