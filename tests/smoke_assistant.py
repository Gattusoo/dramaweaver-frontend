"""一次性 Django 后端：创作助手真实后端验收预置（PAUSED_AT_SCRIPT 全链路）。

用法：
  .venv/Scripts/python.exe -I tests/smoke_assistant.py <backend-root> [port]

预置：
  - smoke_assistant（producer，短剧 owner）
  - 平台供应商 + 支持工具调用的 LLM 模型 + AgentConfig（助手模型/预算）
  - 1 部 PAUSED_AT_SCRIPT 短剧，仅第 3 集：1 个场景 + 1 个既有镜头 + v1 剧本资产

为了让「真实后端」在没有外部模型与 Celery 的情况下可验收：
  - AIGateway.chat 按脚本返回：第 1 轮第 1 次给出 propose_episode_script_edit
    （改写第 3 集剧本并更新场景 1 描述），第 2 次给出 request_generation(redo_shot)，
    第 3 次结束本轮；后续轮次第 4 次给出 request_generation(preview_episode)
    （整集预览 ¥30，requires_confirm=true，用于高成本提示与成本表归一化），第 5 次结束；
  - tasks._gateway 返回固定分镜 JSON，供审核通过后真实 generate_storyboard 落镜头；
  - dispatcher.send_task 就地执行 ASSISTANT_TURN / STORYBOARD，跳过 IMAGE/TTS
    等付费媒体任务（只留 TaskRecord，不产生文件与外部调用）。
  - ENABLE_BILLING_HOLD=false；ENABLE_PLANNING / ENABLE_PLANNING_TOT=true
    （真实 plan/tot 事件链路）；其余 collab/compaction/eval 等开关保持默认关闭。

额外验收端点（仅本测试使用）：
  - GET  /__smoke__/db：短剧、提案、资产版本、任务状态（含分镜场景与错误）
  - POST /__smoke__/play-status {"status": "PAUSED_AT_ASSETS"}：把短剧放到指定暂停态
    （隔离环境跳过媒体任务，素材就绪回调不会执行，高成本提案的应用门禁需要暂停态夹具）

启动时打印一行 ASSISTANT_SEED JSON（短剧/分集/场景/剧本资产 id 与登录口令）。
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
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8014
if not (backend / "manage.py").is_file():
    raise SystemExit("Backend path must contain manage.py")

PASSWORD = "Local-Assistant-2026!"
OLD_TEXT = "第3集剧本\n\n【场1】总裁办公室，日。\n林晚推门而入，将解约书拍在桌上。\n顾承泽：这份合同，你签还是不签？"
NEW_TEXT = ("第3集剧本\n\n【场1】总裁办公室，日。\n林晚将录音笔拍在桌上，当众播放。\n"
            "林晚：这一次，换我说不。\n顾承泽：你从哪里拿到的？")
SHOT_JSON = {
    "shots": [
        {"shot_number": 1, "shot_type": "WIDE", "visual_prompt": "办公室，林晚把录音笔拍在桌上",
         "dialogue": "林晚：这一次，换我说不。", "action_note": "推近", "emotion_tag": "决绝",
         "duration_estimate": 3},
        {"shot_number": 2, "shot_type": "CLOSE_UP", "visual_prompt": "顾承泽脸色骤变",
         "dialogue": "顾承泽：你从哪里拿到的？", "action_note": "", "emotion_tag": "震惊",
         "duration_estimate": 2},
    ]
}

with tempfile.TemporaryDirectory(prefix="shortplay-assistant-") as temp:
    os.environ.update({
        "DJANGO_SETTINGS_MODULE": "application.settings",
        "DEBUG": "true",
        "SECRET_KEY": "isolated-local-assistant-smoke-2026-not-production",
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
        # 任务 4.2：开启规划 + ToT，验证进度条与 ToT 徽标真实事件链路
        "ENABLE_PLANNING": "true",
        "ENABLE_PLANNING_TOT": "true",
        "ENABLE_AGENT_COLLABORATION": "false",
        "ENABLE_CONTEXT_COMPACTION": "false",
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
    # 规划/ToT 会向会话树追加条目；树文件在 MEDIA_ROOT 下按 play/session 主键复用，
    # 不改 MEDIA_ROOT 会跨 smoke 运行累积，污染后端仓库 media/（详见 smoke_harness.py 同处注释）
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
    )
    from apps.core.system.models import UserRole

    User = get_user_model()
    owner = User.objects.create_user(username="smoke_assistant", password=PASSWORD, role=UserRole.PRODUCER)

    provider = AIProvider.objects.create(
        name="Smoke Assistant LLM", provider_type=ProviderType.LLM, adapter_type="openai",
        base_url="https://api.assistant.example.com/v1", api_key_encrypted="sk-assistant-secret",
        visibility=ProviderVisibility.PLATFORM,
    )
    model = AIModel.objects.create(
        provider=provider, model_name="smoke-tools", display_name="Smoke Tools LLM",
        model_type=ModelType.LLM, capabilities={"supports_tools": True},
    )
    config = AgentConfig.objects.create(
        name="Smoke Assistant Config", created_by=owner, llm_model=model, assistant_model=model,
        assistant_budget={"max_iterations": 4, "max_tool_calls": 10},
    )
    play = Play.objects.create(
        title="真假千金：豪门风云", created_by=owner, agent_config=config,
        status=PlayStatus.PAUSED_AT_SCRIPT, audit_mode=AuditMode.KEY_CHECKPOINTS, total_episodes=3,
    )
    PlayMember.objects.create(play=play, user=owner, role=MemberRole.OWNER, status=MemberStatus.ACTIVE)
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

    # ── 脚本化 AI：助手两次模型调用 + 分镜一次调用 ──────────────────────
    from apps.ai_gateway.gateway import AIGateway
    from apps.creation import tasks as creation_tasks
    from apps.creation.pipeline import dispatcher as pipeline_dispatcher
    from apps.creation.tasks import _TASK_FUNCS

    turn_calls = {"n": 0}
    PLAN_JSON = [
        {"id": 1, "description": "读取第 3 集剧本与场景", "depends_on": []},
        {"id": 2, "description": "分析结尾冲突并设计反击方案", "depends_on": [1]},
        {"id": 3, "description": "生成剧本与场景修改提案", "depends_on": [2]},
        {"id": 4, "description": "审阅并应用提案", "depends_on": [3]},
    ]
    TOT_JSON = {
        "candidates": [
            {"id": "A", "description": "当众播放录音反击", "rationale": "冲突升级更直接", "score": 0.86},
            {"id": "B", "description": "录音留到审核现场", "rationale": "悬念更强", "score": 0.72},
        ]
    }

    def fake_chat(self, agent_config, *, messages=None, system=None, tools=None, play=None,
                  task_record=None, model=None, **kwargs):
        if system and "planner" in system:
            return {"content_blocks": [{"type": "text", "text": json.dumps(PLAN_JSON, ensure_ascii=False)}],
                    "stop_reason": "end_turn",
                    "usage": {"input_tokens": 60, "output_tokens": 50}, "model": "smoke-tools"}
        if system and "策略生成器" in system:
            return {"content_blocks": [{"type": "text", "text": json.dumps(TOT_JSON, ensure_ascii=False)}],
                    "stop_reason": "end_turn",
                    "usage": {"input_tokens": 60, "output_tokens": 50}, "model": "smoke-tools"}
        turn_calls["n"] += 1
        if turn_calls["n"] == 1:
            blocks = [
                {"type": "text", "text": "我先读取第 3 集剧本，再给出修改提案。"},
                {"type": "tool_use", "id": "toolu_smoke_edit", "name": "propose_episode_script_edit",
                 "input": {
                     "episode_number": 3,
                     "summary": "结尾改为女主当众播放录音反击，并同步场景描述",
                     "text": NEW_TEXT,
                     "scenes": [{"scene_number": 1, "description": "办公室，林晚当众亮出录音",
                                 "mood": "压抑后爆发"}],
                 }},
            ]
            return {"content_blocks": blocks, "stop_reason": "tool_use",
                    "usage": {"input_tokens": 120, "output_tokens": 80}, "model": "smoke-tools"}
        if turn_calls["n"] == 2:
            blocks = [
                {"type": "text", "text": "再给镜头 1 一个带成本估算的重做提案，便于预览费用。"},
                {"type": "tool_use", "id": "toolu_smoke_regen", "name": "request_generation",
                 "input": {"action": "redo_shot", "target_id": shot.pk,
                           "summary": "重做镜头 1 画面与配音"}},
            ]
            return {"content_blocks": blocks, "stop_reason": "tool_use",
                    "usage": {"input_tokens": 100, "output_tokens": 60}, "model": "smoke-tools"}
        if turn_calls["n"] == 4:
            # 独立轮次：整集预览成本 ¥30（0.5/秒 × 60s），requires_confirm=true
            blocks = [
                {"type": "text", "text": "整集预览费用较高，先给出金额与成本明细供确认。"},
                {"type": "tool_use", "id": "toolu_smoke_preview", "name": "request_generation",
                 "input": {"action": "preview_episode", "target_id": ep.pk,
                           "summary": "为第 3 集生成整集低分辨率预览"}},
            ]
            return {"content_blocks": blocks, "stop_reason": "tool_use",
                    "usage": {"input_tokens": 100, "output_tokens": 60}, "model": "smoke-tools"}
        return {"content_blocks": [{"type": "text", "text": "提案已生成，确认 diff 后可以应用。"}],
                "stop_reason": "end_turn",
                "usage": {"input_tokens": 80, "output_tokens": 20}, "model": "smoke-tools"}

    AIGateway.chat = fake_chat

    class FakeStoryboardGateway:
        def call(self, provider_type, agent_config, **kwargs):
            return {"text": json.dumps(SHOT_JSON, ensure_ascii=False)}

    creation_tasks._gateway = lambda play: FakeStoryboardGateway()

    def inline_send(task_name, args=None, kwargs=None):
        """就地执行助手轮次与分镜；媒体任务只落 TaskRecord，不执行。"""
        func = _TASK_FUNCS.get(task_name)
        if func is not None and task_name in (
            "shortplay.assistant.run_assistant_turn",
            "shortplay.tasks.generate_storyboard",
        ):
            func(*(args or []), **(kwargs or {}))
        return SimpleNamespace(id=f"inline-{task_name}")

    pipeline_dispatcher.send_task = inline_send

    def db_state():
        from apps.creation.assistant.models import AssistantProposal, AssistantSession
        # 闭包里的 ORM 实例不会自动刷新（proposal 应用走 queryset.update），统一重查
        play_row = Play.objects.filter(pk=play.pk).values("id", "status", "total_episodes").get()
        ep_row = Episode.objects.filter(pk=ep.pk).values("id", "episode_number", "status").get()
        scene_row = Scene.objects.filter(pk=scene.pk).values("id", "description", "mood").get()
        return {
            "user": {"id": owner.pk, "username": owner.username},
            "play": play_row,
            "episode": {"id": ep_row["id"], "number": ep_row["episode_number"], "status": ep_row["status"]},
            "scene": scene_row,
            "sessions": list(AssistantSession.objects.order_by("id").values(
                "id", "status", "running_task_id", "total_cost")),
            "proposals": list(AssistantProposal.objects.order_by("id").values(
                "id", "kind", "status", "target_episode_id", "target_scene_id", "target_asset_id",
                "payload", "base_version", "applied_asset_id")),
            "assets": list(Asset.objects.filter(play=play).order_by("id").values(
                "id", "asset_type", "episode_id", "version", "status", "metadata")),
            "tasks": list(TaskRecord.objects.filter(play=play).order_by("id").values(
                "id", "task_type", "status", "scene_id", "error_message",
                "input_summary", "output_summary")),
            "shots": list(Shot.objects.filter(scene__episode=ep).order_by("shot_number").values(
                "id", "shot_number", "shot_type", "visual_prompt", "dialogue", "duration_estimate")),
            "turn_calls": turn_calls["n"],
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
        if environ.get("PATH_INFO") == "/__smoke__/play-status" and environ.get("REQUEST_METHOD") == "POST":
            length = int(environ.get("CONTENT_LENGTH") or 0)
            body = json.loads(environ["wsgi.input"].read(length) or b"{}")
            target = body.get("status")
            allowed = {"PAUSED_AT_OUTLINE", "PAUSED_AT_SCRIPT", "PAUSED_AT_ASSETS", "COMPLETED"}
            if target not in allowed:
                return json_response(start_response, {"detail": "unsupported status"}, status="400 Bad Request")
            Play.objects.filter(pk=play.pk).update(status=target)
            return json_response(start_response, db_state())
        return django_app(environ, start_response)

    class Server(ThreadingMixIn, WSGIServer):
        daemon_threads = True

    print("ASSISTANT_SEED " + json.dumps({
        "password": PASSWORD,
        "user": {"id": owner.pk, "username": owner.username},
        "play": play.pk,
        "episode": ep.pk,
        "scene": scene.pk,
        "old_shot": shot.pk,
        "script": script.pk,
        "new_text": NEW_TEXT,
    }, ensure_ascii=False), flush=True)
    with make_server("127.0.0.1", port, debug_app, server_class=Server) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
