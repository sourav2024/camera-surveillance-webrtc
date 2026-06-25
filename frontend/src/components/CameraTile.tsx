import { useMemo } from "react";
import type { Alert, Camera, CameraStats } from "../lib/types.ts";
import { AlertList } from "./AlertList.tsx";
import { VideoStream } from "./VideoStream.tsx";

interface Props {
  camera: Camera;
  alerts: Alert[];
  stats?: CameraStats;
  onStart: (id: string) => void;
  onStop: (id: string) => void;
  onEdit: (camera: Camera) => void;
  onDelete: (id: string) => void;
}

const STATUS_LABEL: Record<Camera["status"], string> = {
  stopped: "Stopped",
  connecting: "Connecting…",
  live: "Live",
  error: "Error",
};

export function CameraTile({
  camera,
  alerts,
  stats,
  onStart,
  onStop,
  onEdit,
  onDelete,
}: Props) {
  // Prefer the live status from realtime stats when present; fall back to the
  // last-known status from the REST payload.
  const status = stats?.status ?? camera.status;
  const running = status === "live" || status === "connecting";

  const cameraAlerts = useMemo(
    () => alerts.filter((a) => a.cameraId === camera.id),
    [alerts, camera.id],
  );

  return (
    <div className="tile">
      <div className="tile-video">
        <VideoStream camera={camera} status={status} />
        <span className={`badge badge-${status}`}>{STATUS_LABEL[status]}</span>
      </div>

      <div className="tile-body">
        <div className="tile-head">
          <div>
            <div className="tile-name">{camera.name}</div>
            <div className="muted tile-loc">{camera.location || "—"}</div>
          </div>
          <div className="tile-stats">
            <span title="frames per second">{(stats?.fps ?? 0).toFixed(1)} fps</span>
            <span title="detections per minute">
              {stats?.detectionsPerMin ?? 0}/min
            </span>
          </div>
        </div>

        <AlertList alerts={cameraAlerts} />

        <div className="tile-actions">
          {running ? (
            <button className="btn-stop" onClick={() => onStop(camera.id)}>
              Stop
            </button>
          ) : (
            <button className="btn-start" onClick={() => onStart(camera.id)}>
              Start
            </button>
          )}
          <button className="link" onClick={() => onEdit(camera)}>
            Edit
          </button>
          <button className="link danger" onClick={() => onDelete(camera.id)}>
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}
