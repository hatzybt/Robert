"""Pluggable custom-scenario storage backends (local filesystem & Vercel Blob REST API)."""

from __future__ import annotations

import contextlib
import http.client
import json
import os
import re
import ssl
import threading
import urllib.request
from dataclasses import replace
from pathlib import Path
from typing import Any, Protocol, cast
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit, urlunsplit
from urllib.request import Request, urlopen

from robert.models import Scenario
from robert.scenario import (
    CUSTOM_SCENARIOS_DIR,
    _validate_scenario_name,
    load_scenario,
    save_scenario,
    scenario_from_dict,
    scenario_to_dict,
)

_SCENARIO_NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$")
_BLOB_API_BASE = "https://vercel.com/api/blob"
_BLOB_API_VERSION = "13"
_BLOB_PREFIX = "robert/scenarios/"
_MAX_BLOB_RESPONSE_BYTES = 2 * 1024 * 1024
_MAX_ERROR_DETAIL_BYTES = 4096
_DEFAULT_URLOPEN = urllib.request.urlopen


class CustomScenarioStore(Protocol):
    """Storage interface for user-created custom scenarios."""

    def list_names(self) -> list[str]:
        """Return sorted custom scenario names."""
        ...

    def load(self, name: str) -> Scenario:
        """Load a custom scenario by name or raise FileNotFoundError."""
        ...

    def save(self, name: str, scenario: Scenario, *, overwrite: bool) -> Scenario:
        """Persist and return the named custom scenario or raise FileExistsError."""
        ...

    def delete(self, name: str) -> None:
        """Delete a custom scenario or raise FileNotFoundError when missing."""
        ...


class ScenarioQuotaError(RuntimeError):
    """Raised when a custom-scenario backend has reached its configured storage cap."""


class VercelBlobError(RuntimeError):
    """Raised when the Vercel Blob REST API call fails."""


class FilesystemScenarioStore:
    """Store custom scenarios as JSON files in a local directory with optional count cap."""

    def __init__(
        self,
        custom_dir: Path | None = None,
        *,
        max_scenarios: int | None = None,
    ) -> None:
        if max_scenarios is not None and max_scenarios <= 0:
            raise ValueError(f"max_scenarios must be positive when set, got {max_scenarios}.")
        self._custom_dir = custom_dir if custom_dir is not None else CUSTOM_SCENARIOS_DIR
        self._max_scenarios = max_scenarios

    def list_names(self) -> list[str]:
        """Return sorted valid custom scenario names from disk."""
        if not self._custom_dir.exists():
            return []
        return sorted(
            path.stem
            for path in self._custom_dir.glob("*.json")
            if _SCENARIO_NAME_RE.match(path.stem)
        )

    def load(self, name: str) -> Scenario:
        """Load a custom scenario JSON file by validated name."""
        clean = _validate_scenario_name(name)
        target = self._custom_dir / f"{clean}.json"
        if not target.exists():
            raise FileNotFoundError(f"Custom scenario '{clean}' not found.")
        return load_scenario(target)

    def save(self, name: str, scenario: Scenario, *, overwrite: bool) -> Scenario:
        """Write a custom scenario JSON file, enforcing overwrite and optional quota rules."""
        clean = _validate_scenario_name(name)
        target = self._custom_dir / f"{clean}.json"
        exists = target.exists()
        if exists and not overwrite:
            raise FileExistsError(f"Custom scenario '{clean}' already exists.")
        if (
            not exists
            and self._max_scenarios is not None
            and len(self.list_names()) >= self._max_scenarios
        ):
            raise ScenarioQuotaError(
                f"Custom scenario limit ({self._max_scenarios}) reached in ephemeral storage. "
                "Delete an unused custom scenario or configure Vercel Blob."
            )
        named = replace(scenario, name=clean)
        save_scenario(named, target)
        return named

    def delete(self, name: str) -> None:
        """Delete a custom scenario JSON file from disk."""
        clean = _validate_scenario_name(name)
        target = self._custom_dir / f"{clean}.json"
        if not target.exists():
            raise FileNotFoundError(f"Custom scenario '{clean}' not found.")
        target.unlink()


def _read_bounded(stream: Any, max_bytes: int) -> bytes:
    try:
        chunk = stream.read(max_bytes + 1)
    except TypeError:
        chunk = stream.read()
    if not isinstance(chunk, bytes):
        raise VercelBlobError("Vercel Blob returned a non-bytes response body.")
    if len(chunk) > max_bytes:
        raise VercelBlobError(f"Vercel Blob response exceeded {max_bytes} bytes limit.")
    return chunk


