"""Verify the "开始生成" -> outline dispatch chain against the real backend code.

Runs the existing Django app in-process against a disposable SQLite DB (no real
DB, no Celery, no paid generation). Creates a DRAFT play + episode, calls the
real POST /api/plays/{id}/start/ endpoint, and asserts that the outline task is
actually dispatched. dispatcher.send_task is replaced with a RECORDING stub so we
capture what would have been sent to Celery without sending anything.

Usage: <backend-python> -I tests/verify_start_chain.py <backend-root>
"""
import os
import sys
import tempfile
from pathlib import Path

backend = Path(sys.argv[1]).resolve()
if not (backend / "manage.py").is_file():
    raise SystemExit("Backend path must contain manage.py")

temp = tempfile.mkdtemp(prefix="shortplay-startverify-")
os.environ.update({
    "DJANGO_SETTINGS_MODULE": "application.settings",
    "DEBUG": "true",
    "SECRET_KEY": "isolated-local-start-verify-not-a-production-secret-2026",
    "ALLOWED_HOSTS": "127.0.0.1,localhost,testserver",
    "DATABASE_ENGINE": "django.db.backends.sqlite3",
    "DATABASE_NAME": str(Path(temp) / "verify.sqlite3"),
    "AI_GATEWAY_STORE": "memory",
    "CELERY_BROKER_URL": "memory://",
    "CELERY_RESULT_BACKEND": "cache+memory://",
    "CELERY_TASK_ALWAYS_EAGER": "0",
})
sys.path.insert(0, str(backend))
import django
from django.conf import settings
settings.DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": str(Path(temp) / "verify.sqlite3")}}
settings.CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
django.setup()

from django.core.management import call_command
call_command("migrate", interactive=False, verbosity=0)

# --- Record every Celery task the pipeline would dispatch, without sending any. ---
from apps.creation.pipeline import dispatcher

dispatched = []  # list of (task_name, kwargs)

def recording_send_task(task_name, args=None, kwargs=None):
    dispatched.append((task_name, kwargs or {}))
    class _R:  # minimal stand-in for a Celery AsyncResult
        id = "verify-stub"
    return _R()

dispatcher.send_task = recording_send_task

from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from apps.creation.models import Episode, Play

User = get_user_model()
user = User.objects.create_user(username="verify_admin", password="Local-Verify-2026!", role="admin")

results = []
def check(name, ok, detail=""):
    results.append(ok)
    print(f"{'PASS' if ok else 'FAIL'} {name}{(' — ' + detail) if detail else ''}")

# --- Seed a DRAFT play WITH an episode (start requires episodes to exist). ---
play = Play.objects.create(title="启动链路验证", synopsis="仅用于验证 start 端点", total_episodes=1,
                           status="DRAFT", created_by=user)
Episode.objects.create(play=play, episode_number=1, title="第一集", status="PENDING")
check("seed-draft-play", play.status == "DRAFT", f"play={play.pk} status={play.status}")

# --- Call the REAL start endpoint as an authenticated admin. ---
client = APIClient()
client.force_authenticate(user=user)
before = dispatched.copy()
resp = client.post(f"/api/plays/{play.pk}/start/")
check("start-endpoint-200", resp.status_code == 200,
      f"status_code={resp.status_code} body={getattr(resp, 'data', None)}")

# --- Reload and confirm the status actually transitioned DRAFT -> OUTLINING. ---
play.refresh_from_db()
check("status-became-outlining", play.status == "OUTLINING", f"status={play.status}")

# --- Confirm an outline task was dispatched to the (stubbed) Celery transport. ---
new_tasks = dispatched[len(before):]
outline_tasks = [t for t in new_tasks if "outline" in t[0].lower()]
check("outline-task-dispatched", len(outline_tasks) >= 1,
      f"new_tasks={[(t[0]) for t in new_tasks]}; outline={outline_tasks}")

# --- Idempotency guard: starting a non-DRAFT play must 409, not re-dispatch. ---
before2 = dispatched.copy()
resp2 = client.post(f"/api/plays/{play.pk}/start/")
check("restart-non-draft-409", resp2.status_code == 409,
      f"status_code={resp2.status_code}")
check("no-double-dispatch", len(dispatched) == len(before2),
      f"tasks_added_after_restart={len(dispatched) - len(before2)}")

print()
failed = [i for i, ok in enumerate(results) if not ok]
print(f"{len(results) - len(failed)}/{len(results)} checks passed")
sys.exit(1 if failed else 0)
