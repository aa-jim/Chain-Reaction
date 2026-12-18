import { createServer, type Server as HttpServer } from 'node:http';
import { Server as SocketIoServer } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData } from '@exquisite-chain/shared-types';
import { loadConfig, type GameConfig } from './config.js';
import { RoomService } from './game/service.js';
import { SocketGateway, type GameIo } from './net/gateway.js';
import { MemoryRoomStore } from './store/memory.js';
import { RedisRoomStore } from './store/redis.js';
import type { RoomStore } from './store/types.js';

export interface AppContext {
  httpServer: HttpServer;
  io: GameIo;
  gateway: SocketGateway;
  service: RoomService;
  store: RoomStore;
  config: GameConfig;
  start(): Promise<void>;
  close(): Promise<void>;
}

export interface CreateAppOptions {
  config?: Partial<GameConfig>;
  store?: RoomStore;
  clock?: () => number;
}

export async function createApp(options: CreateAppOptions = {}): Promise<AppContext> {
  const config: GameConfig = { ...loadConfig(), ...options.config };
  let store = options.store;
  if (!store) {
    if (config.redisUrl) {
      const redisStore = new RedisRoomStore(config.redisUrl);
      await redisStore.connect();
      store = redisStore;
    } else {
      store = new MemoryRoomStore();
    }
  }

  const httpServer = createServer((req, res) => {
    if (req.url === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, store: store instanceof RedisRoomStore ? 'redis' : 'memory' }));
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found');
  });

  const io: GameIo = new SocketIoServer<
    ClientToServerEvents,
    ServerToClientEvents,
    InterServerEvents,
    SocketData
  >(httpServer, {
    cors: {
      origin: config.clientOrigin.split(',').map((origin) => origin.trim()).filter(Boolean),
      methods: ['GET', 'POST'],
    },
    maxHttpBufferSize: 1_000_000,
  });

  const gateway = new SocketGateway(io, config);
  const service = new RoomService(store, gateway, config, options.clock);
  gateway.attach(service);

  return {
    httpServer,
    io,
    gateway,
    service,
    store,
    config,
    async start() {
      await new Promise<void>((resolve) => {
        httpServer.listen(config.port, resolve);
      });
      await service.startScheduler();
    },
    async close() {
      service.stop();
      await new Promise<void>((resolve) => io.close(() => resolve()));
      await store.close();
    },
  };
}
