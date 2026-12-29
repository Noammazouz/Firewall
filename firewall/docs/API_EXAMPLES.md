# Firewall API Examples

## Base URL
```
http://localhost:3000/api/firewall
```

## Health Check
```bash
curl http://localhost:3000/health
```

## 1. Add IP Addresses

### Add IPs to Blacklist
```bash
curl -X POST http://localhost:3000/api/firewall/ips \
  -H "x-user-id: 1" \
  -H "Content-Type: application/json" \
  -d '{
    "values": ["1.1.1.1", "2.2.2.2"],
    "mode": "blacklist"
  }'
```
Response — **202 Accepted** (the command was validated and confirmed by the message broker; it has **not** been written to the database yet, so there are no rule ids):
```json
{
  "status": "accepted",
  "operation_id": "877ceaea-0b1c-4d35-9a1e-4f2f3e6a9c10"
}
```
> **Breaking change:** this endpoint used to return `201` with the created rules and their ids. The `operation_id` is the same id the Python service logs as `message.received` / `message.persisted`. To see the result, read the rules back (`GET /rules?type=ip`) once the consumer has processed the message. If the message broker is down the response is `503` with code `MESSAGE_BROKER_UNAVAILABLE`.

### Add IPs with a direction (IP rules only)
`direction` says which side of a connection the rule matches: `"src"`, `"dst"` or `"any"`. It is optional and defaults to `"any"`; any other value (`"up"`, `"SRC"`, `null`, a number) is a `400 VALIDATION_ERROR` and nothing is published. Domain and port rules have no direction - a `direction` sent to `POST /domains` or `/ports`, whatever its value, is a `400 VALIDATION_ERROR` (`direction is supported only for IP rules`) and nothing is published.
```bash
curl -X POST http://localhost:3000/api/firewall/ips   -H "x-user-id: 1"   -H "Content-Type: application/json"   -d '{"values": ["203.0.113.90"], "mode": "blacklist", "direction": "src"}'
```
Once the consumer has processed it, `GET /rules?type=ip` shows `{"id": 685, "userId": 1, "type": "ip", "mode": "blacklist", "direction": "src", "value": "203.0.113.90", "active": true, "expiresAt": null}`. Every rule returned by `GET /rules` carries `direction` (`"any"` for domain and port rules).

### Add IPs to Whitelist
```bash
curl -X POST http://localhost:3000/api/firewall/ips \
  -H "x-user-id: 1" \
  -H "Content-Type: application/json" \
  -d '{
    "values": ["192.168.1.1", "10.0.0.1"],
    "mode": "whitelist"
  }'
```
Response: **202 Accepted**, same shape as above (`{ "status": "accepted", "operation_id": "<uuid>" }`).

> **Every write route answers the same way (Project 9, spec 22).** `POST /ips`, `POST /domains`, `POST /ports`,
> `DELETE /rules` and `PATCH /rules/status` validate the request, publish one command to the broker and answer
> **202 Accepted** with `{ "status": "accepted", "operation_id": "<uuid>" }` once the broker has confirmed the
> message **and routed it to the queue**. The Python service applies it afterwards. A malformed request is a
> synchronous **400** and nothing is published; a broker that is down, does not confirm, or cannot route the
> message is a **503** `MESSAGE_BROKER_UNAVAILABLE`. A list may carry at most **100** `values` / `ids`.

## 2. Add Domains

### Add Domains to Blacklist
```bash
curl -X POST http://localhost:3000/api/firewall/domains \
  -H "x-user-id: 1" \
  -H "Content-Type: application/json" \
  -d '{
    "values": ["malware.net", "phishing.com"],
    "mode": "blacklist"
  }'
```
Response: **202 Accepted**, same shape as for IPs (`{ "status": "accepted", "operation_id": "<uuid>" }`).

Domains are published **normalized** - `"  Example.COM "` becomes `example.com` - the form the Python service stores.

> **Breaking change (`5.0.0`):** this endpoint used to return `201` (or `200` when every value was a duplicate)
> with the created rules. A duplicate is now skipped by Python and not reported back over HTTP.

### Add Domains to Whitelist
```bash
curl -X POST http://localhost:3000/api/firewall/domains \
  -H "x-user-id: 1" \
  -H "Content-Type: application/json" \
  -d '{
    "values": ["example.com", "trusted.org"],
    "mode": "whitelist"
  }'
```

## 3. Add Ports

### Add Ports to Blacklist
```bash
curl -X POST http://localhost:3000/api/firewall/ports \
  -H "x-user-id: 1" \
  -H "Content-Type: application/json" \
  -d '{
    "values": [22, 23, 3389],
    "mode": "blacklist"
  }'
```
Response: **202 Accepted**, same shape as for IPs (`{ "status": "accepted", "operation_id": "<uuid>" }`).

