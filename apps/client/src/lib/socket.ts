import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@exquisite-chain/shared-types';

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export const SERVER_URL: string =
  import.meta.env.VITE_SERVER_URL?.trim() || 'http://localhost:3001';

let shared: GameSocket | null = null;

/** One shared Socket.IO connection per tab. */
export function getSocket(): GameSocket {
  if (!shared) {
    shared = io(SERVER_URL, {
      transports: ['websocket', 'polling'],
      autoConnect: true,
    });
  }
  return shared;
}
