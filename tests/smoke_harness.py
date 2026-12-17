"""一次性 Django 后端：助手 harness 真实后端验收预置（trace / tree / plan / compact）。

用法：
  .venv/Scripts/python.exe -I tests/smoke_harness.py <backend-root> [port]

预置：
  - smoke_harness（producer，短剧 owner）
  - 平台供应商 + 支持工具调用的 LLM 模型 + AgentConfig（韧性预算 + 低保留阈值压缩）
  - 1 部 PAUSED_AT_SCRIPT 短剧，仅第 3 集：1 个场景 + 1 个既有镜头 + v1 剧本资产

为了让「真实后端」在没有外部模型与 Celery 的情况下可验收：
  - ENABLE_PLANNING / ENABLE_CONTEXT_COMPACTION 开启，规划、压缩、会话树均为真实实现；
  - AIGateway.chat 按脚本返回：规划调用给出 4 步计划；主循环依次调用
    get_play_overview（被注入永久错误 → tool_error 终止）、
    get_episode_script（首次注入瞬时错误 → 真实重试成功）、
    propose_episode_script_edit（真实提案），最后 end_turn；
  - dispatcher.send_task 就地执行 ASSISTANT_TURN，跳过付费媒体任务。

额外验收端点（仅本测试使用）：
  - GET  /__smoke__/db：会话/消息/计划/任务（含 trace 概要）/owner 角色
  - POST /__smoke__/role {"role": "OWNER"|"VIEWER"}：切换 owner 成员角色（验证 403）
  - POST /__smoke__/running {"on": true|false}：创建/清除真实 RUNNING TaskRecord（验证 409）

启动时打印一行 HARNESS_SEED JSON（短剧/分集/场景/剧本资产 id 与登录口令）。
"""
import json
import os
import sys
import tempfile
from pathlib import Path
from socketserver import ThreadingMixIn
from types import SimpleNamespace
from wsgiref.simple_server import WSGIServer, make_server

backend = Path(sys.argv[1]).resolve()
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8015
if not (backend / "manage.py").is_file():
    raise SystemExit("Backend path must contain manage.py")

PASSWORD = "Local-Harness-2026!"
OLD_TEXT = "第3集剧本\n\n【场1】总裁办公室，日。\n林晚推门而入，将解约书拍在桌上。\n顾承泽：这份合同，你签还是不签？"
NEW_TEXT = ("第3集剧本\n\n【场1】总裁办公室，日。\n林晚将录音笔拍在桌上，当众播放。\n"
            "林晚：这一次，换我说不。\n顾承泽：你从哪里拿到的？")

PLAN_STEPS = [
    {"id": 1, "description": "读取剧本与当前结构", "depends_on": []},
    {"id": 2, "description": "分析节奏并定位修改点", "depends_on": [1]},
    {"id": 3, "description": "生成结尾结构修改提案", "depends_on": [2]},
    {"id": 4, "description": "审阅并应用提案", "depends_on": [3]},
]
COMPACT_SUMMARY = (
    "## 对话概要\n用户要求重写第 3 集结尾结构，助手读取剧本并生成修改提案。\n"
    "## 关键决策\n- 采用结尾反击的修改方向\n"
    "## 重要信息\n- 剧名：真假千金：豪门风云；目标：第 3 集\n"
    "## 待完成任务\n- 审阅提案\n"
    "## 上下文关键词\n第3集、结构、提案、录音笔"
)

