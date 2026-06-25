import { config } from "./config.ts";
import type { CameraStatus, DetectionEvent, WorkerCamera } from "./types.ts";

// Thin client for the backend's internal (worker-token protected) API.
const headers = {
  "content-type": "application/json",
  "x-worker-token": config.workerToken,
};

export const backend = {
  // Desired state of every camera, to reconcile against.
  async listCameras(): Promise<WorkerCamera[]> {
    const res = await fetch(`${config.backendUrl}/internal/cameras`, { headers });
    if (!res.ok) throw new Error(`listCameras: HTTP ${res.status}`);
    return res.json() as Promise<WorkerCamera[]>;
  },

  async reportStatus(cameraId: string, status: CameraStatus): Promise<void> {
    await fetch(`${config.backendUrl}/internal/cameras/${cameraId}/status`, {
      method: "POST",
      headers,
      body: JSON.stringify({ status }),
    }).catch((e) => console.error("reportStatus failed:", e.message));
  },

  async postAlert(event: DetectionEvent): Promise<void> {
    await fetch(`${config.backendUrl}/internal/alerts`, {
      method: "POST",
      headers,
      body: JSON.stringify(event),
    }).catch((e) => console.error("postAlert failed:", e.message));
  },

  async postStats(stats: {
    cameraId: string;
    fps: number;
    detectionsPerMin: number;
    status?: CameraStatus;
  }): Promise<void> {
    await fetch(`${config.backendUrl}/internal/stats`, {
      method: "POST",
      headers,
      body: JSON.stringify(stats),
    }).catch((e) => console.error("postStats failed:", e.message));
  },
};
