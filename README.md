# Firewall

A firewall-management system: rules are managed in a website or through an API, and enforced in the Linux kernel.

| Folder | What it is | Where it runs |
|---|---|---|
| [`firewall/`](firewall/README.md) | Next.js website, Node.js API, RabbitMQ, Python rule service, PostgreSQL (Docker Compose) | Host machine (Docker) |
| [`kernel/`](kernel/README.md) | Netfilter kernel module, user-space agent, systemd deployment | Ubuntu 26.04 VM, kernel 7.0+ |

The agent in the VM polls `GET /api/firewall/rules` on the host over the VirtualBox host-only
network and installs the active rules in the kernel through Generic Netlink.

## Run it

1. Host: `cd firewall`, create the `.env.dev` files from the `.env.example` files, then
   `docker compose --env-file .env.dev -f docker-compose.dev.yml up -d --build`. The website is at
   <http://127.0.0.1:3001>, the API at <http://localhost:3000>. There is no login yet.
2. VM: share this repo into the VM, then `cd kernel`, `make -C kernel && make -C firewall-agent`,
   `sudo sh deploy/install.sh`, and set `FIREWALL_API_URL` in `/etc/firewall-agent.conf`.

Details, tests and design decisions are in each folder's README.

## Automatic checks

GitHub Actions ([`checks.yml`](.github/workflows/checks.yml)) runs the tests, lint, type checks, dependency audits and a secret
scan on every pull request, and Dependabot proposes updates once a week. How to run each check yourself:
[`firewall/AGENT.md`](firewall/AGENT.md), "GitHub Actions".

## History

Both folders were imported with `git subtree add` from the course repositories
`firewall-Noammazouz` and `kernel-Noammazouz` (branch `feature/closeout-stages-1-12`),
keeping their full commit history.