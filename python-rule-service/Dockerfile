# ---- Builder stage: resolves dependencies into a self-contained virtualenv ----
# Split from the runtime stage for the same reason node-service/Dockerfile is: whatever
# pip needs to *build* a wheel stays out of the shipped image. psycopg[binary] and the
# pydantic-core wheels are prebuilt, so no gcc or libpq-dev is needed today - keeping the
# split means adding a source-built dependency later does not silently fatten production.
FROM python:3.14-slim AS builder

WORKDIR /app

ENV PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

# Only requirements.txt, so this layer is cached until a dependency actually changes -
# copying src first would rebuild the whole dependency install on every source edit.
COPY requirements.txt ./
RUN python -m venv /opt/venv \
    && /opt/venv/bin/pip install -r requirements.txt

# ---- Production stage: the virtualenv plus source, nothing else ----
FROM python:3.14-slim AS production

# PYTHONUNBUFFERED: without it Python block-buffers stdout when it is a pipe rather than
#   a terminal, so structlog output would sit in the buffer and `docker logs` would show
#   nothing until the buffer filled - on an idle service, potentially never.
# PYTHONDONTWRITEBYTECODE: the filesystem is read-mostly and appuser should not be
#   scattering .pyc files into it.
# PYTHONPATH: src/ is a path root, not a package - every module imports bare `domain.x`,
#   `main.x`. Same contract pyproject.toml's `pythonpath` gives pytest on the host.
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PATH="/opt/venv/bin:$PATH" \
    PYTHONPATH=/app/src

WORKDIR /app

COPY --from=builder /opt/venv /opt/venv
COPY src ./src
# Schema machinery: main/__main__.py reads the shipped alembic head at start-up, and
# `alembic upgrade head` is run from this image. tests/ and scripts/ stay out (.dockerignore).
COPY alembic.ini ./alembic.ini
COPY migrations ./migrations

# Non-root, matching node-service. --no-create-home because nothing writes to a home
# directory; nologin because this account exists to own a process, not to be logged into.
RUN useradd --system --no-create-home --shell /usr/sbin/nologin appuser \
    && chown -R appuser:appuser /app
USER appuser

# No EXPOSE: this service listens on nothing. It is a queue consumer - it connects out to
# RabbitMQ, it does not accept connections. Node remains the only public surface.
CMD ["python", "-m", "main"]

# ---- Development stage: production plus a debugger, nothing else ----
# FROM production, not FROM builder: the point is to debug the *same* image layout that
# ships - same interpreter, same venv, same PYTHONPATH - with one extra package on top.
# Keeping it as a separate stage is what keeps debugpy out of production; adding it to
# requirements.txt instead would ship a remote-code-execution listener to prod.
#
# This stage is deliberately LAST, so a bare `docker build` with no --target picks it up.
# Both compose files name their target explicitly (`production` in prod), so neither is
# affected by the ordering.
FROM production AS development

# pip needs to write into /opt/venv, which is root-owned; drop back to appuser after.
USER root
COPY requirements-dev.txt ./
RUN /opt/venv/bin/pip install --no-cache-dir -r requirements-dev.txt \
    && chown -R appuser:appuser /app
USER appuser

# Unlike production, this stage does listen - see docker-compose.dev.yml for the
# --listen flag and the published port. 5678 is debugpy's conventional port.
EXPOSE 5678

# No CMD override: the inherited `python -m main` stays the default, and
# docker-compose.dev.yml wraps it in debugpy exactly the way it wraps the backend's
# entry point in `node --inspect`. Keeping both wrappers in compose means the debug
# flags are readable in one file instead of split across two.
