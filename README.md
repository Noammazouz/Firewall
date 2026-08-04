# FireWall (firewall-Noammazouz)

Node.js service scaffolded with **TypeScript**, **npm**, and **Express**, organized with **hexagonal architecture** under `FireWall/src/`.

Remote: [excellenteam-bootcamp-2026/firewall-Noammazouz](https://github.com/excellenteam-bootcamp-2026/firewall-Noammazouz)

## Stack

- TypeScript
- npm
- Node.js
- Express

## Project structure

```text
FireWall/
  src/
    domain/                 # business core (entities, value objects, services)
    application/
      ports/
        in/                 # driving ports (use-case interfaces)
        out/                # driven ports (repos, external services)
      use-cases/            # application use cases
    adapters/
      in/http/              # Express (driving adapters)
      out/persistence/      # infrastructure (driven adapters)
    shared/
    index.ts                # composition root
```

Request flow example (`GET /health`):

`HTTP` → controller → `HealthCheckPort` → `CheckHealthUseCase` → JSON response

## Getting started

```bash
npm install
npm run dev
```

Then open `http://localhost:3000/health`.

| Script | Description |
|--------|-------------|
| `npm run dev` | Run with nodemon + ts-node |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled app from `dist/` |

## GitHub Flow

1. Keep `main` as the production-ready branch.
2. Create a feature branch for work (e.g. `feature/dev`).
3. Commit and push the branch.
4. Open a pull request into `main`.
5. Merge after review, then delete the feature branch.

## Notes

- A log of the initial AI setup conversation is in `AI convestion.txt`.
