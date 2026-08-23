from urllib.parse import quote

import pytest
from pydantic import ValidationError

from main.settings import Settings, load_settings

_ENV_KEYS = [
    "ENV",
    "LOG_LEVEL",
    "POSTGRES_USER",
    "POSTGRES_PASSWORD",
    "POSTGRES_DB_DEV",
    "POSTGRES_DB_PROD",
    "DB_HOST",
    "DB_PORT",
    "CLOUDAMQP_URL",
    "RABBITMQ_EXCHANGE",
    "RABBITMQ_QUEUE",
    "RABBITMQ_ROUTING_PREFIX",
]

_VALID_KWARGS = {
    "ENV": "dev",
    "LOG_LEVEL": "INFO",
    "POSTGRES_USER": "app_user",
    "POSTGRES_PASSWORD": "app_password",
    "POSTGRES_DB_DEV": "firewall_dev",
    "POSTGRES_DB_PROD": None,
    "DB_HOST": "localhost",
    "DB_PORT": 5433,
    "CLOUDAMQP_URL": "amqps://test_user:test_password@localhost/test_vhost",
    "RABBITMQ_EXCHANGE": "firewall.commands",
    "RABBITMQ_QUEUE": "test.queue",
    "RABBITMQ_ROUTING_PREFIX": "test",
}


@pytest.fixture(autouse=True)
def _clean_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    """
    Settings() also reads os.environ - a shell that has sourced .env.dev (see
    AGENT.md) would otherwise leak real values into these tests and hide a
    missing-kwarg case behind a real one. Strip them so every test's inputs
    come only from the kwargs it passes.
    """
    for key in _ENV_KEYS:
        monkeypatch.delenv(key, raising=False)


def _build(**overrides: object) -> Settings:
    kwargs = {**_VALID_KWARGS, **overrides}
    return Settings(_env_file=None, **kwargs)  # type: ignore[call-arg]


def test_valid_settings_construct() -> None:
    settings = _build()
    assert settings.ENV == "dev"


def test_invalid_env_is_rejected() -> None:
    with pytest.raises(ValidationError):
        _build(ENV="staging")


def test_missing_postgres_db_dev_when_env_dev_fails_validation() -> None:
    with pytest.raises(ValidationError):
        _build(ENV="dev", POSTGRES_DB_DEV=None, POSTGRES_DB_PROD=None)


def test_missing_postgres_db_prod_when_env_production_fails_validation() -> None:
    with pytest.raises(ValidationError):
        _build(ENV="production", POSTGRES_DB_DEV=None, POSTGRES_DB_PROD=None)


@pytest.mark.parametrize("port", [0, -1, 65536, 100_000])
def test_db_port_outside_valid_range_is_rejected(port: int) -> None:
    with pytest.raises(ValidationError):
        _build(DB_PORT=port)


@pytest.mark.parametrize("port", [1, 5433, 65535])
def test_db_port_inside_valid_range_is_accepted(port: int) -> None:
    settings = _build(DB_PORT=port)
    assert settings.DB_PORT == port


@pytest.mark.parametrize("host", ["db/../etc", "user@host", "host:5433", "a/b@c:d"])
def test_db_host_with_unsafe_characters_is_rejected(host: str) -> None:
    with pytest.raises(ValidationError):
        _build(DB_HOST=host)


def test_dev_and_production_resolve_to_different_database_name() -> None:
    dev = _build(ENV="dev", POSTGRES_DB_DEV="firewall_dev", POSTGRES_DB_PROD=None)
    prod = _build(
        ENV="production",
        POSTGRES_DB_DEV="firewall_dev",
        POSTGRES_DB_PROD="firewall_prod",
    )
    assert dev.database_name == "firewall_dev"
    assert prod.database_name == "firewall_prod"
    assert dev.database_name != prod.database_name


def test_database_uri_redacted_excludes_password_but_uri_includes_it() -> None:
    settings = _build(POSTGRES_PASSWORD="s3cret-pw")
    assert "s3cret-pw" not in settings.DATABASE_URI_REDACTED
    assert "****" in settings.DATABASE_URI_REDACTED
    assert "s3cret-pw" in settings.DATABASE_URI


def test_password_with_url_breaking_characters_is_percent_encoded() -> None:
    raw_password = "p@ss:word/1"
    settings = _build(POSTGRES_PASSWORD=raw_password)
    encoded_password = quote(raw_password, safe="")

    assert encoded_password in settings.DATABASE_URI
    # The raw password would redraw the URL's component boundaries if it
    # survived unescaped - it must not appear verbatim in the built URI.
    assert raw_password not in settings.DATABASE_URI


def test_rabbitmq_routing_key_is_derived_from_prefix() -> None:
    settings = _build(RABBITMQ_ROUTING_PREFIX="noammazouz")
    assert settings.RABBITMQ_ROUTING_KEY == "noammazouz.rule.create"


def test_cloudamqp_url_is_masked_in_repr_and_model_dump() -> None:
    settings = _build(CLOUDAMQP_URL="amqps://user:supersecret@host/vhost")
    assert "supersecret" not in repr(settings)
    assert "supersecret" not in str(settings.model_dump())


def test_cloudamqp_url_redacted_excludes_password_but_keeps_host_and_vhost() -> None:
    settings = _build(CLOUDAMQP_URL="amqps://user:supersecret@host/vhost")
    assert "supersecret" not in settings.CLOUDAMQP_URL_REDACTED
    assert "****" in settings.CLOUDAMQP_URL_REDACTED
    assert "host" in settings.CLOUDAMQP_URL_REDACTED
    assert "/vhost" in settings.CLOUDAMQP_URL_REDACTED


@pytest.mark.parametrize(
    "missing_field",
    ["RABBITMQ_EXCHANGE", "RABBITMQ_QUEUE", "RABBITMQ_ROUTING_PREFIX", "CLOUDAMQP_URL"],
)
def test_missing_broker_setting_fails_validation_naming_the_field(missing_field: str) -> None:
    kwargs = {key: value for key, value in _VALID_KWARGS.items() if key != missing_field}
    with pytest.raises(ValidationError, match=missing_field):
        Settings(_env_file=None, **kwargs)  # type: ignore[call-arg]


def test_load_settings_halts_on_invalid_configuration_without_killing_pytest() -> None:
    # No env vars set at all (autouse fixture already cleared them) - ENV is
    # required, so Settings() fails and load_settings() must sys.exit(1)
    # rather than raise, and pytest.raises(SystemExit) catches that exit
    # instead of letting it tear down the test process.
    with pytest.raises(SystemExit) as excinfo:
        load_settings()
    assert excinfo.value.code == 1
