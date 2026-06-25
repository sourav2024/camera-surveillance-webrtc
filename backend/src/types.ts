// Shared contract types. This exact event format is mirrored across
// worker -> API -> DB -> WebSocket. Keep it identical everywhere.

export type CameraStatus = "stopped" | "connecting" | "live" | "error";

/** A single person-detection event produced by the worker. */
export interface DetectionEvent {
  type: "person_detected";
  cameraId: string;
  confidence: number;
  /** Pixel coordinates within the frame: [x, y, w, h]. */
  bbox: [number, number, number, number];
  /** ISO-8601 timestamp. */
  detectedAt: string;
  frameW: number;
  frameH: number;
}

/** Per-camera runtime stats pushed to the dashboard. */
export interface CameraStats {
  cameraId: string;
  fps: number;
  detectionsPerMin: number;
  status?: CameraStatus;
}

/** WebSocket envelope (server -> client). */
export type WsMessage =
  | { kind: "alert"; data: DetectionEvent }
  | { kind: "stats"; data: CameraStats };

export interface User {
  id: string;
  username: string;
}

export interface Camera {
  id: string;
  userId: string;
  name: string;
  rtspUrl: string;
  location: string | null;
  enabled: boolean;
  status: CameraStatus;
  createdAt: string;
  updatedAt: string;
}
