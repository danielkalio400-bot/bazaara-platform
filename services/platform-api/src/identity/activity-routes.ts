// BAZID_BCLOUD_BULK01: authenticated security activity, no cross-user lookups.
import type { FastifyInstance } from "fastify";
import { db } from "@bazaara/db";
import { requireAuth } from "../auth.js";
const ACCOUNT_ACTIONS = ["bazid.login", "bazid.logout", "bazid.password.changed", "bazid.profile.updated",
  "bazid.session.revoke", "bazid.native.authorize"];
export async function accountActivityRoutes(app: FastifyInstance) {
  app.get("/v1/bazid/security-activity", async request => {
    const auth = await requireAuth(request);
    const [audits, attempts] = await Promise.all([
      db.auditLog.findMany({where:{actorUserId:auth.userId,action:{in:ACCOUNT_ACTIONS}},
        select:{id:true,action:true,createdAt:true,ipAddress:true},orderBy:{createdAt:"desc"},take:50}),
      db.loginAttempt.findMany({where:{userId:auth.userId},select:{id:true,success:true,reason:true,createdAt:true},
        orderBy:{createdAt:"desc"},take:50}),
    ]);
    return {events:[
      ...audits.map(a=>({id:`a-${a.id}`,kind:a.action,createdAt:a.createdAt,success:true})),
      ...attempts.map(a=>({id:`l-${a.id}`,kind:a.success?"bazid.login.success":"bazid.login.failed",
        createdAt:a.createdAt,success:a.success})),
    ].sort((a,b)=>new Date(b.createdAt).getTime()-new Date(a.createdAt).getTime()).slice(0,50)};
  });
}
