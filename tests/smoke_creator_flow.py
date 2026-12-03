"""一次性 Django 后端：创作者五步流程真实后端验收预置（不碰真实数据库、不派发 Celery）。

用法：
  D:/pythonproject/ShortPlayGenerating/.venv/Scripts/python.exe -I tests/smoke_creator_flow.py <backend-root> [port]

预置：
  - smoke_cf_owner（属主）/ smoke_cf_editor / smoke_cf_viewer / smoke_cf_stranger / smoke_cf_admin
  - 不预置短剧：Node 脚本用 owner 走真实 POST /api/plays/（creator_flow=true）创建，
    再从 /__smoke__/grant 授予 editor/viewer，非成员用 stranger。

额外仅测试端点：
  - GET  /__smoke__/health
  - POST /__smoke__/grant {"play_id", "username", "role"}：写真实 PlayMember active 行
  - POST /__smoke__/shot：补镜头（可带 dialogue/character_id）
  - POST /__smoke__/seed-assets：为分集所有镜头铺 READY 图片 + READY zh-CN 字幕
  - POST /__smoke__/tts-failure：写一条失败 TTS_GEN TaskRecord（验证 assets failed/恢复）
只读：GET /__smoke__/db：用户、短剧、成员、任务快照。

启动时打印一行 CREATOR_FLOW_SEED JSON。
"""
import json
import os
import sys
import tempfile
from pathlib import Path
from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIServer, make_server

backend = Path(sys.argv[1]).resolve()
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8013
if not (backend / "manage.py").is_file():
    raise SystemExit("Backend path must contain manage.py")

PASSWORD = "Local-CreatorFlow-2026!"

