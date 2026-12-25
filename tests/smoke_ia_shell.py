"""一次性 Django 后端：IA Phase 1 壳层权限矩阵与旧路由真实后端验收预置。

用法：
  <backend-python> -I tests/smoke_ia_shell.py <backend-root> [port]

预置：
  - smoke_ia_admin（平台管理员）/ smoke_ia_user / smoke_ia_other（普通用户）
  - 平台供应商 + user/other 各自的自定义供应商
  - 一条声线（写权限仅平台管理员，读对已认证创作者开放）
  - user 与 other 各一条公开素材库条目（非 owner 只读）
  - user 的一部 DRAFT 短剧（admin / other 均非成员 → 404，平台管理员不绕过剧内成员权限）

额外验收端点（仅本测试使用）：GET /__smoke__/db（当前种子行）。
启动时打印一行 IA_SHELL_SEED JSON。
"""
import json
import os
import sys
import tempfile
from pathlib import Path
from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIServer, make_server

backend = Path(sys.argv[1]).resolve()
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8023
if not (backend / "manage.py").is_file():
    raise SystemExit("Backend path must contain manage.py")

PASSWORD = "Local-IaShell-2026!"

with tempfile.TemporaryDirectory(prefix="shortplay-ia-shell-") as temp:
    os.environ.update({
        "DJANGO_SETTINGS_MODULE": "application.settings",
        "DEBUG": "true",
        "SECRET_KEY": "isolated-local-ia-shell-smoke-2026-not-production",
        "ALLOWED_HOSTS": "127.0.0.1,localhost,testserver",
        "DATABASE_ENGINE": "django.db.backends.sqlite3",
        "DATABASE_NAME": str(Path(temp) / "smoke.sqlite3"),
        "AI_GATEWAY_STORE": "memory",
        "CELERY_BROKER_URL": "memory://",
        "CELERY_RESULT_BACKEND": "cache+memory://",
        "CELERY_TASK_ALWAYS_EAGER": "0",
        "DEPLOYMENT_MODE": "shared",
        "ENABLE_TOOL_REGISTRY": "true",
    })
    sys.path.insert(0, str(backend))
    import django
    from django.conf import settings
    settings.DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": str(Path(temp) / "smoke.sqlite3")}}
    settings.CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
    settings.ENABLE_TOOL_REGISTRY = True
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
    django.setup()

    from django.core.management import call_command
    call_command("migrate", interactive=False, verbosity=0)

    from django.contrib.auth import get_user_model
    from django.utils import timezone
    from apps.ai_gateway.models import AIProvider, ProviderType, ProviderVisibility
    from apps.creation.models import (
        AssetLibrary, AssetType, MemberRole, MemberStatus, Play, PlayMember, VoiceProfile,
    )

    User = get_user_model()

    def mk(username, admin=False):
        return User.objects.create_user(username=username, password=PASSWORD, is_platform_admin=admin)

    admin = mk("smoke_ia_admin", admin=True)
    user = mk("smoke_ia_user")
    other = mk("smoke_ia_other")
    users = [admin, user, other]

    platform = AIProvider.objects.create(
        name="IA Platform LLM", provider_type=ProviderType.LLM, adapter_type="openai",
        base_url="https://api.ia-platform.example.com/v1", api_key_encrypted="sk-ia-platform",
        visibility=ProviderVisibility.PLATFORM,
    )
    user_custom = AIProvider.objects.create(
        name="IA User Custom", provider_type=ProviderType.LLM, adapter_type="custom_openai",
        base_url="https://api.ia-user.example.com/v1", visibility=ProviderVisibility.CUSTOM,
        created_by=user,
    )
    other_custom = AIProvider.objects.create(
        name="IA Other Custom", provider_type=ProviderType.LLM, adapter_type="custom_openai",
        base_url="https://api.ia-other.example.com/v1", visibility=ProviderVisibility.CUSTOM,
        created_by=other,
    )

    voice = VoiceProfile.objects.create(
        name="IA Smoke Voice", gender="FEMALE", provider=platform, voice_id="ia-voice-001",
    )

    user_asset = AssetLibrary.objects.create(
        name="IA User Transition", asset_type=AssetType.TRANSITION,
        file_url="https://smoke.example.com/ia-user-transition.mp4",
        metadata={"duration": 1.5}, is_public=True, owner=user,
    )
    other_asset = AssetLibrary.objects.create(
        name="IA Other Transition", asset_type=AssetType.TRANSITION,
        file_url="https://smoke.example.com/ia-other-transition.mp4",
        metadata={"duration": 2}, is_public=True, owner=other,
    )

    play = Play.objects.create(
        title="IA 隔离冒烟剧", synopsis="权限矩阵真实后端验收", genre="霸总",
        total_episodes=1, created_by=user,
    )
    PlayMember.objects.create(
        play=play, user=user, role=MemberRole.OWNER, status=MemberStatus.ACTIVE,
        accepted_at=timezone.now(),
    )

    def db_state():
        return {
            "users": {u.username: {"id": u.pk, "is_platform_admin": u.is_platform_admin} for u in users},
            "providers": list(AIProvider.objects.order_by("id").values(
                "id", "name", "visibility", "created_by_id")),
            "voices": list(VoiceProfile.objects.order_by("id").values("id", "name", "voice_id")),
            "assets": list(AssetLibrary.objects.order_by("id").values(
                "id", "name", "owner_id", "is_public")),
            "plays": list(Play.objects.order_by("id").values(
                "id", "title", "status", "created_by_id")),
            "members": list(PlayMember.objects.order_by("id").values(
                "id", "play_id", "user_id", "role", "status")),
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

    print("IA_SHELL_SEED " + json.dumps({
        "password": PASSWORD,
        "users": {u.username: {"id": u.pk, "is_platform_admin": u.is_platform_admin} for u in users},
        "providers": {
            "platform": platform.pk,
            "user_custom": user_custom.pk,
            "other_custom": other_custom.pk,
        },
        "voice": voice.pk,
        "assets": {"user": user_asset.pk, "other": other_asset.pk},
        "play": {"id": play.pk, "title": play.title},
    }, ensure_ascii=False), flush=True)
    with make_server("127.0.0.1", port, debug_app, server_class=Server) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
