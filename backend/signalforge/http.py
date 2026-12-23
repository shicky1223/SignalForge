"""HTTP boundaries for the single-user, loopback-only workspace."""

from starlette.datastructures import Headers, MutableHeaders
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse

JSON_LIMIT = 128 * 1024
IMPORT_LIMIT = 4 * 1024 * 1024
CONTENT_POLICY = (
    "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; "
    "base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
)


class LocalWorkspace:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        path = scope["path"]
        api = path == "/api" or path.startswith("/api/")

        async def secure_send(message):
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers["Content-Security-Policy"] = CONTENT_POLICY
                headers["X-Content-Type-Options"] = "nosniff"
                headers["Referrer-Policy"] = "no-referrer"
                if api:
                    headers["Cache-Control"] = "no-store"
            await send(message)

        if not api or scope["method"] in {"GET", "HEAD", "OPTIONS"}:
            await self.app(scope, receive, secure_send)
            return

        request_headers = Headers(scope=scope)
        origin = request_headers.get("origin")
        same_origin = scope["scheme"] + "://" + request_headers.get("host", "")
        content_type = request_headers.get("content-type", "").partition(";")[0].strip().lower()
        limit = IMPORT_LIMIT if path.rstrip("/") == "/api/datasets" else JSON_LIMIT

        if origin and origin != same_origin:
            response = JSONResponse({"detail": "Cross-origin writes are disabled."}, status_code=403)
        elif content_type != "application/json":
            response = JSONResponse({"detail": "Send API writes as application/json."}, status_code=415)
        elif self.declared_size_exceeds(request_headers, limit):
            response = JSONResponse({"detail": "Request body is too large."}, status_code=413)
        else:
            received = 0

            async def bounded_receive():
                nonlocal received
                message = await receive()
                received += len(message.get("body", b""))
                if received > limit:
                    raise HTTPException(413, "Request body is too large.")
                return message

            await self.app(scope, bounded_receive, secure_send)
            return

        await response(scope, receive, secure_send)

    @staticmethod
    def declared_size_exceeds(headers, limit):
        size = headers.get("content-length")
        if size is None:
            return False
        # The HTTP server validates the header before passing it to ASGI.
        return len(size) > 12 or not size.isascii() or not size.isdecimal() or int(size) > limit
