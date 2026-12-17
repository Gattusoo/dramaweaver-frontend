"""一次性 Django 后端：工作台 shared 模式回归预置（任务 6.3）。

用法：
  .venv/Scripts/python.exe -I tests/smoke_workbench_shared.py <backend-root> [port]

模式：DEPLOYMENT_MODE=shared + DATABASE sqlite（临时）+ MEDIA_ROOT（临时）。
shared 模式没有 local 执行行/租约：health 的 worker 心跳恒为未运行，但前端不得
显示 local 专属的「后台工作进程未运行」告警，也不得把 PENDING 任务标成「排队中」。

预置：
  - smoke_workbench_shared_owner（PRODUCER）
  - 剧「shared 联调剧」（owner 成员）：1 集；1 条 PENDING + 1 条 SUCCESS + 1 条
    RECOVERY_REQUIRED（无 LocalTaskExecution，验证前端不得暴露 local 恢复入口）

额外验收端点（仅本测试使用）：
  - GET /__smoke__/db：用户/剧/任务快照

启动时打印一行 WORKBENCH_SHARED_SEED JSON。
"""
import json
import os
import sys
import tempfile
from pathlib import Path
from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIServer, make_server

backend = Path(sys.argv[1]).resolve()
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8026
if not (backend / "manage.py").is_file():
    raise SystemExit("Backend path must contain manage.py")

PASSWORD = "Shared-Workbench-2026!"

with tempfile.TemporaryDirectory(prefix="shortplay-workbench-shared-") as temp:
    temp_path = Path(temp)
    media_root = temp_path / "media"
    media_root.mkdir(parents=True, exist_ok=True)
    db_path = temp_path / "smoke.sqlite3"
    os.environ.update({
        "DJANGO_SETTINGS_MODULE": "application.settings",
        "DEBUG": "true",
        "SECRET_KEY": "isolated-shared-workbench-smoke-2026-not-production",
        "ALLOWED_HOSTS": "127.0.0.1,localhost",
        "DATABASE_ENGINE": "django.db.backends.sqlite3",
        "DATABASE_NAME": str(db_path),
        "DEPLOYMENT_MODE": "shared",
        "CREATION_TASK_BACKEND": "celery",
        "CELERY_BROKER_URL": "memory://",
        "CELERY_RESULT_BACKEND": "cache+memory://",
        "CELERY_TASK_ALWAYS_EAGER": "0",
        "AI_GATEWAY_STORE": "memory",
        "PYTHONIOENCODING": "utf-8",
    })
    sys.path.insert(0, str(backend))
    import django
    from django.conf import settings
    settings.DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": str(db_path)}}
    settings.CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
    settings.MEDIA_ROOT = media_root
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
    django.setup()

    from django.core.management import call_command
    call_command("migrate", interactive=False, verbosity=0)

    from django.contrib.auth import get_user_model
    from apps.core.system.models import UserRole
    from apps.creation.models import (
        Episode, MemberRole, MemberStatus, Play, PlayMember, TaskRecord,
        TaskStatus, TaskType,
    )

    User = get_user_model()
    owner = User.objects.create_user(
        username="smoke_workbench_shared_owner", password=PASSWORD, role=UserRole.PRODUCER)

    play = Play.objects.create(
        title="shared 联调剧", total_episodes=1, created_by=owner,
        gen_params={"aspect_ratio": "9:16"})
    PlayMember.objects.create(
        play=play, user=owner, role=MemberRole.OWNER, status=MemberStatus.ACTIVE)
    episode = Episode.objects.create(play=play, episode_number=1, title="第一集")

    pending = TaskRecord.objects.create(
        play=play, episode=episode, task_type=TaskType.OUTLINE, status=TaskStatus.PENDING,
        input_summary={"source": "shared-smoke"})
    done = TaskRecord.objects.create(
        play=play, episode=episode, task_type=TaskType.EPISODE_SCRIPT, status=TaskStatus.SUCCESS,
        input_summary={"source": "shared-smoke"})
    # shared assistant 轮次也可能进入 RECOVERY_REQUIRED（run_journal），但没有本地执行行：
    # 本地恢复令牌端点不适用，前端必须隐藏「恢复」入口而不是给用户一个必 400 的按钮。
    recovery = TaskRecord.objects.create(
        play=play, episode=episode, task_type=TaskType.ASSISTANT_TURN, status=TaskStatus.RECOVERY_REQUIRED,
        input_summary={"source": "shared-smoke", "session_id": 1},
        error_message="工具结果未知，需人工确认")

    def db_state():
        return {
            "password": PASSWORD,
            "users": {"owner": {"id": owner.pk, "username": owner.username}},
            "play": {"id": play.pk, "uuid": str(play.uuid), "title": play.title},
            "tasks": list(TaskRecord.objects.filter(play_id=play.pk).order_by("id").values(
                "id", "task_type", "status")),
        }

    from django.core.wsgi import get_wsgi_application
    django_app = get_wsgi_application()

    def debug_app(environ, start_response):
        if environ.get("PATH_INFO") == "/__smoke__/db":
            body = json.dumps(db_state(), ensure_ascii=False).encode("utf-8")
            start_response("200 OK", [("Content-Type", "application/json; charset=utf-8"),
                                      ("Content-Length", str(len(body)))])
            return [body]
        return django_app(environ, start_response)

    class Server(ThreadingMixIn, WSGIServer):
        daemon_threads = True

    print("WORKBENCH_SHARED_SEED " + json.dumps({
        "password": PASSWORD,
        "users": {"owner": {"id": owner.pk, "username": owner.username}},
        "play": {"id": play.pk, "uuid": str(play.uuid), "title": play.title},
        "tasks": {"pending": pending.pk, "done": done.pk, "recovery": recovery.pk},
        "mode": "shared",
    }, ensure_ascii=False), flush=True)
    with make_server("127.0.0.1", port, debug_app, server_class=Server) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
