#!/usr/bin/env python3
"""Stage 12 system test (brief Task 9): change a rule through the application and
observe the packet-filtering behaviour after synchronization.

Runs IN THE VM against the installed service (spec 07): the real chain is
Node.js (write) -> RabbitMQ -> Python -> PostgreSQL -> Node.js (read) ->
firewall-agent -> Generic Netlink -> firewall_module.ko -> Netfilter verdict.

Python 3 standard library only (the VM has no pip packages, no curl, no git).

Reserved test values - asserted ABSENT before anything is written; the test
aborts if one is present and never touches a rule it did not create:
  IP   1.1.1.1 (blocked)  vs control 8.8.4.4
  port 5555    (blocked)  vs control 5556   (loopback listeners in threads)
  IP   1.0.0.1 (direction steps P3a-P3c)

Direction is told apart by how a probe fails: a `dst` rule drops the VM's own
packet at LOCAL_OUT, so a UDP send fails at once with EPERM; a `src` rule lets
it out and drops the reply at PRE_ROUTING, so ping times out. EPERM is read
from the UDP send, never from ping's output text (iputils prints no error).

Configuration (environment, overridable by the options of the same meaning):
  SYSTEM_TEST_API_BASE  default http://192.168.56.1:3000/api/firewall
  SYSTEM_TEST_USER_ID   default 1
  SYSTEM_TEST_WAIT_S    default 20 (>= the agent's poll interval + Python's apply time)

Exit status: 0 iff every step printed PASS, else 1.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from typing import Any, Callable, Optional

DEFAULT_API_BASE = "http://192.168.56.1:3000/api/firewall"
DEFAULT_USER_ID = "1"
DEFAULT_WAIT_S = "20"

TEST_IP = "1.1.1.1"
# Direction steps need their own address: TEST_IP (direction any) lives until
# P5, and the app's unique key (user_id, type, value) would silently ignore a
# second create of 1.1.1.1 with another direction.
DIR_IP = "1.0.0.1"
UDP_PROBE_PORT = 9  # discard port: one datagram, nothing listens or answers
CONTROL_IP = "8.8.4.4"
TEST_PORT = 5555
CONTROL_PORT = 5556
LOOPBACK = "127.0.0.1"

HTTP_TIMEOUT_S = 5.0
CONNECT_TIMEOUT_S = 2.0
PING_WAIT_S = "2"  # ping -W: seconds to wait for one reply
SUBPROCESS_TIMEOUT_S = 15.0
GET_POLL_S = 2.0  # GET /rules polling period (the Node API is rate limited)
PROBE_POLL_S = 1.0  # ping / connect polling period
FAIL_BODY_BYTES = 200

HTTP_OK = 200
HTTP_ACCEPTED = 202
HTTP_TOO_MANY_REQUESTS = 429
# node-service server.ts: express-rate-limit, 100 requests per 15 min per
# client address, shared with the agent's own polls.
RATE_LIMIT_HINT = (
    " (Node rate limit: 100 requests / 15 min per client, shared with the"
    " agent's polls - wait for the window to reset)"
)

LOSS_RE = re.compile(r"(\d+(?:\.\d+)?)% packet loss")


class StepFailed(Exception):
    """One step's observation did not match; the message is the reason."""


# --------------------------------------------------------------------------
# HTTP (urllib, 5 s timeout, X-User-Id + JSON headers)
# --------------------------------------------------------------------------


