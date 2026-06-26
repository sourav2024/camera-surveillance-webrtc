# --- build stage ---
FROM oven/bun:1 AS build

WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .

# Vite inlines these at build time; point the browser at the published host ports.
ARG VITE_API_URL=http://localhost:3001
ARG VITE_WORKER_URL=http://localhost:8080
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_WORKER_URL=$VITE_WORKER_URL

RUN bun run build

# --- serve stage ---
FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
