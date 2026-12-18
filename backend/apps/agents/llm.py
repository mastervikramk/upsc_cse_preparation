import os
import ssl
from dataclasses import dataclass
from pathlib import Path

import httpx
from django.conf import settings
from ninja.errors import HttpError


def _ssl_verify():
    ca_bundle = os.getenv("LLM_CA_BUNDLE", "").strip().strip("\"'")
    if ca_bundle:
        path = Path(ca_bundle)
        if not path.exists():
            raise HttpError(400, f"LLM_CA_BUNDLE not found: {path}")
        try:
            return ssl.create_default_context(cafile=str(path))
        except (OSError, ssl.SSLError):
            # Handle Windows DER-encoded .cer/.crt exports automatically.
            try:
                pem = ssl.DER_cert_to_PEM_cert(path.read_bytes())
                return ssl.create_default_context(cadata=pem)
            except Exception as exc:
                raise HttpError(400, f"Invalid LLM_CA_BUNDLE certificate ({path.name}): {exc}")
    try:
        import truststore

        return truststore.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    except ImportError:
        return True


@dataclass
class LLMConfig:
    api_key: str = ""
    base_url: str = ""
    model: str = ""

    @classmethod
    def from_request(cls, request) -> "LLMConfig":
        default_url = settings.LLM_BASE_URL.strip().rstrip("/")
        url = (request.headers.get("X-LLM-Base-Url") or default_url).strip().rstrip("/")
        # Never forward the server's credential to a browser-selected endpoint.
        key = request.headers.get("X-LLM-Api-Key", "").strip()
        if not key and url == default_url:
            key = settings.LLM_API_KEY.strip()
        return cls(
            api_key=key,
            base_url=url,
            model=(request.headers.get("X-LLM-Model") or settings.LLM_MODEL).strip(),
        )

    @property
    def is_ready(self) -> bool:
        return bool(self.api_key) or "localhost" in self.base_url or "127.0.0.1" in self.base_url


def is_llm_configured() -> bool:
    return bool(settings.LLM_API_KEY)


def create_embedding(text: str) -> list[float] | None:
    if not settings.LLM_API_KEY:
        return None

    resp = httpx.post(
        f"{settings.LLM_BASE_URL}/embeddings",
        headers={"Authorization": f"Bearer {settings.LLM_API_KEY}"},
        json={"model": settings.EMBEDDING_MODEL, "input": text[:8000]},
        timeout=20.0,
    )
    resp.raise_for_status()
    return resp.json()["data"][0]["embedding"]


def chat_complete(system_prompt: str, user_prompt: str, cfg: LLMConfig | None = None) -> str:
    return chat_messages(
        [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        cfg=cfg,
    )


def chat_messages(messages: list[dict[str, str]], cfg: LLMConfig | None = None) -> str:
    cfg = cfg or LLMConfig(
        api_key=settings.LLM_API_KEY,
        base_url=settings.LLM_BASE_URL,
        model=settings.LLM_MODEL,
    )
    headers = {}
    if cfg.api_key:
        headers["Authorization"] = f"Bearer {cfg.api_key}"

    payload = {"model": cfg.model, "messages": messages}
    url = f"{cfg.base_url}/chat/completions"

    verify = _ssl_verify()
    timeout = httpx.Timeout(180.0, connect=15.0)
    try:
        resp = httpx.post(url, headers=headers, json=payload, timeout=timeout, verify=verify)
        if resp.status_code == 404 and not cfg.base_url.endswith("/v1"):
            resp = httpx.post(f"{cfg.base_url}/v1/chat/completions", headers=headers, json=payload, timeout=timeout, verify=verify)
        resp.raise_for_status()
        data = resp.json()
        return data["choices"][0]["message"]["content"].strip()
    except httpx.HTTPStatusError as exc:
        body = exc.response.text[:300].strip()
        raise HttpError(502, f"LLM API error ({exc.response.status_code}): {body or exc.response.reason_phrase}")
    except httpx.RequestError as exc:
        raise HttpError(502, f"Could not reach LLM endpoint ({url}): {exc}")
    except (KeyError, IndexError, TypeError, ValueError) as exc:
        raise HttpError(502, f"Unexpected LLM response format: {exc}")
