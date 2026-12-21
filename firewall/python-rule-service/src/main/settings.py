import re
import sys
from typing import Literal
from urllib.parse import quote, urlsplit

from pydantic import Field, SecretStr, ValidationError, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from domain.enums import CommandType

# One routing-key suffix per command type (plan ruling 7): `<prefix>.rule.create | .delete |
# .status`. The single source - routing_key_for derives every key from it, and a unit test
# iterates CommandType so a new member without a suffix fails loudly.
ROUTING_SUFFIXES: dict[CommandType, str] = {
    CommandType.CREATE_RULES: "rule.create",
    CommandType.DELETE_RULES: "rule.delete",
    CommandType.SET_RULE_STATUS: "rule.status",
}

# The driver suffix is a constant, not an env var: "+psycopg" states which DBAPI this
# service imports, which is a property of requirements.txt, not something an operator
# tunes per environment. The node service builds the same URL with a bare "postgresql"
# scheme for exactly this reason - the parts are shared, the scheme is not.
_DB_SCHEME = "postgresql+psycopg"

# DB_HOST is interpolated into the URL unescaped, because percent-encoding a hostname
# would break it. It is therefore restricted to the characters a hostname or IPv4
# literal may contain - a "/", "@", ":" or "?" slipping through would redraw the URL's
# component boundaries and silently point the client somewhere else. One anchored
# character class, no nesting or alternation, so it matches in linear time (no ReDoS).
_SAFE_HOST_PATTERN = re.compile(r"^[A-Za-z0-9._-]+$")

# Stand-in for a CLOUDAMQP_URL that could not be parsed into a host. Deliberately
# carries nothing from the input - see CLOUDAMQP_URL_REDACTED for why an unparseable
# URL must never be echoed even partially. Kept byte-identical to
# UNPARSEABLE_AMQP_URL in node-service/src/main/env.ts.
_UNPARSEABLE_AMQP_URL = "<unparseable CLOUDAMQP_URL>"

# The naming convention that keeps dev and production apart on the one shared vhost
# (plan ruling 13). Kept byte-identical to PROD_QUEUE_SUFFIX / PROD_ROUTING_PREFIX_SUFFIX
# in node-service/src/main/env.ts - the two services must accept and reject exactly
# the same pairs.
_PROD_QUEUE_SUFFIX = ".prod"
_PROD_ROUTING_PREFIX_SUFFIX = "-prod"

# The selected database name must carry this suffix when ENV=production and must not
# when ENV=dev. Kept byte-identical to PROD_DATABASE_SUFFIX in node-service/src/main/env.ts.
_PROD_DATABASE_SUFFIX = "_prod"


