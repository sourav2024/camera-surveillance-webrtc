import { createSocket, type Socket } from "node:dgram";
import {
  MediaStreamTrack,
  RTCPeerConnection,
  RtpPacket,
} from "werift";
import { config } from "./config.ts";

// ICE options for reaching media from outside a container. Empty in local dev.
function peerConfig(): ConstructorParameters<typeof RTCPeerConnection>[0] {
  const opts: Record<string, unknown> = {};
  if (config.iceHostIp) opts.iceAdditionalHostAddresses = [config.iceHostIp];
  if (config.icePortMin && config.icePortMax) {
    opts.icePortRange = [config.icePortMin, config.icePortMax];
  }
  return opts;
}

interface CameraMedia {
  track: MediaStreamTrack;
  socket: Socket;
  rtpPort: number;
  peers: Set<RTCPeerConnection>;
}

// Manages one VP8 video track per camera. ffmpeg pushes VP8 RTP to a per-camera
// UDP port; we forward those packets onto the werift track, which fans out to
// every browser peer connection subscribed via WHEP.
class MediaHub {
  private cameras = new Map<string, CameraMedia>();
  private nextPort = 5004;

  // Allocates (or returns) the media context for a camera and the UDP port
  // ffmpeg should send RTP to.
  ensure(cameraId: string): CameraMedia {
    const existing = this.cameras.get(cameraId);
    if (existing) return existing;

    const track = new MediaStreamTrack({ kind: "video" });
    const rtpPort = this.nextPort;
    this.nextPort += 2;

    const socket = createSocket("udp4");
    socket.on("message", (data) => {
      try {
        const rtp = RtpPacket.deSerialize(data);
        track.writeRtp(rtp);
      } catch {
        /* ignore malformed packets */
      }
    });
    socket.bind(rtpPort, "127.0.0.1");

    const media: CameraMedia = { track, socket, rtpPort, peers: new Set() };
    this.cameras.set(cameraId, media);
    console.log(`[webrtc] camera ${cameraId} -> RTP udp:127.0.0.1:${rtpPort}`);
    return media;
  }

  // WHEP: take the browser's SDP offer, attach this camera's track, return answer.
  async answer(cameraId: string, offerSdp: string): Promise<string | null> {
    const media = this.cameras.get(cameraId);
    if (!media) return null;

    const pc = new RTCPeerConnection(peerConfig());
    pc.addTransceiver(media.track, { direction: "sendonly" });

    pc.connectionStateChange.subscribe((state) => {
      if (state === "failed" || state === "closed" || state === "disconnected") {
        media.peers.delete(pc);
        pc.close().catch(() => {});
      }
    });
    media.peers.add(pc);

    await pc.setRemoteDescription({ type: "offer", sdp: offerSdp });
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    return pc.localDescription?.sdp ?? null;
  }

  // Tears down a camera's media + all its peer connections.
  async remove(cameraId: string): Promise<void> {
    const media = this.cameras.get(cameraId);
    if (!media) return;
    for (const pc of media.peers) await pc.close().catch(() => {});
    media.socket.close();
    media.track.stop();
    this.cameras.delete(cameraId);
    console.log(`[webrtc] removed camera ${cameraId}`);
  }
}

export const mediaHub = new MediaHub();
