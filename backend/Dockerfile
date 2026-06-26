FROM oven/bun:1

WORKDIR /app

# Install deps first for better layer caching.
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .

EXPOSE 3001

# Apply schema (idempotent) then start the API.
CMD ["sh", "-c", "bun run migrate && bun run start"]
