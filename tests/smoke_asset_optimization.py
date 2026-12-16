"""一次性 Django 后端：资产生成优化真实后端验收预置（预览/版本对比/批量生成/质检）。

用法：
  .venv/Scripts/python.exe -I tests/smoke_asset_optimization.py <backend-root> [port]

预置：
  - smoke_asset_owner（owner）/ smoke_asset_editor（editor）/ smoke_asset_viewer（viewer）
    / smoke_asset_stranger（非成员）/ smoke_asset_admin（平台管理员，非成员）
  - 供应商 + LLM/IMAGE/TTS 模型 + AgentConfig（生成快照与费用估算可用）
  - 剧 1「资产优化联调剧」：1 集 1 场 3 镜
      · 镜头 1：READY 图片 v2（metadata.quality 建议重做）+ SUPERSEDED v1；
        另有一条独立预览草稿资产行（shot=null，metadata.preview_of_shot=镜头1）
      · 镜头 2：无对白、无资产
      · 镜头 3：无对白、无资产，但有一条 RUNNING IMAGE_GEN 任务（批量 in_progress）
  - 剧 2「计费闸联调剧」：1 集 1 场 2 镜（有对白、无资产），用于钱包余额 0 时
    批量生成落入 skipped(billing_gate)
  - 剧 3「关闭配音联调剧」：gen_params.tts_enabled=false，1 集 1 场 1 镜（有对白），
    用于批量生成 skipped(tts_disabled)
  - dispatcher.send_task 打桩：只创建 TaskRecord，不投递 Celery/不执行生成

额外验收端点（仅本测试使用）：
  - GET  /__smoke__/db：用户/短剧/镜头/资产/任务/钱包余额与流水
  - POST /__smoke__/freeze {"play_id", "on": true|false, "reason"}：设置/清除冻结剧
  - POST /__smoke__/wallet {"balance"}：通过 wallet_service.adjust 调整属主钱包余额
    （写真实 adjust 流水，保持只追加流水链一致）
  - POST /__smoke__/preview-flag {"on": true|false}：运行时切换 ENABLE_ASSET_PREVIEW

启动时打印一行 ASSET_OPT_SEED JSON。
"""
import json
import os
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace
from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIServer, make_server

backend = Path(sys.argv[1]).resolve()
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8016
if not (backend / "manage.py").is_file():
    raise SystemExit("Backend path must contain manage.py")

PASSWORD = "Local-Asset-2026!"

