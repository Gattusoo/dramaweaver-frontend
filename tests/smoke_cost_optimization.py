"""一次性 Django 后端：成本优化前端消费真实后端验收预置（月度报告 + 助手多级模型）。

用法：
  .venv/Scripts/python.exe -I tests/smoke_cost_optimization.py <backend-root> [port]

预置：
  - smoke_cost_owner（普通用户）/ smoke_cost_admin（平台管理员）
  - 平台 LLM 供应商 + 3 个 LLM 模型（2 个 supports_tools、1 个无工具摘要模型）+ 1 个停用 LLM；
    另 1 个停用供应商 + 1 个启用 LLM（供应商停用时档位不可选/保存 400）；
    IMAGE 供应商 + 1 个 IMAGE 模型
  - smoke_cost_owner 的配方「成本优化联调配方」（初始 assistant_models={}）
  - CostRecord（当月）：4 条 3 个模型 —— tool-a 0.30+0.20、tool-b 0.15、summary 0.05
      → total_calls=4, total_cost=0.70, avg_cost_per_call=0.175
    历史月 2020-02：1 条 smoke-cost-legacy 0.20
  - SmartCache：4 条（当月命中 7+3=10；旧缓存 last_hit_at=2020-02 命中 5；从未命中 1 条）
      → 当月 entries=4（全局口径）、hit_count=10、hit_rate=0.7143（10/(10+4)）
      → 2020-02 entries=4（全局）、hit_count=5、hit_rate=0.8333
  - AssistantProposal（当月 EPISODE_SCRIPT + payload.batch_info）：2 批 / 8 镜 → 节省 6 次 / 6×0.175=1.05
    历史月 2020-02：1 批 / 3 镜 → 节省 2 次 / 2×0.2=0.4
    另含非 EPISODE_SCRIPT 与 batch=false 的干扰提案（必须被报告忽略）

额外验收端点（仅本测试使用）：GET /__smoke__/db（当前月/历史月统计原始行）。
启动时打印一行 COST_OPT_SEED JSON。
"""
import json
import os
import sys
import tempfile
from datetime import datetime
from decimal import Decimal
from pathlib import Path
from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIServer, make_server

backend = Path(sys.argv[1]).resolve()
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8018
if not (backend / "manage.py").is_file():
    raise SystemExit("Backend path must contain manage.py")

PASSWORD = "Local-Cost-2026!"

