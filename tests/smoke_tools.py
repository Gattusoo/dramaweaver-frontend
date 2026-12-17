"""一次性 Django 后端：工具注册表与市场真实后端验收预置（任务 5.4）。

用法：
  .venv/Scripts/python.exe -I tests/smoke_tools.py <backend-root> [port]

开关：ENABLE_TOOL_REGISTRY=true（审核/市场/对话调用均依赖）。

预置：
  - smoke_tool_owner（producer，剧 1 owner）/ smoke_tool_other（producer）/
    smoke_tool_admin（平台管理员，市场官方工具作者）
  - AgentConfig + 支持工具调用的 LLM 模型（AIGateway.chat 脚本化，不发起真实模型调用）
  - OFFICIAL 已验证工具：smoke_official_stats（text，统计字数）、
    smoke_official_conflict（utility，用于安装副本名冲突 409）
  - other 私有 CUSTOM 工具 smoke_other_private（验证他人条目不可见/不可操作）
  - 助手轮次内联执行（dispatcher.send_task 同步跑 run_assistant_turn），
    脚本化模型在 direct 模式调用注册表工具、chain 模式调用 chain_tools（需审批）

额外验收端点（仅本测试使用）：
  - GET /__smoke__/db：用户/工具/评分/审核日志/会话/消息/审批/模型观测快照

启动时打印一行 TOOLS_SEED JSON。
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
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8018
if not (backend / "manage.py").is_file():
    raise SystemExit("Backend path must contain manage.py")

PASSWORD = "Local-Tools-2026!"

with tempfile.TemporaryDirectory(prefix="shortplay-tools-") as temp:
    os.environ.update({
        "DJANGO_SETTINGS_MODULE": "application.settings",
        "DEBUG": "true",
        "SECRET_KEY": "isolated-local-tools-smoke-2026-not-production",
        "ALLOWED_HOSTS": "127.0.0.1,localhost,testserver",
        "DATABASE_ENGINE": "django.db.backends.sqlite3",
        "DATABASE_NAME": str(Path(temp) / "smoke.sqlite3"),
        "AI_GATEWAY_STORE": "memory",
        "CELERY_BROKER_URL": "memory://",
        "CELERY_RESULT_BACKEND": "cache+memory://",
        "CELERY_TASK_ALWAYS_EAGER": "0",
        "DEPLOYMENT_MODE": "shared",
        "ENABLE_TOOL_REGISTRY": "true",
        "SANDBOX_TRY_TIMEOUT_S": "5",
    })
    sys.path.insert(0, str(backend))
    import django
    from django.conf import settings
    settings.DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": str(Path(temp) / "smoke.sqlite3")}}
    settings.CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
    media_root = Path(temp) / "media"
    media_root.mkdir(parents=True, exist_ok=True)
    settings.MEDIA_ROOT = media_root
    settings.ENABLE_TOOL_REGISTRY = True
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
    django.setup()

    from django.core.management import call_command
    call_command("migrate", interactive=False, verbosity=0)

    from django.contrib.auth import get_user_model
    from apps.ai_gateway.models import AIModel, AIProvider, ModelType, ProviderType, ProviderVisibility
    from apps.creation.models import (
        AgentConfig, AuditMode, Episode, EpisodeStatus, MemberRole, MemberStatus,
        Play, PlayMember, PlayStatus,
    )
    from apps.creation.assistant import registry as R
    from apps.creation.assistant.models import ToolRegistry, ToolType
    from apps.core.system.models import UserRole

    User = get_user_model()
    owner = User.objects.create_user(username="smoke_tool_owner", password=PASSWORD, role=UserRole.PRODUCER)
    other = User.objects.create_user(username="smoke_tool_other", password=PASSWORD, role=UserRole.PRODUCER)
    admin = User.objects.create_user(
        username="smoke_tool_admin", password=PASSWORD, role=UserRole.ADMIN, is_platform_admin=True,
    )

    provider = AIProvider.objects.create(
        name="Smoke Tools LLM", provider_type=ProviderType.LLM, adapter_type="openai",
        base_url="https://api.tools.example.com/v1", api_key_encrypted="sk-tools-secret",
        visibility=ProviderVisibility.PLATFORM,
    )
    model = AIModel.objects.create(
        provider=provider, model_name="smoke-tools", display_name="Smoke Tools LLM",
        model_type=ModelType.LLM, capabilities={"supports_tools": True},
    )
    config = AgentConfig.objects.create(
        name="Smoke Tools Config", created_by=owner, llm_model=model, assistant_model=model,
        assistant_budget={"max_iterations": 6, "max_tool_calls": 10},
    )
    play = Play.objects.create(
        title="工具联调剧", created_by=owner, agent_config=config,
        status=PlayStatus.PAUSED_AT_SCRIPT, audit_mode=AuditMode.NONE, total_episodes=1,
    )
    PlayMember.objects.create(play=play, user=owner, role=MemberRole.OWNER, status=MemberStatus.ACTIVE)
    Episode.objects.create(play=play, episode_number=1, title="第1集 · 工具联调", status=EpisodeStatus.SCRIPTING)

    OFFICIAL_CODE = "def run(args):\n    text = args.get('text', '')\n    return {'chars': len(text)}"
    CONFLICT_CODE = "def run(args):\n    return {'ok': True}"
    PRIVATE_CODE = "def run(args):\n    return {'private': True}"

    official_stats = R.create_tool(
        tool_name="smoke_official_stats", tool_type=ToolType.OFFICIAL, category="text",
        description="统计文本字符数（真实后端联调官方工具）",
        input_schema={"type": "object", "properties": {"text": {"type": "string", "maxLength": 200}},
                      "required": ["text"]},
        handler_code=OFFICIAL_CODE, author=admin, is_verified=True,
    )
    ToolRegistry.objects.filter(pk=official_stats.pk).update(is_active=True)
    official_conflict = R.create_tool(
        tool_name="smoke_official_conflict", tool_type=ToolType.OFFICIAL, category="utility",
        description="安装副本名冲突联调工具",
        input_schema={}, handler_code=CONFLICT_CODE, author=admin, is_verified=True,
    )
    ToolRegistry.objects.filter(pk=official_conflict.pk).update(is_active=True)
    other_private = R.create_tool(
        tool_name="smoke_other_private", tool_type=ToolType.CUSTOM, category="private",
        description="other 私有工具，owner 不可见",
        input_schema={}, handler_code=PRIVATE_CODE, author=other,
    )
    ToolRegistry.objects.filter(pk=other_private.pk).update(is_active=True)

    # ── 脚本化 AI：轮次内真实走 run_tool → 沙箱 → 结果回填 ────────────────
    from apps.ai_gateway.gateway import AIGateway
    from apps.creation.pipeline import dispatcher as pipeline_dispatcher
    from apps.creation.tasks import _TASK_FUNCS

    observed = []

    def _blocks(messages):
        out = []
        for msg in messages or []:
            for block in (msg.get("content") or []) if isinstance(msg, dict) else []:
                if isinstance(block, dict):
                    out.append(block)
        return out

    def _last_user_text(messages):
        for msg in reversed(messages or []):
            if isinstance(msg, dict) and msg.get("role") == "user":
                for block in msg.get("content") or []:
                    if isinstance(block, dict) and block.get("type") == "text":
                        return block.get("text", "")
        return ""

    def _tool_results(messages):
        results = []
        for block in _blocks(messages):
            if block.get("type") != "tool_result":
                continue
            content = block.get("content")
            try:
                results.append(json.loads(content) if isinstance(content, str) else content)
            except (TypeError, ValueError):
                results.append(content)
        return results

    def _turn_tool_results(messages):
        """只取当前用户文本之后的 tool_result：历史轮次的结果不能触发本轮收尾。"""
        rows = messages or []
        start = 0
        for i in range(len(rows) - 1, -1, -1):
            msg = rows[i]
            if not isinstance(msg, dict) or msg.get("role") != "user":
                continue
            if any(isinstance(b, dict) and b.get("type") == "text"
                   for b in (msg.get("content") or [])):
                start = i + 1
                break
        return _tool_results(rows[start:])

    def fake_chat(self, agent_config, *, messages=None, system=None, tools=None, play=None,
                  task_record=None, model=None, **kwargs):
        names = [t.get("name") for t in (tools or [])]
        specs = [{"name": t.get("name"), "description": t.get("description"),
                  "input_schema": t.get("input_schema")}
                 for t in (tools or []) if isinstance(t, dict)]
        text = _last_user_text(messages)
        mode = "chain" if "链式" in text else "direct"
        results = _turn_tool_results(messages)
        entry = {"mode": mode, "tools": names, "tool_specs": specs, "tool_results": results}
        observed.append(entry)
        if results:
            if any(isinstance(r, dict) and "completed" in r for r in results):
                final = "链式完成：2 步"
            else:
                final = "统计完成：4 字"
            return {"content_blocks": [{"type": "text", "text": final}],
                    "stop_reason": "end_turn",
                    "usage": {"input_tokens": 80, "output_tokens": 20}, "model": "smoke-tools"}
        if mode == "chain":
            return {
                "content_blocks": [{"type": "tool_use", "id": "toolu_smoke_chain",
                                    "name": "chain_tools",
                                    "input": {"chain": [{"tool": "smoke_chain_first", "args": {}},
                                                        {"tool": "smoke_chain_second", "args": {}}]}}],
                "stop_reason": "tool_use",
                "usage": {"input_tokens": 100, "output_tokens": 60}, "model": "smoke-tools",
            }
        return {
            "content_blocks": [{"type": "tool_use", "id": "toolu_smoke_direct",
                                "name": "smoke_word_count", "input": {"text": "你好世界"}}],
            "stop_reason": "tool_use",
            "usage": {"input_tokens": 100, "output_tokens": 60}, "model": "smoke-tools",
        }

    AIGateway.chat = fake_chat

    def inline_send(task_name, args=None, kwargs=None):
        func = _TASK_FUNCS.get(task_name)
        if func is not None and task_name == "shortplay.assistant.run_assistant_turn":
            func(*(args or []), **(kwargs or {}))
        return SimpleNamespace(id=f"inline-{task_name}")

    pipeline_dispatcher.send_task = inline_send

    # 测试内不测限流：工具创建/试运行/评分共享 assistant-user 桶，默认 10/min 会误伤
    from apps.creation.assistant import views as assistant_views
    assistant_views.MESSAGE_RPM = 1000

    def db_state():
        from apps.creation.models import TaskRecord
        from apps.creation.assistant.models import (
            AssistantApproval, AssistantMessage, AssistantSession, ToolRating,
            ToolReviewLog,
        )
        return {
            "password": PASSWORD,
            "users": {
                "owner": {"id": owner.pk, "username": owner.username},
                "other": {"id": other.pk, "username": other.username},
                "admin": {"id": admin.pk, "username": admin.username,
                          "is_platform_admin": admin.is_platform_admin},
            },
            "play": {"id": play.pk},
            "tools": list(ToolRegistry.objects.order_by("id").values(
                "id", "tool_name", "tool_type", "category", "description", "input_schema",
                "is_verified", "is_active", "version", "author_id", "installed_from_id",
            )),
            "ratings": list(ToolRating.objects.order_by("id").values(
                "id", "tool_id", "user_id", "rating", "comment",
            )),
            "reviews": list(ToolReviewLog.objects.order_by("id").values(
                "id", "target_id", "actor_id", "action", "note",
            )),
            "sessions": list(AssistantSession.objects.order_by("id").values(
                "id", "status", "running_task_id", "total_cost",
            )),
            "tasks": list(TaskRecord.objects.filter(play=play).order_by("id").values(
                "id", "task_type", "status", "error_message", "output_summary",
            )),
            "messages": list(AssistantMessage.objects.order_by("id").values(
                "id", "session_id", "seq", "role", "content",
            )),
            "approvals": list(AssistantApproval.objects.order_by("id").values(
                "id", "session_id", "tool_name", "status", "tool_use_id",
            )),
            "observed": observed,
            "ids": {
                "play": play.pk,
                "official_stats": official_stats.pk,
                "official_conflict": official_conflict.pk,
                "other_private": other_private.pk,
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

    print("TOOLS_SEED " + json.dumps({
        "password": PASSWORD,
        "user": {"id": owner.pk, "username": owner.username},
        "other": {"id": other.pk, "username": other.username},
        "admin": {"id": admin.pk, "username": admin.username},
        "play": play.pk,
        "official_stats": official_stats.pk,
        "official_conflict": official_conflict.pk,
        "other_private": other_private.pk,
    }, ensure_ascii=False), flush=True)
    with make_server("127.0.0.1", port, debug_app, server_class=Server) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
