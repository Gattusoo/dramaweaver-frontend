"""一次性 Django 后端：供应商模型管理真实后端验收预置（change frontend-provider-model-management）。

不碰真实数据库、不派发 Celery、不触发付费生成。用法：
  <backend-python> -I tests/smoke_provider_management.py <backend-root> [port]

预置：
  - smoke_admin（平台管理员）、smoke_owner（普通用户，custom 供应商属主）
  - LLM 平台供应商：base_url 指向本机假 OpenAI 端点（验证 live 发现 + provider_test 真实 HTTP）
      * fake-gpt-4o（已导入，验证 existing_models / 幂等跳过 / 冲突）
      * ref-model（被 AgentConfig.llm_model 引用，验证删除保护 references）
  - IMAGE 平台供应商 + 模型（验证 requires_confirm 在真实调用前返回）
  - custom 供应商（smoke_owner 属主，无模型 → no_model_for_provider_type；IsAdminOnly 403 证据）
同一 WSGI 应用额外挂 /fake-openai/v1/models 与 /fake-openai/v1/chat/completions。
"""
import json
import os
import sys
import tempfile
from pathlib import Path
from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIServer, make_server

backend = Path(sys.argv[1]).resolve()
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8016
if not (backend / "manage.py").is_file():
    raise SystemExit("Backend path must contain manage.py")

PASSWORD = "Local-ProviderMgmt-2026!"

with tempfile.TemporaryDirectory(prefix="shortplay-provider-mgmt-") as temp:
    os.environ.update({
        "DJANGO_SETTINGS_MODULE": "application.settings",
        "DEBUG": "true",
        "SECRET_KEY": "isolated-local-provider-mgmt-smoke-2026-not-production",
        "ALLOWED_HOSTS": "127.0.0.1,localhost,testserver",
        "DATABASE_ENGINE": "django.db.backends.sqlite3",
        "DATABASE_NAME": str(Path(temp) / "smoke.sqlite3"),
        "AI_GATEWAY_STORE": "memory",
        "AI_GATEWAY_ALLOW_LOCAL_BASE_URL": "true",
        "SAFE_FETCH_ALLOWED_HOSTS": "127.0.0.1",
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
    from apps.ai_gateway.models import AIModel, AIProvider
    from apps.creation.models import AgentConfig
    from apps.creation.pipeline import dispatcher

    dispatcher.send_task = lambda *a, **kw: type("T", (), {"id": "smoke-provider-mgmt"})()

    User = get_user_model()
    admin = User.objects.create_user(username="smoke_admin", password=PASSWORD, is_platform_admin=True)
    owner = User.objects.create_user(username="smoke_owner", password=PASSWORD, is_platform_admin=False)

    # LLM 平台供应商：live 发现 + 真实 HTTP 测试都走本机假 OpenAI 端点
    # adapter_type=openai（默认协议 openai_chat）才能复现「聚合目录跨族模型导入需显式 api_protocol」
    llm = AIProvider.objects.create(
        name="隔离 LLM 供应商", provider_type="LLM", adapter_type="openai",
        base_url=f"http://127.0.0.1:{port}/fake-openai/v1", api_key_encrypted="sk-fake",
        is_active=True, priority=1,
    )
    imported = AIModel.objects.create(
        provider=llm, model_name="fake-gpt-4o", display_name="Fake GPT-4o", model_type="LLM",
        capabilities={}, cost_config={}, is_active=True,
    )
    referenced = AIModel.objects.create(
        provider=llm, model_name="ref-model", display_name="Referenced Model", model_type="LLM",
        capabilities={}, cost_config={}, is_active=True,
    )
    AgentConfig.objects.create(name="隔离引用配方", description="删除保护用", created_by=admin, llm_model=referenced)

    # IMAGE 平台供应商：requires_confirm 在真实调用前返回
    image = AIProvider.objects.create(
        name="隔离图像供应商", provider_type="IMAGE", adapter_type="custom_openai_image",
        base_url="http://127.0.0.1:9/v1", api_key_encrypted="sk-fake", is_active=True, priority=1,
    )
    image_model = AIModel.objects.create(
        provider=image, model_name="fake-image-1", display_name="Fake Image 1", model_type="IMAGE",
        capabilities={}, cost_config={}, is_active=True,
    )

    # custom 供应商（owner 属主，无模型）：验证 no_model 引导 + custom 属主自助 403 缺口
    custom = AIProvider.objects.create(
        name="属主自定义供应商", provider_type="LLM", adapter_type="custom_openai",
        base_url="https://api.example.com/v1", visibility="custom", created_by=owner,
        is_active=True, priority=9,
    )

    from django.core.wsgi import get_wsgi_application

    class Server(ThreadingMixIn, WSGIServer):
        daemon_threads = True

    django_app = get_wsgi_application()
    LIVE_MODELS = [
        {"id": "fake-gpt-4o", "object": "model"},
        {"id": "fake-gpt-4o-mini", "object": "model"},
        {"id": "fake-image-1", "object": "model"},
        {"id": "mystery-model-x", "object": "model"},
    ]
    CHAT_RESPONSE = {
        "id": "chatcmpl-smoke",
        "object": "chat.completion",
        "created": 1700000000,
        "model": "fake-gpt-4o-mini",
        "choices": [{"index": 0, "message": {"role": "assistant", "content": "pong"}, "finish_reason": "stop"}],
        "usage": {"prompt_tokens": 3, "completion_tokens": 1, "total_tokens": 4},
    }

    def json_response(start_response, payload, status="200 OK"):
        body = json.dumps(payload).encode()
        start_response(status, [("Content-Type", "application/json"), ("Content-Length", str(len(body)))])
        return [body]

    def app(environ, start_response):
        """假 OpenAI 兼容端点：GET /models（live 发现）+ POST /chat/completions（provider_test）。"""
        path = environ.get("PATH_INFO", "")
        if path.startswith("/fake-openai/"):
            if environ.get("REQUEST_METHOD") == "GET" and path.endswith("/models"):
                return json_response(start_response, {"object": "list", "data": LIVE_MODELS})
            if environ.get("REQUEST_METHOD") == "POST" and path.endswith("/chat/completions"):
                return json_response(start_response, CHAT_RESPONSE)
            start_response("404 Not Found", [("Content-Type", "text/plain")])
            return [b"not found"]
        return django_app(environ, start_response)

    print("PROVIDER_MGMT_SEED " + json.dumps({
        "password": PASSWORD,
        "users": {
            "admin": {"id": admin.pk, "username": "smoke_admin"},
            "owner": {"id": owner.pk, "username": "smoke_owner"},
        },
        "providers": {
            "llm": llm.pk, "image": image.pk, "custom": custom.pk,
        },
        "models": {
            "imported": imported.pk, "referenced": referenced.pk, "image": image_model.pk,
        },
        "liveModels": [m["id"] for m in LIVE_MODELS],
        "config": {"referenced": AgentConfig.objects.get(name="隔离引用配方").pk},
    }), flush=True)
    with make_server("127.0.0.1", port, app, server_class=Server) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
