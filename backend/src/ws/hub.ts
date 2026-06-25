import type { WSContext } from "hono/ws";
import type { WsMessage } from "../types.ts";

// Tracks connected dashboard clients and fans out alert/stats messages.
// Each client is associated with the user id it authenticated as so we can
// scope broadcasts to the owning user.
interface Client {
  ws: WSContext;
  userId: string;
}

const clients = new Set<Client>();

export function addClient(client: Client): void {
  clients.add(client);
}

export function removeClient(ws: WSContext): void {
  for (const c of clients) {
    if (c.ws === ws) clients.delete(c);
  }
}

export function clientCount(): number {
  return clients.size;
}

// Broadcast a message to all clients belonging to a given user.
export function broadcastToUser(userId: string, msg: WsMessage): void {
  const payload = JSON.stringify(msg);
  for (const c of clients) {
    if (c.userId !== userId) continue;
    try {
      c.ws.send(payload);
    } catch {
      clients.delete(c);
    }
  }
}
