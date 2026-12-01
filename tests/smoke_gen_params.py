"""一次性 Django 后端：为「创作参数（Play.gen_params）」冒烟预置可创作模型。

不碰真实数据库、不派发 Celery。用法：
  <backend-python> -I tests/smoke_gen_params.py <backend-root> [port]

预置：
  - producer 账号 smoke_owner
  - AIProvider + 两个带 capabilities.gen_params 的 IMAGE/VIDEO 模型（创作端点只返回这些）
  - 一个不带 gen_params 的 LLM 模型（不应出现在创作端点）
启动后打印一行 JSON，含账号与模型选项，供浏览器脚本读取。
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

with tempfile.TemporaryDirectory(prefix="shortplay-genparams-") as temp:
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
    from apps.ai_gateway.models import AIModel, AIProvider
    from apps.creation.pipeline import dispatcher

    dispatcher.send_task = lambda *a, **kw: type("T", (), {"id": "smoke-genparams"})()

    User = get_user_model()
    owner = User.objects.create_user(username="smoke_owner", password="Local-Smoke-2026!", role="producer")
    # 完整表单必须选配方（agent_config_id 必填），否则无法提交
    from apps.creation.models import AgentConfig
    AgentConfig.objects.create(name="隔离冒烟配方", description="gen_params 冒烟用", created_by=owner, is_template=True)
    provider = AIProvider.objects.create(
        name="隔离供应商", provider_type="IMAGE", adapter_type="custom_openai_image",
        base_url="http://127.0.0.1:9", api_key_encrypted="x", is_active=True,
    )
    image_gp = {
        "create_types": ["文生短剧", "图生短剧"],
        "styles": ["电影感", "写实"],
        "aspects": ["16:9", "9:16"],
        "durations": ["1-2 分钟", "3-5 分钟"],
        "count": 4,
    }
    video_gp = {
        "create_types": ["文生短剧"],
        "styles": ["动漫"],
        "aspects": ["9:16"],
        "durations": ["1-2 分钟"],
        "count": 2,
    }
    AIModel.objects.create(
        provider=provider, model_name="sd-xl", display_name="SD-XL 隔离版", model_type="IMAGE",
        capabilities={"gen_params": image_gp}, is_active=True, cost_config={"unit": 0.2, "currency": "CNY"},
    )
    AIModel.objects.create(
        provider=provider, model_name="kling-v1", display_name="Kling 隔离版", model_type="VIDEO",
        capabilities={"gen_params": video_gp}, is_active=True,
    )
    # 不应出现在创作端点：无 gen_params 的 LLM
    AIModel.objects.create(
        provider=provider, model_name="deepseek-v3", display_name="DeepSeek 隔离版", model_type="LLM",
        capabilities={"supports_tools": True}, is_active=True,
    )

    from django.core.wsgi import get_wsgi_application

    class Server(ThreadingMixIn, WSGIServer):
        daemon_threads = True

    print("GENPARAMS_SEED " + json.dumps({
        "user": {"id": owner.pk, "username": "smoke_owner", "password": "Local-Smoke-2026!"},
        "image": {"display_name": "SD-XL 隔离版", "gen_params": image_gp},
        "video": {"display_name": "Kling 隔离版", "gen_params": video_gp},
    }, ensure_ascii=False), flush=True)
    with make_server("127.0.0.1", port, get_wsgi_application(), server_class=Server) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
