import { useEffect, useRef, useState } from "react";
import type { Camera, CameraStatus } from "../lib/types.ts";

const WORKER_URL = import.meta.env.VITE_WORKER_URL ?? "http://localhost:8080";

type PlayState = "idle" | "connecting" | "playing" | "error";

// Consumes the worker's WebRTC stream using a WHEP-style exchange:
// POST an SDP offer to the worker, apply the SDP answer, render the track.
// While the camera is stopped (or the worker is unreachable) it shows a
// placeholder instead of a video element.
export function VideoStream({
  camera,
  status,
}: {
  camera: Camera;
  status: CameraStatus;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [play, setPlay] = useState<PlayState>("idle");

  const running = status === "live" || status === "connecting";

  useEffect(() => {
    if (!running) {
      setPlay("idle");
      return;
    }
    let pc: RTCPeerConnection | null = null;
    let cancelled = false;

    async function start() {
      setPlay("connecting");
      try {
        pc = new RTCPeerConnection();
        pc.addTransceiver("video", { direction: "recvonly" });
        pc.ontrack = (e) => {
          if (videoRef.current) videoRef.current.srcObject = e.streams[0];
          setPlay("playing");
        };

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        const res = await fetch(`${WORKER_URL}/whep/${camera.id}`, {
          method: "POST",
          headers: { "content-type": "application/sdp" },
          body: offer.sdp ?? "",
        });
        if (!res.ok) throw new Error(`signaling failed: ${res.status}`);
        const answer = await res.text();
        if (cancelled) return;
        await pc.setRemoteDescription({ type: "answer", sdp: answer });
      } catch {
        if (!cancelled) setPlay("error");
      }
    }

    start();
    return () => {
      cancelled = true;
      pc?.close();
    };
  }, [running, camera.id]);

  if (play === "playing") {
    return <video ref={videoRef} autoPlay playsInline muted className="video" />;
  }

  return (
    <div className="video-placeholder">
      <div className="video-icon">📷</div>
      <div className="muted">
        {!running
          ? "Stream stopped"
          : play === "connecting"
            ? "Connecting to stream…"
            : "Waiting for worker stream"}
      </div>
    </div>
  );
}