def _store_id_from_token(token: str) -> str:
    parts = token.split("_")
    if len(parts) < 4 or not parts[3]:
        raise ValueError(
            "Invalid BLOB_READ_WRITE_TOKEN: expected 'vercel_blob_rw_<store_id>_<secret>'."
        )
    return parts[3]


def _with_query(url: str, key: str, value: str) -> str:
    parts = urlsplit(url)
    addition = urlencode({key: value})
    query = f"{parts.query}&{addition}" if parts.query else addition
    return urlunsplit((parts.scheme, parts.netloc, parts.path, query, parts.fragment))


class _KeepAlivePool:
    """Bounded thread-safe HTTP/HTTPS keep-alive connection pool (stdlib only)."""

    def __init__(self, timeout: float, max_hosts: int = 8) -> None:
        self._timeout = timeout
        self._max_hosts = max_hosts
        self._ssl_ctx = ssl.create_default_context()
        self._lock = threading.Lock()
        self._idle: dict[tuple[str, str], list[http.client.HTTPConnection]] = {}

    def _checkout(self, scheme: str, netloc: str) -> http.client.HTTPConnection:
        key = (scheme, netloc)
        with self._lock:
            bucket = self._idle.get(key)
            if bucket:
                return bucket.pop()
        if scheme == "https":
            return http.client.HTTPSConnection(netloc, timeout=self._timeout, context=self._ssl_ctx)
        if scheme == "http":
            return http.client.HTTPConnection(netloc, timeout=self._timeout)
        raise VercelBlobError(f"Unsupported URL scheme {scheme!r} for Vercel Blob.")

    def _checkin(self, scheme: str, netloc: str, conn: http.client.HTTPConnection) -> None:
        key = (scheme, netloc)
        with self._lock:
            if key not in self._idle and len(self._idle) >= self._max_hosts:
                evict_key = next(iter(self._idle))
                for old_conn in self._idle.pop(evict_key, ()):
                    with contextlib.suppress(OSError):
                        old_conn.close()
            bucket = self._idle.setdefault(key, [])
            if len(bucket) < 4:
                bucket.append(conn)
                return
        with contextlib.suppress(OSError):
            conn.close()

    def request(
        self,
        method: str,
        url: str,
        *,
        body: bytes | None,
        headers: dict[str, str],
    ) -> bytes:
        parsed = urlsplit(url)
        scheme = parsed.scheme.lower()
        netloc = parsed.netloc
        path = parsed.path or "/"
        if parsed.query:
            path = f"{path}?{parsed.query}"

        req_headers = {"Connection": "keep-alive", **headers}
        if body is not None and "Content-Length" not in req_headers:
            req_headers["Content-Length"] = str(len(body))

        for attempt in range(2):
            conn = self._checkout(scheme, netloc)
            try:
                conn.request(method, path, body=body, headers=req_headers)
                resp = conn.getresponse()
                status = resp.status
                reason_phrase = resp.reason
                if 200 <= status < 300:
                    payload = _read_bounded(resp, _MAX_BLOB_RESPONSE_BYTES)
                    if resp.will_close:
                        conn.close()
                    else:
                        self._checkin(scheme, netloc, conn)
                    return payload

                raw_err = _read_bounded(resp, _MAX_ERROR_DETAIL_BYTES)
                if resp.will_close:
                    conn.close()
                else:
                    self._checkin(scheme, netloc, conn)
                detail = raw_err.decode("utf-8", errors="replace")[:300] or reason_phrase
                if status in (401, 403):
                    raise PermissionError(f"Vercel Blob access denied: {detail}")
                if status == 404:
                    raise FileNotFoundError(f"Vercel Blob resource not found: {detail}")
                raise VercelBlobError(f"Vercel Blob API error {status}: {detail}")
            except (
                http.client.RemoteDisconnected,
                http.client.CannotSendRequest,
                ConnectionResetError,
                BrokenPipeError,
            ) as exc:
                with contextlib.suppress(OSError):
                    conn.close()
                if attempt == 0:
                    continue
                raise VercelBlobError(f"Vercel Blob request failed: {exc}") from exc
            except (PermissionError, FileNotFoundError, VercelBlobError):
                raise
            except (http.client.HTTPException, TimeoutError, OSError) as exc:
                with contextlib.suppress(OSError):
                    conn.close()
                raise VercelBlobError(f"Vercel Blob request failed: {exc}") from exc

        raise VercelBlobError("Vercel Blob request failed after connection retry.")

    def close(self) -> None:
        with self._lock:
            buckets = list(self._idle.values())
            self._idle.clear()
        for bucket in buckets:
            for conn in bucket:
                with contextlib.suppress(OSError):
                    conn.close()