with tempfile.TemporaryDirectory(prefix="shortplay-asset-opt-") as temp:
    os.environ.update({
        "DJANGO_SETTINGS_MODULE": "application.settings",
        "DEBUG": "true",
        "SECRET_KEY": "isolated-local-asset-smoke-2026-not-production",
        "ALLOWED_HOSTS": "127.0.0.1,localhost,testserver",
        "DATABASE_ENGINE": "django.db.backends.sqlite3",
        "DATABASE_NAME": str(Path(temp) / "smoke.sqlite3"),
        "AI_GATEWAY_STORE": "memory",
        "CELERY_BROKER_URL": "memory://",
        "CELERY_RESULT_BACKEND": "cache+memory://",
        "CELERY_TASK_ALWAYS_EAGER": "0",
        "DEPLOYMENT_MODE": "shared",
        "ENABLE_BILLING_HOLD": "true",
        "ENABLE_ASSET_PREVIEW": "true",
        "REGISTER_GRANT_POINTS": "1000",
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
    from apps.ai_gateway.models import AIModel, AIProvider, ModelType, ProviderType, ProviderVisibility
    from apps.billing.models import Wallet, WalletEntry
    from apps.billing.services import wallet as wallet_service
    from apps.creation.models import (
        AgentConfig, Asset, AssetStatus, AssetType, AuditMode, Episode, EpisodeStatus,
        MemberRole, MemberStatus, Play, PlayMember, PlayStatus, Scene, Shot, TaskRecord,
        TaskStatus, TaskType,
    )
    from apps.creation.pipeline import dispatcher as pipeline_dispatcher
    from apps.core.system.models import UserRole

    User = get_user_model()
    owner = User.objects.create_user(username="smoke_asset_owner", password=PASSWORD, role=UserRole.PRODUCER)
    editor = User.objects.create_user(username="smoke_asset_editor", password=PASSWORD, role=UserRole.PRODUCER)
    viewer = User.objects.create_user(username="smoke_asset_viewer", password=PASSWORD, role=UserRole.PRODUCER)
    stranger = User.objects.create_user(username="smoke_asset_stranger", password=PASSWORD, role=UserRole.PRODUCER)
    admin = User.objects.create_user(
        username="smoke_asset_admin", password=PASSWORD, role=UserRole.ADMIN, is_platform_admin=True,
    )

    provider = AIProvider.objects.create(
        name="Smoke Asset Provider", provider_type=ProviderType.LLM, adapter_type="openai",
        base_url="https://api.asset.example.com/v1", api_key_encrypted="sk-asset-secret",
        visibility=ProviderVisibility.PLATFORM,
    )
    llm = AIModel.objects.create(
        provider=provider, model_name="smoke-asset-llm", display_name="Smoke Asset LLM",
        model_type=ModelType.LLM, capabilities={"supports_tools": True},
    )
    image_model = AIModel.objects.create(
        provider=provider, model_name="smoke-asset-image", display_name="Smoke Asset Image",
        model_type=ModelType.IMAGE, capabilities={},
    )
    tts_model = AIModel.objects.create(
        provider=provider, model_name="smoke-asset-tts", display_name="Smoke Asset TTS",
        model_type=ModelType.TTS, capabilities={},
    )
    config = AgentConfig.objects.create(
        name="Smoke Asset Config", created_by=owner,
        llm_model=llm, assistant_model=llm, image_model=image_model, tts_model=tts_model,
    )

    def mk_play(title, episode_number=1, *, tts_enabled=True):
        play = Play.objects.create(
            title=title, created_by=owner, agent_config=config,
            status=PlayStatus.PAUSED_AT_SCRIPT, audit_mode=AuditMode.NONE, total_episodes=1,
            gen_params={"tts_enabled": tts_enabled},
        )
        PlayMember.objects.create(play=play, user=owner, role=MemberRole.OWNER, status=MemberStatus.ACTIVE)
        PlayMember.objects.create(play=play, user=editor, role=MemberRole.EDITOR, status=MemberStatus.ACTIVE)
        PlayMember.objects.create(play=play, user=viewer, role=MemberRole.VIEWER, status=MemberStatus.ACTIVE)
        ep = Episode.objects.create(
            play=play, episode_number=episode_number, title=f"第{episode_number}集 · 联调",
            status=EpisodeStatus.ASSET_GEN,
        )
        scene = Scene.objects.create(
            episode=ep, scene_number=1, location="总裁办公室", time_of_day="DAY",
            description="联调场景", mood="紧张",
        )
        return play, ep, scene

    # ── 剧 1：预览 / 对比 / 质检 / 批量三桶 ────────────────────────────────
    play1, ep1, scene1 = mk_play("资产优化联调剧")
    shot1 = Shot.objects.create(scene=scene1, shot_number=1, shot_type="MEDIUM",
                                visual_prompt="近景：女主推门而入", dialogue="顾承泽：你签还是不签？",
                                duration_estimate=3)
    shot2 = Shot.objects.create(scene=scene1, shot_number=2, shot_type="FAR",
                                visual_prompt="远景：办公室全景", dialogue="",
                                duration_estimate=3)
    shot3 = Shot.objects.create(scene=scene1, shot_number=3, shot_type="CLOSE",
                                visual_prompt="特写：合同落笔", dialogue="",
                                duration_estimate=3)

    # 同位置 v1（READY 后被 v2 自动 SUPERSEDED）+ v2（READY，带质检结论）
    img_v1 = Asset.objects.create(
        play=play1, episode=ep1, scene=scene1, shot=shot1,
        asset_type=AssetType.IMAGE, status=AssetStatus.READY,
        artifact_url="", prompt="总裁办公室，远景构图", ai_model="smoke-asset-image",
        parameters={"size": "1024x1024"}, cost="0.100000", metadata={},
    )
    quality = {
        "skipped": False,
        "needs_regeneration": True,
        "analysis": {"issues": ["人物站位偏离画面中心"], "text": "构图偏斜，主体偏左"},
        "comparison": {"consistency": 0.72, "mismatches": ["女主站位与剧本要求不符"]},
        "suggestions": {"suggestions": ["调整人物站位"], "prompt_patch": "人物居中构图"},
    }
    img_v2 = Asset.objects.create(
        play=play1, episode=ep1, scene=scene1, shot=shot1,
        asset_type=AssetType.IMAGE, status=AssetStatus.READY,
        artifact_url="", prompt="总裁办公室，近景构图", ai_model="smoke-asset-image",
        parameters={"size": "1024x1024"}, cost="0.250000",
        metadata={"quality": {**quality, "asset_id": None}},
    )
    # 回填 asset_id（前端不依赖，但让种子贴近真实写入形态）
    img_v2.metadata["quality"]["asset_id"] = img_v2.pk
    Asset.objects.filter(pk=img_v2.pk).update(metadata=img_v2.metadata)

    # 独立预览草稿行：shot=null，按 metadata.preview_of_shot 关联镜头 1
    preview_asset = Asset.objects.create(
        play=play1, episode=None, scene=None, shot=None, character=None,
        asset_type=AssetType.IMAGE, status=AssetStatus.READY,
        artifact_url="", prompt=shot1.visual_prompt, ai_model="smoke-asset-image",
        parameters={"size": "512x512", "quality": "low"}, cost="0.020000",
        metadata={
            "preview": True, "preview_of_shot": shot1.pk, "preview_size": "512x512",
            "media_validated": False, "cost_basis": "preview_low_res",
        },
    )
    # 镜头 3 在跑图片任务：批量生成应归 skipped(in_progress)
    running = TaskRecord.objects.create(
        play=play1, episode=ep1, scene=scene1, shot=shot3,
        task_type=TaskType.IMAGE_GEN, status=TaskStatus.RUNNING,
    )

    # ── 剧 2：计费闸（钱包余额 0 时批量全部 skipped billing_gate）──────────
    play2, ep2, scene2 = mk_play("计费闸联调剧")
    p2s1 = Shot.objects.create(scene=scene2, shot_number=1, shot_type="MEDIUM",
                               visual_prompt="近景", dialogue="台词一", duration_estimate=3)
    p2s2 = Shot.objects.create(scene=scene2, shot_number=2, shot_type="FAR",
                               visual_prompt="远景", dialogue="台词二", duration_estimate=3)

    # ── 剧 3：剧级关闭配音（批量 AUDIO → skipped tts_disabled）────────────────
    play3, ep3, scene3 = mk_play("关闭配音联调剧", tts_enabled=False)
    p3s1 = Shot.objects.create(scene=scene3, shot_number=1, shot_type="MEDIUM",
                               visual_prompt="近景", dialogue="关闭配音时的台词", duration_estimate=3)

    # 不投递 Celery：只保留真实 TaskRecord 创建与计费闸语义
    pipeline_dispatcher.send_task = lambda *args, **kwargs: SimpleNamespace(id="smoke-inline")

    owner_wallet, _ = Wallet.objects.get_or_create(user=owner)
    wallet_default = owner_wallet.balance

    def db_state():
        all_plays = [play1, play2, play3]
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
                {
                    "id": p.pk, "title": p.title, "frozen_reason": p.frozen_reason,
                    "gen_params": p.gen_params,
                    "episode_id": ep.pk, "scene_id": sc.pk,
                    "shots": list(Shot.objects.filter(scene=sc).order_by("shot_number").values(
                        "id", "shot_number", "visual_prompt", "dialogue", "current_image_asset_id")),
                }
                for p, ep, sc in ((play1, ep1, scene1), (play2, ep2, scene2), (play3, ep3, scene3))
            ],
            "assets": list(Asset.objects.filter(play__in=all_plays).order_by("id").values(
                "id", "play_id", "episode_id", "scene_id", "shot_id", "asset_type",
                "version", "status", "cost", "prompt", "metadata",
            )),
            "tasks": list(TaskRecord.objects.filter(play__in=all_plays).order_by("id").values(
                "id", "play_id", "shot_id", "task_type", "status", "input_summary", "error_message",
            )),
            "wallet": Wallet.objects.get(user=owner).balance,
            "wallet_entries": list(WalletEntry.objects.filter(wallet__user=owner).order_by("id").values(
                "id", "type", "status", "amount", "balance_after", "ref_kind", "ref_id", "note",
            )),
            "ids": {
                "play1": play1.pk, "episode1": ep1.pk, "scene1": scene1.pk,
                "shot1": shot1.pk, "shot2": shot2.pk, "shot3": shot3.pk,
                "image_v1": img_v1.pk, "image_v2": img_v2.pk, "preview_asset": preview_asset.pk,
                "running_task": running.pk,
                "play2": play2.pk, "episode2": ep2.pk, "scene2": scene2.pk,
                "p2s1": p2s1.pk, "p2s2": p2s2.pk,
                "play3": play3.pk, "episode3": ep3.pk, "scene3": scene3.pk, "p3s1": p3s1.pk,
            },
        }

    def read_json(environ):
        length = int(environ.get("CONTENT_LENGTH") or 0)
        raw = environ["wsgi.input"].read(length) if length else b"{}"
        try:
            return json.loads(raw or b"{}")
        except ValueError:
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
        if path == "/__smoke__/freeze" and method == "POST":
            body = read_json(environ)
            target = Play.objects.get(pk=body["play_id"])
            target.frozen_reason = (body.get("reason") or "验收冻结") if body.get("on") else ""
            target.save(update_fields=["frozen_reason"])
            return json_response(start_response, {"play_id": target.pk, "frozen_reason": target.frozen_reason})
        if path == "/__smoke__/wallet" and method == "POST":
            body = read_json(environ)
            wallet = Wallet.objects.get(user=owner)
            target = int(body.get("balance", 0))
            delta = target - wallet.balance
            if delta:
                wallet_service.adjust(owner, delta, note="smoke set balance")
            wallet.refresh_from_db()
            return json_response(start_response, {"balance": wallet.balance})
        if path == "/__smoke__/preview-flag" and method == "POST":
            body = read_json(environ)
            settings.ENABLE_ASSET_PREVIEW = bool(body.get("on"))
            return json_response(start_response, {"enabled": settings.ENABLE_ASSET_PREVIEW})
        return django_app(environ, start_response)

    class Server(ThreadingMixIn, WSGIServer):
        daemon_threads = True

    print("ASSET_OPT_SEED " + json.dumps({
        "password": PASSWORD,
        "user": {"id": owner.pk, "username": owner.username},
        "editor": {"id": editor.pk, "username": editor.username},
        "viewer": {"id": viewer.pk, "username": viewer.username},
        "stranger": {"id": stranger.pk, "username": stranger.username},
        "admin": {"id": admin.pk, "username": admin.username},
        "play1": play1.pk, "episode1": ep1.pk, "scene1": scene1.pk,
        "shot1": shot1.pk, "shot2": shot2.pk, "shot3": shot3.pk,
        "image_v1": img_v1.pk, "image_v2": img_v2.pk, "preview_asset": preview_asset.pk,
        "play2": play2.pk, "episode2": ep2.pk, "scene2": scene2.pk,
        "play3": play3.pk, "episode3": ep3.pk, "scene3": scene3.pk,
        "wallet_default": wallet_default,
    }, ensure_ascii=False), flush=True)
    with make_server("127.0.0.1", port, debug_app, server_class=Server) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
