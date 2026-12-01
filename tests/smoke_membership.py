"""一次性 Django 后端：剧内成员体系真实后端验收预置（不碰真实数据库、不派发 Celery）。

用法：
  <backend-python> -I tests/smoke_membership.py <backend-root> [port]

预置：
  - smoke_owner / smoke_editor / smoke_viewer / smoke_stranger（普通用户）
  - smoke_admin（is_platform_admin=True）
  - 一部属主为 smoke_owner 的 DRAFT 剧，creator 成员行已建
  - smoke_editor 在该剧的一个 PENDING 提案（验证移除成员后提案置 STALE）

额外提供只读调试端点 GET /__smoke__/db（仅本测试使用）：返回成员行、提案状态、审计日志等，
供 Node 脚本断言「后端落库语义」而不是只凭接口回显。
启动时打印一行 MEMBERSHIP_SEED JSON。
"""
import json
import os
import sys
import tempfile
from pathlib import Path
from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIServer, make_server

backend = Path(sys.argv[1]).resolve()
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8011
if not (backend / "manage.py").is_file():
    raise SystemExit("Backend path must contain manage.py")

PASSWORD = "Local-Membership-2026!"

with tempfile.TemporaryDirectory(prefix="shortplay-membership-") as temp:
    os.environ.update({
        "DJANGO_SETTINGS_MODULE": "application.settings",
        "DEBUG": "true",
        "SECRET_KEY": "isolated-local-membership-smoke-2026-not-production",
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
    from apps.creation.pipeline import dispatcher
    from apps.creation.models import (
        AuditLog, MemberRole, MemberStatus, Play, PlayMember,
        AssistantProposal, AssistantSession, PlayInvitation,
    )

    dispatcher.send_task = lambda *a, **kw: type("T", (), {"id": "smoke-membership"})()

    User = get_user_model()

    def mk(username, admin=False):
        return User.objects.create_user(username=username, password=PASSWORD, is_platform_admin=admin)

    owner = mk("smoke_owner")
    editor = mk("smoke_editor")
    viewer = mk("smoke_viewer")
    stranger = mk("smoke_stranger")
    admin = mk("smoke_admin", admin=True)
    users = [owner, editor, viewer, stranger, admin]

    play = Play.objects.create(
        title="Membership 隔离冒烟剧", synopsis="成员体系真实后端验收", genre="霸总",
        total_episodes=1, created_by=owner,
    )
    PlayMember.objects.create(
        play=play, user=owner, role=MemberRole.OWNER, status=MemberStatus.ACTIVE,
        accepted_at=timezone.now(),
    )
    session = AssistantSession.objects.create(play=play, user=editor, title="成员移除提案作废验证")
    proposal = AssistantProposal.objects.create(
        session=session, play=play, kind="OUTLINE", status="PENDING", payload={},
    )

    def db_state():
        return {
            "users": {u.username: {"id": u.pk, "is_platform_admin": u.is_platform_admin} for u in users},
            "plays": list(Play.objects.order_by("id").values(
                "id", "title", "status", "created_by_id", "frozen_reason")),
            "members": list(PlayMember.objects.order_by("id").values(
                "play_id", "user_id", "role", "status", "accepted_at")),
            "invitations": list(PlayInvitation.objects.order_by("id").values(
                "id", "play_id", "invitee_id", "role", "status")),
            "proposals": list(AssistantProposal.objects.order_by("id").values(
                "id", "play_id", "status", "session__user_id")),
            "audit": list(AuditLog.objects.order_by("id").values(
                "id", "actor_id", "action", "play_id", "target_type", "target_id", "detail")),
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

    print("MEMBERSHIP_SEED " + json.dumps({
        "password": PASSWORD,
        "users": {u.username: {"id": u.pk, "is_platform_admin": u.is_platform_admin} for u in users},
        "play": {"id": play.pk, "title": play.title},
        "proposal": {"id": proposal.pk, "session": session.pk},
    }, ensure_ascii=False), flush=True)
    with make_server("127.0.0.1", port, debug_app, server_class=Server) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass