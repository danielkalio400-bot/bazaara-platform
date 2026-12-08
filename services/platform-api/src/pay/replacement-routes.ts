import type { FastifyInstance } from "fastify";
import { db } from "@bazaara/db";
import { requireAuth } from "../auth.js";
import { env } from "../config.js";
import { AppError } from "../errors.js";
import { listActivity, payProfileContract, walletContract } from "./service.js";

export async function replacementWalletRoutes(app: FastifyInstance) {
  app.get("/v1/wallet/workspace", {
    config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
  }, async (request, reply) => {
    const { userId } = await requireAuth(request);
    reply.header("Cache-Control", "private, no-store");
    const seed = await db.ledgerTransaction.findUnique({
      where: { reference: `pay-test-seed:v11:${userId}:${env.CURRENCY}` },
      select: { id: true },
    });
    if (env.PAY_TEST_MODE || seed) {
      throw new AppError("CONFIGURATION_REQUIRED", "Wallet records require review before they can be shown.", 503);
    }

    const wallet = await walletContract(userId);
    const activity = await listActivity(userId);
    const profile = await payProfileContract(userId);
    return {
      wallet: { currency: wallet.currency, availableMinor: wallet.availableMinor, status: wallet.status },
      security: { pinSet: profile.pinSet },
      activity,
    };
  });
}
