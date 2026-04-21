# syntax=docker/dockerfile:1
# ─────────────────────────────────────────────────────────────────────
#  cs2ware backend — runs anywhere that speaks Docker
#    build: docker build -t cs2ware-api .
#    run  : docker run -p 4000:4000 -v cs2ware_data:/app/data --env-file .env cs2ware-api
# ─────────────────────────────────────────────────────────────────────

# --- build stage (compiles better-sqlite3 native bits) ---------------
FROM node:20-bookworm-slim AS build
WORKDIR /app

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      python3 make g++ \
 && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
RUN npm ci --omit=dev

# --- runtime stage ---------------------------------------------------
FROM node:20-bookworm-slim
WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4000

# Persistent dir for data.sqlite + loader download folder.
# Mount a volume here in prod (Render disk, Fly volume, Docker volume).
RUN mkdir -p /app/data /app/public/download

COPY --from=build /app/node_modules ./node_modules
COPY . .

# Point better-sqlite3 at the persistent dir.
ENV DATA_DIR=/app/data

EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:'+process.env.PORT+'/api/health',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"

CMD ["node", "server.js"]
