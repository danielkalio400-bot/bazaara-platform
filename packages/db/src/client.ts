import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

export function createPrismaClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required.");
  const target = new URL(connectionString);
  if (!["postgres:", "postgresql:"].includes(target.protocol)) {
    throw new Error("DATABASE_URL must be a PostgreSQL connection URL.");
  }
  const schema = target.searchParams.get("schema") ?? "public";
  const limit = Number(target.searchParams.get("connection_limit"));
  const connectTimeout = Number(target.searchParams.get("connect_timeout") ?? 5);
  const idleTimeout = Number(target.searchParams.get("pool_timeout") ?? 10);
  const adapter = new PrismaPg({
    connectionString,
    ...(Number.isInteger(limit) && limit > 0 ? { max: limit } : {}),
    connectionTimeoutMillis: Number.isFinite(connectTimeout) && connectTimeout >= 0 ? connectTimeout * 1000 : 5000,
    idleTimeoutMillis: Number.isFinite(idleTimeout) && idleTimeout >= 0 ? idleTimeout * 1000 : 10000,
  }, { schema });
  return new PrismaClient({ adapter, log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"] });
}