with tempfile.TemporaryDirectory(prefix="shortplay-cost-opt-") as temp:
    os.environ.update({
        "DJANGO_SETTINGS_MODULE": "application.settings",
        "DEBUG": "true",
        "SECRET_KEY": "isolated-local-cost-smoke-2026-not-production",
        "ALLOWED_HOSTS": "127.0.0.1,localhost,testserver",
        "DATABASE_ENGINE": "django.db.backends.sqlite3",
        "DATABASE_NAME": str(Path(temp) / "smoke.sqlite3"),
        "AI_GATEWAY_STORE": "memory",
        "CELERY_BROKER_URL": "memory://",
        "CELERY_RESULT_BACKEND": "cache+memory://",
        "CELERY_TASK_ALWAYS_EAGER": "0",
        "DEPLOYMENT_MODE": "shared",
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
    from apps.ai_gateway.models import (
        AIModel, AIProvider, CostRecord, ModelType, ProviderType, ProviderVisibility, SmartCache,
    )
    from apps.core.system.models import UserRole
    from apps.creation.models import AgentConfig, AssistantProposal, AssistantSession, Play

    User = get_user_model()
    owner = User.objects.create_user(
        username="smoke_cost_owner", password=PASSWORD, role=UserRole.PRODUCER,
    )
    admin = User.objects.create_user(
        username="smoke_cost_admin", password=PASSWORD, role=UserRole.ADMIN, is_platform_admin=True,
    )

    llm_provider = AIProvider.objects.create(
        name="Smoke Cost LLM", provider_type=ProviderType.LLM, adapter_type="openai",
        base_url="https://api.cost.example.com/v1", api_key_encrypted="sk-cost-secret",
        visibility=ProviderVisibility.PLATFORM, is_active=True,
    )
    image_provider = AIProvider.objects.create(
        name="Smoke Cost Image", provider_type=ProviderType.IMAGE, adapter_type="openai",
        base_url="https://api.cost-image.example.com/v1", api_key_encrypted="sk-cost-image",
        visibility=ProviderVisibility.PLATFORM, is_active=True,
    )
    tool_caps = {"supports_tools": True}
    tool_a = AIModel.objects.create(
        provider=llm_provider, model_name="smoke-cost-tool-a", display_name="Smoke Tool A",
        model_type=ModelType.LLM, capabilities=tool_caps,
    )
    tool_b = AIModel.objects.create(
        provider=llm_provider, model_name="smoke-cost-tool-b", display_name="Smoke Tool B",
        model_type=ModelType.LLM, capabilities=tool_caps,
    )
    summary = AIModel.objects.create(
        provider=llm_provider, model_name="smoke-cost-summary", display_name="Smoke Summary",
        model_type=ModelType.LLM, capabilities={},
    )
    inactive_llm = AIModel.objects.create(
        provider=llm_provider, model_name="smoke-cost-inactive", display_name="Smoke Inactive",
        model_type=ModelType.LLM, capabilities=tool_caps, is_active=False,
    )
    image_model = AIModel.objects.create(
        provider=image_provider, model_name="smoke-cost-image", display_name="Smoke Image",
        model_type=ModelType.IMAGE, capabilities={},
    )
    off_provider = AIProvider.objects.create(
        name="Smoke Cost Off Provider", provider_type=ProviderType.LLM, adapter_type="openai",
        base_url="https://api.cost-off.example.com/v1", api_key_encrypted="sk-cost-off",
        visibility=ProviderVisibility.PLATFORM, is_active=False,
    )
    provider_off_model = AIModel.objects.create(
        provider=off_provider, model_name="smoke-cost-provider-off", display_name="Smoke Provider Off",
        model_type=ModelType.LLM, capabilities=tool_caps,
    )

    config = AgentConfig.objects.create(
        name="成本优化联调配方", description="成本优化前端消费真实后端验收",
        created_by=owner, llm_model=tool_a, assistant_model=tool_a, image_model=image_model,
        assistant_models={},
    )

    play = Play.objects.create(title="成本优化联调剧", synopsis="月度报告真实后端验收", created_by=owner)
    session = AssistantSession.objects.create(play=play, user=owner, title="成本优化报告联调会话")

    now = timezone.now()
    current_month = now.strftime("%Y-%m")
    old_dt = now.replace(year=2020, month=2, day=15, hour=12, minute=0, second=0, microsecond=0)
    old_hit_dt = now.replace(year=2020, month=2, day=10, hour=12, minute=0, second=0, microsecond=0)

    def mk_cost(model, amount, provider=None):
        return CostRecord.objects.create(
            play=play, provider=provider or llm_provider, model=model,
            provider_type=ProviderType.LLM,
            usage={}, unit_cost=Decimal("0.10000000"), total_cost=Decimal(amount),
        )

    mk_cost("smoke-cost-tool-a", "0.30")
    mk_cost("smoke-cost-tool-a", "0.20")
    mk_cost("smoke-cost-tool-b", "0.15")
    mk_cost("smoke-cost-summary", "0.05")
    legacy = mk_cost("smoke-cost-legacy", "0.20")
    CostRecord.objects.filter(pk=legacy.pk).update(created_at=old_dt)

    SmartCache.objects.create(
        model_id=tool_a.pk, model_name="smoke-cost-tool-a", cache_key="cur-hit-1",
        payload_digest="", cache_value={}, hit_count=7, last_hit_at=now,
    )
    SmartCache.objects.create(
        model_id=tool_b.pk, model_name="smoke-cost-tool-b", cache_key="cur-hit-2",
        payload_digest="", cache_value={}, hit_count=3, last_hit_at=now,
    )
    SmartCache.objects.create(
        model_id=summary.pk, model_name="smoke-cost-summary", cache_key="old-hit",
        payload_digest="", cache_value={}, hit_count=5, last_hit_at=old_hit_dt,
    )
    SmartCache.objects.create(
        model_id=summary.pk, model_name="smoke-cost-summary", cache_key="never-hit",
        payload_digest="", cache_value={}, hit_count=0, last_hit_at=None,
    )

    current_prop = AssistantProposal.objects.create(
        session=session, play=play, kind="EPISODE_SCRIPT", status="PENDING",
        payload={"batch_info": {"batch": True, "batch_count": 2, "batch_shot_count": 8}},
        summary="批量生成 2 批 8 镜",
    )
    # 干扰 1：非 EPISODE_SCRIPT 即使带 batch_info 也不计入
    AssistantProposal.objects.create(
        session=session, play=play, kind="OUTLINE", status="PENDING",
        payload={"batch_info": {"batch": True, "batch_count": 9, "batch_shot_count": 90}},
        summary="非分集提案干扰",
    )
    # 干扰 2：batch=false 不计入
    AssistantProposal.objects.create(
        session=session, play=play, kind="EPISODE_SCRIPT", status="PENDING",
        payload={"batch_info": {"batch": False, "batch_count": 5, "batch_shot_count": 50}},
        summary="非批量提案干扰",
    )
    old_prop = AssistantProposal.objects.create(
        session=session, play=play, kind="EPISODE_SCRIPT", status="PENDING",
        payload={"batch_info": {"batch": True, "batch_count": 1, "batch_shot_count": 3}},
        summary="历史月批量提案",
    )
    AssistantProposal.objects.filter(pk=old_prop.pk).update(created_at=old_dt)

    def db_state():
        return {
            "current_month": current_month,
            "users": {
                "owner": {"id": owner.pk, "username": owner.username, "is_platform_admin": owner.is_platform_admin},
                "admin": {"id": admin.pk, "username": admin.username, "is_platform_admin": admin.is_platform_admin},
            },
            "config": {
                "id": config.pk, "name": config.name, "created_by": config.created_by_id,
                "assistant_models": config.assistant_models,
            },
            "llm_provider_id": llm_provider.pk,
            "models": {
                "tool_a": {"id": tool_a.pk, "display_name": tool_a.display_name},
                "tool_b": {"id": tool_b.pk, "display_name": tool_b.display_name},
                "summary": {"id": summary.pk, "display_name": summary.display_name},
                "inactive_llm": {"id": inactive_llm.pk, "display_name": inactive_llm.display_name},
                "provider_off": {"id": provider_off_model.pk, "display_name": provider_off_model.display_name},
                "image": {"id": image_model.pk, "display_name": image_model.display_name},
            },
            "cost_records": list(CostRecord.objects.order_by("id").values(
                "id", "model", "total_cost", "created_at",
            )),
            "smart_caches": list(SmartCache.objects.order_by("id").values(
                "id", "cache_key", "hit_count", "last_hit_at",
            )),
            "proposals": list(AssistantProposal.objects.order_by("id").values(
                "id", "kind", "payload", "created_at",
            )),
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

    seed_payload = {
        "password": PASSWORD,
        "current_month": current_month,
        "users": db_state()["users"],
        "config": db_state()["config"],
        "models": db_state()["models"],
        "current_proposal": current_prop.pk,
        "legacy_cost_record": legacy.pk,
    }
    print("COST_OPT_SEED " + json.dumps(seed_payload, ensure_ascii=False), flush=True)
    with make_server("127.0.0.1", port, debug_app, server_class=Server) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
