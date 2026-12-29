import asyncio
import logging
import os
import re
import shutil
import stat
import tempfile
import time
from pathlib import Path
from typing import Callable, Optional, Tuple
import httpx
import jwt
from src.core.config import settings
from src.core.exceptions import GitCloneError

logger = logging.getLogger(settings.SERVICE_NAME)

FULL_NAME_RE = re.compile(r"^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$")
REPO_ID_RE = re.compile(r"^[A-Za-z0-9_-]+$")


def _handle_remove_readonly(func: Callable, path: str, exc_info: object) -> None:
    """Clears read-only bits (e.g. .git packfiles on Windows) and retries deletion."""
    try:
        os.chmod(path, stat.S_IWRITE)
        func(path)
    except OSError:
        pass


def cleanup_clone_dir(path: Optional[str]) -> None:
    """Safely removes a temporary clone directory."""
    if not path:
        return
    try:
        if os.path.exists(path):
            shutil.rmtree(path, onerror=_handle_remove_readonly)
    except Exception as exc:
        logger.warning("Failed to remove temporary clone directory %s: %s", path, exc)


def create_app_jwt() -> str:
    """Generates a short-lived RS256 JWT for GitHub App authentication."""
    if not settings.is_github_configured:
        raise GitCloneError("GitHub App credentials (GITHUB_APP_ID / GITHUB_PRIVATE_KEY) are not configured")

    now = int(time.time())
    payload = {
        "iat": now - 60,  # Allow slight clock skew
        "exp": now + 540,  # 9 minutes (GitHub max is 10 minutes)
        "iss": settings.GITHUB_APP_ID,
    }
    try:
        return jwt.encode(payload, settings.normalized_github_private_key, algorithm="RS256")
    except Exception as exc:
        raise GitCloneError(f"Failed to sign GitHub App JWT: {exc}") from exc


async def get_installation_token(installation_id: str) -> str:
    """Exchanges a GitHub App JWT for a repository installation access token."""
    app_jwt = create_app_jwt()
    url = f"https://api.github.com/app/installations/{installation_id}/access_tokens"
    headers = {
        "Authorization": f"Bearer {app_jwt}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }

    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            response = await client.post(url, headers=headers)
            response.raise_for_status()
            token = response.json().get("token")
            if not token:
                raise GitCloneError("GitHub API did not return an installation token")
            return token
    except GitCloneError:
        raise
    except httpx.HTTPError as exc:
        raise GitCloneError(f"Failed to obtain GitHub installation token for {installation_id}: {exc}") from exc


def _redact(text: str, secret: str) -> str:
    return text.replace(secret, "***") if secret else text


async def shallow_clone_repository(
    repo_id: str,
    installation_id: str,
    full_name: str,
) -> Tuple[str, str]:
    """
    Shallow-clones a GitHub repository into a unique temp directory under CLONE_BASE_DIR.
    Returns (clone_dir, head_sha). Caller MUST call cleanup_clone_dir(clone_dir) in finally.
    """
    if not REPO_ID_RE.match(repo_id):
        raise GitCloneError(f"Invalid repoId: {repo_id!r}")
    if not FULL_NAME_RE.match(full_name):
        raise GitCloneError(f"Invalid repository fullName: {full_name!r}")

    token = await get_installation_token(installation_id)

    Path(settings.CLONE_BASE_DIR).mkdir(parents=True, exist_ok=True)
    clone_dir = tempfile.mkdtemp(prefix=f"repo-{repo_id}-", dir=settings.CLONE_BASE_DIR)

    remote_url = f"https://x-access-token:{token}@github.com/{full_name}.git"
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0"}

    try:
        proc = await asyncio.create_subprocess_exec(
            "git",
            "clone",
            "--depth",
            "1",
            "--single-branch",
            remote_url,
            clone_dir,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            env=env,
        )
        try:
            _, stderr = await asyncio.wait_for(
                proc.communicate(),
                timeout=settings.CLONE_TIMEOUT_SECONDS,
            )
        except asyncio.TimeoutError as exc:
            proc.kill()
            await proc.wait()
            raise GitCloneError(
                f"Timed out cloning {full_name} after {settings.CLONE_TIMEOUT_SECONDS}s"
            ) from exc

        if proc.returncode != 0:
            err_msg = _redact(stderr.decode("utf-8", errors="replace").strip(), token)
            raise GitCloneError(f"git clone failed for {full_name}: {err_msg}")

        sha_proc = await asyncio.create_subprocess_exec(
            "git",
            "-C",
            clone_dir,
            "rev-parse",
            "HEAD",
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            env=env,
        )
        stdout, sha_stderr = await asyncio.wait_for(sha_proc.communicate(), timeout=15)
        if sha_proc.returncode != 0:
            err_msg = sha_stderr.decode("utf-8", errors="replace").strip()
            raise GitCloneError(f"Failed to read HEAD SHA for {full_name}: {err_msg}")

        head_sha = stdout.decode("utf-8").strip()
        return clone_dir, head_sha
    except Exception:
        cleanup_clone_dir(clone_dir)
        raise


async def fetch_pr_changed_files(
    installation_id: str,
    full_name: str,
    pr_number: int,
    max_files: int = 50,
) -> list[str]:
    """
    Fetches the list of filenames changed in a merged PR via GitHub REST API.
    Degrades gracefully to an empty list on any error.
    """
    if not FULL_NAME_RE.match(full_name):
        return []

    try:
        token = await get_installation_token(installation_id)
        url = f"https://api.github.com/repos/{full_name}/pulls/{pr_number}/files"
        headers = {
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
        }
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.get(url, headers=headers, params={"per_page": min(max_files, 100)})
            response.raise_for_status()
            items = response.json()
            if not isinstance(items, list):
                return []
            return [str(item["filename"]) for item in items if isinstance(item, dict) and item.get("filename")][:max_files]
    except Exception as exc:
        logger.warning(
            "Failed to fetch changed files for %s#%d (continuing without file list): %s",
            full_name,
            pr_number,
            exc,
        )
        return []

