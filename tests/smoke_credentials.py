"""一次性 Django 后端：用户凭证/自定义供应商真实后端验收预置。

用法：
  .venv/Scripts/python.exe -I tests/smoke_credentials.py <backend-root> [port]

预置：
  - smoke_cred_owner / smoke_cred_other / smoke_cred_admin（平台管理员）
  - 平台供应商（platform，带平台 Key）+ owner/other 各自的自定义供应商（custom）
  - 本机 fake 供应商端点：/fake-provider/ 200、/fake-unauthorized/ 401（供 verify 成功/失败）
  - owner 两条凭证（一条指向 fake 200，一条指向 fake 401），other 一条
  - 平台/owner custom/other custom 各一个 AIModel，供「配方引用他人私有模型」验收

额外验收端点（仅测试）：
  - GET  /__smoke__/db：用户、供应商、凭证（只含 key_last4 与密文是否含明文）、配方
  - POST /__smoke__/annotate：调用真实 annotate_chain_with_source，返回 source/price_points
  - POST /__smoke__/gateway-call：用生产 AIGateway(store=get_store(), adapter_factory=fake)
    发起真实 LLM 调用（不触网/不付费生成），返回结果与队列剩余 service_fee 事件数
启动时打印一行 CRED_SEED JSON（含明文 Key 仅供断言「从不回显」）。
"""
import json
import os
import sys
import tempfile
from pathlib import Path
from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIServer, make_server

backend = Path(sys.argv[1]).resolve()
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8013
if not (backend / "manage.py").is_file():
    raise SystemExit("Backend path must contain manage.py")

PASSWORD = "Local-Cred-2026!"
PLAIN_OWNER_MAIN = "sk-owner-main-9f3c"
PLAIN_OWNER_FAIL = "sk-owner-fail-bad0"
PLAIN_OWNER_NEW = "sk-owner-new-7777"
PLAIN_OWNER_API = "sk-owner-api-5555"
PLAIN_OTHER = "sk-other-0001"

