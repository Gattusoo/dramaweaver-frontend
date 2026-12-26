"""一次性 Django 后端：创作助手执行审批真实后端验收预置（frontend-policy-approvals-consumption）。

用法：
  .venv/Scripts/python.exe -I tests/smoke_approvals.py <backend-root> [port]

预置：
  - smoke_approvals（producer，短剧 owner / 所有会话的付款方）
  - smoke_approvals_viewer（短剧 viewer 成员）
  - smoke_approvals_stranger（非成员）
  - smoke_approvals_admin（平台管理员，非成员）
  - 平台供应商 + 支持工具调用的 LLM 模型 + AgentConfig + PAUSED_AT_SCRIPT 短剧 + 1 集 / 1 场景
  - ASSISTANT_APPROVAL_MODE=interactive（真实 execution ask 审批链），规划/压缩/反思/实时通道等关闭

为了让「真实后端」在没有外部模型与 Celery 的情况下可验收：
  - AIGateway.chat 按脚本返回：用户提示包含「记忆」时返回 memory_save tool_use
    （revision 取真实 project_memory 当前版本）；恢复后看到 tool_result（已保存 / approval_rejected）
    返回最终文本；
  - dispatcher.send_task 就地执行 ASSISTANT_TURN（让 messages/approve/reject 的 on_commit 派发
    同步完成，真实跑 ToolExecutor / 审批创建与消费 / run journal / SSE 事件流）；
  - 审批 TTL 取 settings 默认 900s；过期场景由 /__smoke__/expire 把 expires_at 改到过去
    （不触发惰性过期，由后续 API 调用按真实路径过期）；
  - 消息限流上限 MESSAGE_RPM 在隔离进程内放宽到 10000（套件 1 分钟内发送超过 10 条消息）。

额外验收端点（仅本测试使用）：
  - GET  /__smoke__/db：用户/会话/审批/任务/运行事件/消息/项目记忆/模型看到的结果
  - POST /__smoke__/expire {"approval_id"}：把 PENDING 审批的 expires_at 置为过去
  - POST /__smoke__/cancel-approval {"approval_id"}：只把审批置 CANCELLED、保留 WAITING_APPROVAL 轮次
  - POST /__smoke__/member {"username", "role": "owner"|"editor"|"viewer"|null}：设置/移除短剧成员（MemberRole 小写值）
  - POST /__smoke__/set-approval-ttl {"seconds": int|null}：覆盖后续新建审批的 TTL（验收倒计时归零触发惰性过期；null 恢复默认 900s）
  - POST /__smoke__/clear-run-spec {"approval_id"}：清空该审批所属运行的 run_spec，使批准/拒绝后真实 resume_run 返回 200 + resume.ok=false（missing_run_spec）

启动时打印一行 APPROVALS_SEED JSON。
"""
import json
import os
import sys
import tempfile
from datetime import timedelta
from pathlib import Path
from socketserver import ThreadingMixIn
from types import SimpleNamespace
from wsgiref.simple_server import WSGIServer, make_server

backend = Path(sys.argv[1]).resolve()
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8021
if not (backend / "manage.py").is_file():
    raise SystemExit("Backend path must contain manage.py")

PASSWORD = "Local-Approvals-2026!"

