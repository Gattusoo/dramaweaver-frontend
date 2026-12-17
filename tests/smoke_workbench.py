"""一次性本地工作台后端：local 模式真实后端验收预置（任务 6.3）。

用法：
  .venv/Scripts/python.exe -I tests/smoke_workbench.py <backend-root> [port]

模式：DEPLOYMENT_MODE=local + DATABASE sqlite（临时）+ LOCAL_DATA_DIR（临时）。
本进程是 web 进程；控制端点可再起一个独立 `run_local_worker --once` 子进程，
用来验证跨进程健康读数与死租约回收（RECOVERY_REQUIRED）。

预置：
  - smoke_workbench_owner / smoke_workbench_other（PRODUCER）
  - 剧（1 集 1 角色 1 个本地 PNG 资产，供导出/导入往返与资产字节恢复）
  - 两条付费执行：RUNNING + 过期租约 + paid_request_started 检查点，
    模拟被 kill 的 worker（新 worker 启动回收为 RECOVERY_REQUIRED）

额外验收端点（仅本测试使用）：
  - GET  /__smoke__/db：用户/剧/任务/本地执行快照
  - POST /__smoke__/db {"action":"run_worker_once"}：起独立 worker 子进程回收死租约

启动时打印一行 WORKBENCH_SEED JSON。
"""
import base64
import json
import os
import subprocess
import sys
import tempfile
from datetime import timedelta
from pathlib import Path
from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIServer, make_server

backend = Path(sys.argv[1]).resolve()
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8025
if not (backend / "manage.py").is_file():
    raise SystemExit("Backend path must contain manage.py")

PASSWORD = "Local-Workbench-2026!"

