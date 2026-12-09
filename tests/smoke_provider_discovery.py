"""一次性 Django 后端：为「供应商模型发现」冒烟预置供应商。

不碰真实数据库、不派发 Celery。用法：
  <backend-python> -I tests/smoke_provider_discovery.py <backend-root> [port]

预置：
  - admin 账号 smoke_admin（模型发现端点是 IsAdminOnly）
  - 一个 LLM 供应商，base_url 指向本机假 OpenAI 端点 /fake-openai/v1（验证 live 实时拉取）
  - 一个可灵供应商（无标准列表端点，验证 static 内置清单）
同一 WSGI 应用额外挂 /fake-openai/v1/models，返回固定模型列表。
"""
import json
import os
import sys
import tempfile
from pathlib import Path
from wsgiref.simple_server import WSGIServer, make_server
from socketserver import ThreadingMixIn

backend = Path(sys.argv[1]).resolve()
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8000
if not (backend / "manage.py").is_file():
    raise SystemExit("Backend path must contain manage.py")

with tempfile.TemporaryDirectory(prefix="shortplay-discovery-") as temp:
    os.environ.update({
        "DJANGO_SETTINGS_MODULE": "application.settings",
        "DEBUG": "true",
        "SECRET_KEY": "isolated-local-smoke-test-not-a-production-secret-2026",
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

    dispatcher.send_task = lambda *a, **kw: type("T", (), {"id": "smoke-discovery"})()

    User = get_user_model()
    admin = User.objects.create_user(username="smoke_admin", password="Local-Smoke-2026!", role="admin",
                                     is_platform_admin=True)

    # LLM：base_url 指向本机假端点 → 实时拉取走 live
    llm = AIProvider.objects.create(
        name="假 OpenAI 供应商", provider_type="LLM", adapter_type="custom_openai",
        base_url=f"http://127.0.0.1:{port}/fake-openai/v1", api_key_encrypted="sk-fake",
        is_active=True,
    )
    # 可灵：无标准列表端点 → static 内置清单
    kling = AIProvider.objects.create(
        name="可灵供应商", provider_type="VIDEO", adapter_type="kling",
        base_url="http://127.0.0.1:9", api_key_encrypted="ak:sk", is_active=True,
    )
    # 预置一个已导入模型，验证 existing 标记与幂等跳过
    AIModel.objects.create(
        provider=llm, model_name="fake-gpt-4o", display_name="Fake GPT-4o", model_type="LLM",
        capabilities={}, cost_config={}, is_active=True,
    )
    # 供 ModelSelector 断言用：能打开一个 AgentConfig 编辑器
    AgentConfig.objects.create(name="隔离发现配方", description="模型发现冒烟用", created_by=admin)

    from django.core.wsgi import get_wsgi_application

    class Server(ThreadingMixIn, WSGIServer):
        daemon_threads = True

    django_app = get_wsgi_application()
    FAKE_MODELS = [
        {"id": "fake-gpt-4o", "object": "model"},
        # 显式元数据正例（badges 3.6）：上下文 + 视觉 + 供应商侧免费
        {"id": "fake-gpt-4o-mini", "object": "model",
         "context_length": 128000,
         "architecture": {"input_modalities": ["text", "image"], "output_modalities": ["text"]},
         "pricing": {"prompt": "0", "completion": "0"}},
        # 缺省元数据负例：不得推断免费/上下文
        {"id": "fake-deepseek-v3", "object": "model"},
    ]

    def app(environ, start_response):
        """假 OpenAI 兼容端点：GET /fake-openai/v1/models → {data:[{id}]}。"""
        if environ.get("PATH_INFO", "").startswith("/fake-openai/"):
            if environ.get("REQUEST_METHOD") == "GET" and environ["PATH_INFO"].endswith("/models"):
                body = json.dumps({"object": "list", "data": FAKE_MODELS}).encode()
                start_response("200 OK", [("Content-Type", "application/json"),
                                          ("Content-Length", str(len(body)))])
                return [body]
            start_response("404 Not Found", [("Content-Type", "text/plain")])
            return [b"not found"]
        return django_app(environ, start_response)

    print("DISCOVERY_SEED " + json.dumps({
        "user": {"id": admin.pk, "username": "smoke_admin", "password": "Local-Smoke-2026!"},
        "llmProvider": llm.pk, "klingProvider": kling.pk,
        "liveModels": [m["id"] for m in FAKE_MODELS],
        "alreadyImported": ["fake-gpt-4o"],
    }), flush=True)
    with make_server("127.0.0.1", port, app, server_class=Server) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
