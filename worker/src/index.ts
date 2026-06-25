import { config } from "./config.ts";
import { backend } from "./backend.ts";
import { Detector } from "./detector.ts";
import { PipelineManager } from "./manager.ts";
import { mediaHub } from "./webrtc.ts";

const detector = new Detector();
try {
  await detector.init(config.modelPath);
} catch (e) {
  console.warn(
    `[worker] could not load model at ${config.modelPath} (${(e as Error).message}). ` +
      `Running in stream-only mode — no detections. Run 'bun run fetch-model'.`,
  );
}

const manager = new PipelineManager(detector);

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type",
};

const server = Bun.serve({
  port: config.port,
  async fetch(req) {
    const url = new URL(req.url);

    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });

    if (url.pathname === "/health") {
      return Response.json({ ok: true, model: detector.ready }, { headers: CORS });
    }

    // WHEP signaling: browser POSTs an SDP offer, gets an SDP answer.
    const whep = url.pathname.match(/^\/whep\/([0-9a-f-]+)$/i);
    if (whep && req.method === "POST") {
      const cameraId = whep[1];
      const offer = await req.text();
      const answer = await mediaHub.answer(cameraId, offer);
      if (!answer) {
        return new Response("camera not streaming", { status: 404, headers: CORS });
      }
      return new Response(answer, {
        headers: { ...CORS, "content-type": "application/sdp" },
      });
    }

    return new Response("not found", { status: 404, headers: CORS });
  },
});

console.log(`📹 Worker listening on http://localhost:${server.port} (model: ${detector.ready})`);

// Control loop: reconcile desired camera state with running pipelines.
async function poll() {
  try {
    const cameras = await backend.listCameras();
    await manager.reconcile(cameras);
  } catch (e) {
    console.error("[worker] poll failed:", (e as Error).message);
  }
}
await poll();
setInterval(poll, config.pollIntervalMs);

// Graceful shutdown.
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    console.log(`\n[worker] ${sig} — shutting down`);
    await manager.stopAll();
    process.exit(0);
  });
}
