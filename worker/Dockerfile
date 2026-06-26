FROM oven/bun:1

# ffmpeg for RTSP ingest/encode; libgomp1 is required by onnxruntime.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg libgomp1 ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install deps (onnxruntime-node is in trustedDependencies so its postinstall
# runs and downloads the native binary).
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .

# Bake the detection model into the image so the service is self-contained.
RUN bun run fetch-model

EXPOSE 8080
# ICE/media UDP range (keep in sync with docker-compose port mapping).
EXPOSE 40000-40010/udp

CMD ["bun", "run", "start"]