> **Breaking change (`5.0.0`):** previously `201` / `200` with the created rules.

### Add Ports to Whitelist
```bash
curl -X POST http://localhost:3000/api/firewall/ports \
  -H "x-user-id: 1" \
  -H "Content-Type: application/json" \
  -d '{
    "values": [80, 443, 8080],
    "mode": "whitelist"
  }'
```

## 4. Get All Rules
```bash
curl -H "x-user-id: 1" http://localhost:3000/api/firewall/rules
```

### Get Rules by Type
```bash
# Get only IP rules
curl -H "x-user-id: 1" http://localhost:3000/api/firewall/rules?type=ip

# Get only Domain rules
curl -H "x-user-id: 1" http://localhost:3000/api/firewall/rules?type=domain

# Get only Port rules
curl -H "x-user-id: 1" http://localhost:3000/api/firewall/rules?type=port
```

## 5. Remove Rules
```bash
curl -X DELETE http://localhost:3000/api/firewall/rules \
  -H "x-user-id: 1" \
  -H "Content-Type: application/json" \
  -d '{
    "ids": [1, 3, 5]
  }'
```
Response: **202 Accepted**, same shape as for IPs (`{ "status": "accepted", "operation_id": "<uuid>" }`).

> **Breaking change (`5.0.0`):** previously `200` with the removed rules, `207` with a `notFound` list, or `404`
> `RULES_NOT_FOUND`. Node can no longer tell which ids exist: the Python service deletes the user's own rules among
> them and logs the ids it did not find; if **none** matched it rejects the command as `RULES_NOT_FOUND` in its log
> (asynchronously, with the `operation_id`). Check the result with `GET /rules`.

## 6. Update Rule Status
```bash
# Deactivate rules
curl -X PATCH http://localhost:3000/api/firewall/rules/status \
  -H "x-user-id: 1" \
  -H "Content-Type: application/json" \
  -d '{
    "ids": [2, 4],
    "active": false
  }'

# Activate rules
curl -X PATCH http://localhost:3000/api/firewall/rules/status \
  -H "x-user-id: 1" \
  -H "Content-Type: application/json" \
  -d '{
    "ids": [2, 4],
    "active": true
  }'
```
Response: **202 Accepted**, same shape as for IPs (`{ "status": "accepted", "operation_id": "<uuid>" }`).

> **Breaking change (`5.0.0`):** previously `200` / `207` / `404`, as for `DELETE /rules`.

## Error Examples

### Invalid IP Address
```bash
curl -X POST http://localhost:3000/api/firewall/ips \
  -H "x-user-id: 1" \
  -H "Content-Type: application/json" \
  -d '{
    "values": ["999.999.999.999"],
    "mode": "blacklist"
  }'
```
Response:
```json
{
  "status": "error",
  "code": "INVALID_IPV4",
  "message": "Invalid IPv4 address: 999.999.999.999"
}
```

### Invalid Domain
```bash
curl -X POST http://localhost:3000/api/firewall/domains \
  -H "x-user-id: 1" \
  -H "Content-Type: application/json" \
  -d '{
    "values": ["https://example.com"],
    "mode": "blacklist"
  }'
```
Response:
```json
{
  "status": "error",
  "code": "INVALID_DOMAIN",
  "message": "Invalid domain: https://example.com. Must not include protocol, path, or port."
}
```

### Invalid Port
```bash
curl -X POST http://localhost:3000/api/firewall/ports \
  -H "x-user-id: 1" \
  -H "Content-Type: application/json" \
  -d '{
    "values": [70000],
    "mode": "blacklist"
  }'
```
Response: **400** - nothing is published. A value that is not a number at all (`"80"`, `null`) is `VALIDATION_ERROR`.
```json
{
  "status": "error",
  "code": "INVALID_PORT",
  "message": "Invalid port: 70000. Ports must be integers between 1 and 65535."
}
```

### Invalid Mode
```bash
curl -X POST http://localhost:3000/api/firewall/ips \
  -H "x-user-id: 1" \
  -H "Content-Type: application/json" \
  -d '{
    "values": ["1.1.1.1"],
    "mode": "invalid"
  }'
```
Response:
```json
{
  "status": "error",
  "code": "VALIDATION_ERROR",
  "message": "Invalid option: expected one of \"blacklist\"|\"whitelist\""
}
```

### Out-of-range Rule Id
```bash
curl -X DELETE http://localhost:3000/api/firewall/rules   -H "x-user-id: 1"   -H "Content-Type: application/json"   -d '{"ids": [0]}'
```
Response: **400** `VALIDATION_ERROR` - ids must be integers in 1..2 147 483 647. Nothing is published.

