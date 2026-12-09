"""一次性 Django 后端：为「分镜展示状态派生」冒烟预置镜头组合。

不碰真实数据库、不派发 Celery、不触发付费生成。用法：
  <backend-python> -I tests/smoke_shot_status.py <backend-root> [port]

预置（Shot.status 全部保持默认 PENDING，验证前端不依赖该字段）：
  - admin 账号 smoke_shot_status（属主成员）
  - 有声线角色 / 无声线角色（配音需求对齐后端 voiced_shot_requires_audio）
  - 剧 1（默认开启 TTS）/ 1 集 / 1 场 / 5 个镜头：
    A 无台词 + READY IMAGE              → 期望「就绪」
    B 对白 + 有声线角色 + IMAGE + AUDIO → 期望「就绪」
    C 对白 + 有声线角色 + IMAGE         → 期望「等待中」（应配音但缺失）
    D 无台词 + 无资产                   → 期望「等待中」
    E 对白 + 无声线角色 + IMAGE         → 期望「就绪」（后端不要求配音）
  - 剧 2（gen_params.tts_enabled=false）：对白 + 有声线角色 + IMAGE → 期望「就绪」
  - Asset.save 会自动回填 current_image_asset / current_audio_asset
"""
import json
import os
import sys
import tempfile
from pathlib import Path
from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIServer, make_server

backend = Path(sys.argv[1]).resolve()
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8014
if not (backend / "manage.py").is_file():
    raise SystemExit("Backend path must contain manage.py")

PASSWORD = "Local-ShotStatus-2026!"

