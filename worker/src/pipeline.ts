import { config } from "./config.ts";
import { backend } from "./backend.ts";
import { mediaHub } from "./webrtc.ts";
import type { Detector } from "./detector.ts";
import type { WorkerCamera } from "./types.ts";

const DET_SIZE = 640;
const FRAME_BYTES = DET_SIZE * DET_SIZE * 3; // rgb24 640x640

function rtspArgs(url: string): string[] {
  return url.startsWith("rtsp://") ? ["-rtsp_transport", "tcp"] : [];
}

// Runs one camera end-to-end: RTSP -> WebRTC re-stream + person detection.
// Two independent ffmpeg processes so encoding and detection don't block each
// other. Designed to fail in isolation: an error here never touches other cameras.
export class CameraPipeline {
  private encoder?: ReturnType<typeof Bun.spawn>;
  private decoder?: ReturnType<typeof Bun.spawn>;
  private running = false;
  private framesSinceTick = 0;
  private detTimestamps: number[] = []; // detection times (ms) for rate calc
  private lastAlertAt = 0; // for per-camera alert cooldown
  private statsTimer?: ReturnType<typeof setInterval>;
  private origW = DET_SIZE;
  private origH = DET_SIZE;

  constructor(
    private camera: WorkerCamera,
    private detector: Detector,
  ) {}

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    console.log(`[pipeline:${this.camera.id}] starting (${this.camera.rtspUrl})`);
    await backend.reportStatus(this.camera.id, "connecting");

    // Register the WebRTC track + start ffmpeg immediately so media is available
    // right away. Probe source dimensions in the background (only used to scale
    // detection boxes back to source pixels).
    this.startEncoder();
    this.startDecoderAndDetect();
    this.startStats();
    this.probeDimensions().catch(() => {});
  }

  // Best-effort source resolution probe so detection boxes map to real pixels.
  private async probeDimensions(): Promise<void> {
    try {
      const proc = Bun.spawn(
        [
          "ffprobe", ...rtspArgs(this.camera.rtspUrl),
          "-v", "error", "-select_streams", "v:0",
          "-show_entries", "stream=width,height",
          "-of", "csv=p=0", this.camera.rtspUrl,
        ],
        { stdout: "pipe", stderr: "ignore" },
      );
      const out = (await new Response(proc.stdout).text()).trim();
      const [w, h] = out.split(",").map(Number);
      if (w && h) {
        this.origW = w;
        this.origH = h;
      }
    } catch {
      /* keep defaults */
    }
  }

  // ffmpeg: RTSP -> VP8 RTP to the camera's UDP port for WebRTC.
  private startEncoder(): void {
    const media = mediaHub.ensure(this.camera.id);
    const args = [
      "-fflags", "nobuffer", ...rtspArgs(this.camera.rtspUrl),
      "-i", this.camera.rtspUrl,
      "-an",
      "-c:v", "libvpx", "-b:v", "1M", "-deadline", "realtime", "-cpu-used", "5",
      "-pix_fmt", "yuv420p",
      "-payload_type", "96",
      "-f", "rtp", `rtp://127.0.0.1:${media.rtpPort}`,
    ];
    this.encoder = Bun.spawn(["ffmpeg", ...args], { stdout: "ignore", stderr: "ignore" });
    this.encoder.exited.then((code) => {
      if (this.running) {
        console.error(`[pipeline:${this.camera.id}] encoder exited (${code})`);
        this.fail();
      }
    });
  }

  // ffmpeg: RTSP -> downscaled raw RGB frames at DETECT_FPS, piped for inference.
  private startDecoderAndDetect(): void {
    const args = [
      ...rtspArgs(this.camera.rtspUrl),
      "-i", this.camera.rtspUrl,
      "-an",
      "-vf", `fps=${config.detectFps},scale=${DET_SIZE}:${DET_SIZE}`,
      "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1",
    ];
    this.decoder = Bun.spawn(["ffmpeg", ...args], { stdout: "pipe", stderr: "ignore" });
    this.decoder.exited.then((code) => {
      if (this.running) {
        console.error(`[pipeline:${this.camera.id}] decoder exited (${code})`);
        this.fail();
      }
    });
    this.consumeFrames(this.decoder.stdout as ReadableStream<Uint8Array>);
  }

  // Reassembles fixed-size frames from the ffmpeg byte stream and detects.
  private async consumeFrames(stream: ReadableStream<Uint8Array>): Promise<void> {
    const reader = stream.getReader();
    let buf = new Uint8Array(0);
    let liveReported = false;

    while (this.running) {
      const { done, value } = await reader.read();
      if (done) break;
      // Append chunk.
      const merged = new Uint8Array(buf.length + value.length);
      merged.set(buf);
      merged.set(value, buf.length);
      buf = merged;

      while (buf.length >= FRAME_BYTES) {
        const frame = buf.subarray(0, FRAME_BYTES);
        buf = buf.subarray(FRAME_BYTES);

        if (!liveReported) {
          liveReported = true;
          await backend.reportStatus(this.camera.id, "live");
        }
        this.framesSinceTick++;
        await this.runDetection(frame);
      }
    }
    reader.releaseLock();
  }

  private async runDetection(frame: Uint8Array): Promise<void> {
    if (!this.detector.ready) return; // stream-only mode if no model
    try {
      const dets = await this.detector.detect(
        frame, this.origW, this.origH, config.detectConfidence,
      );
      if (dets.length === 0) return;

      const now = Date.now();
      this.detTimestamps.push(...dets.map(() => now));

      // Rate-limit persisted alerts: at most one per cooldown window per camera.
      // Detections still count toward stats (detectionsPerMin) above.
      if (now - this.lastAlertAt < config.alertCooldownMs) return;
      this.lastAlertAt = now;

      // Report the most confident detection in the frame as a person alert.
      const best = dets.reduce((a, b) => (b.confidence > a.confidence ? b : a));
      await backend.postAlert({
        type: "person_detected",
        cameraId: this.camera.id,
        confidence: best.confidence,
        bbox: best.bbox,
        detectedAt: new Date(now).toISOString(),
        frameW: this.origW,
        frameH: this.origH,
      });
    } catch (e) {
      console.error(`[pipeline:${this.camera.id}] detection error:`, (e as Error).message);
    }
  }

  // Emits fps + detections-per-minute once per second.
  private startStats(): void {
    this.statsTimer = setInterval(() => {
      const cutoff = Date.now() - 60_000;
      this.detTimestamps = this.detTimestamps.filter((t) => t >= cutoff);
      backend.postStats({
        cameraId: this.camera.id,
        fps: this.framesSinceTick,
        detectionsPerMin: this.detTimestamps.length,
        status: "live",
      });
      this.framesSinceTick = 0;
    }, 1000);
  }

  private fail(): void {
    backend.reportStatus(this.camera.id, "error");
    this.stop();
  }

  async stop(): Promise<void> {
    if (!this.running) return;
    this.running = false;
    if (this.statsTimer) clearInterval(this.statsTimer);
    this.encoder?.kill();
    this.decoder?.kill();
    await mediaHub.remove(this.camera.id);
    console.log(`[pipeline:${this.camera.id}] stopped`);
  }
}