### Too Many Items
```bash
# 101 ids (the limit is 100 per request, counted as sent - repeats count)
curl -X DELETE http://localhost:3000/api/firewall/rules   -H "x-user-id: 1"   -H "Content-Type: application/json"   -d "{\"ids\": [$(seq -s, 1 101)]}"
```
Response:
```json
{
  "status": "error",
  "code": "VALIDATION_ERROR",
  "message": "ids must contain at most 100 items"
}
```

### Malformed JSON Body
```bash
curl -X POST http://localhost:3000/api/firewall/ips   -H "x-user-id: 1"   -H "Content-Type: application/json"   -d '{"values": ['
```
Response: **400** (any of the five write routes; nothing is published). The message is fixed text - the body is never
echoed back:
```json
{
  "status": "error",
  "code": "INVALID_JSON",
  "message": "Request body is not valid JSON"
}
```

### Body Too Large
A body over Express's default 100 KB limit answers **413**, nothing is published:
```json
{
  "status": "error",
  "code": "PAYLOAD_TOO_LARGE",
  "message": "Request body exceeds the maximum allowed size"
}
```

### Unknown Route
```bash
curl -i http://localhost:3000/api/firewall/nope
```
Response: **404** JSON (not Express's HTML page) for any path no route matches - inside or outside `/api/firewall`,
any method, including a known path with a method it does not have (`PUT /api/firewall/rules`). The message is fixed
text - the path is never echoed back:
```json
{
  "status": "error",
  "code": "ROUTE_NOT_FOUND",
  "message": "Route not found"
}
```

### Broker Cannot Route the Command
If no queue is bound for the command's routing key (for example a CloudAMQP binding expired), the broker returns the
message and the API answers **503** instead of 202:
```json
{
  "status": "error",
  "code": "MESSAGE_BROKER_UNAVAILABLE",
  "message": "Command could not be routed to the message queue"
}
```

## Complete Test Sequence

```bash
# 1. Start with health check
curl http://localhost:3000/health

# 2. Add some IPs  -> 202 Accepted + operation_id. The rows are written by the Python
#    service a moment later, so the consumer must be running, and the ids used in steps 6
#    and 8 below are whatever GET /rules returns - not the ones shown here.
curl -X POST http://localhost:3000/api/firewall/ips \
  -H "x-user-id: 1" \
  -H "Content-Type: application/json" \
  -d '{"values": ["1.1.1.1", "8.8.8.8"], "mode": "blacklist"}'

# 3. Add some domains (202 + operation_id, like every write below)
curl -X POST http://localhost:3000/api/firewall/domains \
  -H "x-user-id: 1" \
  -H "Content-Type: application/json" \
  -d '{"values": ["malicious.com", "spam.net"], "mode": "blacklist"}'

# 4. Add some ports
curl -X POST http://localhost:3000/api/firewall/ports \
  -H "x-user-id: 1" \
  -H "Content-Type: application/json" \
  -d '{"values": [22, 23], "mode": "blacklist"}'

# 5. Get all rules
curl -H "x-user-id: 1" http://localhost:3000/api/firewall/rules

# 6. Deactivate rule with ID 2
curl -X PATCH http://localhost:3000/api/firewall/rules/status \
  -H "x-user-id: 1" \
  -H "Content-Type: application/json" \
  -d '{"ids": [2], "active": false}'

# 7. Get all rules again to see the change
curl -H "x-user-id: 1" http://localhost:3000/api/firewall/rules

# 8. Remove rules 1 and 3
curl -X DELETE http://localhost:3000/api/firewall/rules \
  -H "x-user-id: 1" \
  -H "Content-Type: application/json" \
  -d '{"ids": [1, 3]}'

# 9. Get all rules to verify deletion
curl -H "x-user-id: 1" http://localhost:3000/api/firewall/rules
```

## Rate Limits

Every request that reaches a limiter counts against one of two **independent** per-IP counters (15-minute window, spec 30). `OPTIONS` is the exception: `cors()` answers every `OPTIONS` with 204 before either limiter, so it counts against neither:

| Counter | Methods | Limit |
|---|---|---|
| Write | `POST`, `PATCH`, `DELETE` (and any other method except `OPTIONS`) | **100** requests |
| Read | `GET`, `HEAD` - including `/health` and unknown `GET` paths | **1000** requests |

Reads never use up the write budget and writes never use up the read budget, so a kernel agent polling
`GET /api/firewall/rules` is not starved by write traffic. Over the limit the answer is **429**:

```json
{ "status": "error", "code": "RATE_LIMIT_EXCEEDED", "message": "Too many requests from this IP, please try again later." }
```

with `RateLimit-*` headers on every response that passes through a limiter. The malformed-body 400, the
foreign-`Origin` 403 (`CORS_ORIGIN_DENIED`) and `OPTIONS` answers carry no `RateLimit-*` header: the body is parsed (and CORS runs)
before the limiters, so those are not counted.
