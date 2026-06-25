import { useEffect, useRef, useState } from "react";
import { API_URL } from "./api.ts";
import type { Alert, CameraStats, WsMessage } from "./types.ts";

export type ConnState = "connecting" | "open" | "closed";

interface Realtime {
  conn: ConnState;
  /** Most recent alerts (newest first), capped. */
  alerts: Alert[];
  /** Latest stats per cameraId. */
  stats: Record<string, CameraStats>;
}

// Subscribes to the backend WebSocket and exposes live alerts + per-camera stats.
// Auto-reconnects with a short backoff. Token is passed as a query param since
// browsers cannot set headers on the WS handshake.
export function useRealtime(token: string | null): Realtime {
  const [conn, setConn] = useState<ConnState>("closed");
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [stats, setStats] = useState<Record<string, CameraStats>>({});
  const wsRef = useRef<WebSocket | null>(null);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!token) return;
    let closed = false;

    function connect() {
      setConn("connecting");
      const wsUrl = API_URL.replace(/^http/, "ws") + `/ws?token=${token}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => setConn("open");
      ws.onclose = () => {
        setConn("closed");
        if (!closed) retryRef.current = setTimeout(connect, 2000);
      };
      ws.onerror = () => ws.close();
      ws.onmessage = (evt) => {
        let msg: WsMessage;
        try {
          msg = JSON.parse(evt.data);
        } catch {
          return;
        }
        if (msg.kind === "alert") {
          const d = msg.data;
          const alert: Alert = {
            id: `${d.cameraId}-${d.detectedAt}-${Math.random().toString(36).slice(2, 7)}`,
            cameraId: d.cameraId,
            type: d.type,
            confidence: d.confidence,
            bbox: d.bbox,
            frameW: d.frameW,
            frameH: d.frameH,
            detectedAt: d.detectedAt,
          };
          setAlerts((prev) => [alert, ...prev].slice(0, 100));
        } else if (msg.kind === "stats") {
          setStats((prev) => ({ ...prev, [msg.data.cameraId]: msg.data }));
        }
      };
    }

    connect();
    return () => {
      closed = true;
      if (retryRef.current) clearTimeout(retryRef.current);
      wsRef.current?.close();
    };
  }, [token]);

  return { conn, alerts, stats };
}
