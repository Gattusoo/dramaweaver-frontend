"""一次性 Django 后端：学习/评估/剧本版本真实后端验收预置（任务 6.3）。

用法：
  .venv/Scripts/python.exe -I tests/smoke_learning.py <backend-root> [port]

预置：
  - smoke_learn_owner（producer，play1 owner）/ smoke_learn_editor（play1 editor）
    / smoke_learn_viewer（play1 viewer）/ smoke_learn_stranger（play2 owner，play1 非成员）
    / smoke_learn_admin（平台管理员，非成员）
  - 剧 1「学习联调剧」（owner 所有，owner/editor/viewer 成员）：1 集 1 场 + EPISODE_SCRIPT 资产
      · ScriptVersion：main v1（初版）/ alt v1（不同文本与场景描述）/ conflict-base/ours/theirs v1（合并冲突夹具）
  - 剧 2「他人短剧」（stranger 所有，仅 stranger 成员）：1 集 1 场 + 一条 PLAY 技能
  - 技能库：GLOBAL「先立反转再补情绪」（9 成功 1 失败，置信度 83.3%）、play1「霸总开场三秒抓人」、
    play2「隐藏短剧技能」
  - 策略实验（created_by=admin）：普通成功率实验「提案生成策略 A/B」、成本对比实验「大小模型费用对比」
    （CostRecord 3 条：A 0.10/0.30，B 0.15）；owner 私有实验「owner 私有实验」
  - 评估指标：play1 的 AssistantSession + EvaluationMetric（task_completion ×3 / latency ×2 / cost ×2 /
    tool_success_rate ×1，跨 3 天，用于均值与趋势）

额外验收端点（仅本测试使用）：
  - GET /__smoke__/db：用户/短剧/技能/实验/版本/指标快照

启动时打印一行 LEARNING_SEED JSON。
"""
import json
import os
import sys
import tempfile
from decimal import Decimal
from pathlib import Path
from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIServer, make_server

backend = Path(sys.argv[1]).resolve()
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8017
if not (backend / "manage.py").is_file():
    raise SystemExit("Backend path must contain manage.py")

PASSWORD = "Local-Learning-2026!"