class Api:
    def __init__(self, base: str, user_id: str) -> None:
        self.base = base.rstrip("/")
        self.user_id = user_id
        # No proxy: the API is on the host-only network, and an http_proxy in
        # the environment must not redirect the test's requests.
        self.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    def request(
        self, method: str, path: str, payload: Optional[dict[str, Any]] = None
    ) -> tuple[int, bytes]:
        """Return (status, body). Status 0 = no HTTP response (transport error)."""
        data = None if payload is None else json.dumps(payload).encode("utf-8")
        headers = {"X-User-Id": self.user_id, "Accept": "application/json"}
        if data is not None:
            headers["Content-Type"] = "application/json"
        req = urllib.request.Request(
            self.base + path, data=data, headers=headers, method=method
        )
        try:
            with self.opener.open(req, timeout=HTTP_TIMEOUT_S) as resp:
                return resp.status, resp.read()
        except urllib.error.HTTPError as err:
            body = err.read() if err.fp is not None else b""
            return err.code, body
        except (urllib.error.URLError, OSError) as err:
            return 0, repr(err).encode("utf-8", "replace")

    def expect(
        self, method: str, path: str, status: int, payload: Optional[dict[str, Any]] = None
    ) -> bytes:
        got, body = self.request(method, path, payload)
        if got != status:
            hint = RATE_LIMIT_HINT if got == HTTP_TOO_MANY_REQUESTS else ""
            raise StepFailed(
                f"{method} {path} -> status {got} (want {status}), "
                f"body {body[:FAIL_BODY_BYTES]!r}{hint}"
            )
        return body

    def get_rules(self) -> dict[str, Any]:
        body = self.expect("GET", "/rules", HTTP_OK)
        try:
            doc = json.loads(body)
        except ValueError:
            raise StepFailed(
                f"GET /rules: invalid JSON, body {body[:FAIL_BODY_BYTES]!r}"
            ) from None
        if not isinstance(doc, dict):
            raise StepFailed("GET /rules: top level is not an object")
        return doc


def _group(doc: dict[str, Any], kind: str, mode: str) -> list[Any]:
    section = doc.get(kind)
    if not isinstance(section, dict):
        raise StepFailed(f"GET /rules: missing group {kind!r}")
    rules = section.get(mode)
    if not isinstance(rules, list):
        raise StepFailed(f"GET /rules: missing list {kind}.{mode}")
    return rules


def _value_matches(rule: Any, value: Any) -> bool:
    if not isinstance(rule, dict):
        return False
    got = rule.get("value")
    if isinstance(value, int):
        # Port values are numbers (PostgresRuleRepository); accept the string
        # form too so the absence check is conservative.
        return (isinstance(got, int) and not isinstance(got, bool) and got == value) or (
            got == str(value)
        )
    return got == value


def rules_with_value(doc: dict[str, Any], kind: str, value: Any) -> list[dict[str, Any]]:
    """Every rule of `kind` (both modes, any state) whose value is `value`."""
    found: list[dict[str, Any]] = []
    for mode in ("blacklist", "whitelist"):
        found.extend(r for r in _group(doc, kind, mode) if _value_matches(r, value))
    return found


def active_blacklist_id(doc: dict[str, Any], kind: str, value: Any) -> Optional[int]:
    for rule in _group(doc, kind, "blacklist"):
        if _value_matches(rule, value) and rule.get("active") is True:
            rid = rule.get("id")
            if isinstance(rid, int) and not isinstance(rid, bool) and rid > 0:
                return rid
    return None


def rule_direction(doc: dict[str, Any], kind: str, value: Any) -> Optional[str]:
    """The `direction` of the active blacklist rule with `value`, or None."""
    for rule in _group(doc, kind, "blacklist"):
        if _value_matches(rule, value) and rule.get("active") is True:
            got = rule.get("direction")
            return got if isinstance(got, str) else None
    return None


# --------------------------------------------------------------------------
# Observations: ping, TCP connect, systemctl (subprocess lists, never a shell)
# --------------------------------------------------------------------------


