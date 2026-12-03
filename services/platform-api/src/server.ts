import { env } from "./config.js";

// Environment must be loaded before any app dependency constructs Prisma.
const { buildApp } = await import("./app.js");
const app = await buildApp();
const shutdown = async (signal: string) => {
  app.log.info({ signal }, "Shutting down");
  await app.close();
  process.exit(0);
};
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
await app.listen({ host: "0.0.0.0", port: env.PORT });
