"""一次性 Django 后端：创作流程默认配方 / 一键模型配置真实后端验收预置。

不碰真实数据库、不派发 Celery、不触发付费生成。用法：
  <backend-python> -I tests/smoke_model_quick_config.py <backend-root> [port]

预置：
  - smoke_quickcfg（普通用户，非平台管理员）
  - smoke_quickcfg_admin（平台管理员，用于他人 custom 供应商属主）
  - smoke_quickcfg_viewer（viewer 成员，用于绑定配方 403 验收）
  - smoke_quickcfg_editor（editor 成员，用于「仅属主可绑定配方」验收；
    自带启用凭证的 custom LLM，验证不可被写入他人短剧的默认配方）
  - smoke_quickcfg_custom（属主，默认配方只能用自有 custom LLM；
    验证凭证加载竞态下预填不把 custom 顶替成平台模型、保存不覆盖已有配方）
  - 平台 LLM / IMAGE / TTS 供应商各一个 + 启用模型
  - admin 属主的 custom LLM 供应商 + 模型（验证非属主不可用于配方）
  - 「暂停审核冒烟剧」（owner + viewer 成员，状态 PAUSED_AT_OUTLINE）：
    只读成员入口回归——暂停剧控制台不自动弹审核、?action 直链也不弹
短剧由前端套件通过真实 API 创建（覆盖建剧自动配方与流程内一键配置）。
"""
import json
import os
import sys
import tempfile
from pathlib import Path
from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIServer, make_server

backend = Path(sys.argv[1]).resolve()
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8017
if not (backend / "manage.py").is_file():
    raise SystemExit("Backend path must contain manage.py")

PASSWORD = "Local-QuickConfig-2026!"

with tempfile.TemporaryDirectory(prefix="shortplay-quickcfg-") as temp:
    os.environ.update({
        "DJANGO_SETTINGS_MODULE": "application.settings",
        "DEBUG": "true",
        "SECRET_KEY": "isolated-local-quick-config-smoke-2026-not-production",
        "ALLOWED_HOSTS": "127.0.0.1,localhost,testserver",
        "DATABASE_ENGINE": "django.db.backends.sqlite3",
        "DATABASE_NAME": str(Path(temp) / "smoke.sqlite3"),
        "AI_GATEWAY_STORE": "memory",
        "AI_GATEWAY_ALLOW_LOCAL_BASE_URL": "true",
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
    from apps.ai_gateway.models import AIModel, AIProvider, UserProviderCredential

    User = get_user_model()
    owner = User.objects.create_user(username="smoke_quickcfg", password=PASSWORD, is_platform_admin=False)
    admin = User.objects.create_user(username="smoke_quickcfg_admin", password=PASSWORD, is_platform_admin=True)
    viewer = User.objects.create_user(username="smoke_quickcfg_viewer", password=PASSWORD, is_platform_admin=False)
    editor = User.objects.create_user(username="smoke_quickcfg_editor", password=PASSWORD, is_platform_admin=False)
    custom = User.objects.create_user(username="smoke_quickcfg_custom", password=PASSWORD, is_platform_admin=False)

    def provider(name, ptype, priority=1, **extra):
        return AIProvider.objects.create(
            name=name, provider_type=ptype, adapter_type="openai",
            base_url="https://api.example.com/v1", api_key_encrypted="sk-fake",
            is_active=True, priority=priority, **extra,
        )

    def model(prov, name, ptype):
        return AIModel.objects.create(
            provider=prov, model_name=name, display_name=name.upper(), model_type=ptype,
            capabilities={}, cost_config={}, is_active=True,
        )

    llm_provider = provider("隔离默认配方 LLM", "LLM", priority=1)
    llm_model = model(llm_provider, "quick-llm", "LLM")
    image_provider = provider("隔离默认配方 IMAGE", "IMAGE", priority=2)
    image_model = model(image_provider, "quick-image", "IMAGE")
    tts_provider = provider("隔离默认配方 TTS", "TTS", priority=3)
    tts_model = model(tts_provider, "quick-tts", "TTS")

    # 他人 custom 供应商：非属主（smoke_quickcfg）不可用，配方写入应 400
    foreign_custom = AIProvider.objects.create(
        name="管理员私有供应商", provider_type="LLM", adapter_type="openai",
        base_url="https://api.example.com/v1", visibility="custom", created_by=admin,
        is_active=True, priority=9,
    )
    foreign_model = model(foreign_custom, "admin-private-llm", "LLM")

    # editor 属主的 custom LLM（启用凭证）：editor 自己对它可用，但对属主的剧不可用
    editor_custom = AIProvider.objects.create(
        name="编辑者私有供应商", provider_type="LLM", adapter_type="openai",
        base_url="https://api.example.com/v1", visibility="custom", created_by=editor,
        is_active=True, priority=10,
    )
    editor_model = model(editor_custom, "editor-private-llm", "LLM")
    editor_cred = UserProviderCredential(user=editor, provider=editor_custom, label="editor-key")
    editor_cred.set_key("sk-editor-fake")
    editor_cred.save()

    # custom 属主：默认配方绑定自有 custom LLM（可用性取决于凭证，平台模型存在但不能顶替）
    custom_provider = AIProvider.objects.create(
        name="仅自定义供应商", provider_type="LLM", adapter_type="openai",
        base_url="https://api.example.com/v1", visibility="custom", created_by=custom,
        is_active=True, priority=1,
    )
    custom_model = model(custom_provider, "custom-only-llm", "LLM")
    custom_cred = UserProviderCredential(user=custom, provider=custom_provider, label="custom-key")
    custom_cred.set_key("sk-custom-fake")
    custom_cred.save()

    # 暂停审核剧：状态无法通过 API 推进，直接落库。只服务只读入口断言（不建分集）。
    from django.utils import timezone
    from apps.creation.models import Character, Play, PlayMember

    paused_play = Play.objects.create(
        title="暂停审核冒烟剧", synopsis="", genre="测试", total_episodes=1,
        status="PAUSED_AT_OUTLINE", audit_mode="KEY_CHECKPOINTS",
        redo_granularity="SHOT", consistency_mode="REFERENCE_IMAGE",
        created_by=owner,
    )
    now = timezone.now()
    PlayMember.objects.create(play=paused_play, user=owner, role="owner", status="active", accepted_at=now)
    PlayMember.objects.create(play=paused_play, user=viewer, role="viewer", status="active", accepted_at=now)
    # 有角色才能区分「viewer 看不到编辑/删除」与「空列表本来就没有按钮」
    Character.objects.create(play=paused_play, name="只读角色", role="SUPPORTING")

    from django.core.wsgi import get_wsgi_application

    class Server(ThreadingMixIn, WSGIServer):
        daemon_threads = True

    print("QUICK_CFG_SEED " + json.dumps({
        "password": PASSWORD,
        "users": {
            "owner": {"id": owner.pk, "username": "smoke_quickcfg"},
            "admin": {"id": admin.pk, "username": "smoke_quickcfg_admin"},
            "viewer": {"id": viewer.pk, "username": "smoke_quickcfg_viewer"},
            "editor": {"id": editor.pk, "username": "smoke_quickcfg_editor"},
            "custom": {"id": custom.pk, "username": "smoke_quickcfg_custom"},
        },
        "models": {
            "llm": llm_model.pk, "image": image_model.pk, "tts": tts_model.pk,
            "foreign": foreign_model.pk, "editor": editor_model.pk,
            "custom": custom_model.pk,
        },
        "plays": {"paused": paused_play.pk},
    }), flush=True)
    with make_server("127.0.0.1", port, get_wsgi_application(), server_class=Server) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
