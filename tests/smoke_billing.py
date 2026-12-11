"""一次性 Django 后端：积分钱包/计费真实后端验收预置（不碰真实数据库、不派发 Celery）。

用法：
  .venv/Scripts/python.exe -I tests/smoke_billing.py <backend-root> [port]

预置：
  - smoke_billing（属主，普通用户）/ smoke_admin（is_platform_admin）/ smoke_viewer（普通用户）
  - 每个用户注册时由 billing 信号发放 1000 分赠金（REGISTER_GRANT_POINTS=1000）
  - 4 部 DRAFT 短剧（各有 1 集）：成功启动/结算、整额退回、余额不足、每日渲染额度
  - smoke_billing 的 UserQuotaOverride 起始 3600s；Node 脚本通过 /__smoke__/quota
    动态降到 1s 并注入已用时长触发 4029 预检与异步任务失败路径，再恢复，避免影响
    settle/refund 启动

额外只读/验收辅助端点（仅本测试使用）：
  - GET  /__smoke__/db：钱包、流水、任务、审计、限额覆盖
  - POST /__smoke__/billing/settle：调用真实 settle_task（模拟 worker 终态成功）
  - POST /__smoke__/billing/refund：调用真实 refund_hold（模拟 worker 终态失败）
  - POST /__smoke__/quota：调整属主每日渲染额度；可带 daily_render_used_seconds
    通过真实 consume_daily_render 注入当日已用时长（累加语义；Play start 只拒绝 used >= limit）
前两个 POST 只是把「worker 终态」带进验收；/__smoke__/quota 是额度/已用时长的写入型夹具。
真实 worker 未在隔离进程内运行。
启动时打印一行 BILLING_SEED JSON。
"""
import json
import os
import sys
import tempfile
from pathlib import Path
from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIServer, make_server

backend = Path(sys.argv[1]).resolve()
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8012
if not (backend / "manage.py").is_file():
    raise SystemExit("Backend path must contain manage.py")

PASSWORD = "Local-Billing-2026!"

