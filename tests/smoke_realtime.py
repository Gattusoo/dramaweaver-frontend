"""一次性 Django 后端：实时事件通道 + 信任分级真实后端验收预置（任务 5.3）。

用法：
  .venv/Scripts/python.exe -I tests/smoke_realtime.py <backend-root> [port]

以 Daphne（ASGI）启动，开关：
  ENABLE_REALTIME_EVENTS=true（WS 通道 + 指令队列）
  ENABLE_PROGRESSIVE_AUTONOMY=true（高信任 + 高置信度提案自动应用）

预置：
  - smoke_realtime_owner（会话属主）/ smoke_realtime_other（非属主）
  - AgentConfig + 剧本/场景；owner 一个助手会话
  - TrustLevel 初值 0.9（apply 计分后 0.92），默认阈值 0.8
  - 一个自动应用的大纲提案（payload.auto_applied=true），用于 UI 角标

额外验收端点（仅本测试使用）：
  - GET  /__smoke__/db：用户/会话/任务/消息/提案/事件快照
  - POST /__smoke__/db {"action":"start_fake_turn"}：制造运行中的轮次（PENDING）
  - POST /__smoke__/db {"action":"finish_fake_turn"}：清理运行中轮次（CANCELLED，不发事件）

启动时打印一行 REALTIME_SEED JSON。
"""
import json
import os
import sys
import tempfile
from pathlib import Path

backend = Path(sys.argv[1]).resolve()
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8019
if not (backend / "manage.py").is_file():
    raise SystemExit("Backend path must contain manage.py")

PASSWORD = "Local-Realtime-2026!"

