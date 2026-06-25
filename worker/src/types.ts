// Mirrors the backend contract. Keep identical across services.

export type CameraStatus = "stopped" | "connecting" | "live" | "error";

export interface WorkerCamera {
  id: string;
  userId: string;
  name: string;
  rtspUrl: string;
  enabled: boolean;
  desiredRunning: boolean;
  status: CameraStatus;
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

export interface Detection {
  confidence: number;
  bbox: [number, number, number, number]; // [x, y, w, h] in frame pixels
}