with tempfile.TemporaryDirectory(prefix="shortplay-workbench-") as temp:
    temp_path = Path(temp)
    local_data = temp_path / "local-data"
    local_data.mkdir(parents=True, exist_ok=True)
    media_root = temp_path / "media"
    media_root.mkdir(parents=True, exist_ok=True)
    db_path = temp_path / "smoke.sqlite3"
    os.environ.update({
        "DJANGO_SETTINGS_MODULE": "application.settings",
        "DEBUG": "true",
        "SECRET_KEY": "isolated-local-workbench-smoke-2026-not-production",
        "ALLOWED_HOSTS": "127.0.0.1,localhost",
        "DATABASE_ENGINE": "django.db.backends.sqlite3",
        "DATABASE_NAME": str(db_path),
        "DEPLOYMENT_MODE": "local",
        "CREATION_TASK_BACKEND": "local",
        "LOCAL_DATA_DIR": str(local_data),
        "CELERY_BROKER_URL": "memory://",
        "CELERY_RESULT_BACKEND": "cache+memory://",
        "CELERY_TASK_ALWAYS_EAGER": "0",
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
    from django.utils import timezone
    from apps.core.system.models import UserRole
    from apps.creation.models import (
        Asset, AssetStatus, AssetType, Character, Episode, ExecutionClaimStatus,
        LocalTaskExecution, MemberRole, MemberStatus, Play, PlayMember, TaskRecord,
        TaskStatus, TaskType,
    )
    from apps.creation.pipeline.local_backend import PAID_CHECKPOINT
    from apps.creation.workspace.storage import save_asset_bytes

    User = get_user_model()
    owner = User.objects.create_user(
        username="smoke_workbench_owner", password=PASSWORD, role=UserRole.PRODUCER)
    other = User.objects.create_user(
        username="smoke_workbench_other", password=PASSWORD, role=UserRole.PRODUCER)
    viewer = User.objects.create_user(
        username="smoke_workbench_viewer", password=PASSWORD, role=UserRole.PRODUCER)
    editor = User.objects.create_user(
        username="smoke_workbench_editor", password=PASSWORD, role=UserRole.PRODUCER)

    play = Play.objects.create(
        title="本地联调剧", total_episodes=1, created_by=owner,
        gen_params={"aspect_ratio": "9:16"})
    PlayMember.objects.create(
        play=play, user=owner, role=MemberRole.OWNER, status=MemberStatus.ACTIVE)
    PlayMember.objects.create(
        play=play, user=viewer, role=MemberRole.VIEWER, status=MemberStatus.ACTIVE)
    PlayMember.objects.create(
        play=play, user=editor, role=MemberRole.EDITOR, status=MemberStatus.ACTIVE)
    episode = Episode.objects.create(play=play, episode_number=1, title="第一集")
    Character.objects.create(play=play, name="林晚", role="PROTAGONIST")
    # 1x1 PNG 本地资产：导出 ZIP 打包真实资产字节，导入后重建 READY 资产行
    png_1x1 = base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")
    asset_key, asset_url, asset_digest = save_asset_bytes(play, png_1x1, AssetType.IMAGE)
    asset = Asset.objects.create(
        play=play, episode=episode, asset_type=AssetType.IMAGE, status=AssetStatus.READY,
        storage_key=asset_key, artifact_url=asset_url, content_sha256=asset_digest)

    expired = timezone.now() - timedelta(minutes=5)

    def seed_dead_paid_task():
        """RUNNING + 过期租约 + paid 检查点：模拟被 kill 的 worker。"""
        record = TaskRecord.objects.create(
            play=play, episode=episode, task_type=TaskType.ASSISTANT_TURN,
            status=TaskStatus.RUNNING,
            input_summary={"session_id": 1},
        )
        execution = LocalTaskExecution.objects.create(
            record=record,
            task_name="shortplay.assistant.run_assistant_turn",
            args=[record.pk], kwargs={},
            claim_status=ExecutionClaimStatus.RUNNING,
            lease_worker_id="killed-worker",
            lease_expires_at=expired,
            last_checkpoint=PAID_CHECKPOINT,
        )
        return record, execution

    task1, exec1 = seed_dead_paid_task()
    task2, exec2 = seed_dead_paid_task()

    def db_state():
        try:
            play.refresh_from_db(fields=["status"])
            play_status = play.status
        except Play.DoesNotExist:  # 导出/导入用例会删除原剧
            play_status = None
        return {
            "password": PASSWORD,
            "users": {
                "owner": {"id": owner.pk, "username": owner.username},
                "other": {"id": other.pk, "username": other.username},
                "viewer": {"id": viewer.pk, "username": viewer.username},
                "editor": {"id": editor.pk, "username": editor.username},
            },
            "play": {
                "id": play.pk, "uuid": str(play.uuid), "title": play.title,
                "status": play_status,
            },
            "episodes": list(Episode.objects.filter(play_id=play.pk).order_by("episode_number").values(
                "id", "episode_number", "title", "status")),
            "all_plays": [{
                "id": p.pk, "uuid": str(p.uuid), "title": p.title,
                "status": p.status, "created_by": p.created_by_id,
                "members": list(p.members.values_list("user_id", "role", "status")),
                "episodes": list(p.episodes.order_by("episode_number").values(
                    "id", "episode_number", "title", "status")),
                "assets": list(p.assets.order_by("id").values(
                    "id", "asset_type", "status", "storage_key", "content_sha256")),
            } for p in Play.objects.order_by("id")],
            "recovery_tasks": [task1.pk, task2.pk],
            "tasks": list(TaskRecord.objects.filter(play_id=play.pk).order_by("id").values(
                "id", "task_type", "status", "input_summary")),
            "executions": [{
                "id": e.pk, "record_id": e.record_id, "task_name": e.task_name,
                "claim_status": e.claim_status, "last_checkpoint": e.last_checkpoint,
                "lease_expires_at": e.lease_expires_at.isoformat() if e.lease_expires_at else None,
                "recovery_token_set": bool(e.recovery_token_hash),
            } for e in LocalTaskExecution.objects.filter(
                record__play_id=play.pk).order_by("id")],
        }

    def run_worker_once():
        # 子进程重新加载 settings：用临时 settings 包装模块把 MEDIA_ROOT 指到临时目录，
        # 并显式覆盖 CACHES，避免继承父进程环境里的 redis/memcached 配置。
        # 包装模块写 sentinel 文件证明 worker 确实加载了临时 settings（不是仓库默认 media/）。
        sentinel = media_root / "worker_settings_applied"
        if sentinel.exists():
            sentinel.unlink()
        worker_settings_dir = temp_path / "worker-settings"
        worker_settings_dir.mkdir(exist_ok=True)
        (worker_settings_dir / "workbench_worker_settings.py").write_text(
            "import os\n"
            "from pathlib import Path\n"
            "from application.settings import *  # noqa: F401,F403\n"
            "MEDIA_ROOT = Path(os.environ['SMOKE_WORKER_MEDIA_ROOT'])\n"
            "CACHES = {'default': {'BACKEND':"
            " 'django.core.cache.backends.locmem.LocMemCache'}}\n"
            "MEDIA_ROOT.mkdir(parents=True, exist_ok=True)\n"
            "(MEDIA_ROOT / 'worker_settings_applied').write_text('ok', encoding='utf-8')\n",
            encoding="utf-8",
        )
        worker_env = os.environ.copy()
        worker_env["PYTHONIOENCODING"] = "utf-8"
        worker_env["DJANGO_SETTINGS_MODULE"] = "workbench_worker_settings"
        worker_env["SMOKE_WORKER_MEDIA_ROOT"] = str(media_root)
        worker_env["PYTHONPATH"] = os.pathsep.join(filter(None, [
            str(worker_settings_dir), str(backend), worker_env.get("PYTHONPATH", ""),
        ]))
        proc = subprocess.run(
            [sys.executable, str(backend / "manage.py"), "run_local_worker", "--once"],
            cwd=str(backend), env=worker_env, capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=120,
        )
        return {
            "ok": proc.returncode == 0,
            "returncode": proc.returncode,
            "media_root_ok": sentinel.is_file(),
            "stdout": (proc.stdout or "")[-4000:],
            "stderr": (proc.stderr or "")[-2000:],
        }

    def handle_action(payload):
        action = (payload or {}).get("action")
        if action == "run_worker_once":
            return run_worker_once()
        raise ValueError(f"未知 action: {action}")

    def read_body(environ):
        length = int(environ.get("CONTENT_LENGTH") or 0)
        return environ["wsgi.input"].read(length) if length else b""

    from django.core.wsgi import get_wsgi_application
    django_app = get_wsgi_application()

    def json_response(start_response, payload, status="200 OK"):
        body = json.dumps(payload, ensure_ascii=False, default=str).encode("utf-8")
        start_response(status, [("Content-Type", "application/json; charset=utf-8"),
                                ("Content-Length", str(len(body)))])
        return [body]

    def debug_app(environ, start_response):
        if environ.get("PATH_INFO") == "/__smoke__/db":
            if environ.get("REQUEST_METHOD") == "GET":
                return json_response(start_response, db_state())
            if environ.get("REQUEST_METHOD") == "POST":
                payload = json.loads(read_body(environ) or b"{}")
                try:
                    return json_response(start_response, handle_action(payload))
                except Exception as exc:  # noqa: BLE001 — 测试控制端点回传错误
                    return json_response(start_response, {"ok": False, "error": repr(exc)},
                                         "500 Internal Server Error")
        return django_app(environ, start_response)

    class Server(ThreadingMixIn, WSGIServer):
        daemon_threads = True

    print("WORKBENCH_SEED " + json.dumps({
        "password": PASSWORD,
        "users": {
            "owner": {"id": owner.pk, "username": owner.username},
            "other": {"id": other.pk, "username": other.username},
            "viewer": {"id": viewer.pk, "username": viewer.username},
            "editor": {"id": editor.pk, "username": editor.username},
        },
        "play": {"id": play.pk, "uuid": str(play.uuid), "title": play.title},
        "episode": {"id": episode.pk},
        "recovery_tasks": [task1.pk, task2.pk],
        "mode": "local",
    }, ensure_ascii=False), flush=True)
    with make_server("127.0.0.1", port, debug_app, server_class=Server) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