with tempfile.TemporaryDirectory(prefix="shortplay-shot-status-") as temp:
    os.environ.update({
        "DJANGO_SETTINGS_MODULE": "application.settings",
        "DEBUG": "true",
        "SECRET_KEY": "isolated-local-smoke-shot-status-2026-not-production",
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
    from apps.creation.models import (
        Asset, AssetStatus, AssetType, Character, Episode, MemberRole, MemberStatus,
        Play, PlayMember, Scene, Shot, VoiceProfile,
    )
    from apps.ai_gateway.models import AIProvider, ProviderVisibility
    from apps.creation.pipeline import dispatcher

    dispatcher.send_task = lambda *a, **kw: type("T", (), {"id": "smoke-shot-status"})()

    User = get_user_model()
    admin = User.objects.create_user(
        username="smoke_shot_status", password=PASSWORD, role="admin", is_platform_admin=True)

    tts_provider = AIProvider.objects.create(
        name="ShotStatus TTS", provider_type="TTS", adapter_type="azure_tts",
        base_url="https://example.invalid", visibility=ProviderVisibility.PLATFORM)
    voice = VoiceProfile.objects.create(
        name="冒烟有声线", gender="FEMALE", provider=tts_provider, voice_id="smoke-voice-1")

    play = Play.objects.create(
        title="分镜状态隔离冒烟剧", synopsis="仅用于分镜状态派生验收", genre="悬疑",
        total_episodes=1, status="ASSET_GEN", created_by=admin)
    PlayMember.objects.create(play=play, user=admin, role=MemberRole.OWNER, status=MemberStatus.ACTIVE)
    voiced = Character.objects.create(
        play=play, name="有声线角色", role="PROTAGONIST", voice_profile=voice)
    voiceless = Character.objects.create(
        play=play, name="无声线角色", role="SUPPORTING", voice_profile=None)
    episode = Episode.objects.create(
        play=play, episode_number=1, title="第1集 · 状态", status="ASSET_GEN")
    scene = Scene.objects.create(
        episode=episode, scene_number=1, location="隔离摄影棚", time_of_day="DAY",
        description="镜头覆盖图片/配音/声线组合", status="PENDING")

    specs = [
        ("A", "", None, True, False),
        ("B", "这句台词应该有配音。", voiced, True, True),
        ("C", "这句台词应配音但缺失。", voiced, True, False),
        ("D", "", None, False, False),
        ("E", "这个角色没有声线。", voiceless, True, False),
    ]
    shots = []
    for index, (label, dialogue, character, with_image, with_audio) in enumerate(specs, 1):
        shot = Shot.objects.create(
            scene=scene, shot_number=index, shot_type="MEDIUM",
            visual_prompt=f"镜头 {label}：隔离冒烟画面", dialogue=dialogue,
            dialogue_character=character, duration_estimate=3)
        if with_image:
            Asset.objects.create(
                play=play, episode=episode, scene=scene, shot=shot,
                asset_type=AssetType.IMAGE, status=AssetStatus.READY)
        if with_audio:
            Asset.objects.create(
                play=play, episode=episode, scene=scene, shot=shot,
                asset_type=AssetType.AUDIO, status=AssetStatus.READY)
        shots.append({"label": label, "id": shot.pk, "dialogue": dialogue})

    # 剧 2：关闭配音——对白镜头不产 AUDIO，但仍应视为「就绪」
    silent_play = Play.objects.create(
        title="静音配音隔离冒烟剧", synopsis="tts_enabled=false 时不要求配音", genre="都市",
        total_episodes=1, status="ASSET_GEN", created_by=admin,
        gen_params={"tts_enabled": False})
    PlayMember.objects.create(
        play=silent_play, user=admin, role=MemberRole.OWNER, status=MemberStatus.ACTIVE)
    silent_episode = Episode.objects.create(
        play=silent_play, episode_number=1, title="第1集 · 静音", status="ASSET_GEN")
    silent_scene = Scene.objects.create(
        episode=silent_episode, scene_number=1, location="静音摄影棚", time_of_day="DAY",
        description="关闭配音后仅需图片", status="PENDING")
    silent_shot = Shot.objects.create(
        scene=silent_scene, shot_number=1, shot_type="MEDIUM",
        visual_prompt="静音剧镜头：隔离冒烟画面", dialogue="关闭配音后对白仍在。",
        dialogue_character=voiced, duration_estimate=3)
    Asset.objects.create(
        play=silent_play, episode=silent_episode, scene=silent_scene, shot=silent_shot,
        asset_type=AssetType.IMAGE, status=AssetStatus.READY)

    # 从 DB 回读，确认 current_* FK 由 Asset.save 同步、而 Shot.status 仍是默认 PENDING
    playback = []
    for item in shots:
        shot = Shot.objects.get(pk=item["id"])
        playback.append({
            **item,
            "status": shot.status,
            "current_image_asset": shot.current_image_asset_id,
            "current_audio_asset": shot.current_audio_asset_id,
            "dialogue": shot.dialogue,
        })
    silent_row = Shot.objects.get(pk=silent_shot.pk)

    from django.core.wsgi import get_wsgi_application

    class Server(ThreadingMixIn, WSGIServer):
        daemon_threads = True

    django_app = get_wsgi_application()

    def app(environ, start_response):
        if environ.get("PATH_INFO") == "/__smoke__/health":
            body = b'{"ok": true}'
            start_response("200 OK", [("Content-Type", "application/json"), ("Content-Length", str(len(body)))])
            return [body]
        return django_app(environ, start_response)

    print("SHOT_STATUS_SEED " + json.dumps({
        "user": {"id": admin.pk, "username": "smoke_shot_status", "password": PASSWORD},
        "playId": play.pk, "episodeId": episode.pk, "shots": playback,
        "silent": {
            "playId": silent_play.pk, "episodeId": silent_episode.pk, "shotId": silent_shot.pk,
            "status": silent_row.status, "current_image_asset": silent_row.current_image_asset_id,
            "current_audio_asset": silent_row.current_audio_asset_id,
        },
    }, ensure_ascii=False), flush=True)
    with make_server("127.0.0.1", port, app, server_class=Server) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
