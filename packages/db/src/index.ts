import type { PrismaClient } from "@prisma/client";
import { createPrismaClient } from "./client.js";

declare global {
  var __bazaaraPrisma: PrismaClient | undefined;
}

export const db = globalThis.__bazaaraPrisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") globalThis.__bazaaraPrisma = db;
export * from "@prisma/client";