with tempfile.TemporaryDirectory(prefix="shortplay-learning-") as temp:
    os.environ.update({
        "DJANGO_SETTINGS_MODULE": "application.settings",
        "DEBUG": "true",
        "SECRET_KEY": "isolated-local-learning-smoke-2026-not-production",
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
    # 会话树 JSONL 在 MEDIA_ROOT 下按 play/session 主键复用；隔离库主键固定为 1，
    # 不隔离 MEDIA_ROOT 会跨 smoke 运行累积条目并污染后端仓库 media/（见 smoke_harness.py）
    media_root = Path(temp) / "media"
    media_root.mkdir(parents=True, exist_ok=True)
    settings.MEDIA_ROOT = media_root
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
    django.setup()

    from django.core.management import call_command
    from django.utils import timezone
    from datetime import timedelta
    call_command("migrate", interactive=False, verbosity=0)

    from django.contrib.auth import get_user_model
    from apps.ai_gateway.models import AIProvider, CostRecord, ProviderType, ProviderVisibility
    from apps.creation.models import (
        Asset, AssetStatus, AssetType, AuditMode, Episode, EpisodeStatus, MemberRole,
        MemberStatus, Play, PlayMember, PlayStatus, Scene,
    )
    from apps.creation.assistant.models import (
        AssistantSession, EvaluationMetric, MetricName, ScriptVersion, SkillLibrary,
        SkillScope, SkillType, StrategyExperiment,
    )
    from apps.core.system.models import UserRole

    User = get_user_model()
    owner = User.objects.create_user(username="smoke_learn_owner", password=PASSWORD, role=UserRole.PRODUCER)
    editor = User.objects.create_user(username="smoke_learn_editor", password=PASSWORD, role=UserRole.PRODUCER)
    viewer = User.objects.create_user(username="smoke_learn_viewer", password=PASSWORD, role=UserRole.PRODUCER)
    stranger = User.objects.create_user(username="smoke_learn_stranger", password=PASSWORD, role=UserRole.PRODUCER)
    admin = User.objects.create_user(
        username="smoke_learn_admin", password=PASSWORD, role=UserRole.ADMIN, is_platform_admin=True,
    )

    def mk_play(title, creator, members):
        play = Play.objects.create(
            title=title, created_by=creator,
            status=PlayStatus.PAUSED_AT_SCRIPT, audit_mode=AuditMode.NONE, total_episodes=1,
        )
        for user, role in members:
            PlayMember.objects.create(play=play, user=user, role=role, status=MemberStatus.ACTIVE)
        ep = Episode.objects.create(
            play=play, episode_number=1, title="第1集 · 学习联调", status=EpisodeStatus.SCRIPTING,
        )
        scene = Scene.objects.create(
            episode=ep, scene_number=1, location="总裁办公室", time_of_day="DAY",
            description="当前场景描述", mood="紧张",
        )
        return play, ep, scene

    # ── 剧 1：owner/editor/viewer 成员 ────────────────────────────────────
    play1, ep1, scene1 = mk_play(
        "学习联调剧", owner,
        [(owner, MemberRole.OWNER), (editor, MemberRole.EDITOR), (viewer, MemberRole.VIEWER)],
    )
    script_text = "【场1】办公室，日。\n林晚：你签还是不签？"
    # 资产文本带唯一标记：快照 content.text 必须取自最新 EPISODE_SCRIPT 资产而非上一版本
    asset_text = script_text + "\n（资产最新文本标记）"
    Asset.objects.create(
        play=play1, episode=ep1, scene=scene1, shot=None,
        asset_type=AssetType.EPISODE_SCRIPT, status=AssetStatus.READY,
        artifact_url="", prompt="", ai_model="", parameters={}, cost="0",
        metadata={"text": asset_text},
    )
    main_v1 = ScriptVersion.objects.create(
        play=play1, episode=ep1, version=1, branch_name="main", parent=None,
        content={
            "text": script_text,
            "scenes": {"1": {"location": "总裁办公室", "description": "旧场景描述"}},
        },
        summary="初版", created_by=owner,
    )
    alt_v1 = ScriptVersion.objects.create(
        play=play1, episode=ep1, version=1, branch_name="alt", parent=main_v1,
        content={
            "text": script_text + "\n顾承泽：我签。",
            "scenes": {"1": {"location": "总裁办公室", "description": "新场景描述"}},
        },
        summary="另一走向", created_by=owner,
    )
    conflict_base = ScriptVersion.objects.create(
        play=play1, episode=ep1, version=1, branch_name="conflict-base", parent=main_v1,
        content={"text": "基准文本", "scenes": {}}, summary="冲突基准", created_by=owner,
    )
    conflict_ours = ScriptVersion.objects.create(
        play=play1, episode=ep1, version=1, branch_name="conflict-ours", parent=conflict_base,
        content={"text": "我方文本", "scenes": {}}, summary="冲突我方", created_by=owner,
    )
    conflict_theirs = ScriptVersion.objects.create(
        play=play1, episode=ep1, version=1, branch_name="conflict-theirs", parent=conflict_base,
        content={"text": "他方文本", "scenes": {}}, summary="冲突他方", created_by=owner,
    )

    # ── 剧 2：stranger 私有 ────────────────────────────────────────────────
    play2, ep2, scene2 = mk_play("他人短剧", stranger, [(stranger, MemberRole.OWNER)])

    # ── 技能库 ─────────────────────────────────────────────────────────────
    skill_global = SkillLibrary.objects.create(
        name="先立反转再补情绪", scope=SkillScope.GLOBAL, play=None, skill_type=SkillType.STRUCTURE,
        description="先确定反转钩子，再补情绪铺垫", trigger_conditions=["反转", "钩子"],
        execution_steps=["读剧本", "定位结尾", "提反转"], success_count=9, failure_count=1,
        confidence=0.8333, is_active=True,
    )
    skill_play1 = SkillLibrary.objects.create(
        name="霸总开场三秒抓人", scope=SkillScope.PLAY, play=play1, skill_type=SkillType.STYLE,
        description="开场三秒内给出冲突", trigger_conditions=["开场", "霸总"],
        execution_steps=["读第一场", "压缩开场"], success_count=3, failure_count=0,
        confidence=0.8, is_active=True,
    )
    skill_play2 = SkillLibrary.objects.create(
        name="隐藏短剧技能", scope=SkillScope.PLAY, play=play2, skill_type=SkillType.OTHER,
        description="他人短剧技能", trigger_conditions=["隐藏"], execution_steps=["步骤"],
        success_count=1, failure_count=1, confidence=0.5, is_active=True,
    )

    # ── 费用记录 + 策略实验（created_by=admin）────────────────────────────
    provider = AIProvider.objects.create(
        name="Smoke Learning Provider", provider_type=ProviderType.LLM, adapter_type="openai",
        base_url="https://api.learning.example.com/v1", api_key_encrypted="sk-learning-secret",
        visibility=ProviderVisibility.PLATFORM,
    )

    def mk_cost(total):
        return CostRecord.objects.create(
            play=play1, provider=provider, model="smoke-llm", provider_type=ProviderType.LLM,
            usage={}, unit_cost=Decimal("0.01"), total_cost=Decimal(total),
        )

    cost_a1, cost_a2, cost_b1 = mk_cost("0.100000"), mk_cost("0.300000"), mk_cost("0.150000")
    exp_normal = StrategyExperiment.objects.create(
        name="提案生成策略 A/B", description="对比先读后写与先写后读", created_by=admin,
        variants=[
            {"key": "A", "name": "先读后写", "weight": 1, "success": 4, "failure": 1},
            {"key": "B", "name": "先写后读", "weight": 1, "success": 1, "failure": 3},
        ],
    )
    exp_cost = StrategyExperiment.objects.create(
        name="大小模型费用对比", description="对比大模型与小模型费用", created_by=admin,
        variants=[
            {"key": "A", "name": "大模型", "weight": 1, "success": 3, "failure": 0,
             "cost_record_ids": [cost_a1.pk, cost_a2.pk]},
            {"key": "B", "name": "小模型", "weight": 1, "success": 2, "failure": 1,
             "cost_record_ids": [cost_b1.pk]},
        ],
    )
    exp_owner = StrategyExperiment.objects.create(
        name="owner 私有实验", description="owner 自己创建", created_by=owner,
        variants=[
            {"key": "A", "name": "变体 A", "weight": 1, "success": 0, "failure": 0},
            {"key": "B", "name": "变体 B", "weight": 1, "success": 0, "failure": 0},
        ],
    )

    # ── 评估指标（play1 会话，跨 3 天）────────────────────────────────────
    session = AssistantSession.objects.create(play=play1, user=owner, title="学习评估会话")
    now = timezone.now()

    def mk_metric(name, value, days_ago, turn):
        metric = EvaluationMetric.objects.create(
            session=session, turn_id=turn, metric_name=name, metric_value=value,
        )
        EvaluationMetric.objects.filter(pk=metric.pk).update(
            created_at=now - timedelta(days=days_ago),
        )
        return metric

    mk_metric(MetricName.TASK_COMPLETION, 1.0, 3, 1)
    mk_metric(MetricName.TASK_COMPLETION, 0.8, 2, 2)
    mk_metric(MetricName.TASK_COMPLETION, 0.9, 1, 3)
    mk_metric(MetricName.LATENCY, 12.0, 3, 1)
    mk_metric(MetricName.LATENCY, 8.0, 1, 3)
    mk_metric(MetricName.COST, 0.05, 2, 2)
    mk_metric(MetricName.COST, 0.07, 1, 3)
    mk_metric(MetricName.TOOL_SUCCESS_RATE, 1.0, 1, 3)

    def db_state():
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
                {"id": p.pk, "title": p.title, "episode_id": ep.pk, "scene_id": sc.pk}
                for p, ep, sc in ((play1, ep1, scene1), (play2, ep2, scene2))
            ],
            "skills": list(SkillLibrary.objects.all().order_by("id").values(
                "id", "name", "scope", "play_id", "skill_type", "trigger_conditions",
                "execution_steps", "success_count", "failure_count", "confidence", "is_active",
            )),
            "experiments": list(StrategyExperiment.objects.all().order_by("id").values(
                "id", "name", "created_by", "variants", "status",
            )),
            "versions": list(ScriptVersion.objects.filter(play=play1).order_by("branch_name", "version").values(
                "id", "play_id", "episode_id", "version", "branch_name", "parent_id",
                "summary", "content", "created_by",
            )),
            "metrics": list(EvaluationMetric.objects.all().values(
                "id", "session_id", "metric_name", "metric_value",
            )),
            "ids": {
                "play1": play1.pk, "episode1": ep1.pk, "scene1": scene1.pk,
                "play2": play2.pk, "episode2": ep2.pk, "scene2": scene2.pk,
                "skill_global": skill_global.pk, "skill_play1": skill_play1.pk,
                "skill_play2": skill_play2.pk,
                "exp_normal": exp_normal.pk, "exp_cost": exp_cost.pk, "exp_owner": exp_owner.pk,
                "main_v1": main_v1.pk, "alt_v1": alt_v1.pk,
                "conflict_base": conflict_base.pk, "conflict_ours": conflict_ours.pk,
                "conflict_theirs": conflict_theirs.pk,
                "session": session.pk,
                "cost_a1": cost_a1.pk, "cost_a2": cost_a2.pk, "cost_b1": cost_b1.pk,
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

    print("LEARNING_SEED " + json.dumps({
        "password": PASSWORD,
        "user": {"id": owner.pk, "username": owner.username},
        "editor": {"id": editor.pk, "username": editor.username},
        "viewer": {"id": viewer.pk, "username": viewer.username},
        "stranger": {"id": stranger.pk, "username": stranger.username},
        "admin": {"id": admin.pk, "username": admin.username},
        "play1": play1.pk, "episode1": ep1.pk, "scene1": scene1.pk,
        "play2": play2.pk, "episode2": ep2.pk,
        "exp_normal": exp_normal.pk, "exp_cost": exp_cost.pk,
        "skill_global": skill_global.pk, "skill_play1": skill_play1.pk,
    }, ensure_ascii=False), flush=True)
    with make_server("127.0.0.1", port, debug_app, server_class=Server) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
