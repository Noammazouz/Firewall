import sys
from typing import Literal

from pydantic import ValidationError
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # frozen=True: application code consumes one immutable object, never os.environ
    # directly, after startup. env_file is a fallback for local/non-Docker runs only -
    # in Docker, docker-compose's env_file: already injects these into os.environ
    # before this process starts, regardless of which file supplied them on disk.
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", frozen=True)

    ENV: Literal["dev", "production"]
    DATABASE_URI: str
    LOG_LEVEL: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"]


def load_settings() -> Settings:
    try:
        return Settings()
    except ValidationError as error:
        # No logger exists yet at this point - Task 3's structlog setup itself needs
        # a validated LOG_LEVEL to configure, so this can't depend on it. Same
        # bootstrapping constraint as the Node service's env.ts, which uses raw
        # console.error here rather than its own Logger class for the same reason.
        print("Environment variable validation failed:", file=sys.stderr)
        for err in error.errors():
            loc = ".".join(str(part) for part in err["loc"])
            print(f"  - {loc}: {err['msg']}", file=sys.stderr)
        print("\nPlease set the required environment variables and try again.", file=sys.stderr)
        sys.exit(1)


settings = load_settings()