with tempfile.TemporaryDirectory(prefix="shortplay-cred-") as temp:
    os.environ.update({
        "DJANGO_SETTINGS_MODULE": "application.settings",
        "DEBUG": "true",
        "SECRET_KEY": "isolated-local-cred-smoke-2026-not-production",
        "ALLOWED_HOSTS": "127.0.0.1,localhost,testserver",
        "DATABASE_ENGINE": "django.db.backends.sqlite3",
        "DATABASE_NAME": str(Path(temp) / "smoke.sqlite3"),
        "AI_GATEWAY_STORE": "memory",
        "CELERY_BROKER_URL": "memory://",
        "CELERY_RESULT_BACKEND": "cache+memory://",
        "CELERY_TASK_ALWAYS_EAGER": "0",
        "DEPLOYMENT_MODE": "shared",
        # verify 用本机 fake 供应商端点（custom 行正常创建仍强制 https，仅种子绕过 serializer）
        "AI_GATEWAY_ALLOW_LOCAL_BASE_URL": "true",
        # safe_request 的 SAFE_FETCH_ALLOWED_HOSTS 白名单豁免公网校验（127.0.0.1 实测用）
        "SAFE_FETCH_ALLOWED_HOSTS": "127.0.0.1",
        "SERVICE_FEE_PER_CALL": "5",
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
    from apps.ai_gateway.models import (
        AIModel, AIProvider, ModelType, ProviderType, ProviderVisibility, UserProviderCredential,
    )
    from apps.creation.models import AgentConfig

    User = get_user_model()

    def mk_user(username, admin=False):
        return User.objects.create_user(username=username, password=PASSWORD, is_platform_admin=admin)

    owner = mk_user("smoke_cred_owner")
    other = mk_user("smoke_cred_other")
    admin = mk_user("smoke_cred_admin", admin=True)
    users = [owner, other, admin]

    platform = AIProvider.objects.create(
        name="Smoke Platform LLM", provider_type=ProviderType.LLM, adapter_type="openai",
        base_url="https://api.platform.example.com/v1", api_key_encrypted="sk-platform-secret",
        visibility=ProviderVisibility.PLATFORM,
    )
    owner_ok = AIProvider.objects.create(
        name="Owner Fake OK", provider_type=ProviderType.LLM, adapter_type="custom_openai",
        base_url=f"http://127.0.0.1:{port}/fake-provider/", visibility=ProviderVisibility.CUSTOM,
        created_by=owner,
    )
    owner_fail = AIProvider.objects.create(
        name="Owner Fake 401", provider_type=ProviderType.LLM, adapter_type="custom_openai",
        base_url=f"http://127.0.0.1:{port}/fake-unauthorized/", visibility=ProviderVisibility.CUSTOM,
        created_by=owner,
    )
    other_provider = AIProvider.objects.create(
        name="Other Private LLM", provider_type=ProviderType.LLM, adapter_type="custom_openai",
        base_url="https://api.other.example.com/v1", visibility=ProviderVisibility.CUSTOM,
        created_by=other,
    )

    # assistant_models 三档要求模型支持工具调用（supports_tools）
    tool_caps = {"supports_tools": True}
    platform_model = AIModel.objects.create(
        provider=platform, model_name="smoke-platform", display_name="Smoke Platform", model_type=ModelType.LLM,
        capabilities=tool_caps,
    )
    owner_model = AIModel.objects.create(
        provider=owner_ok, model_name="smoke-owner", display_name="Smoke Owner", model_type=ModelType.LLM,
        capabilities=tool_caps,
    )
    other_model = AIModel.objects.create(
        provider=other_provider, model_name="smoke-other", display_name="Smoke Other", model_type=ModelType.LLM,
        capabilities=tool_caps,
    )

    def mk_cred(user, provider, label, plain):
        cred = UserProviderCredential(user=user, provider=provider, label=label)
        cred.set_key(plain)
        cred.save()
        return cred

    owner_main = mk_cred(owner, owner_ok, "主账号", PLAIN_OWNER_MAIN)
    owner_fail_cred = mk_cred(owner, owner_fail, "失败端点", PLAIN_OWNER_FAIL)
    other_cred = mk_cred(other, other_provider, "他人凭证", PLAIN_OTHER)

    def db_state():
        creds = []
        for c in UserProviderCredential.objects.select_related("provider").order_by("id"):
            creds.append({
                "id": c.pk,
                "user": c.user_id,
                "provider": c.provider_id,
                "provider_name": c.provider.name,
                "label": c.label,
                "key_last4": c.key_last4,
                "is_active": c.is_active,
                "last_verified_at": c.last_verified_at,
                "encrypted_contains_plaintext": any(
                    p and p in (c.encrypted_key or "")
                    for p in [PLAIN_OWNER_MAIN, PLAIN_OWNER_FAIL, PLAIN_OTHER, PLAIN_OWNER_NEW, PLAIN_OWNER_API]
                ),
            })
        return {
            "users": {u.username: {"id": u.pk, "is_platform_admin": u.is_platform_admin} for u in users},
            "providers": list(AIProvider.objects.order_by("id").values(
                "id", "name", "visibility", "created_by_id", "base_url", "api_key_encrypted")),
            "models": list(AIModel.objects.order_by("id").values("id", "provider_id", "model_name", "display_name")),
            "credentials": creds,
            "agent_configs": list(AgentConfig.objects.order_by("id").values("id", "name", "created_by_id", "llm_model_id")),
        }

    def read_json(environ):
        length = int(environ.get("CONTENT_LENGTH") or 0)
        raw = environ["wsgi.input"].read(length) if length else b"{}"
        try:
            return json.loads(raw or b"{}")
        except json.JSONDecodeError:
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
        if path == "/fake-provider/" and method == "GET":
            return json_response(start_response, {"ok": True})
        if path == "/fake-unauthorized/" and method == "GET":
            return json_response(start_response, {"detail": "invalid key"}, status="401 Unauthorized")
        if path == "/__smoke__/db" and method == "GET":
            return json_response(start_response, db_state())
        if path == "/__smoke__/annotate" and method == "POST":
            from apps.ai_gateway.router import annotate_chain_with_source
            payload = read_json(environ)
            user = User.objects.get(pk=payload["user_id"])
            model = AIModel.objects.get(pk=payload["model_id"])
            providers = [AIProvider.objects.get(pk=i) for i in payload["provider_ids"]]
            chain = annotate_chain_with_source([(model, p) for p in providers], user=user)
            return json_response(start_response, [
                {"provider_id": item["provider"].pk, "source": item["source"],
                 "price_points": item["price_points"]}
                for item in chain
            ])
        if path == "/__smoke__/gateway-call" and method == "POST":
            from apps.ai_gateway.gateway import AIGateway
            from apps.ai_gateway.redis_client import get_store
            from apps.ai_gateway.service_fee_events import read_service_fee_events

            class _SmokeFakeAdapter:
                def generate(self, prompt, system_prompt="", parameters=None):
                    return {
                        "text": "smoke-ok",
                        "usage": {"input_tokens": 1, "output_tokens": 1},
                        "model": (parameters or {}).get("model", ""),
                    }

            try:
                payload = read_json(environ)
                user = User.objects.get(pk=payload["user_id"])
                model = AIModel.objects.get(pk=payload["model_id"])
                config = AgentConfig.objects.filter(
                    created_by=user, llm_model=model, name="smoke-gateway-call",
                ).first()
                if config is None:
                    config = AgentConfig.objects.create(
                        name="smoke-gateway-call", created_by=user, llm_model=model,
                        llm_failover=[],
                    )
                store = get_store()
                result = AIGateway(
                    store=store, adapter_factory=lambda provider: _SmokeFakeAdapter(),
                ).call("LLM", config, prompt=payload.get("prompt", "smoke"))
                return json_response(start_response, {
                    "text": result.get("text"),
                    "queued_events": len(read_service_fee_events(store=store)),
                })
            except Exception as exc:  # noqa: BLE001 — 让 smoke 断言拿到明确失败原因
                return json_response(
                    start_response, {"error": repr(exc)},
                    status="500 Internal Server Error",
                )
        return django_app(environ, start_response)

    class Server(ThreadingMixIn, WSGIServer):
        daemon_threads = True

    print("CRED_SEED " + json.dumps({
        "password": PASSWORD,
        "plain": {
            "owner_main": PLAIN_OWNER_MAIN,
            "owner_fail": PLAIN_OWNER_FAIL,
            "owner_new": PLAIN_OWNER_NEW,
            "owner_api": PLAIN_OWNER_API,
            "other": PLAIN_OTHER,
        },
        "users": {u.username: {"id": u.pk, "is_platform_admin": u.is_platform_admin} for u in users},
        "providers": {
            "platform": platform.pk,
            "owner_ok": owner_ok.pk,
            "owner_fail": owner_fail.pk,
            "other": other_provider.pk,
        },
        "models": {
            "platform": platform_model.pk,
            "owner": owner_model.pk,
            "other": other_model.pk,
        },
        "credentials": {
            "owner_main": owner_main.pk,
            "owner_fail": owner_fail_cred.pk,
            "other": other_cred.pk,
        },
    }, ensure_ascii=False), flush=True)
    with make_server("127.0.0.1", port, debug_app, server_class=Server) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass