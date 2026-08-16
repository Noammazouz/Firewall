# Quick Start Guide

## Run the Server

This project runs exclusively through Docker Compose - copy `.env.example` to `.env.dev` and fill in real values first.

```bash
npm run docker:dev
```

Server starts on `http://localhost:3000`. See the [README's Getting Started section](../README.md#getting-started) for the full workflow (prod stack, running tests, logs, etc.).

## Test the API

### Smoke test script (all curls at once)
With the dev stack running (`npm run docker:dev`), in another terminal from the project root:

```powershell
.\scripts\smoke-test.ps1
```

### 1. Health Check
```bash
curl http://localhost:3000/health
```

Response:
```json
{"status":"ok"}
```

### 2. Add Rules
```bash
# Add IPs to blacklist
curl -X POST http://localhost:3000/api/firewall/ips \
  -H "Content-Type: application/json" \
  -d '{"values":["1.1.1.1","8.8.8.8"],"mode":"blacklist"}'

# Add domains to blacklist
curl -X POST http://localhost:3000/api/firewall/domains \
  -H "Content-Type: application/json" \
  -d '{"values":["malware.com","spam.net"],"mode":"blacklist"}'

# Add ports to blacklist
curl -X POST http://localhost:3000/api/firewall/ports \
  -H "Content-Type: application/json" \
  -d '{"values":[22,23,3389],"mode":"blacklist"}'
```

### 3. View Rules
```bash
# Get all rules
curl http://localhost:3000/api/firewall/rules

# Get only IP rules
curl http://localhost:3000/api/firewall/rules?type=ip
```

### 4. Deactivate Rules
```bash
curl -X PATCH http://localhost:3000/api/firewall/rules/status \
  -H "Content-Type: application/json" \
  -d '{"ids":[1,2],"active":false}'
```

### 5. Remove Rules
```bash
curl -X DELETE http://localhost:3000/api/firewall/rules \
  -H "Content-Type: application/json" \
  -d '{"ids":[1,2]}'
```

## Project Structure

```
FireWall/src/
├── domain/              # Business logic (no dependencies)
├── application/         # Use cases & ports (interfaces)
└── adapters/            # HTTP, storage, etc.
```

## Key Files

- `README.md` - Full documentation (project root)
- `docs/API_EXAMPLES.md` - All API examples
- `docs/IMPLEMENTATION_SUMMARY.md` - What was built
- `.cursor/rules/FIREWALL_RULES.md` - Development rules

## Development

```bash
npm run docker:dev        # Start with hot reload
npm run docker:test       # Run the test suite
npm run docker:dev:down   # Stop the stack
```

## Git Workflow

```bash
# Create feature branch
git checkout -b feature/my-feature

# Make changes, commit
git add .
git commit -m "feat: add my feature"

# Push and create PR
git push -u origin feature/my-feature
# Then create PR on GitHub to merge into main
```

## Common Issues

### Server won't start
- Check if port 3000 (backend) or 5433 (Postgres) is already in use on the host
- Run `docker compose --env-file .env.dev -f docker-compose.dev.yml logs backend` to see the connection-retry logs

### Validation errors
- IPs must be valid IPv4 (e.g., `192.168.1.1`)
- Domains must not include protocol/path (e.g., `example.com` not `https://example.com`)
- Ports must be 1-65535
- Mode must be `"blacklist"` or `"whitelist"`

## Architecture

Request flow:
```
HTTP Request 
  → Middleware (logger)
  → Controller (validation)
  → Use Case (business logic)
  → Repository (storage)
  → Response
```

Each layer is independent and testable.