def ping(host: str, count: int) -> tuple[bool, Optional[float]]:
    """Return (exit status was 0, packet-loss percent or None if unparsed)."""
    try:
        res = subprocess.run(
            ["ping", "-4", "-n", "-c", str(count), "-W", PING_WAIT_S, host],
            capture_output=True,
            text=True,
            timeout=SUBPROCESS_TIMEOUT_S,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return False, None
    match = LOSS_RE.search(res.stdout)
    return res.returncode == 0, float(match.group(1)) if match else None


def ping_once_ok(host: str) -> bool:
    ok, _ = ping(host, 1)
    return ok


def ping_outcome(host: str) -> str:
    """'reply', 'eperm' (dropped on the way out) or 'timeout' (no reply)."""
    # 1. Send probe: a drop at LOCAL_OUT makes the send itself fail with EPERM.
    #    Rules match by address, so a UDP datagram gets the ICMP packet's verdict.
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.settimeout(CONNECT_TIMEOUT_S)
        sock.sendto(b"x", (host, UDP_PROBE_PORT))
    except PermissionError:
        return "eperm"
    except OSError:
        pass  # e.g. network unreachable: not a firewall drop, ask ping below
    finally:
        sock.close()
    # 2. Reply probe: only the exit status counts, never ping's output text.
    try:
        res = subprocess.run(
            ["ping", "-4", "-n", "-c", "1", "-W", PING_WAIT_S, host],
            capture_output=True,
            text=True,
            timeout=SUBPROCESS_TIMEOUT_S,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return "timeout"
    return "reply" if res.returncode == 0 else "timeout"


def connect(port: int) -> str:
    """'ok', 'timeout' (SYN dropped) or 'error:<name>'."""
    try:
        with socket.create_connection((LOOPBACK, port), timeout=CONNECT_TIMEOUT_S):
            return "ok"
    except socket.timeout:
        return "timeout"
    except OSError as err:
        return f"error:{type(err).__name__}"


def service_active(unit: str) -> bool:
    try:
        res = subprocess.run(
            ["systemctl", "is-active", unit],
            capture_output=True,
            text=True,
            timeout=SUBPROCESS_TIMEOUT_S,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return False
    return res.stdout.strip() == "active"


def wait_until(cond: Callable[[], bool], wait_s: float, period_s: float) -> bool:
    deadline = time.monotonic() + wait_s
    while True:
        if cond():
            return True
        if time.monotonic() >= deadline:
            return False
        time.sleep(period_s)


# --------------------------------------------------------------------------
# Loopback listeners (one thread per port)
# --------------------------------------------------------------------------


class Listener:
    def __init__(self, port: int) -> None:
        self.port = port
        self.stop = threading.Event()
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        self.sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self.sock.bind((LOOPBACK, port))
        self.sock.listen(16)
        self.sock.settimeout(0.5)
        self.thread = threading.Thread(target=self._run, daemon=True)
        self.thread.start()

    def _run(self) -> None:
        while not self.stop.is_set():
            try:
                conn, _ = self.sock.accept()
            except socket.timeout:
                continue
            except OSError:
                return
            conn.close()

    def close(self) -> None:
        self.stop.set()
        self.thread.join(timeout=2.0)
        self.sock.close()


# --------------------------------------------------------------------------
# The test
# --------------------------------------------------------------------------


class SystemTest:
    def __init__(self, api: Api, wait_s: float) -> None:
        self.api = api
        self.wait_s = wait_s
        # Ids THIS run created (P1, P3, P3a/P3b) - the only ids the cleanup may delete.
        self.ip_id: Optional[int] = None
        self.port_id: Optional[int] = None
        self.dir_id: Optional[int] = None
        # A POST that was accepted but whose id was not seen yet.
        self.ip_posted = False
        self.port_posted = False
        self.dir_posted = False
        self.cleaned = False

    # P0 -------------------------------------------------------------------
    def p0_preflight(self) -> None:
        if not os.path.isdir("/sys/module/firewall_module"):
            raise StepFailed("/sys/module/firewall_module missing (module not loaded)")
        if not service_active("firewall-agent"):
            raise StepFailed("systemctl is-active firewall-agent != active")
        doc = self.api.get_rules()
        # Absence first: never touch a rule this run did not create.
        if rules_with_value(doc, "ips", TEST_IP):
            raise StepFailed(f"test value {TEST_IP} already present - aborting")
        if rules_with_value(doc, "ports", TEST_PORT):
            raise StepFailed(f"test value {TEST_PORT} already present - aborting")
        if rules_with_value(doc, "ips", DIR_IP):
            raise StepFailed(f"test value {DIR_IP} already present - aborting")
        for host in (TEST_IP, CONTROL_IP):
            if not ping_once_ok(host):
                raise StepFailed(f"{host} not reachable before the test")
        if not ping_once_ok(DIR_IP):
            raise StepFailed(f"{DIR_IP} not reachable before the test")
        for port in (TEST_PORT, CONTROL_PORT):
            got = connect(port)
            if got != "ok":
                raise StepFailed(f"connect {LOOPBACK}:{port} -> {got} before the test")

    # P1 -------------------------------------------------------------------
    def p1_create_ip(self) -> None:
        self.api.expect(
            "POST", "/ips", HTTP_ACCEPTED, {"values": [TEST_IP], "mode": "blacklist"}
        )
        self.ip_posted = True
        self.ip_id = self._wait_for_id("ips", TEST_IP)
        if self.ip_id is None:
            raise StepFailed(f"{TEST_IP} not present and active in GET within {self.wait_s}s")

    # P2 -------------------------------------------------------------------
    def p2_ip_enforced(self) -> None:
        if not wait_until(lambda: not ping_once_ok(TEST_IP), self.wait_s, PROBE_POLL_S):
            raise StepFailed(f"{TEST_IP} still reachable after {self.wait_s}s (never enforced)")
        _, loss = ping(TEST_IP, 3)
        if loss != 100.0:
            raise StepFailed(f"ping -c3 {TEST_IP}: loss {loss}% (want 100%)")
        _, loss = ping(CONTROL_IP, 3)
        if loss != 0.0:
            raise StepFailed(f"ping -c3 {CONTROL_IP} (control): loss {loss}% (want 0%)")

    # P3 -------------------------------------------------------------------
    def p3_port_enforced(self) -> None:
        self.api.expect(
            "POST", "/ports", HTTP_ACCEPTED, {"values": [TEST_PORT], "mode": "blacklist"}
        )
        self.port_posted = True
        self.port_id = self._wait_for_id("ports", TEST_PORT)
        if self.port_id is None:
            raise StepFailed(f"port {TEST_PORT} not present and active in GET within {self.wait_s}s")
        if not wait_until(lambda: connect(TEST_PORT) == "timeout", self.wait_s, PROBE_POLL_S):
            raise StepFailed(f"connect {LOOPBACK}:{TEST_PORT} not blocked within {self.wait_s}s")
        got = connect(CONTROL_PORT)
        if got != "ok":
            raise StepFailed(f"connect {LOOPBACK}:{CONTROL_PORT} (control) -> {got}")

    # P3a ------------------------------------------------------------------
    def p3a_dst_outgoing_dropped(self) -> None:
        self.api.expect(
            "POST",
            "/ips",
            HTTP_ACCEPTED,
            {"values": [DIR_IP], "mode": "blacklist", "direction": "dst"},
        )
        self.dir_posted = True
        self.dir_id = self._wait_for_id("ips", DIR_IP)
        if self.dir_id is None:
            raise StepFailed(f"{DIR_IP} not present and active in GET within {self.wait_s}s")
        got_dir = rule_direction(self.api.get_rules(), "ips", DIR_IP)
        if got_dir != "dst":
            raise StepFailed(f"GET: {DIR_IP} direction {got_dir!r} (want 'dst')")
        seen: list[str] = [""]

        def dropped_out() -> bool:
            seen[0] = ping_outcome(DIR_IP)
            return seen[0] == "eperm"

        if not wait_until(dropped_out, self.wait_s, PROBE_POLL_S):
            raise StepFailed(f"{DIR_IP} dst: last outcome {seen[0]!r} after {self.wait_s}s (want 'eperm')")
        got = ping_outcome(CONTROL_IP)
        if got != "reply":
            raise StepFailed(f"{CONTROL_IP} (control) -> {got!r} (want 'reply')")

    # P3b ------------------------------------------------------------------
    def p3b_src_reply_dropped(self) -> None:
        assert self.dir_id is not None
        # The app has no "change direction": delete, then create again.
        self.api.expect("DELETE", "/rules", HTTP_ACCEPTED, {"ids": [self.dir_id]})
        if not wait_until(
            lambda: not rules_with_value(self.api.get_rules(), "ips", DIR_IP),
            self.wait_s,
            GET_POLL_S,
        ):
            raise StepFailed(f"{DIR_IP} dst rule still in GET {self.wait_s}s after DELETE")
        self.dir_id = None
        self.dir_posted = False
        self.api.expect(
            "POST",
            "/ips",
            HTTP_ACCEPTED,
            {"values": [DIR_IP], "mode": "blacklist", "direction": "src"},
        )
        self.dir_posted = True
        self.dir_id = self._wait_for_id("ips", DIR_IP)
        if self.dir_id is None:
            raise StepFailed(f"{DIR_IP} not present and active in GET within {self.wait_s}s")
        got_dir = rule_direction(self.api.get_rules(), "ips", DIR_IP)
        if got_dir != "src":
            raise StepFailed(f"GET: {DIR_IP} direction {got_dir!r} (want 'src')")
        seen: list[str] = [""]

        # 'reply' (between the two syncs) and a send drop (the old dst rule
        # still installed) both keep waiting.
        def reply_dropped() -> bool:
            seen[0] = ping_outcome(DIR_IP)
            return seen[0] == "timeout"

        if not wait_until(reply_dropped, self.wait_s, PROBE_POLL_S):
            raise StepFailed(f"{DIR_IP} src: last outcome {seen[0]!r} after {self.wait_s}s (want 'timeout')")
        got = ping_outcome(CONTROL_IP)
        if got != "reply":
            raise StepFailed(f"{CONTROL_IP} (control) -> {got!r} (want 'reply')")

    # P3c ------------------------------------------------------------------
    def p3c_direction_cleanup(self) -> None:
        assert self.dir_id is not None
        self.api.expect("DELETE", "/rules", HTTP_ACCEPTED, {"ids": [self.dir_id]})
        if not wait_until(
            lambda: not rules_with_value(self.api.get_rules(), "ips", DIR_IP),
            self.wait_s,
            GET_POLL_S,
        ):
            raise StepFailed(f"{DIR_IP} src rule still in GET {self.wait_s}s after DELETE")
        # Gone from the app: never DELETE this id again in final_cleanup().
        self.dir_id = None
        self.dir_posted = False
        if not wait_until(lambda: ping_outcome(DIR_IP) == "reply", self.wait_s, PROBE_POLL_S):
            raise StepFailed(f"{DIR_IP} still not answering {self.wait_s}s after DELETE")

    # P4 -------------------------------------------------------------------
    def p4_deactivate_ip(self) -> None:
        assert self.ip_id is not None
        self.api.expect(
            "PATCH", "/rules/status", HTTP_ACCEPTED, {"ids": [self.ip_id], "active": False}
        )
        if not wait_until(lambda: ping_once_ok(TEST_IP), self.wait_s, PROBE_POLL_S):
            raise StepFailed(f"{TEST_IP} still blocked {self.wait_s}s after deactivation")
        got = connect(TEST_PORT)
        if got != "timeout":
            raise StepFailed(f"port {TEST_PORT} no longer blocked ({got}) - only the IP rule changed")

    # P5 -------------------------------------------------------------------
    def p5_cleanup(self) -> None:
        ids = self._own_ids()
        self.api.expect("DELETE", "/rules", HTTP_ACCEPTED, {"ids": ids})
        self.cleaned = True

        def both_absent() -> bool:
            doc = self.api.get_rules()
            return not rules_with_value(doc, "ips", TEST_IP) and not rules_with_value(
                doc, "ports", TEST_PORT
            )

        if not wait_until(both_absent, self.wait_s, GET_POLL_S):
            raise StepFailed(f"test rules still in GET {self.wait_s}s after DELETE")
        if not wait_until(lambda: connect(TEST_PORT) == "ok", self.wait_s, PROBE_POLL_S):
            raise StepFailed(f"port {TEST_PORT} still blocked {self.wait_s}s after DELETE")

    # finally --------------------------------------------------------------
    def final_cleanup(self) -> None:
        """Runs even after a failure. Deletes only ids this run created."""
        if self.cleaned:
            return
        # A POST of this run was accepted but its id was never seen: the
        # writer may have applied it since. The value was asserted absent in
        # P0, so a rule with it now is this run's own.
        try:
            if self.ip_posted and self.ip_id is None:
                self.ip_id = active_or_any_id(self.api.get_rules(), "ips", TEST_IP)
            if self.port_posted and self.port_id is None:
                self.port_id = active_or_any_id(self.api.get_rules(), "ports", TEST_PORT)
            if self.dir_posted and self.dir_id is None:
                self.dir_id = active_or_any_id(self.api.get_rules(), "ips", DIR_IP)
        except StepFailed as err:
            print(f"cleanup: id lookup failed: {err}")
        ids = self._own_ids()
        if not ids:
            return
        status, body = self.api.request("DELETE", "/rules", {"ids": ids})
        if status == HTTP_ACCEPTED:
            print(f"cleanup: DELETE ids {ids} accepted")
        else:
            print(
                f"cleanup: DELETE ids {ids} -> status {status}, "
                f"body {body[:FAIL_BODY_BYTES]!r}"
            )

    # helpers --------------------------------------------------------------
    def _own_ids(self) -> list[int]:
        return [i for i in (self.ip_id, self.port_id, self.dir_id) if i is not None]

    def _wait_for_id(self, kind: str, value: Any) -> Optional[int]:
        found: list[Optional[int]] = [None]

        def present() -> bool:
            found[0] = active_blacklist_id(self.api.get_rules(), kind, value)
            return found[0] is not None

        wait_until(present, self.wait_s, GET_POLL_S)
        return found[0]


def active_or_any_id(doc: dict[str, Any], kind: str, value: Any) -> Optional[int]:
    for rule in rules_with_value(doc, kind, value):
        rid = rule.get("id")
        if isinstance(rid, int) and not isinstance(rid, bool) and rid > 0:
            return rid
    return None


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Stage 12 system test: app rule change -> packet filtering (run in the VM)."
    )
    parser.add_argument(
        "--api-base",
        default=os.environ.get("SYSTEM_TEST_API_BASE", DEFAULT_API_BASE),
        help="Node.js API prefix (env SYSTEM_TEST_API_BASE)",
    )
    parser.add_argument(
        "--user-id",
        default=os.environ.get("SYSTEM_TEST_USER_ID", DEFAULT_USER_ID),
        help="X-User-Id, the agent's FIREWALL_USER_ID (env SYSTEM_TEST_USER_ID)",
    )
    parser.add_argument(
        "--wait",
        default=os.environ.get("SYSTEM_TEST_WAIT_S", DEFAULT_WAIT_S),
        help="seconds to wait for each change to take effect (env SYSTEM_TEST_WAIT_S)",
    )
    args = parser.parse_args(argv)
    if not re.fullmatch(r"[1-9][0-9]{0,9}", args.user_id):
        parser.error("user id must be a positive integer")
    try:
        args.wait = float(args.wait)
    except ValueError:
        parser.error("wait must be a number of seconds")
    if not 1.0 <= args.wait <= 3600.0:
        parser.error("wait must be within 1..3600 seconds")
    if not args.api_base.startswith(("http://", "https://")):
        parser.error("api base must be an http(s) URL")
    return args


def main(argv: list[str]) -> int:
    args = parse_args(argv)
    test = SystemTest(Api(args.api_base, args.user_id), args.wait)
    steps: list[tuple[str, Callable[[], None]]] = [
        ("P0 preflight", test.p0_preflight),
        ("P1 create ip blacklist rule", test.p1_create_ip),
        ("P2 ip rule enforced", test.p2_ip_enforced),
        ("P3 port rule enforced", test.p3_port_enforced),
        ("P3a ip dst rule: outgoing dropped", test.p3a_dst_outgoing_dropped),
        ("P3b ip src rule: reply dropped", test.p3b_src_reply_dropped),
        ("P3c direction cleanup", test.p3c_direction_cleanup),
        ("P4 deactivate ip rule", test.p4_deactivate_ip),
        ("P5 cleanup", test.p5_cleanup),
    ]
    listeners: list[Listener] = []
    passed = 0
    try:
        try:
            for port in (TEST_PORT, CONTROL_PORT):
                listeners.append(Listener(port))
        except OSError as err:
            print(f"FAIL P0 preflight: cannot listen on {LOOPBACK}: {type(err).__name__}")
            return 1
        for name, step in steps:
            try:
                step()
            except StepFailed as err:
                print(f"FAIL {name}: {err}")
                break
            print(f"PASS {name}")
            passed += 1
    finally:
        test.final_cleanup()
        for listener in listeners:
            listener.close()
    return 0 if passed == len(steps) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
