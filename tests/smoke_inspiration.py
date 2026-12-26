"""一次性 Django 后端：灵感库真实后端验收预置（frontend-inspiration-library-consumption 任务 3.2）。

用法：
  .venv/Scripts/python.exe -I tests/smoke_inspiration.py <backend-root> [port]

预置：
  - smoke_insp_owner（play1 owner）/ smoke_insp_editor（play1 editor）/ smoke_insp_viewer（play1 viewer）
    / smoke_insp_stranger（play2 owner，play1 非成员）/ smoke_insp_admin（平台管理员，非任何剧成员）
  - 剧 1「灵感联调剧」（owner 所有，owner/editor/viewer active 成员）：1 集 1 场
  - 剧 2「他人短剧」（stranger 所有，仅 stranger active 成员）：1 集 1 场
  - 灵感（8 条，用于排序 -rating,-created_at 与权限矩阵）：
      GLOBAL 3：admin plot_twist r5 manual used6（12 天前）/ admin dialogue r4 agent used9（9 天前）
                / owner scene r3 agent used5（7 天前，验证普通创建者本人可维护）
      play1 3：owner scene r5 / owner character r3 / owner dialogue r4（8/6/3 天前）
      play2 2：stranger plot_twist r4 agent / stranger other r2（5/4 天前）

额外验收端点（仅本测试使用）：
  - GET /__smoke__/db：用户/短剧/灵感 id 与快照

启动时打印一行 INSPIRATION_SEED JSON。
"""
import json
import os
import sys
import tempfile
from datetime import timedelta
from pathlib import Path
from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIServer, make_server

backend = Path(sys.argv[1]).resolve()
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8018
if not (backend / "manage.py").is_file():
    raise SystemExit("Backend path must contain manage.py")

PASSWORD = "Local-Inspiration-2026!"

