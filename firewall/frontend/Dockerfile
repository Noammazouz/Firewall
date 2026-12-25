# ---- Dependencies: everything in package-lock.json, dev tools included ----
FROM node:24-alpine AS deps

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

# ---- Development stage: `next dev`. docker-compose.dev.yml mounts the source over /app ----
FROM node:24-alpine AS development

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

EXPOSE 3001

# Not `npm run dev`: npm would sit between Docker's stop signal and the launcher.
# The later -H wins over the launcher's 127.0.0.1, which nothing outside the container could reach. The compose file
# publishes the port on the host's 127.0.0.1 only.
CMD ["node", "scripts/dev.mjs", "-H", "0.0.0.0"]

# ---- Builder stage: compiles the production server. Needs no settings ----
FROM node:24-alpine AS builder

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# public/ is optional in Next.js, but the COPY below fails without it.
RUN mkdir -p public && npm run build

# ---- Production stage: only the standalone output, public/, the static files and the PORT check ----
FROM node:24-alpine AS production

ENV NODE_ENV=production
# Docker sets HOSTNAME to the container's ID, and server.js would listen on that name only.
ENV HOSTNAME=0.0.0.0

WORKDIR /app

RUN addgroup -S appgroup && adduser -S appuser -G appgroup

COPY --from=builder --chown=appuser:appgroup /app/.next/standalone ./
COPY --from=builder --chown=appuser:appgroup /app/public ./public
COPY --from=builder --chown=appuser:appgroup /app/.next/static ./.next/static
COPY --chown=appuser:appgroup src/config/checkPort.mjs src/config/wholeNumber.mjs ./start/

USER appuser

EXPOSE 3001

# With a PORT that is missing, 0 or a text, server.js would silently listen on 3000. checkPort.mjs runs before it.
CMD ["node", "--import", "./start/checkPort.mjs", "server.js"]
