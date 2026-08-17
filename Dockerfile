# ---- Builder stage: full devDependencies, compiles TypeScript ----
FROM node:20-alpine AS builder

WORKDIR /app

COPY node-service/package.json node-service/package-lock.json ./
RUN npm ci

COPY node-service/tsconfig.json ./
COPY node-service/src ./src

RUN npm run build

# ---- Production stage: only prod dependencies + compiled output ----
FROM node:20-alpine AS production

ENV NODE_ENV=production

WORKDIR /app

COPY node-service/package.json node-service/package-lock.json ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist

RUN addgroup -S appgroup && adduser -S appuser -G appgroup && \
    chown -R appuser:appgroup /app
USER appuser

EXPOSE 3000

CMD ["node", "dist/main/index.js"]
