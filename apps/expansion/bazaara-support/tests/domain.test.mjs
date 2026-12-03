import test from "node:test"; import assert from "node:assert/strict";
import { intakeCase, readCase, transitionCase } from "../services/domain.ts";
import { localActor } from "../services/staging.ts";
const now = 1791504000000; const customer = { ...localActor(["support:cases:read", "support:cases:write"]), role: "customer" }; const agent = { ...customer, role: "support-agent", subject: "agent" };
const item = () => intakeCase(customer, { id: "c", summary: "Synthetic request", priority: "normal" }, now).value;
test("agents cannot retrieve another tenant and customers cannot retrieve another customer's case", () => { assert.equal(readCase({ ...agent, organizationId: "another" }, item(), now).code, "forbidden"); assert.equal(readCase({ ...customer, subject: "another" }, item(), now).code, "forbidden"); });
test("every allowed local agent transition appends a minimal audit event", () => { const original = item(); const updated = transitionCase(agent, original, "triaged", now + 1).value; assert.equal(updated.audit.length, 2); assert.equal(original.audit.length, 1); assert.deepEqual(Object.keys(updated.audit[1]).sort(), ["action", "actorSubject", "at", "sequence"]); });
test("customer mutations, skipped transitions and expired agent sessions fail", () => { assert.equal(transitionCase(customer, item(), "triaged", now).code, "forbidden"); assert.equal(transitionCase(agent, item(), "closed", now).ok, false); assert.equal(transitionCase({ ...agent, expiresAt: now }, item(), "triaged", now).code, "expired"); });