with tempfile.TemporaryDirectory(prefix="shortplay-billing-") as temp:
    os.environ.update({
        "DJANGO_SETTINGS_MODULE": "application.settings",
        "DEBUG": "true",
        "SECRET_KEY": "isolated-local-billing-smoke-2026-not-production",
        "ALLOWED_HOSTS": "127.0.0.1,localhost,testserver",
        "DATABASE_ENGINE": "django.db.backends.sqlite3",
        "DATABASE_NAME": str(Path(temp) / "smoke.sqlite3"),
        "AI_GATEWAY_STORE": "memory",
        "CELERY_BROKER_URL": "memory://",
        "CELERY_RESULT_BACKEND": "cache+memory://",
        "CELERY_TASK_ALWAYS_EAGER": "0",
        # billing 接线必须真实生效（local 模式会强制关闭 hold）
        "DEPLOYMENT_MODE": "shared",
        "REGISTER_GRANT_POINTS": "1000",
        "ENABLE_BILLING_HOLD": "true",
        "DAILY_RENDER_SECONDS_LIMIT": "3600",
        "MAX_CONCURRENT_RENDER": "2",
        "MAX_CONCURRENT_AI": "10",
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
        AuditLog, Episode, MemberRole, MemberStatus, Play, PlayMember, TaskRecord,
    )
    from apps.billing.models import UserQuotaOverride, Wallet, WalletEntry

    dispatcher.send_task = lambda *a, **kw: type("T", (), {"id": "smoke-billing"})()

    User = get_user_model()

    def mk(username, admin=False):
        return User.objects.create_user(username=username, password=PASSWORD, is_platform_admin=admin)

    billing_user = mk("smoke_billing")
    admin_user = mk("smoke_admin", admin=True)
    viewer_user = mk("smoke_viewer")
    users = [billing_user, admin_user, viewer_user]

    def mk_play(title):
        play = Play.objects.create(
            title=title, synopsis="billing 真实后端验收", genre="霸总",
            total_episodes=1, created_by=billing_user,
        )
        PlayMember.objects.create(
            play=play, user=billing_user, role=MemberRole.OWNER, status=MemberStatus.ACTIVE,
            accepted_at=timezone.now(),
        )
        episode = Episode.objects.create(play=play, episode_number=1, title="第1集")
        return play, episode

    p_settle, ep_settle = mk_play("Billing 结算验收剧")
    p_refund, ep_refund = mk_play("Billing 退回验收剧")
    p_insufficient, ep_insufficient = mk_play("Billing 余额不足剧")
    p_daily, ep_daily = mk_play("Billing 每日额度剧")

    # 起始额度足够 settle/refund 场景通过 start 预检；每日额度用例由
    # POST /__smoke__/quota 动态降到 1 秒，避免影响其余 start 场景。
    UserQuotaOverride.objects.create(user=billing_user, daily_render_seconds=3600, override_enabled=True)

    def db_state():
        return {
            "users": {u.username: {"id": u.pk, "is_platform_admin": u.is_platform_admin} for u in users},
            "plays": list(Play.objects.order_by("id").values(
                "id", "title", "status", "created_by_id", "frozen_reason")),
            "episodes": list(Episode.objects.order_by("id").values("id", "play_id", "episode_number")),
            "wallets": list(Wallet.objects.order_by("id").values(
                "id", "user_id", "balance", "created_at", "updated_at")),
            "entries": list(WalletEntry.objects.order_by("-created_at", "-id").values(
                "id", "wallet_id", "type", "status", "amount", "balance_after",
                "ref_kind", "ref_id", "note", "expires_at", "created_at")),
            "tasks": list(TaskRecord.objects.order_by("-created_at", "-id").values(
                "id", "play_id", "task_type", "status", "error_message",
                "input_summary", "celery_task_id", "created_at")),
            "audit": list(AuditLog.objects.order_by("id").values(
                "id", "actor_id", "action", "target_type", "target_id", "detail")),
            "quota_overrides": list(UserQuotaOverride.objects.order_by("id").values(
                "user_id", "daily_render_seconds", "override_enabled")),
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

    def debug_app(environ, start_response):
        path = environ.get("PATH_INFO")
        method = environ.get("REQUEST_METHOD")
        if path == "/__smoke__/db" and method == "GET":
            return json_response(start_response, db_state())
        if path == "/__smoke__/billing/settle" and method == "POST":
            from apps.billing.services.wallet import settle_task
            payload = read_json(environ)
            entry = WalletEntry.objects.get(pk=payload["entry_id"], type="hold")
            settle_task(entry, int(payload["actual_points"]), note="smoke settle")
            return json_response(start_response, {"ok": True})
        if path == "/__smoke__/billing/refund" and method == "POST":
            from apps.billing.services.wallet import refund_hold
            payload = read_json(environ)
            entry = WalletEntry.objects.get(pk=payload["entry_id"], type="hold")
            refund_hold(entry, reason="smoke refund")
            return json_response(start_response, {"ok": True})
        if path == "/__smoke__/quota" and method == "POST":
            payload = read_json(environ)
            UserQuotaOverride.objects.update_or_create(
                user=billing_user,
                defaults={
                    "daily_render_seconds": int(payload["daily_render_seconds"]),
                    "override_enabled": True,
                },
            )
            used_seconds = payload.get("daily_render_used_seconds")
            if used_seconds is not None:
                from apps.billing.services.quotas import consume_daily_render
                consume_daily_render(billing_user.pk, int(used_seconds))
            return json_response(start_response, {"ok": True})
        return django_app(environ, start_response)

    class Server(ThreadingMixIn, WSGIServer):
        daemon_threads = True

    print("BILLING_SEED " + json.dumps({
        "password": PASSWORD,
        "users": {u.username: {"id": u.pk, "is_platform_admin": u.is_platform_admin} for u in users},
        "plays": {
            "settle": {"id": p_settle.pk, "episode": ep_settle.pk},
            "refund": {"id": p_refund.pk, "episode": ep_refund.pk},
            "insufficient": {"id": p_insufficient.pk, "episode": ep_insufficient.pk},
            "daily": {"id": p_daily.pk, "episode": ep_daily.pk},
        },
    }, ensure_ascii=False), flush=True)
    with make_server("127.0.0.1", port, debug_app, server_class=Server) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass