import type { Alert } from "../lib/types.ts";

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  return `${Math.floor(m / 60)}h ago`;
}

export function AlertList({ alerts }: { alerts: Alert[] }) {
  if (alerts.length === 0) {
    return <div className="alerts-empty muted">No detections yet</div>;
  }
  return (
    <ul className="alerts">
      {alerts.slice(0, 6).map((a) => (
        <li key={a.id}>
          <span className="dot" />
          <span className="alert-label">Person</span>
          <span className="muted">{Math.round(a.confidence * 100)}%</span>
          <span className="muted alert-time">{timeAgo(a.detectedAt)}</span>
        </li>
      ))}
    </ul>
  );
}