with tempfile.TemporaryDirectory(prefix="shortplay-creator-flow-") as temp:
    os.environ.update({
        "DJANGO_SETTINGS_MODULE": "application.settings",
        "DEBUG": "true",
        "SECRET_KEY": "isolated-local-creator-flow-smoke-2026-not-production",
        "ALLOWED_HOSTS": "127.0.0.1,localhost,testserver",
        "DATABASE_ENGINE": "django.db.backends.sqlite3",
        "DATABASE_NAME": str(Path(temp) / "smoke.sqlite3"),
        "AI_GATEWAY_STORE": "memory",
        "CELERY_BROKER_URL": "memory://",
        "CELERY_RESULT_BACKEND": "cache+memory://",
        "CELERY_TASK_ALWAYS_EAGER": "0",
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
    from django.utils import timezone
    from apps.creation.models import (
        AgentConfig, Asset, AssetStatus, AssetType, MemberRole, MemberStatus, Play,
        PlayMember, Scene, Shot, TaskRecord, TaskStatus, TaskType, VoiceProfile,
    )
    from apps.distribution.models import SubtitleSourceType, SubtitleStatus, SubtitleTrack
    from apps.creation.pipeline import dispatcher
    from apps.ai_gateway.models import AIModel, AIProvider, ProviderVisibility

    dispatcher.send_task = lambda *a, **kw: type("T", (), {"id": "smoke-creator-flow"})()

    User = get_user_model()

    def mk(username, admin=False):
        return User.objects.create_user(username=username, password=PASSWORD, is_platform_admin=admin)

    users = {
        "owner": mk("smoke_cf_owner"),
        "editor": mk("smoke_cf_editor"),
        "viewer": mk("smoke_cf_viewer"),
        "stranger": mk("smoke_cf_stranger"),
        "admin": mk("smoke_cf_admin", admin=True),
    }
    users_by_username = {u.username: u for u in users.values()}

    # 平台供应商 + 三种模型 + 配方：flow 投影为 ready，run 可真实派发 TaskRecord；
    # Celery 传输已 stub，不会产生外部调用。
    provider = AIProvider.objects.create(
        name="CF 平台供应商", provider_type="LLM", adapter_type="deepseek",
        base_url="https://example.invalid", api_key_encrypted="", priority=1,
        visibility=ProviderVisibility.PLATFORM,
    )
    llm = AIModel.objects.create(
        provider=provider, model_name="cf-llm", display_name="CF LLM", model_type="LLM")
    image = AIModel.objects.create(
        provider=provider, model_name="cf-image", display_name="CF Image", model_type="IMAGE")
    tts = AIModel.objects.create(
        provider=provider, model_name="cf-tts", display_name="CF TTS", model_type="TTS")
    config = AgentConfig.objects.create(
        name="CF 配方", llm_model=llm, image_model=image, tts_model=tts,
        created_by=users["owner"],
    )
    config_no_tts = AgentConfig.objects.create(
        name="CF 无 TTS 配方", llm_model=llm, image_model=image, tts_model=None,
        created_by=users["owner"],
    )
    VoiceProfile.objects.create(
        name="CF 女声", gender="FEMALE", provider=provider, voice_id="cf-voice-female")
    VoiceProfile.objects.create(
        name="CF 男声", gender="MALE", provider=provider, voice_id="cf-voice-male")

    def db_state():
        return {
            "users": {u.username: {"id": u.pk, "is_platform_admin": u.is_platform_admin} for u in users.values()},
            "plays": list(Play.objects.order_by("id").values(
                "id", "title", "status", "created_by_id", "frozen_reason", "total_episodes", "audit_mode")),
            "members": list(PlayMember.objects.order_by("id").values(
                "id", "play_id", "user_id", "role", "status")),
            "tasks": list(TaskRecord.objects.order_by("-created_at", "-id").values(
                "id", "play_id", "task_type", "status", "error_message", "input_summary")),
        }

    def read_json(environ):
        length = int(environ.get("CONTENT_LENGTH") or 0)
        raw = environ["wsgi.input"].read(length) if length else b"{}"
        try:
            return json.loads(raw or b"{}")
        except json.JSONDecodeError:
            return {}

    def json_response(start_response, payload, status="200 OK"):
        body = json.dumps(payload, ensure_ascii=False, default=str).encode("utf-8")
        start_response(status, [("Content-Type", "application/json; charset=utf-8"),
                                ("Content-Length", str(len(body)))])
        return [body]

    from django.core.wsgi import get_wsgi_application
    django_app = get_wsgi_application()

    def smoke_app(environ, start_response):
        path = environ.get("PATH_INFO")
        method = environ.get("REQUEST_METHOD")
        if path == "/__smoke__/health" and method == "GET":
            return json_response(start_response, {"ok": True})
        if path == "/__smoke__/db" and method == "GET":
            return json_response(start_response, db_state())
        if path == "/__smoke__/shot" and method == "POST":
            body = read_json(environ)
            scene = Scene.objects.filter(
                episode_id=body.get("episode_id"), scene_number=body.get("scene_number")).first()
            if scene is None:
                return json_response(start_response, {"detail": "scene not found"}, status="400 Bad Request")
            shot = Shot.objects.create(
                scene=scene, shot_number=scene.shots.count() + 1,
                visual_prompt="smoke shot",
                dialogue=body.get("dialogue") or "",
                dialogue_character_id=body.get("character_id") or None,
                duration_estimate=body.get("duration_estimate") or 3,
            )
            return json_response(start_response, {"id": shot.pk, "scene_id": scene.pk})
        if path == "/__smoke__/seed-assets" and method == "POST":
            body = read_json(environ)
            shots = list(Shot.objects.filter(scene__episode_id=body.get("episode_id")))
            for shot in shots:
                Asset.objects.create(
                    play_id=shot.scene.episode.play_id,
                    episode_id=shot.scene.episode_id,
                    scene_id=shot.scene_id,
                    shot_id=shot.pk,
                    asset_type=AssetType.IMAGE,
                    status=AssetStatus.READY,
                )
            SubtitleTrack.objects.update_or_create(
                episode_id=body.get("episode_id"), language="zh-CN",
                defaults={
                    "source_type": SubtitleSourceType.AUTO,
                    "status": SubtitleStatus.READY,
                    "subtitle_data": [],
                },
            )
            return json_response(start_response, {"images": len(shots), "subtitle": True})
        if path == "/__smoke__/tts-failure" and method == "POST":
            body = read_json(environ)
            shot = None
            if body.get("shot_id"):
                shot = Shot.objects.filter(pk=body["shot_id"]).first()
            if shot is None:
                shot = Shot.objects.filter(scene__episode_id=body.get("episode_id")).first()
            if shot is None:
                return json_response(start_response, {"detail": "shot not found"}, status="400 Bad Request")
            task = TaskRecord.objects.create(
                play_id=body.get("play_id"),
                episode_id=body.get("episode_id"),
                shot=shot,
                task_type=TaskType.TTS_GEN,
                status=TaskStatus.FAILED,
                error_message="smoke tts failure",
                input_summary={"shot": shot.pk},
            )
            return json_response(start_response, {"task_id": task.pk, "shot_id": shot.pk})
        if path == "/__smoke__/grant" and method == "POST":
            body = read_json(environ)
            play = Play.objects.filter(pk=body.get("play_id")).first()
            user = users_by_username.get(body.get("username"))
            role = body.get("role")
            if play is None or user is None or role not in (MemberRole.EDITOR, MemberRole.VIEWER):
                return json_response(start_response, {"detail": "invalid grant"}, status="400 Bad Request")
            member, _ = PlayMember.objects.update_or_create(
                play=play, user=user,
                defaults={"role": role, "status": MemberStatus.ACTIVE, "accepted_at": timezone.now()},
            )
            return json_response(start_response, {"id": member.pk, "role": member.role})
        return django_app(environ, start_response)

    class Server(ThreadingMixIn, WSGIServer):
        daemon_threads = True

    seed = {
        "password": PASSWORD,
        "agent_config_id": config.pk,
        "agent_config_no_tts_id": config_no_tts.pk,
        "users": {k: {"id": u.pk, "username": u.username} for k, u in users.items()},
    }
    print("CREATOR_FLOW_SEED " + json.dumps(seed), flush=True)
    print(f"Isolated Django API ready: http://127.0.0.1:{port}; Celery delivery disabled", flush=True)
    with make_server("127.0.0.1", port, smoke_app, server_class=Server) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