class Settings(BaseSettings):
    # frozen=True: application code consumes one immutable object, never os.environ
    # directly, after startup. env_file is a fallback for local/non-Docker runs only -
    # in Docker, docker-compose's env_file: already injects these into os.environ
    # before this process starts, regardless of which file supplied them on disk.
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", frozen=True)

    ENV: Literal["dev", "production"]
    LOG_LEVEL: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"]

    # The connection string is assembled from these five parts rather than read as one
    # pre-joined DATABASE_URI, so the password has a single source of truth. The
    # POSTGRES_* names are reused deliberately: the postgres image already requires
    # exactly those names for the `db` container, and a second pre-joined copy under a
    # different name would mean two values to rotate and two chances to miss one.
    POSTGRES_USER: str = Field(min_length=1)
    # SecretStr, not str: its repr is "**********", so the password cannot leak through
    # an accidental log of the settings object, a traceback frame, or model_dump().
    POSTGRES_PASSWORD: SecretStr
    # Two database names, one per environment, selected by ENV at startup. Both are
    # Optional here and exactly one is required by _require_selected_database below:
    # needing the production name present in order to run in dev would defeat the point
    # of separating them. Credentials, host and port are shared - both databases live on
    # the same server, so the name is the only part that varies per environment.
    POSTGRES_DB_DEV: str | None = None
    POSTGRES_DB_PROD: str | None = None
    DB_HOST: str = Field(min_length=1)
    DB_PORT: int = Field(ge=1, le=65535)

    # SecretStr, matching POSTGRES_PASSWORD above, so its repr is "**********" and it
    # cannot leak through a logged settings object, a traceback frame, or model_dump().
    # Required, unlike Node's env.ts - load_settings() is called from main/, not at
    # import time, so this service has no test-import problem to dodge by deferring the
    # requirement (see Node's requireBrokerSettings for that half of the story).
    CLOUDAMQP_URL: SecretStr
    # The exchange, queue and routing prefix must be byte-identical with node-service's
    # env.ts - a producer and consumer disagreeing on either is a silent black hole, not
    # an error. No default value on any of the three: a default is exactly the
    # mechanism that would let a misconfigured process fall back to another
    # environment's queue silently.
    RABBITMQ_EXCHANGE: str = Field(min_length=1)
    RABBITMQ_QUEUE: str = Field(min_length=1)
    RABBITMQ_ROUTING_PREFIX: str = Field(min_length=1)

    @field_validator("DB_HOST")
    @classmethod
    def _reject_unsafe_host(cls, value: str) -> str:
        if not _SAFE_HOST_PATTERN.match(value):
            raise ValueError(
                "must contain only letters, digits, dots, hyphens or underscores"
            )
        return value

    @model_validator(mode="after")
    def _require_selected_database(self) -> "Settings":
        """
        Fails startup when the database name for the running environment is missing.

        Checked here rather than lazily at first connection so that an incomplete
        configuration stops the service while it is starting, which is what Task 2
        asks for, instead of surfacing later as a connection error.
        """
        is_production = self.ENV == "production"
        database_var = "POSTGRES_DB_PROD" if is_production else "POSTGRES_DB_DEV"
        if not self.database_name:
            raise ValueError(f"{database_var} is required when ENV={self.ENV}")
        # Both databases share one server, user and password, so the name is the whole of
        # the split: equal names would put dev and production writes in the same database
        # with nothing else to object. Only comparable when both are set - the other
        # environment's name is deliberately optional (see POSTGRES_DB_DEV above).
        # Mirrors requireDatabaseParts in node-service/src/main/env.ts.
        if self.POSTGRES_DB_DEV and self.POSTGRES_DB_DEV == self.POSTGRES_DB_PROD:
            raise ValueError(
                "POSTGRES_DB_DEV and POSTGRES_DB_PROD name the same database - dev and "
                "production must use different databases. Please give each environment "
                "its own name."
            )
        # Covers what the comparison above cannot: the other environment's name is
        # optional, so a dev process with only POSTGRES_DB_DEV=firewall_prod has nothing
        # to compare against. Checking the selected name against ENV needs no other value.
        if self.database_name.endswith(_PROD_DATABASE_SUFFIX) != is_production:
            raise ValueError(
                f'{database_var} must {"" if is_production else "not "}end with '
                f'"{_PROD_DATABASE_SUFFIX}" when ENV={self.ENV} - dev and production share '
                "one database server, so the name is what keeps them apart."
            )
        return self

    @model_validator(mode="after")
    def _require_environment_broker_names(self) -> "Settings":
        """
        Fails startup unless the queue and routing prefix carry the running ENV's naming.

        Both environments consume from the same exchange on the same vhost, so the queue
        and routing prefix are the whole of the separation. A test cannot see the
        gitignored .env.prod, so the only place to catch a production process configured
        with dev values is here, against the values it actually loaded. Dev is held to
        the mirror rule so a dev consumer can never drain the production queue.
        Mirrors requireEnvironmentBrokerNames in node-service/src/main/env.ts.
        """
        is_production = self.ENV == "production"
        checks = (
            ("RABBITMQ_QUEUE", self.RABBITMQ_QUEUE, _PROD_QUEUE_SUFFIX),
            ("RABBITMQ_ROUTING_PREFIX", self.RABBITMQ_ROUTING_PREFIX, _PROD_ROUTING_PREFIX_SUFFIX),
        )
        problems = [
            f'{name} must {"" if is_production else "not "}end with "{suffix}"'
            for name, value, suffix in checks
            if value.endswith(suffix) != is_production
        ]
        if problems:
            raise ValueError(
                f"Broker settings do not match ENV={self.ENV} - {'; '.join(problems)}. Dev "
                "and production share one vhost, so the queue and routing prefix are what "
                "keep them apart."
            )
        return self

    @property
    def database_name(self) -> str | None:
        """
        The database for the running environment - the whole of the dev/prod split.

        A plain property so a unit test can assert that the two environments resolve to
        different databases without a server, a container, or a second .env on disk.
        """
        return self.POSTGRES_DB_PROD if self.ENV == "production" else self.POSTGRES_DB_DEV

    # Plain properties, deliberately not pydantic computed_field: a computed_field is
    # included in model_dump()/serialization, which would put the password back into
    # exactly the kind of output SecretStr exists to keep it out of.
    @property
    def DATABASE_URI(self) -> str:
        """
        Full connection string. Never log this - use DATABASE_URI_REDACTED instead.

        User, password and database name are percent-encoded rather than concatenated
        raw: a password containing "@", ":" or "/" would otherwise move the URL's
        component boundaries. safe="" so quote() escapes "/" too, which it leaves
        alone by default because it normally quotes path segments.
        """
        user = quote(self.POSTGRES_USER, safe="")
        password = quote(self.POSTGRES_PASSWORD.get_secret_value(), safe="")
        database = quote(self.database_name or "", safe="")
        return f"{_DB_SCHEME}://{user}:{password}@{self.DB_HOST}:{self.DB_PORT}/{database}"

    @property
    def DATABASE_URI_REDACTED(self) -> str:
        """
        The same string with the password masked. Safe to log.

        Built from the parts with the password simply left out, rather than by running
        a pattern over the finished URI - there is no pattern that can fail to match
        and leak the secret.
        """
        user = quote(self.POSTGRES_USER, safe="")
        database = quote(self.database_name or "", safe="")
        return f"{_DB_SCHEME}://{user}:****@{self.DB_HOST}:{self.DB_PORT}/{database}"

    def routing_key_for(self, command_type: CommandType) -> str:
        """
        The routing key a command of this type is published and consumed under.

        Derived from the prefix, not extra env vars - one source of truth. The suffixes live
        in ROUTING_SUFFIXES, the one mapping; node-service/src/main/env.ts must use the same
        three until spec 22 makes it derive them from the command type.
        """
        return f"{self.RABBITMQ_ROUTING_PREFIX}.{ROUTING_SUFFIXES[command_type]}"

    @property
    def CLOUDAMQP_URL_REDACTED(self) -> str:
        """
        The CloudAMQP URL with its password masked, for logging and diagnostics.

        Plain @property, not computed_field, for the same reason as
        DATABASE_URI_REDACTED above: a computed_field is serialized by model_dump(),
        which is exactly where a secret must not reappear.

        Reassembled from the individually named components urlsplit identified, never
        by handing its parse result back to urlunsplit. That distinction is the whole
        safeguard, and the earlier urlunsplit form did not have it: urlsplit only
        recognises a userinfo section after a "//" authority, so a single-character typo
        like "amqps:/user:pw@host/vhost" leaves the whole credential sitting in .path,
        where urlunsplit faithfully reproduced it - from the one value on this model
        documented as safe to log.

        Hence the two rules here, matching DATABASE_URI_REDACTED above: only ever emit
        components that were positively identified, and if the parse did not yield a
        host, emit a fixed placeholder rather than any part of the input. A password can
        then only appear in the output if urlsplit identified it as the password - in
        which case it is masked.

        The path is kept: it carries the vhost, which is the point of logging this at
        all. Query and fragment are dropped - CloudAMQP puts connection options there,
        and none of them are worth the risk of forwarding an unexamined component.

        Mirrors buildRedactedAmqpUrl in node-service/src/main/env.ts, including the
        placeholder text; the two services log the same shape for the same input.
        """
        raw = self.CLOUDAMQP_URL.get_secret_value()
        try:
            parsed = urlsplit(raw)
            hostname = parsed.hostname
            port = parsed.port
        except ValueError:
            # urlsplit itself, and .hostname/.port on its result, raise ValueError on
            # malformed authorities (an unclosed IPv6 bracket, a non-numeric port).
            # Caught narrowly rather than as a bare except: the caller wants a loggable
            # string, and the failure is already reported by whatever tries to connect.
            return _UNPARSEABLE_AMQP_URL

        if not hostname:
            return _UNPARSEABLE_AMQP_URL

        credentials = ""
        if parsed.username:
            credentials = parsed.username
            if parsed.password:
                credentials = f"{credentials}:****"
            credentials = f"{credentials}@"

        host = hostname if port is None else f"{hostname}:{port}"
        return f"{parsed.scheme}://{credentials}{host}{parsed.path}"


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
