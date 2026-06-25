// Mirrors the backend contract (backend/src/types.ts). Keep in sync.

export type CameraStatus = "stopped" | "connecting" | "live" | "error";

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

export interface Alert {
  id: string;
  cameraId: string;
  type: string;
  confidence: number;
  bbox: [number, number, number, number];
  frameW: number;
  frameH: number;
  detectedAt: string;
}

export interface DetectionEvent {
  type: "person_detected";
  cameraId: string;
  confidence: number;
  bbox: [number, number, number, number];
  detectedAt: string;
  frameW: number;
  frameH: number;
}

export interface CameraStats {
  cameraId: string;
  fps: number;
  detectionsPerMin: number;
  status?: CameraStatus;
}

export type WsMessage =
  | { kind: "hello"; data: { ok: boolean } }
  | { kind: "alert"; data: DetectionEvent }
  | { kind: "stats"; data: CameraStats };

export interface AuthUser {
  id: string;
  username: string;
}
