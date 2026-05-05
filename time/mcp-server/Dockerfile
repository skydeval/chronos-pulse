# Stage 1: build TypeScript
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# Stage 2: production runtime
FROM node:22-alpine
WORKDIR /app

# Production deps only.
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /app/build ./build

# wget for the docker healthcheck.
RUN apk add --no-cache wget

# Run as non-root.
RUN addgroup -S mcp && adduser -S mcp -G mcp && chown -R mcp:mcp /app
USER mcp:mcp

EXPOSE 3000

# Default to HTTP mode in container; override CMD for stdio if needed.
CMD ["node", "build/http.js"]
