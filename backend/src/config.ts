// Centralized environment configuration.

export const config = {
  port: Number(process.env.PORT ?? 3001),
  jwtSecret: process.env.JWT_SECRET ?? "dev-super-secret-change-me",
  workerToken: process.env.WORKER_TOKEN ?? "dev-worker-token-change-me",
};