with tempfile.TemporaryDirectory(prefix="shortplay-inspiration-") as temp:
    os.environ.update({
        "DJANGO_SETTINGS_MODULE": "application.settings",
        "DEBUG": "true",
        "SECRET_KEY": "isolated-local-inspiration-smoke-2026-not-production",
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
    media_root = Path(temp) / "media"
    media_root.mkdir(parents=True, exist_ok=True)
    settings.MEDIA_ROOT = media_root
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
    django.setup()

    from django.core.management import call_command
    from django.utils import timezone
    call_command("migrate", interactive=False, verbosity=0)

    from django.contrib.auth import get_user_model
    from apps.creation.models import (
        AuditMode, Episode, EpisodeStatus, MemberRole, MemberStatus, Play, PlayMember,
        PlayStatus, Scene,
    )
    from apps.creation.assistant.models import (
        Inspiration, InspirationCategory, InspirationSource,
    )
    from apps.core.system.models import UserRole

    User = get_user_model()
    owner = User.objects.create_user(username="smoke_insp_owner", password=PASSWORD, role=UserRole.PRODUCER)
    editor = User.objects.create_user(username="smoke_insp_editor", password=PASSWORD, role=UserRole.PRODUCER)
    viewer = User.objects.create_user(username="smoke_insp_viewer", password=PASSWORD, role=UserRole.PRODUCER)
    stranger = User.objects.create_user(username="smoke_insp_stranger", password=PASSWORD, role=UserRole.PRODUCER)
    admin = User.objects.create_user(
        username="smoke_insp_admin", password=PASSWORD, role=UserRole.ADMIN, is_platform_admin=True,
    )

    def mk_play(title, creator, members):
        play = Play.objects.create(
            title=title, created_by=creator,
            status=PlayStatus.PAUSED_AT_SCRIPT, audit_mode=AuditMode.NONE, total_episodes=1,
        )
        for user, role in members:
            PlayMember.objects.create(play=play, user=user, role=role, status=MemberStatus.ACTIVE)
        ep = Episode.objects.create(
            play=play, episode_number=1, title="第1集 · 灵感联调", status=EpisodeStatus.SCRIPTING,
        )
        scene = Scene.objects.create(
            episode=ep, scene_number=1, location="总裁办公室", time_of_day="DAY",
            description="当前场景描述", mood="紧张",
        )
        return play, ep, scene

    play1, ep1, scene1 = mk_play(
        "灵感联调剧", owner,
        [(owner, MemberRole.OWNER), (editor, MemberRole.EDITOR), (viewer, MemberRole.VIEWER)],
    )
    play2, ep2, scene2 = mk_play("他人短剧", stranger, [(stranger, MemberRole.OWNER)])

    now = timezone.now()

    def mk_insp(play, user, category, content, source, rating, used, days_ago):
        obj = Inspiration.objects.create(
            play=play, user=user, category=category, content=content,
            source=source, rating=rating, used_count=used,
        )
        ts = now - timedelta(days=days_ago)
        # auto_now_add/auto_now 会覆盖 create 入参，用 queryset.update 回填可控时间（决定 -created_at 排序）
        Inspiration.objects.filter(pk=obj.pk).update(created_at=ts, updated_at=ts + timedelta(hours=6))
        obj.refresh_from_db()
        return obj

    C, S = InspirationCategory, InspirationSource
    insp = {
        "g_admin_plot_twist": mk_insp(
            None, admin, C.PLOT_TWIST, "全局灵感：每集结尾先抛未解问题，下一集开场回收", S.MANUAL, 5, 6, 12,
        ),
        "g_admin_dialogue": mk_insp(
            None, admin, C.DIALOGUE, "全局灵感：对白去书面化，把长句拆成短句", S.AGENT, 4, 9, 9,
        ),
        "g_owner_scene": mk_insp(
            None, owner, C.SCENE, "全局灵感：医院走廊夜戏冷光长镜头跟随", S.AGENT, 3, 5, 7,
        ),
        "p1_owner_scene": mk_insp(
            play1, owner, C.SCENE, "本剧灵感：雨夜天台对峙，镜头从中景推到特写", S.MANUAL, 5, 3, 8,
        ),
        "p1_owner_character": mk_insp(
            play1, owner, C.CHARACTER, "本剧灵感：霸总说话短促，先给结论再解释", S.MANUAL, 3, 0, 6,
        ),
        "p1_owner_dialogue": mk_insp(
            play1, owner, C.DIALOGUE, "本剧灵感：共创对白把解释性台词改成反问", S.MANUAL, 4, 1, 3,
        ),
        "p2_stranger_plot": mk_insp(
            play2, stranger, C.PLOT_TWIST, "他人短剧灵感：弃妃身份信物第 3 集亮出", S.AGENT, 4, 2, 5,
        ),
        "p2_stranger_other": mk_insp(
            play2, stranger, C.OTHER, "他人短剧隐藏灵感：古装称谓对照清单", S.MANUAL, 2, 0, 4,
        ),
    }

    def db_state():
        return {
            "password": PASSWORD,
            "users": {
                "owner": {"id": owner.pk, "username": owner.username},
                "editor": {"id": editor.pk, "username": editor.username},
                "viewer": {"id": viewer.pk, "username": viewer.username},
                "stranger": {"id": stranger.pk, "username": stranger.username},
                "admin": {"id": admin.pk, "username": admin.username, "is_platform_admin": admin.is_platform_admin},
            },
            "plays": [
                {"id": p.pk, "title": p.title, "episode_id": ep.pk, "scene_id": sc.pk}
                for p, ep, sc in ((play1, ep1, scene1), (play2, ep2, scene2))
            ],
            "inspirations": list(Inspiration.objects.all().order_by("id").values(
                "id", "play_id", "user_id", "category", "content", "source", "rating", "used_count",
            )),
            "ids": {
                "play1": play1.pk, "play2": play2.pk,
                **{name: obj.pk for name, obj in insp.items()},
            },
        }

    def json_response(start_response, payload, status="200 OK"):
        body = json.dumps(payload, ensure_ascii=False, default=str).encode("utf-8")
        start_response(status, [("Content-Type", "application/json; charset=utf-8"),
                                ("Content-Length", str(len(body)))])
        return [body]

    from django.core.wsgi import get_wsgi_application
    django_app = get_wsgi_application()

    def debug_app(environ, start_response):
        if environ.get("PATH_INFO") == "/__smoke__/db" and environ.get("REQUEST_METHOD") == "GET":
            return json_response(start_response, db_state())
        return django_app(environ, start_response)

    class Server(ThreadingMixIn, WSGIServer):
        daemon_threads = True

    print("INSPIRATION_SEED " + json.dumps({
        "password": PASSWORD,
        "users": {
            "owner": {"id": owner.pk, "username": owner.username},
            "editor": {"id": editor.pk, "username": editor.username},
            "viewer": {"id": viewer.pk, "username": viewer.username},
            "stranger": {"id": stranger.pk, "username": stranger.username},
            "admin": {"id": admin.pk, "username": admin.username},
        },
        "play1": play1.pk,
        "play1_title": play1.title,
        "play2": play2.pk,
        "ids": {name: obj.pk for name, obj in insp.items()},
    }, ensure_ascii=False), flush=True)
    with make_server("127.0.0.1", port, debug_app, server_class=Server) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