with tempfile.TemporaryDirectory(prefix="shortplay-realtime-") as temp:
    os.environ.update({
        "DJANGO_SETTINGS_MODULE": "application.settings",
        "DEBUG": "true",
        "SECRET_KEY": "isolated-local-realtime-smoke-2026-not-production",
        "ALLOWED_HOSTS": "127.0.0.1,localhost,testserver",
        "DATABASE_ENGINE": "django.db.backends.sqlite3",
        "DATABASE_NAME": str(Path(temp) / "smoke.sqlite3"),
        "AI_GATEWAY_STORE": "memory",
        "CELERY_BROKER_URL": "memory://",
        "CELERY_RESULT_BACKEND": "cache+memory://",
        "CELERY_TASK_ALWAYS_EAGER": "0",
        "DEPLOYMENT_MODE": "shared",
        "ENABLE_REALTIME_EVENTS": "true",
        "ENABLE_PROGRESSIVE_AUTONOMY": "true",
        "TRUST_INITIAL_SCORE": "0.9",
        "TRUST_DEFAULT_THRESHOLD": "0.8",
        "AUTO_APPROVE_MIN_CONFIDENCE": "0.8",
    })
    sys.path.insert(0, str(backend))
    import django
    from django.conf import settings
    settings.DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": str(Path(temp) / "smoke.sqlite3")}}
    settings.CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
    media_root = Path(temp) / "media"
    media_root.mkdir(parents=True, exist_ok=True)
    settings.MEDIA_ROOT = media_root
    settings.ENABLE_REALTIME_EVENTS = True
    settings.ENABLE_PROGRESSIVE_AUTONOMY = True
    settings.TRUST_INITIAL_SCORE = 0.9
    settings.TRUST_DEFAULT_THRESHOLD = 0.8
    settings.AUTO_APPROVE_MIN_CONFIDENCE = 0.8
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
    django.setup()

    from django.core.management import call_command
    call_command("migrate", interactive=False, verbosity=0)

    from django.contrib.auth import get_user_model
    from django.db.models import Max
    from django.utils import timezone
    from apps.ai_gateway.models import AIModel, AIProvider, ModelType, ProviderType, ProviderVisibility
    from apps.creation.models import (
        AgentConfig, AuditMode, Episode, EpisodeStatus, MemberRole, MemberStatus,
        Play, PlayMember, PlayStatus, Scene, TaskRecord, TaskStatus, TaskType,
    )
    from apps.creation.assistant import events
    from apps.creation.assistant import proposals as P
    from apps.creation.assistant.models import (
        AssistantMessage, AssistantProposal, AssistantSession, MessageRole, ProposalKind, TrustLevel,
    )
    from apps.core.system.models import UserRole

    User = get_user_model()
    owner = User.objects.create_user(username="smoke_realtime_owner", password=PASSWORD, role=UserRole.PRODUCER)
    other = User.objects.create_user(username="smoke_realtime_other", password=PASSWORD, role=UserRole.PRODUCER)

    provider = AIProvider.objects.create(
        name="Smoke Realtime LLM", provider_type=ProviderType.LLM, adapter_type="openai",
        base_url="https://api.realtime.example.com/v1", api_key_encrypted="sk-realtime-secret",
        visibility=ProviderVisibility.PLATFORM,
    )
    model = AIModel.objects.create(
        provider=provider, model_name="smoke-realtime", display_name="Smoke Realtime LLM",
        model_type=ModelType.LLM, capabilities={"supports_tools": True},
    )
    config = AgentConfig.objects.create(
        name="Smoke Realtime Config", created_by=owner, llm_model=model, assistant_model=model,
        assistant_budget={"max_iterations": 4, "max_tool_calls": 4},
    )
    play = Play.objects.create(
        title="实时联调剧", created_by=owner, agent_config=config,
        status=PlayStatus.PAUSED_AT_SCRIPT, audit_mode=AuditMode.NONE, total_episodes=1,
    )
    PlayMember.objects.create(play=play, user=owner, role=MemberRole.OWNER, status=MemberStatus.ACTIVE)
    episode = Episode.objects.create(play=play, episode_number=1, title="第1集 · 实时联调",
                                     status=EpisodeStatus.SCRIPTING)
    scene = Scene.objects.create(
        episode=episode, scene_number=1, location="客厅", time_of_day="DAY",
        description="实时联调场景", mood="平静",
    )
    session = AssistantSession.objects.create(
        play=play, user=owner, agent_config=config, title="实时联调会话",
    )

    # 关闭限流干扰：同一用户连续排队/中断
    from apps.creation.assistant import views as assistant_views
    assistant_views.MESSAGE_RPM = 1000

    # 高信任 + 高置信度的内容提案：创建即自动应用，payload 带 auto_applied
    auto_proposal = P.create_proposal(
        session, None, ProposalKind.OUTLINE,
        payload={"text": "自动应用的大纲文本", "confidence": 0.95},
        summary="自动应用大纲（真实后端信任联调）", auto_approve=True,
    )
    trust_row = TrustLevel.objects.filter(user=owner).first()

    def start_fake_turn():
        task = TaskRecord.objects.create(
            play=play, task_type=TaskType.ASSISTANT_TURN, status=TaskStatus.PENDING,
            input_summary={"session_id": session.pk, "source": "smoke_realtime"},
        )
        # 真实轮次必有用户消息；补一条让会话进入“运行中”而非空态欢迎页
        seq = (AssistantMessage.objects.filter(session=session).aggregate(
            last=Max("seq"))["last"] or 0) + 1
        AssistantMessage.objects.create(
            session=session, seq=seq, role=MessageRole.USER,
            content=[{"type": "text", "text": "（真实后端运行中轮次）"}], task_record=task,
        )
        AssistantSession.objects.filter(pk=session.pk).update(running_task=task)
        session.refresh_from_db()
        return task

    def finish_fake_turn():
        task = session.running_task
        if task is None:
            return None
        TaskRecord.objects.filter(pk=task.pk).update(
            status=TaskStatus.CANCELLED, completed_at=timezone.now())
        AssistantSession.objects.filter(pk=session.pk).update(running_task=None)
        session.refresh_from_db()
        return task

    def db_state():
        session.refresh_from_db()
        event_list, _ = events.read(session.pk, "0-0")
        return {
            "password": PASSWORD,
            "ws": dict(ws_stats),
            "users": {
                "owner": {"id": owner.pk, "username": owner.username},
                "other": {"id": other.pk, "username": other.username},
            },
            "play": {"id": play.pk, "title": play.title, "status": play.status},
            "episode": {"id": episode.pk},
            "scene": {"id": scene.pk},
            "session": {
                "id": session.pk, "user_id": session.user_id,
                "running_task_id": session.running_task_id,
            },
            "proposal": {
                "id": auto_proposal.pk, "status": auto_proposal.status,
                "kind": auto_proposal.kind, "payload": auto_proposal.payload,
            },
            "trust": None if trust_row is None else {
                "trust_score": trust_row.trust_score,
                "auto_approve_threshold": trust_row.auto_approve_threshold,
            },
            "tasks": list(TaskRecord.objects.filter(play=play).order_by("id").values(
                "id", "task_type", "status",
            )),
            "messages": list(AssistantMessage.objects.filter(session=session).order_by("seq").values(
                "id", "session_id", "seq", "role", "content", "queued_on_id",
            )),
            "proposals": list(AssistantProposal.objects.filter(session=session).order_by("id").values(
                "id", "status", "kind", "payload", "summary",
            )),
            "events": event_list,
            "ids": {"play": play.pk, "episode": episode.pk, "scene": scene.pk,
                    "session": session.pk, "proposal": auto_proposal.pk},
        }

    def handle_action(payload):
        action = (payload or {}).get("action")
        if action == "start_fake_turn":
            task = start_fake_turn()
            return {"ok": True, "task_id": task.pk}
        if action == "finish_fake_turn":
            task = finish_fake_turn()
            return {"ok": True, "task_id": task.pk if task else None}
        if action == "block_ws":
            ws_control["block"] = bool((payload or {}).get("block"))
            return {"ok": True, "block": ws_control["block"]}
        if action == "drop_ws":
            from asyncio import run_coroutine_threadsafe
            loop = ws_control["loop"]
            dropped = 0
            errors = []
            active_before = len(active_consumers)
            for consumer in list(active_consumers):
                if loop is None or not loop.is_running():
                    errors.append("loop-not-running")
                    continue
                try:
                    run_coroutine_threadsafe(consumer.close(code=4000), loop).result(timeout=5)
                    dropped += 1
                except Exception as exc:  # noqa: BLE001 — 已断开的连接忽略，但把原因带回去
                    errors.append(repr(exc))
            return {"ok": True, "dropped": dropped, "active": active_before,
                    "remaining": len(active_consumers), "errors": errors}
        raise ValueError(f"未知 action: {action}")

    async def read_body(receive):
        body = b""
        while True:
            message = await receive()
            body += message.get("body", b"")
            if not message.get("more_body", False):
                return body

    async def json_response(send, payload, status=200):
        body = json.dumps(payload, ensure_ascii=False, default=str).encode("utf-8")
        await send({"type": "http.response.start", "status": status, "headers": [
            (b"content-type", b"application/json; charset=utf-8"),
            (b"content-length", str(len(body)).encode()),
        ]})
        await send({"type": "http.response.body", "body": body})

    # 测试内观测/控制 WS：accept 成功才计数；block_ws 模拟首连被拒；drop_ws 模拟已连 socket 断开
    from apps.creation.assistant.consumers import AssistantConsumer
    ws_stats = {"accepted": 0, "disconnects": 0, "interrupts": 0, "attempts": 0, "blocked": 0}
    ws_control = {"block": False, "loop": None}
    active_consumers = set()
    _orig_connect = AssistantConsumer.connect
    _orig_accept = AssistantConsumer.accept
    _orig_disconnect = AssistantConsumer.disconnect
    _orig_receive_json = AssistantConsumer.receive_json

    async def _counted_connect(self):
        ws_stats["attempts"] += 1
        if ws_control["block"]:
            ws_stats["blocked"] += 1
            await self.close(code=4403)
            return
        await _orig_connect(self)

    async def _counted_accept(self):
        active_consumers.add(self)
        ws_stats["accepted"] += 1
        await _orig_accept(self)

    async def _counted_disconnect(self, code):
        active_consumers.discard(self)
        ws_stats["disconnects"] += 1
        await _orig_disconnect(self, code)

    async def _counted_receive_json(self, content, **kwargs):
        if (content or {}).get("type") == "interrupt":
            ws_stats["interrupts"] += 1
        await _orig_receive_json(self, content, **kwargs)

    AssistantConsumer.connect = _counted_connect
    AssistantConsumer.accept = _counted_accept
    AssistantConsumer.disconnect = _counted_disconnect
    AssistantConsumer.receive_json = _counted_receive_json

    from application.asgi import application as django_asgi

    def run_action_sync(payload):
        from django.db import close_old_connections
        close_old_connections()
        try:
            return handle_action(payload)
        finally:
            close_old_connections()

    async def asgi_app(scope, receive, send):
        import asyncio
        if ws_control["loop"] is None:
            ws_control["loop"] = asyncio.get_running_loop()
        if scope["type"] == "http" and scope.get("path") == "/__smoke__/db":
            try:
                if scope.get("method") == "POST":
                    payload = json.loads((await read_body(receive)) or b"{}")
                    from asyncio import to_thread
                    result = await to_thread(run_action_sync, payload)
                    return await json_response(send, result)
                from asyncio import to_thread
                return await json_response(send, await to_thread(db_state))
            except Exception as exc:  # noqa: BLE001 — 测试端点直接回错误，便于定位
                return await json_response(send, {"detail": f"{type(exc).__name__}: {exc}"}, status=500)
        await django_asgi(scope, receive, send)

    from daphne.server import Server

    print("REALTIME_SEED " + json.dumps({
        "password": PASSWORD,
        "user": {"id": owner.pk, "username": owner.username},
        "other": {"id": other.pk, "username": other.username},
        "play": play.pk,
        "episode": episode.pk,
        "scene": scene.pk,
        "session": session.pk,
        "proposal": auto_proposal.pk,
        "proposal_status": auto_proposal.status,
        "trust_score": trust_row.trust_score if trust_row else None,
    }, ensure_ascii=False), flush=True)
    Server(application=asgi_app, endpoints=[f"tcp:port={port}:interface=127.0.0.1"],
           signal_handlers=False, verbosity=0).run()