class VercelBlobScenarioStore:
    """Store custom scenarios in Vercel Blob using its REST API (stdlib only)."""

    def __init__(
        self,
        token: str,
        *,
        access: str = "private",
        api_base: str | None = None,
        timeout: float = 10.0,
    ) -> None:
        clean_token = token.strip()
        if not clean_token:
            raise ValueError("BLOB_READ_WRITE_TOKEN must be a non-empty string.")
        clean_access = access.strip().lower()
        if clean_access not in ("public", "private"):
            raise ValueError(f"Vercel Blob access must be 'public' or 'private', got {access!r}.")
        self._token = clean_token
        self._store_id = _store_id_from_token(clean_token)
        self._access = clean_access
        base = api_base or os.environ.get("VERCEL_BLOB_API_URL") or _BLOB_API_BASE
        self._api_base = base.rstrip("/")
        self._timeout = timeout
        self._pool = _KeepAlivePool(timeout=timeout)

    def close(self) -> None:
        """Close any pooled keep-alive sockets."""
        self._pool.close()

    def _headers(self, extra: dict[str, str] | None = None) -> dict[str, str]:
        headers = {
            "Authorization": f"Bearer {self._token}",
            "x-api-version": _BLOB_API_VERSION,
            "x-vercel-blob-store-id": self._store_id,
        }
        if extra is not None:
            headers.update(extra)
        return headers

    def _request(
        self,
        method: str,
        url: str,
        *,
        body: bytes | None = None,
        headers: dict[str, str] | None = None,
        api_headers: bool = True,
    ) -> bytes:
        request_headers = (
            self._headers(headers)
            if api_headers
            else {
                "Authorization": f"Bearer {self._token}",
                **(headers or {}),
            }
        )
        # Use keep-alive pool in production; respect monkeypatched urlopen in unit tests.
        if urlopen is _DEFAULT_URLOPEN:
            return self._pool.request(
                method,
                url,
                body=body,
                headers=request_headers,
            )

        request = Request(url, data=body, headers=request_headers, method=method)
        try:
            with urlopen(request, timeout=self._timeout) as response:
                payload = _read_bounded(response, _MAX_BLOB_RESPONSE_BYTES)
        except HTTPError as exc:
            detail = ""
            try:
                raw_err = _read_bounded(exc, _MAX_ERROR_DETAIL_BYTES)
                detail = raw_err.decode("utf-8", errors="replace")[:300]
            except (OSError, VercelBlobError):
                detail = ""
            finally:
                with contextlib.suppress(OSError):
                    exc.close()
            reason = detail or str(exc.reason)
            if exc.code in (401, 403):
                raise PermissionError(f"Vercel Blob access denied: {reason}") from exc
            if exc.code == 404:
                raise FileNotFoundError(f"Vercel Blob resource not found: {reason}") from exc
            raise VercelBlobError(f"Vercel Blob API error {exc.code}: {reason}") from exc
        except (URLError, TimeoutError, OSError) as exc:
            raise VercelBlobError(f"Vercel Blob request failed: {exc}") from exc
        return payload

    def _parse_json_object(self, payload: bytes, context: str) -> dict[str, Any]:
        try:
            parsed = json.loads(payload.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise VercelBlobError(
                f"Vercel Blob returned invalid JSON for {context}: {exc}"
            ) from exc
        if not isinstance(parsed, dict):
            raise VercelBlobError(f"Vercel Blob returned a non-object JSON payload for {context}.")
        return cast(dict[str, Any], parsed)

    def _pathname(self, name: str) -> str:
        return f"{_BLOB_PREFIX}{name}.json"

    def _name_from_pathname(self, pathname: Any) -> str | None:
        if (
            not isinstance(pathname, str)
            or not pathname.startswith(_BLOB_PREFIX)
            or not pathname.endswith(".json")
        ):
            return None
        name = pathname[len(_BLOB_PREFIX) : -len(".json")]
        if not _SCENARIO_NAME_RE.match(name):
            return None
        return name

    def _list_entries(
        self,
        *,
        prefix: str = _BLOB_PREFIX,
        limit: int = 1000,
    ) -> list[dict[str, Any]]:
        entries: list[dict[str, Any]] = []
        cursor: str | None = None
        while True:
            params: dict[str, str] = {"prefix": prefix, "limit": str(limit)}
            if cursor is not None:
                params["cursor"] = cursor
            url = f"{self._api_base}?{urlencode(params)}"
            data = self._parse_json_object(self._request("GET", url), "list")
            raw_blobs = data.get("blobs", [])
            if isinstance(raw_blobs, list):
                entries.extend(
                    cast(dict[str, Any], item) for item in raw_blobs if isinstance(item, dict)
                )
            next_cursor = data.get("cursor")
            if not data.get("hasMore") or not isinstance(next_cursor, str) or not next_cursor:
                break
            cursor = next_cursor
        return entries

    def _find_entry(self, name: str) -> dict[str, Any] | None:
        target = self._pathname(name)
        for entry in self._list_entries(prefix=target, limit=10):
            if entry.get("pathname") == target:
                return entry
        return None

    def list_names(self) -> list[str]:
        """Return sorted custom scenario names stored in Blob."""
        names: set[str] = set()
        for entry in self._list_entries():
            name = self._name_from_pathname(entry.get("pathname"))
            if name is not None:
                names.add(name)
        return sorted(names)

    def load(self, name: str) -> Scenario:
        """Download and parse a custom scenario from Blob."""
        clean = _validate_scenario_name(name)
        entry = self._find_entry(clean)
        if entry is None:
            raise FileNotFoundError(f"Scenario '{clean}' not found.")
        blob_url = entry.get("url")
        if not isinstance(blob_url, str) or not blob_url:
            raise VercelBlobError(f"Vercel Blob entry for '{clean}' is missing a URL.")
        raw = self._request("GET", _with_query(blob_url, "cache", "0"), api_headers=False)
        try:
            data = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise ValueError(f"Stored scenario '{clean}' is not valid JSON: {exc}") from exc
        if not isinstance(data, dict):
            raise ValueError(f"Stored scenario '{clean}' must be a JSON object.")
        return scenario_from_dict(cast(dict[str, Any], data))

    def save(self, name: str, scenario: Scenario, *, overwrite: bool) -> Scenario:
        """Upload a custom scenario JSON blob in 1 PUT (overwrite) or 2 calls (create)."""
        clean = _validate_scenario_name(name)
        if not overwrite and self._find_entry(clean) is not None:
            raise FileExistsError(f"Custom scenario '{clean}' already exists.")
        named = replace(scenario, name=clean)
        body = (json.dumps(scenario_to_dict(named), indent=2) + "\n").encode("utf-8")
        url = f"{self._api_base}/?{urlencode({'pathname': self._pathname(clean)})}"
        headers = {
            "Content-Type": "application/json",
            "x-content-type": "application/json",
            "x-vercel-blob-access": self._access,
            "x-add-random-suffix": "0",
            "x-allow-overwrite": "1" if overwrite else "0",
        }
        self._request("PUT", url, body=body, headers=headers)
        return named

    def delete(self, name: str) -> None:
        """Delete a custom scenario blob; missing scenarios raise FileNotFoundError."""
        clean = _validate_scenario_name(name)
        entry = self._find_entry(clean)
        if entry is None:
            raise FileNotFoundError(f"Scenario '{clean}' not found.")
        target = entry.get("url")
        if not isinstance(target, str) or not target:
            target = self._pathname(clean)
        body = json.dumps({"urls": [target]}).encode("utf-8")
        self._request(
            "POST",
            f"{self._api_base}/delete",
            body=body,
            headers={"Content-Type": "application/json"},
        )


def blob_store_from_env() -> VercelBlobScenarioStore | None:
    """Build a Vercel Blob store from environment variables when configured."""
    token = (
        os.environ.get("BLOB_READ_WRITE_TOKEN")
        or os.environ.get("VERCEL_BLOB_READ_WRITE_TOKEN")
        or ""
    ).strip()
    if not token:
        return None
    access = (os.environ.get("ROBERT_BLOB_ACCESS") or "private").strip().lower()
    return VercelBlobScenarioStore(token, access=access)
