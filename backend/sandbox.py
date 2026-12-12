import os
import sys
import subprocess
import docker
from pathlib import Path
from typing import Tuple


class DockerSandbox:
    def __init__(self, image: str = "python:3.11-slim"):
        self.image = image
        self._client = None

    def _get_client(self):
        if self._client is not None:
            return self._client

        candidate_sockets = [
            os.environ.get("DOCKER_HOST", ""),
            f"unix://{Path.home()}/.docker/run/docker.sock",
            "unix:///var/run/docker.sock",
            f"unix://{Path.home()}/.colima/default/docker.sock",
        ]
        for sock in candidate_sockets:
            if not sock:
                continue
            sock_path = sock.replace("unix://", "")
            if Path(sock_path).exists():
                self._client = docker.DockerClient(base_url=sock)
                return self._client

        self._client = docker.from_env()
        return self._client

    def ensure_image(self):
        client = self._get_client()
        try:
            client.images.get(self.image)
        except docker.errors.ImageNotFound:
            client.images.pull(self.image)

    def run_tests(
        self, repo_dir: str, test_command: str, timeout_sec: int = 60
    ) -> Tuple[int, str]:
        try:
            client = self._get_client()
            self.ensure_image()
        except Exception:
            # Local virtualenv subprocess fallback with PYTHONPATH=. so repo imports resolve
            env = os.environ.copy()
            env["PYTHONPATH"] = str(Path(repo_dir).resolve())
            cmd = test_command
            if cmd.strip() == "pytest" or cmd.strip().startswith("pytest "):
                cmd = cmd.replace("pytest", f'"{sys.executable}" -m pytest', 1)
            try:
                proc = subprocess.run(
                    cmd,
                    shell=True,
                    cwd=repo_dir,
                    env=env,
                    capture_output=True,
                    text=True,
                    timeout=timeout_sec,
                )
                output = (proc.stdout + "\n" + proc.stderr)[-4000:]
                return proc.returncode, f"[Local Venv Sandbox]\n{output}"
            except Exception as sub_err:
                return 1, f"Execution error: {sub_err}"

        abs_repo = str(Path(repo_dir).resolve())
        wrapped_cmd = (
            "sh -c '"
            "if [ -f requirements.txt ]; then pip install -q -r requirements.txt pytest; "
            "else pip install -q pytest; fi && "
            f"PYTHONPATH=/workspace {test_command}'"
        )

        container = None
        try:
            container = client.containers.run(
                image=self.image,
                command=wrapped_cmd,
                volumes={abs_repo: {"bind": "/workspace", "mode": "rw"}},
                working_dir="/workspace",
                mem_limit="512m",
                cpu_period=100000,
                cpu_quota=50000,
                detach=True,
            )
            result = container.wait(timeout=timeout_sec)
            exit_code = result.get("StatusCode", 1)
            logs = container.logs(stdout=True, stderr=True).decode(
                "utf-8", errors="replace"
            )
            return exit_code, logs[-4000:]
        except Exception as exc:
            return 1, f"Sandbox execution error: {exc}"
        finally:
            if container is not None:
                try:
                    container.remove(force=True)
                except Exception:
                    pass
