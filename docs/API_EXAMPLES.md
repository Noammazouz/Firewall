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
Response:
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

# 3. Add some domains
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
