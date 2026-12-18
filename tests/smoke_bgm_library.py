"""一次性 Django 后端：素材库 BGM 授权字段真实后端验收预置。

用法：
  .venv/Scripts/python.exe -I tests/smoke_bgm_library.py <backend-root> [port]

预置（AssetLibrary 通过 ORM 写入，覆盖后端迁移后可能存在的历史未授权公开 BGM）：
  - smoke_bgm_owner（普通用户）/ smoke_bgm_other（普通用户）/ smoke_bgm_admin（平台管理员）
  - owner 的公开已授权 BGM（license/source/attribution 齐全）
  - owner 的私有 BGM（无授权字段）
  - owner 的未授权公开 BGM（license/source/attribution 为空，仅属主可见）
  - owner 的公开转场（非 BGM，无授权字段）
  - other 的私有 BGM（无授权字段）
  - other 的未授权公开 BGM（无授权字段）
  - other 的公开已授权 BGM

额外验收端点（仅本测试使用）：GET /__smoke__/db（用户与素材库当前行）。
启动时打印一行 BGM_LIBRARY_SEED JSON。
"""
import json
import os
import sys
import tempfile
from pathlib import Path
from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIServer, make_server

backend = Path(sys.argv[1]).resolve()
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8022
if not (backend / "manage.py").is_file():
    raise SystemExit("Backend path must contain manage.py")

PASSWORD = "Local-Bgm-2026!"

with tempfile.TemporaryDirectory(prefix="shortplay-bgm-library-") as temp:
    os.environ.update({
        "DJANGO_SETTINGS_MODULE": "application.settings",
        "DEBUG": "true",
        "SECRET_KEY": "isolated-local-bgm-library-smoke-2026-not-production",
        "ALLOWED_HOSTS": "127.0.0.1,localhost,testserver",
        "DATABASE_ENGINE": "django.db.backends.sqlite3",
        "DATABASE_NAME": str(Path(temp) / "smoke.sqlite3"),
        "AI_GATEWAY_STORE": "memory",
        "CELERY_BROKER_URL": "memory://",
        "CELERY_RESULT_BACKEND": "cache+memory://",
        "CELERY_TASK_ALWAYS_EAGER": "0",
        "DEPLOYMENT_MODE": "shared",
    })
    sys.path.insert(0, str(backend))
    import django
    from django.conf import settings
    settings.DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": str(Path(temp) / "smoke.sqlite3")}}
    settings.CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
    django.setup()

    from django.core.management import call_command
    call_command("migrate", interactive=False, verbosity=0)

    from django.contrib.auth import get_user_model
    from apps.core.system.models import UserRole
    from apps.creation.models import AssetLibrary, AssetType

    User = get_user_model()
    owner = User.objects.create_user(username="smoke_bgm_owner", password=PASSWORD, role=UserRole.PRODUCER)
    other = User.objects.create_user(username="smoke_bgm_other", password=PASSWORD, role=UserRole.PRODUCER)
    admin = User.objects.create_user(
        username="smoke_bgm_admin", password=PASSWORD, role=UserRole.ADMIN, is_platform_admin=True,
    )

    def mk_library(name, asset_type, *, is_public=True, owner_user=None, license="", source="", attribution="", metadata=None, slug=None):
        return AssetLibrary.objects.create(
            name=name,
            asset_type=asset_type,
            file_url=f"https://smoke.example.com/{slug or name}.mp3",
            thumbnail_url="",
            metadata=metadata or {},
            license=license,
            source=source,
            attribution=attribution,
            is_public=is_public,
            owner=owner_user,
        )

    items = {
        "owner_public_authorized": mk_library(
            "owner 公开已授权 BGM", AssetType.BGM, owner_user=owner, slug="owner-public-authorized",
            license="CC-BY-4.0", source="https://smoke.example.com/source/owner-authorized",
            attribution="owner 公开已授权 BGM 署名", metadata={"duration": 90, "tags": ["紧张"]},
        ),
        "owner_private": mk_library(
            "owner 私有 BGM", AssetType.BGM, is_public=False, owner_user=owner, slug="owner-private",
        ),
        "owner_unauthorized_public": mk_library(
            "owner 未授权公开 BGM", AssetType.BGM, owner_user=owner, slug="owner-unauthorized",
        ),
        "owner_public_transition": mk_library(
            "owner 公开转场", AssetType.TRANSITION, owner_user=owner, slug="owner-transition",
            metadata={"duration": 2},
        ),
        "other_private": mk_library(
            "other 私有 BGM", AssetType.BGM, is_public=False, owner_user=other, slug="other-private",
        ),
        "other_unauthorized_public": mk_library(
            "other 未授权公开 BGM", AssetType.BGM, owner_user=other, slug="other-unauthorized",
        ),
        "other_public_authorized": mk_library(
            "other 公开已授权 BGM", AssetType.BGM, owner_user=other, slug="other-public-authorized",
            license="CC0-1.0", source="https://smoke.example.com/source/other-authorized",
            attribution="other 公开已授权 BGM 署名", metadata={"duration": 60, "tags": ["抒情"]},
        ),
    }

    def user_payload(user):
        return {
            "id": user.pk,
            "username": user.username,
            "is_platform_admin": user.is_platform_admin,
        }

    def db_state():
        return {
            "password": PASSWORD,
            "users": {
                "owner": user_payload(owner),
                "other": user_payload(other),
                "admin": user_payload(admin),
            },
            "items": {
                key: {
                    "id": item.pk,
                    "name": item.name,
                    "asset_type": item.asset_type,
                    "is_public": item.is_public,
                    "owner": item.owner_id,
                    "license": item.license,
                    "source": item.source,
                    "attribution": item.attribution,
                }
                for key, item in items.items()
            },
            "library": list(AssetLibrary.objects.order_by("id").values(
                "id", "name", "asset_type", "file_url", "thumbnail_url", "metadata",
                "license", "source", "attribution", "is_public", "owner_id",
            )),
        }

    from django.core.wsgi import get_wsgi_application
    django_app = get_wsgi_application()

    def debug_app(environ, start_response):
        if environ.get("PATH_INFO") == "/__smoke__/db" and environ.get("REQUEST_METHOD") == "GET":
            body = json.dumps(db_state(), ensure_ascii=False, default=str).encode("utf-8")
            start_response("200 OK", [("Content-Type", "application/json; charset=utf-8"),
                                      ("Content-Length", str(len(body)))])
            return [body]
        return django_app(environ, start_response)

    class Server(ThreadingMixIn, WSGIServer):
        daemon_threads = True

    seed_payload = {
        "password": PASSWORD,
        "users": db_state()["users"],
        "items": db_state()["items"],
    }
    print("BGM_LIBRARY_SEED " + json.dumps(seed_payload, ensure_ascii=False), flush=True)
    with make_server("127.0.0.1", port, debug_app, server_class=Server) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
