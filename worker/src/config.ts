export const config = {
  port: Number(process.env.WORKER_PORT ?? 8080),
  backendUrl: process.env.BACKEND_URL ?? "http://localhost:3001",
  workerToken: process.env.WORKER_TOKEN ?? "dev-worker-token-change-me",
  pollIntervalMs: Number(process.env.POLL_INTERVAL_MS ?? 3000),
  modelPath: process.env.MODEL_PATH ?? "./models/yolov8n.onnx",
  detectFps: Number(process.env.DETECT_FPS ?? 3),
  detectConfidence: Number(process.env.DETECT_CONFIDENCE ?? 0.5),
  // Minimum gap between persisted alerts per camera (basic rate limiting).
  alertCooldownMs: Number(process.env.ALERT_COOLDOWN_MS ?? 5000),
  publicIp: process.env.PUBLIC_IP ?? "127.0.0.1",
  // WebRTC/ICE: advertise a reachable host IP and a fixed UDP port range so
  // media works from outside a container. Empty/0 = werift defaults (local dev).
  iceHostIp: process.env.ICE_HOST_IP ?? "",
  icePortMin: Number(process.env.ICE_PORT_MIN ?? 0),
  icePortMax: Number(process.env.ICE_PORT_MAX ?? 0),
};
