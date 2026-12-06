"""Run the existing Django API against a disposable SQLite database for UI smoke tests.

No backend source or existing database is changed. Task submission is exercised,
but Celery transport is stubbed so no external services or paid generation run.
Usage: <backend-python> -I tests/smoke_backend.py <backend-root> [port]
"""
import os
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4
from wsgiref.simple_server import WSGIServer, make_server
from socketserver import ThreadingMixIn

backend = Path(sys.argv[1]).resolve()
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8000
if not (backend / "manage.py").is_file():
    raise SystemExit("Backend path must contain manage.py")

with tempfile.TemporaryDirectory(prefix="shortplay-integration-") as temp:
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
    # Explicitly guard both stateful settings even if backend env defaults evolve.
    settings.DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": str(Path(temp) / "smoke.sqlite3")}}
    settings.CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
    # MEDIA_ROOT points at the committed test fixtures so the UI can render demo media;
    # nothing here writes into the project source tree.
    media_root = Path(__file__).resolve().parent / "fixtures"
    settings.MEDIA_ROOT = media_root
    settings.MEDIA_URL = "/media/"
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
    django.setup()
    from django.core.management import call_command
    call_command("migrate", interactive=False, verbosity=0)
    from django.contrib.auth import get_user_model
    from apps.creation.models import Asset, Episode, Play
    from apps.distribution.models import DistributionChannel
    from apps.creation.pipeline import dispatcher
    dispatcher.send_task = lambda *args, **kwargs: SimpleNamespace(id=f"smoke-{uuid4()}")

    User = get_user_model()
    for username, role in [("smoke_admin", "admin"), ("smoke_owner", "producer"), ("smoke_collaborator", "producer"), ("smoke_viewer", "viewer")]:
        User.objects.create_user(username=username, password="Local-Smoke-2026!", role=role)
    owner = User.objects.get(username="smoke_owner")
    play = Play.objects.create(title="隔离联调作品", synopsis="仅用于本地接口验证", total_episodes=1, status="COMPLETED", created_by=owner)
    # 成员体系（2026-11-16 重构）：剧内成员 = PlayMember（owner 行为 created_by 镜像），Play 上已无 authorized_users M2M
    from apps.creation.models.membership import PlayMember
    PlayMember.objects.create(play=play, user=owner, role="owner")
    PlayMember.objects.create(play=play, user=User.objects.get(username="smoke_collaborator"), role="editor")
    PlayMember.objects.create(play=play, user=User.objects.get(username="smoke_viewer"), role="viewer")
    episode = Episode.objects.create(play=play, episode_number=1, title="第一集", status="COMPLETED", duration_seconds=2)
    asset = Asset(play=play, episode=episode, asset_type="VIDEO", status="READY", artifact_url="/media/sample-video.mp4",
                  metadata={"media": {"duration": 2.0, "width": 640, "height": 360, "fps": 30.0, "has_audio": False},
                            "derivatives": {"posters": [{"url": "/media/poster-1.svg", "time": 1}, {"url": "/media/poster-2.svg", "time": 1.5}]}})
    asset._skip_pipeline_dispatch = True
    asset.save()
    DistributionChannel.objects.create(name="本地联调渠道", platform="local-test", format_requirements={}, api_config={})
    from django.core.wsgi import get_wsgi_application
    MIME = {
        ".mp4": "video/mp4", ".gif": "image/gif", ".svg": "image/svg+xml",
        ".m3u8": "application/vnd.apple.mpegurl", ".ts": "video/mp2t",
    }

    class MediaServingApp:
        """Serve MEDIA_URL fixtures directly so the UI can render demo media.

        Reads bytes under MEDIA_ROOT and emits a minimal WSGI response; avoids
        django.views.static.serve (which needs a Django HttpRequest and a
        writable start_response ordering that clashes with wsgiref).
        """
        def __call__(self, environ, start_response):
            path = environ.get("PATH_INFO", "")
            if path.startswith(settings.MEDIA_URL):
                rel = path[len(settings.MEDIA_URL):]
                file_path = (settings.MEDIA_ROOT / rel).resolve()
                # Guard against path traversal: must stay under MEDIA_ROOT.
                try:
                    file_path.relative_to(settings.MEDIA_ROOT.resolve())
                except ValueError:
                    start_response("404 Not Found", [("Content-Type", "text/plain")])
                    return [b"not found"]
                if file_path.is_file():
                    body = file_path.read_bytes()
                    ctype = MIME.get(file_path.suffix.lower(), "application/octet-stream")
                    start_response("200 OK", [("Content-Type", ctype), ("Content-Length", str(len(body)))])
                    return [body]
                start_response("404 Not Found", [("Content-Type", "text/plain")])
                return [b"not found"]
            return self.wsgi(environ, start_response)
    class Server(ThreadingMixIn, WSGIServer):
        daemon_threads = True
    print(f"Isolated Django API ready: http://127.0.0.1:{port}; play={play.pk}; episode={episode.pk}; Celery delivery disabled", flush=True)
    wsgi = MediaServingApp()
    wsgi.wsgi = get_wsgi_application()
    with make_server("127.0.0.1", port, wsgi, server_class=Server) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
