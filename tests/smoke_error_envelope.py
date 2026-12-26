"""一次性 Django 后端：为「错误信封附加字段」冒烟预置三处 409 场景。

不碰真实数据库、不派发 Celery。用法：
  <backend-python> -I tests/smoke_error_envelope.py <backend-root> [port]

预置：
  - play COMPLETED（可应用提案），owner 为 smoke_owner
  - EPISODE_SCRIPT 资产 v2，提案 base_version=1 → apply 时 409 STALE
  - AssistantMemory 已有内容，PUT 旧 revision → 409 带 content/revision
  - 超预算会话（TaskRecord cost 1.0 > assistant_budget.max_cost 0.5）→ 发消息 409 reason=budget_exceeded
启动后打印一行 JSON，含各 id，供浏览器脚本读取。
"""
import json
import os
import sys
import tempfile
from decimal import Decimal
from pathlib import Path
from wsgiref.simple_server import WSGIServer, make_server
from socketserver import ThreadingMixIn

backend = Path(sys.argv[1]).resolve()
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8000
if not (backend / "manage.py").is_file():
    raise SystemExit("Backend path must contain manage.py")

with tempfile.TemporaryDirectory(prefix="shortplay-envelope-") as temp:
    os.environ.update({
        "DJANGO_SETTINGS_MODULE": "application.settings",
        "DEBUG": "true",
        "SECRET_KEY": "isolated-local-smoke-test-not-a-production-secret-2026",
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
        AgentConfig, Asset, AssetStatus, AssetType, Episode, MemberRole, MemberStatus, Play, PlayMember, PlayStatus,
        TaskRecord, TaskStatus, TaskType,
    )
    from apps.creation.assistant.models import (
        AssistantMemory, AssistantProposal, AssistantSession, ProposalKind, ProposalStatus,
    )
    from apps.creation.assistant.project_memory import revision_of
    from apps.creation.pipeline import dispatcher

    # 任何任务派发都只返回假 id：冒烟只验证「提交」，不真跑生成
    dispatcher.send_task = lambda *a, **kw: type("T", (), {"id": "smoke-envelope"})()

    User = get_user_model()
    owner = User.objects.create_user(username="smoke_owner", password="Local-Smoke-2026!", role="producer")

    cfg = AgentConfig.objects.create(
        name="信封冒烟配方", created_by=owner,
        # 预算故意设很小：TaskRecord 记 1.0 即超限
        assistant_budget={"max_cost": "0.5", "max_iterations": 8, "max_tool_calls": 20},
    )
    play = Play.objects.create(
        title="错误信封冒烟作品", synopsis="仅用于 409 附加字段验证", total_episodes=1,
        status=PlayStatus.COMPLETED, created_by=owner, agent_config=cfg,
    )
    # 成员体系（2026-11-16 起）：owner 必须同时有 active PlayMember 行，否则 GET /plays/{id}/ 404
    PlayMember.objects.create(play=play, user=owner, role=MemberRole.OWNER, status=MemberStatus.ACTIVE)
    episode = Episode.objects.create(play=play, episode_number=1, title="第一集", status="COMPLETED")
    # 当前剧本 v2；提案基于 v1 → 应用时判定过期
    script = Asset(
        play=play, episode=episode, asset_type=AssetType.EPISODE_SCRIPT, version=2,
        status=AssetStatus.READY, metadata={"text": "第二版剧本：林总在雨夜推门而入。"},
    )
    script._skip_pipeline_dispatch = True
    script.save()

    session = AssistantSession.objects.create(
        play=play, user=owner, agent_config=cfg, title="提案会话", total_cost=Decimal("0"),
    )
    proposal = AssistantProposal.objects.create(
        session=session, play=play, kind=ProposalKind.EPISODE_SCRIPT,
        target_episode=episode, target_asset=script, base_version=1,
        base_snapshot={"text": "第一版剧本：林总在雨夜推门而入。"},
        payload={"text": "第三版剧本：林总在雨夜推门而入，手里攥着一把旧伞。"},
        summary="加强开场画面", status=ProposalStatus.PENDING,
    )

    memory_content = "# 短剧创作约定\n\n- 对白不超过 20 字\n"
    AssistantMemory.objects.create(
        play=play, content=memory_content, revision=revision_of(memory_content), updated_by=owner,
    )

    # 超预算会话：session_cost 由 ASSISTANT_TURN 任务的 cost 求和得出
    budget_session = AssistantSession.objects.create(
        play=play, user=owner, agent_config=cfg, title="超预算会话", total_cost=Decimal("0"),
    )
    TaskRecord.objects.create(
        play=play, task_type=TaskType.ASSISTANT_TURN, status=TaskStatus.SUCCESS,
        input_summary={"session_id": budget_session.pk}, cost=Decimal("1.0"),
    )

    from django.core.wsgi import get_wsgi_application
    class Server(ThreadingMixIn, WSGIServer):
        daemon_threads = True

    print("ENVELOPE_SEED " + json.dumps({
        "play": play.pk,
        "episode": episode.pk,
        "session": session.pk,
        "proposal": proposal.pk,
        "budgetSession": budget_session.pk,
        "memoryRevision": revision_of(memory_content),
        "user": {"id": owner.pk, "username": "smoke_owner", "password": "Local-Smoke-2026!"},
    }), flush=True)
    with make_server("127.0.0.1", port, get_wsgi_application(), server_class=Server) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