with tempfile.TemporaryDirectory(prefix="shortplay-approvals-") as temp:
    os.environ.update({
        "DJANGO_SETTINGS_MODULE": "application.settings",
        "DEBUG": "true",
        "SECRET_KEY": "isolated-local-approvals-smoke-2026-not-production",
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
        # 审批链最小开关集：交互审批开启，其余高级能力关闭
        "ASSISTANT_APPROVAL_MODE": "interactive",
        "ASSISTANT_APPROVAL_TTL_SECONDS": "900",
        "ENABLE_PLANNING": "false",
        "ENABLE_PLANNING_TOT": "false",
        "ENABLE_REFLEXION": "false",
        "ENABLE_AGENT_COLLABORATION": "false",
        "ENABLE_CONTEXT_COMPACTION": "false",
        # D-037（后端 803e933，2026-12-20）起 memory_save 由 ENABLE_MEMORY_SYSTEM 门控且默认 false；
        # 本套件用真实 memory_save 走「审批→恢复→写记忆」链，需显式开启（ToolExecutor 审批前 fail-closed）
        "ENABLE_MEMORY_SYSTEM": "true",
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
    # 会话树 JSONL 落 MEDIA_ROOT 下按 play/session 主键复用，隔离到临时目录防止跨运行累积
    media_root = Path(temp) / "media"
    media_root.mkdir(parents=True, exist_ok=True)
    settings.MEDIA_ROOT = media_root
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
    django.setup()

    from django.core.management import call_command
    call_command("migrate", interactive=False, verbosity=0)

    # 审批 TTL 覆盖：默认 900s；/__smoke__/set-approval-ttl 可把后续新建审批的 expires_at 缩到几秒，
    # 让真实前端按自身倒计时触发「归零 → refreshApprovals → listRunApprovals 惰性过期」完整路径。
    from apps.creation.assistant import approvals as approval_service
    ttl_state = {"seconds": None}
    _base_ttl = approval_service.approval_ttl_seconds

    def _ttl_override():
        if ttl_state["seconds"] is not None:
            return ttl_state["seconds"]
        return _base_ttl()

    approval_service.approval_ttl_seconds = _ttl_override

    # 消息限流放宽：真实 MESSAGE_RPM=10（每用户每分钟），本套件 1 分钟内发送 >10 条消息；
    # 仅隔离测试进程放宽，避免 429 干扰审批链路验证（限流本身不在本套件覆盖范围）。
    from apps.creation.assistant import views as assistant_views
    assistant_views.MESSAGE_RPM = 10_000

    from django.contrib.auth import get_user_model
    from django.utils import timezone
    from apps.ai_gateway.models import AIModel, AIProvider, ModelType, ProviderType, ProviderVisibility
    from apps.creation.models import (
        AgentConfig, AuditMode, Episode, EpisodeStatus, MemberRole, MemberStatus, Play,
        PlayMember, PlayStatus, Scene, TaskRecord, TaskStatus,
    )
    from apps.creation.assistant.models import (
        ApprovalStatus, AssistantApproval, AssistantMessage, AssistantRun, AssistantRunEvent,
        AssistantSession,
    )
    from apps.core.system.models import UserRole

    User = get_user_model()
    owner = User.objects.create_user(username="smoke_approvals", password=PASSWORD, role=UserRole.PRODUCER)
    viewer = User.objects.create_user(username="smoke_approvals_viewer", password=PASSWORD, role=UserRole.VIEWER)
    stranger = User.objects.create_user(username="smoke_approvals_stranger", password=PASSWORD, role=UserRole.PRODUCER)
    admin = User.objects.create_user(
        username="smoke_approvals_admin", password=PASSWORD, role=UserRole.ADMIN, is_platform_admin=True)

    provider = AIProvider.objects.create(
        name="Smoke Approvals LLM", provider_type=ProviderType.LLM, adapter_type="openai",
        base_url="https://api.approvals.example.com/v1", api_key_encrypted="sk-approvals-secret",
        visibility=ProviderVisibility.PLATFORM,
    )
    model = AIModel.objects.create(
        provider=provider, model_name="smoke-tools", display_name="Smoke Tools LLM",
        model_type=ModelType.LLM, capabilities={"supports_tools": True},
    )
    config = AgentConfig.objects.create(
        name="Smoke Approvals Config", created_by=owner, llm_model=model, assistant_model=model,
        assistant_budget={
            "max_iterations": 8, "max_tool_calls": 8,
            "max_tool_attempts": 3, "max_total_tool_attempts": 20, "tool_retry_backoff_ms": 1,
        },
    )
    play = Play.objects.create(
        title="真假千金：豪门风云", created_by=owner, agent_config=config,
        status=PlayStatus.PAUSED_AT_SCRIPT, audit_mode=AuditMode.KEY_CHECKPOINTS, total_episodes=3,
    )
    owner_member = PlayMember.objects.create(
        play=play, user=owner, role=MemberRole.OWNER, status=MemberStatus.ACTIVE)
    PlayMember.objects.create(play=play, user=viewer, role=MemberRole.VIEWER, status=MemberStatus.ACTIVE)
    ep = Episode.objects.create(play=play, episode_number=3, title="第3集 · 心动", status=EpisodeStatus.SCRIPTING)
    scene = Scene.objects.create(
        episode=ep, scene_number=1, location="总裁办公室", time_of_day="DAY",
        description="女主前来解约，男主步步紧逼", mood="紧张对峙",
    )

    # ── 脚本化 AI：memory_save 审批触发 → 恢复后文本 ──────────────────────
    from apps.ai_gateway.gateway import AIGateway
    from apps.creation.pipeline import dispatcher as pipeline_dispatcher
    from apps.creation.tasks import _TASK_FUNCS

    model_state = {
        "calls": 0,
        "tool_use_seq": 0,
        "reject_reason_seen": None,
        "rejected_contents": [],
        "saved_contents": [],
        "tool_errors_seen": [],
    }

    def _resp(blocks, stop_reason="end_turn"):
        return {
            "content_blocks": blocks, "stop_reason": stop_reason,
            "usage": {"input_tokens": 120, "output_tokens": 60}, "model": "smoke-tools",
        }

    def _last_user_text(history):
        for msg in reversed(history or []):
            if msg.get("role") != "user":
                continue
            texts = [
                b.get("text", "") for b in (msg.get("content") or [])
                if isinstance(b, dict) and b.get("type") == "text"
            ]
            if texts:
                return "".join(texts)
        return ""

    def _current_revision():
        from apps.creation.assistant.project_memory import get_or_create_memory
        return get_or_create_memory(play).revision

    def fake_chat(self, agent_config, *, messages=None, system=None, tools=None, play=None,
                  task_record=None, model=None, **kwargs):
        history = messages or []
        model_state["calls"] += 1
        # 恢复批次后的模型调用：最后一条 user 消息里带 tool_result
        last = history[-1] if history else None
        if last and last.get("role") == "user":
            results = [
                b for b in (last.get("content") or [])
                if isinstance(b, dict) and b.get("type") == "tool_result"
            ]
            if results:
                rejected = False
                saved = False
                for block in results:
                    raw = block.get("content")
                    text = raw if isinstance(raw, str) else json.dumps(raw, ensure_ascii=False)
                    try:
                        parsed = json.loads(text)
                    except Exception:  # noqa: BLE001
                        parsed = None
                    if isinstance(parsed, dict) and parsed.get("error") == "approval_rejected":
                        rejected = True
                        model_state["reject_reason_seen"] = parsed.get("reason")
                        model_state["rejected_contents"].append(parsed)
                    elif isinstance(parsed, dict) and parsed.get("error"):
                        model_state["tool_errors_seen"].append(parsed)
                    elif isinstance(parsed, dict) and "revision" in parsed and "content" in parsed:
                        model_state["saved_contents"].append(parsed.get("content"))
                        saved = True
                if rejected:
                    return _resp([{"type": "text", "text": "已收到拒绝，未执行该操作。"}])
                if saved:
                    return _resp([{"type": "text", "text": "已完成「更新长期记忆」。"}])
                # 被取消轮次补的「工具未执行（轮次中断）」占位：按普通文本回复
                return _resp([{"type": "text", "text": "好的，已记录。"}])
        prompt = _last_user_text(history)
        if "记忆" in prompt:
            model_state["tool_use_seq"] += 1
            uid = f"toolu_smoke_mem_{model_state['tool_use_seq']}"
            content = f"# 短剧创作约定\n\n- {prompt}\n"
            return _resp([
                {"type": "text", "text": "我需要先更新长期记忆，请确认。"},
                {"type": "tool_use", "id": uid, "name": "memory_save",
                 "input": {"content": content, "revision": _current_revision()}},
            ], "tool_use")
        return _resp([{"type": "text", "text": "好的，已记录。"}])

    AIGateway.chat = fake_chat

    def inline_send(task_name, args=None, kwargs=None):
        """就地执行助手轮次：messages/approve/reject 的 on_commit 派发同步完成。"""
        func = _TASK_FUNCS.get(task_name)
        if func is not None and task_name == "shortplay.assistant.run_assistant_turn":
            func(*(args or []), **(kwargs or {}))
        return SimpleNamespace(id=f"inline-{task_name}")

    pipeline_dispatcher.send_task = inline_send

    def _approval_row(a):
        return {
            "id": a.pk, "run": a.run_id, "session": a.session_id, "play": a.play_id,
            "tool_name": a.tool_name, "tool_use_id": a.tool_use_id,
            "assistant_message": a.assistant_message_id, "args_hash": a.args_hash,
            "args_summary": a.args_summary, "risk": a.risk, "effect": a.effect,
            "stage": a.stage, "status": a.status, "scope": a.scope,
            "policy_fingerprint": a.policy_fingerprint, "payer": a.payer_id,
            "requested_by": a.requested_by_id, "reason": a.reason,
            "requested_at": a.requested_at, "expires_at": a.expires_at,
            "decided_by": a.decided_by_id, "decided_at": a.decided_at,
            "decision_reason": a.decision_reason, "consumed_at": a.consumed_at,
            "resume_seq": a.resume_seq,
        }

    def _session_row(s):
        pending = (AssistantApproval.objects.filter(
            session=s, status=ApprovalStatus.PENDING).select_related("run")
            .order_by("requested_at").first())
        waiting_task_id = None
        if pending is not None and pending.run is not None:
            waiting_task_id = pending.run.task_record_id
        else:
            run = (AssistantRun.objects.filter(
                session=s, task_record__status=TaskStatus.WAITING_APPROVAL)
                .order_by("-pk").first())
            if run is not None:
                waiting_task_id = run.task_record_id
        return {
            "id": s.pk, "user": s.user_id, "title": s.title, "status": s.status,
            "running_task_id": s.running_task_id, "waiting_task_id": waiting_task_id,
            "pending_approval_id": pending.pk if pending else None,
        }

    def db_state():
        from apps.creation.assistant.project_memory import load_memory
        sessions = list(AssistantSession.objects.filter(play=play).order_by("id"))
        tasks = []
        for row in TaskRecord.objects.filter(play=play).order_by("id"):
            summary = row.output_summary or {}
            tasks.append({
                "id": row.pk, "session_id": (row.input_summary or {}).get("session_id"),
                "task_type": row.task_type, "status": row.status,
                "error_message": row.error_message, "outcome": summary.get("outcome"),
            })
        runs = []
        for run in AssistantRun.objects.filter(play=play).order_by("id"):
            events = list(AssistantRunEvent.objects.filter(run=run).order_by("seq").values(
                "seq", "type", "payload"))
            runs.append({
                "id": run.pk, "session": run.session_id, "task_record_id": run.task_record_id,
                "last_seq": run.last_seq, "events": events,
            })
        messages = []
        for m in AssistantMessage.objects.filter(session__play=play).order_by("session_id", "seq"):
            messages.append({
                "id": m.pk, "session": m.session_id, "seq": m.seq, "role": m.role,
                "task_record": m.task_record_id, "content": m.content,
            })
        memory = load_memory(play)
        return {
            "password": PASSWORD,
            "users": {
                "owner": {"id": owner.pk, "username": owner.username},
                "viewer": {"id": viewer.pk, "username": viewer.username},
                "stranger": {"id": stranger.pk, "username": stranger.username},
                "admin": {"id": admin.pk, "username": admin.username},
            },
            "owner_role": PlayMember.objects.filter(play=play, user=owner).values_list(
                "role", flat=True).first(),
            "play": {"id": play.pk, "status": play.status},
            "episode": {"id": ep.pk, "number": ep.episode_number},
            "scene": {"id": scene.pk},
            "sessions": [_session_row(s) for s in sessions],
            "approvals": [
                _approval_row(a) for a in AssistantApproval.objects.filter(play=play).order_by("id")
            ],
            "tasks": tasks,
            "runs": runs,
            "messages": messages,
            "memory": memory,
            "model_state": {
                "calls": model_state["calls"],
                "reject_reason_seen": model_state["reject_reason_seen"],
                "rejected_contents": model_state["rejected_contents"],
                "saved_contents": model_state["saved_contents"],
                "tool_errors_seen": model_state["tool_errors_seen"],
            },
        }

    def expire_approval(approval_id):
        approval = AssistantApproval.objects.filter(pk=approval_id).first()
        if approval is None:
            return None, ("not_found", 404)
        updated = AssistantApproval.objects.filter(
            pk=approval.pk, status=ApprovalStatus.PENDING).update(
            expires_at=timezone.now() - timedelta(seconds=5))
        if not updated:
            return None, ("not_pending", 409)
        return {"ok": True, "approval_id": approval.pk}, None

    def cancel_approval_only(approval_id):
        """把 PENDING 审批置 CANCELLED，但保留 WAITING_APPROVAL 轮次（验收无 PENDING 的 409 分支）。"""
        approval = AssistantApproval.objects.filter(pk=approval_id).first()
        if approval is None:
            return None, ("not_found", 404)
        updated = AssistantApproval.objects.filter(
            pk=approval.pk, status=ApprovalStatus.PENDING).update(
            status=ApprovalStatus.CANCELLED, decided_at=timezone.now(),
            decision_reason="轮次已取消")
        if not updated:
            return None, ("not_pending", 409)
        return {"ok": True, "approval_id": approval.pk}, None

    def set_member(username, role):
        user = User.objects.filter(username=username).first()
        if user is None:
            return None, ("user_not_found", 400)
        if role is None:
            PlayMember.objects.filter(play=play, user=user).delete()
            return {"username": username, "role": None}, None
        if role not in (MemberRole.OWNER, MemberRole.EDITOR, MemberRole.VIEWER):
            return None, ("bad_role", 400)
        PlayMember.objects.update_or_create(
            play=play, user=user, defaults={"role": role, "status": MemberStatus.ACTIVE})
        return {"username": username, "role": role}, None

    def set_approval_ttl(seconds):
        if seconds is None:
            ttl_state["seconds"] = None
            return {"ok": True, "seconds": None}, None
        if isinstance(seconds, bool) or not isinstance(seconds, int) or seconds < 1 or seconds > 3600:
            return None, ("bad_seconds", 400)
        ttl_state["seconds"] = seconds
        return {"ok": True, "seconds": seconds}, None

    def clear_run_spec(approval_id):
        """清空审批所属运行的 run_spec：决定成功后 resume_run 走真实 missing_run_spec 失败分支。"""
        approval = AssistantApproval.objects.filter(pk=approval_id).first()
        if approval is None:
            return None, ("not_found", 404)
        updated = AssistantRun.objects.filter(pk=approval.run_id).update(run_spec=None)
        if not updated:
            return None, ("run_not_found", 404)
        return {"ok": True, "approval_id": approval.pk, "run_id": approval.run_id}, None

    def json_response(start_response, payload, status="200 OK"):
        body = json.dumps(payload, ensure_ascii=False, default=str).encode("utf-8")
        start_response(status, [("Content-Type", "application/json; charset=utf-8"),
                                ("Content-Length", str(len(body)))])
        return [body]

    def read_json(environ):
        length = int(environ.get("CONTENT_LENGTH") or 0)
        raw = environ["wsgi.input"].read(length) if length else b"{}"
        try:
            return json.loads(raw or b"{}")
        except ValueError:
            return {}

    from django.core.wsgi import get_wsgi_application
    django_app = get_wsgi_application()

    def debug_app(environ, start_response):
        path = environ.get("PATH_INFO")
        method = environ.get("REQUEST_METHOD")
        if path == "/__smoke__/db" and method == "GET":
            return json_response(start_response, db_state())
        if path == "/__smoke__/expire" and method == "POST":
            body = read_json(environ)
            result, error = expire_approval(body.get("approval_id"))
            if error:
                detail, code = error
                status = "404 Not Found" if code == 404 else "409 Conflict"
                return json_response(start_response, {"detail": detail}, status)
            return json_response(start_response, result)
        if path == "/__smoke__/cancel-approval" and method == "POST":
            body = read_json(environ)
            result, error = cancel_approval_only(body.get("approval_id"))
            if error:
                detail, code = error
                status = "404 Not Found" if code == 404 else "409 Conflict"
                return json_response(start_response, {"detail": detail}, status)
            return json_response(start_response, result)
        if path == "/__smoke__/member" and method == "POST":
            body = read_json(environ)
            result, error = set_member(body.get("username"), body.get("role"))
            if error:
                detail, code = error
                return json_response(start_response, {"detail": detail}, f"{code} Bad Request")
            return json_response(start_response, result)
        if path == "/__smoke__/set-approval-ttl" and method == "POST":
            body = read_json(environ)
            result, error = set_approval_ttl(body.get("seconds"))
            if error:
                detail, code = error
                return json_response(start_response, {"detail": detail}, f"{code} Bad Request")
            return json_response(start_response, result)
        if path == "/__smoke__/clear-run-spec" and method == "POST":
            body = read_json(environ)
            result, error = clear_run_spec(body.get("approval_id"))
            if error:
                detail, code = error
                return json_response(start_response, {"detail": detail}, "404 Not Found")
            return json_response(start_response, result)
        return django_app(environ, start_response)

    class Server(ThreadingMixIn, WSGIServer):
        daemon_threads = True

    print("APPROVALS_SEED " + json.dumps({
        "password": PASSWORD,
        "user": {"id": owner.pk, "username": owner.username},
        "viewer": {"id": viewer.pk, "username": viewer.username, "password": PASSWORD},
        "stranger": {"id": stranger.pk, "username": stranger.username, "password": PASSWORD},
        "admin": {"id": admin.pk, "username": admin.username, "password": PASSWORD},
        "play": play.pk,
        "episode": ep.pk,
        "scene": scene.pk,
    }, ensure_ascii=False), flush=True)
    with make_server("127.0.0.1", port, debug_app, server_class=Server) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