with tempfile.TemporaryDirectory(prefix="shortplay-harness-") as temp:
    os.environ.update({
        "DJANGO_SETTINGS_MODULE": "application.settings",
        "DEBUG": "true",
        "SECRET_KEY": "isolated-local-harness-smoke-2026-not-production",
        "ALLOWED_HOSTS": "127.0.0.1,localhost,testserver",
        "DATABASE_ENGINE": "django.db.backends.sqlite3",
        "DATABASE_NAME": str(Path(temp) / "smoke.sqlite3"),
        "AI_GATEWAY_STORE": "memory",
        "CELERY_BROKER_URL": "memory://",
        "CELERY_RESULT_BACKEND": "cache+memory://",
        "CELERY_TASK_ALWAYS_EAGER": "0",
        "CREATION_TASK_BACKEND": "local",
        "DEPLOYMENT_MODE": "shared",
        "ENABLE_BILLING_HOLD": "false",
        # harness 消费验收：规划/压缩/反思开启，其余高级能力关闭
        "ENABLE_PLANNING": "true",
        "ENABLE_PLANNING_TOT": "false",
        "ENABLE_REFLEXION": "true",
        "ENABLE_AGENT_COLLABORATION": "false",
        "ENABLE_CONTEXT_COMPACTION": "true",
        "ENABLE_MEMORY_SYSTEM": "false",
        "ENABLE_EVALUATION": "false",
        "ENABLE_REALTIME_EVENTS": "false",
        "ENABLE_TOOL_REGISTRY": "false",
        "ENABLE_SKILLS": "false",
    })
    sys.path.insert(0, str(backend))
    import django
    from django.conf import settings
    settings.DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": str(Path(temp) / "smoke.sqlite3")}}
    settings.CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
    # 会话树 JSONL 落在 MEDIA_ROOT/sessions/{play}/{session}.jsonl，而隔离库每次重建后
    # play/session 主键都是 1：不改 MEDIA_ROOT 会跨 smoke 运行（甚至跨 seeder）累积条目，
    # 树变长后 get_tree_structure 的 max_depth=10 截断，压缩条目从 UI 消失
    media_root = Path(temp) / "media"
    media_root.mkdir(parents=True, exist_ok=True)
    settings.MEDIA_ROOT = media_root
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
    django.setup()

    from django.core.management import call_command
    call_command("migrate", interactive=False, verbosity=0)

    from django.contrib.auth import get_user_model
    from apps.ai_gateway.models import AIModel, AIProvider, ModelType, ProviderType, ProviderVisibility
    from apps.creation.models import (
        AgentConfig, Asset, AssetStatus, AssetType, AuditMode, Episode, EpisodeStatus,
        MemberRole, MemberStatus, Play, PlayMember, PlayStatus, Scene, Shot, TaskRecord,
        TaskStatus, TaskType,
    )
    from apps.creation.assistant.models import AssistantMessage, AssistantSession, Plan
    from apps.core.system.models import UserRole

    User = get_user_model()
    owner = User.objects.create_user(username="smoke_harness", password=PASSWORD, role=UserRole.PRODUCER)

    provider = AIProvider.objects.create(
        name="Smoke Harness LLM", provider_type=ProviderType.LLM, adapter_type="openai",
        base_url="https://api.harness.example.com/v1", api_key_encrypted="sk-harness-secret",
        visibility=ProviderVisibility.PLATFORM,
    )
    model = AIModel.objects.create(
        provider=provider, model_name="smoke-tools", display_name="Smoke Tools LLM",
        model_type=ModelType.LLM, capabilities={"supports_tools": True},
    )
    config = AgentConfig.objects.create(
        name="Smoke Harness Config", created_by=owner, llm_model=model, assistant_model=model,
        assistant_budget={
            "max_iterations": 8, "max_tool_calls": 8,
            "max_tool_attempts": 3, "max_total_tool_attempts": 20, "tool_retry_backoff_ms": 1,
        },
        # 低保留阈值：让手动压缩在小体量历史下也真实产生压缩条目
        assistant_compaction={"keep_recent_tokens": 5, "auto_compact": False},
    )
    play = Play.objects.create(
        title="真假千金：豪门风云", created_by=owner, agent_config=config,
        status=PlayStatus.PAUSED_AT_SCRIPT, audit_mode=AuditMode.KEY_CHECKPOINTS, total_episodes=3,
    )
    member = PlayMember.objects.create(play=play, user=owner, role=MemberRole.OWNER, status=MemberStatus.ACTIVE)
    ep = Episode.objects.create(play=play, episode_number=3, title="第3集 · 心动", status=EpisodeStatus.SCRIPTING)
    scene = Scene.objects.create(
        episode=ep, scene_number=1, location="总裁办公室", time_of_day="DAY",
        description="女主前来解约，男主步步紧逼", mood="紧张对峙",
    )
    shot = Shot.objects.create(scene=scene, shot_number=1, shot_type="MEDIUM",
                               visual_prompt="林晚推门而入", dialogue="顾承泽：你签还是不签？",
                               duration_estimate=3)
    script = Asset(play=play, episode=ep, asset_type=AssetType.EPISODE_SCRIPT, status=AssetStatus.READY,
                   metadata={"text": OLD_TEXT, "scenes": [scene.pk]})
    script._skip_pipeline_dispatch = True
    script.save()

    # ── 脚本化 AI：规划 / 主循环 / 压缩摘要 ────────────────────────────
    from apps.ai_gateway.gateway import AIGateway
    from apps.creation.pipeline import dispatcher as pipeline_dispatcher
    from apps.creation.tasks import _TASK_FUNCS
    from apps.creation.assistant import tools as assistant_tools

    main_calls = {}

    def _resp_blocks(blocks, stop_reason="end_turn"):
        return {"content_blocks": blocks, "stop_reason": stop_reason,
                "usage": {"input_tokens": 120, "output_tokens": 60}, "model": "smoke-tools"}

    def _user_text(record):
        if record is None:
            return ""
        msg = (AssistantMessage.objects
               .filter(task_record_id=record.pk, role="user").order_by("-seq").first())
        if msg is None:
            return ""
        return "".join(b.get("text", "") for b in (msg.content or []) if isinstance(b, dict))

    def fake_chat(self, agent_config, *, messages=None, system=None, tools=None, play=None,
                  task_record=None, model=None, **kwargs):
        if system and "planner" in system:
            return _resp_blocks([{"type": "text", "text": json.dumps(PLAN_STEPS, ensure_ascii=False)}])
        if system and "压缩器" in system:
            return _resp_blocks([{"type": "text", "text": COMPACT_SUMMARY}])
        rid = getattr(task_record, "pk", 0)
        idx = main_calls.get(rid, 0) + 1
        main_calls[rid] = idx
        text = _user_text(task_record)
        if "重写" not in text or "结构" not in text:
            return _resp_blocks([{"type": "text", "text": "好的，已记录。"}])
        if idx == 1:
            return _resp_blocks([{"type": "text", "text": "先读取短剧概览。"},
                                 {"type": "tool_use", "id": "toolu_h_overview",
                                  "name": "get_play_overview", "input": {}}], "tool_use")
        if idx == 2:
            return _resp_blocks([{"type": "tool_use", "id": "toolu_h_script",
                                  "name": "get_episode_script", "input": {"episode_number": 3}}], "tool_use")
        if idx == 3:
            return _resp_blocks([{"type": "tool_use", "id": "toolu_h_edit",
                                  "name": "propose_episode_script_edit",
                                  "input": {
                                      "episode_number": 3,
                                      "summary": "结尾改为女主当众播放录音反击",
                                      "text": NEW_TEXT,
                                      "scenes": [{"scene_number": 1,
                                                  "description": "办公室，林晚当众亮出录音",
                                                  "mood": "压抑后爆发"}],
                                  }}], "tool_use")
        return _resp_blocks([{"type": "text", "text": "提案已生成，可在工作区审阅。"}])

    AIGateway.chat = fake_chat

    # 真实韧性层注入：概览工具永久失败（终止）、剧本工具首次瞬时失败（重试成功）
    original_overview = assistant_tools._TOOLS["get_play_overview"]["handler"]
    original_episode = assistant_tools._TOOLS["get_episode_script"]["handler"]
    episode_attempts = {"n": 0}

    def failing_overview(ctx):
        raise assistant_tools.ToolError("概览服务不可用（smoke 永久错误）")

    def flaky_episode(ctx, episode_number):
        episode_attempts["n"] += 1
        if episode_attempts["n"] == 1:
            from django.db import OperationalError
            raise OperationalError("smoke 瞬时数据库抖动")
        return original_episode(ctx, episode_number)

    assistant_tools._TOOLS["get_play_overview"]["handler"] = failing_overview
    assistant_tools._TOOLS["get_episode_script"]["handler"] = flaky_episode

    def inline_send(task_name, args=None, kwargs=None):
        func = _TASK_FUNCS.get(task_name)
        if func is not None and task_name == "shortplay.assistant.run_assistant_turn":
            func(*(args or []), **(kwargs or {}))
        return SimpleNamespace(id=f"inline-{task_name}")

    pipeline_dispatcher.send_task = inline_send

    def db_state():
        session = AssistantSession.objects.filter(play=play).order_by("-id").first()
        plans = []
        tree_entries = []
        if session is not None:
            plans = list(Plan.objects.filter(session=session).order_by("id").values(
                "id", "status", "goal", "steps", "created_at"))
            try:
                from apps.creation.assistant.session_tree import SessionTreeManager
                tree = SessionTreeManager.get_or_create(session)
                tree_entries = [
                    {"id": e.id, "type": e.type, "parent_id": e.parent_id}
                    for e in tree.entries
                ]
            except Exception as exc:  # noqa: BLE001
                tree_entries = [{"error": str(exc)}]
        tasks = []
        for row in TaskRecord.objects.filter(play=play, task_type=TaskType.ASSISTANT_TURN).order_by("-id"):
            summary = row.output_summary or {}
            trace = summary.get("trace") or {}
            tasks.append({
                "id": row.pk, "status": row.status,
                "outcome": summary.get("outcome"),
                "span_count": len(trace.get("spans") or []),
                "totals": trace.get("totals"),
                "span_kinds": [s.get("kind") for s in (trace.get("spans") or [])],
                "terminated_tools": [
                    s.get("name") for s in (trace.get("spans") or [])
                    if (s.get("attributes") or {}).get("terminated")
                ],
                "tool_retries": sum(
                    int((s.get("attributes") or {}).get("retries", 0) or 0)
                    for s in (trace.get("spans") or []) if s.get("kind") == "tool_call"
                ),
            })
        return {
            "user": {"id": owner.pk, "username": owner.username},
            "play": {"id": play.pk, "status": play.status},
            "episode": {"id": ep.pk, "number": ep.episode_number},
            "scene": {"id": scene.pk, "description": scene.description},
            "member_role": PlayMember.objects.get(pk=member.pk).role,
            "session": None if session is None else {
                "id": session.pk,
                "status": session.status,
                "running_task_id": session.running_task_id,
            },
            "messages": [] if session is None else list(
                AssistantMessage.objects.filter(session=session).order_by("seq").values(
                    "id", "seq", "role", "task_record")),
            "plans": plans,
            "tree_entries": tree_entries,
            "tasks": tasks,
        }

    def set_role(role):
        PlayMember.objects.filter(pk=member.pk).update(role=role)
        return {"role": role}

    def set_running(on):
        session = AssistantSession.objects.filter(play=play).order_by("id").first()
        if session is None:
            raise RuntimeError("还没有会话")
        if on:
            record = TaskRecord.objects.create(
                play=play, task_type=TaskType.ASSISTANT_TURN,
                status=TaskStatus.RUNNING, input_summary={"session_id": session.pk},
            )
            AssistantSession.objects.filter(pk=session.pk).update(running_task=record)
            return {"running_task_id": record.pk}
        AssistantSession.objects.filter(pk=session.pk).update(running_task=None)
        return {"running_task_id": None}

    def json_response(start_response, payload, status="200 OK"):
        body = json.dumps(payload, ensure_ascii=False, default=str).encode("utf-8")
        start_response(status, [("Content-Type", "application/json; charset=utf-8"),
                                ("Content-Length", str(len(body)))])
        return [body]

    def read_json(environ):
        length = int(environ.get("CONTENT_LENGTH") or 0)
        raw = environ["wsgi.input"].read(length) if length else b"{}"
        try:
            return json.loads(raw or b"{}")
        except ValueError:
            return {}

    from django.core.wsgi import get_wsgi_application
    django_app = get_wsgi_application()

    def debug_app(environ, start_response):
        path = environ.get("PATH_INFO")
        method = environ.get("REQUEST_METHOD")
        if path == "/__smoke__/db" and method == "GET":
            return json_response(start_response, db_state())
        if path == "/__smoke__/role" and method == "POST":
            body = read_json(environ)
            role = body.get("role")
            if role not in (MemberRole.OWNER, MemberRole.EDITOR, MemberRole.VIEWER):
                return json_response(start_response, {"detail": "bad role"}, "400 Bad Request")
            return json_response(start_response, set_role(role))
        if path == "/__smoke__/running" and method == "POST":
            body = read_json(environ)
            return json_response(start_response, set_running(bool(body.get("on"))))
        return django_app(environ, start_response)

    class Server(ThreadingMixIn, WSGIServer):
        daemon_threads = True

    print("HARNESS_SEED " + json.dumps({
        "password": PASSWORD,
        "user": {"id": owner.pk, "username": owner.username},
        "play": play.pk,
        "episode": ep.pk,
        "scene": scene.pk,
        "script": script.pk,
        "plan_steps": len(PLAN_STEPS),
    }, ensure_ascii=False), flush=True)
    with make_server("127.0.0.1", port, debug_app, server_class=Server) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
