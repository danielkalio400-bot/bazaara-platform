import test from "node:test";
import assert from "node:assert/strict";
import { createEventDraft, reserveLocally, cancelEvent } from "../services/domain.ts";
import { localActor } from "../services/staging.ts";
const now = 1791504000000; const actor = localActor(["events:organize", "events:read"]);
const draft = () => createEventDraft(actor, { id: "e1", title: "Synthetic meetup", category: "Community", capacity: 1, ticketType: "free" }, now).value;
test("paid admission rejects client planning success and never issues tickets", () => {
 const event = { ...draft(), ticketType: "paid" }; assert.equal(reserveLocally(actor, event, now).ok, false);
 const result = reserveLocally(actor, draft(), now); assert.equal(result.value.ticketIssued, false);
 assert.equal(reserveLocally(actor, result.value.event, now).ok, false);
 assert.equal(reserveLocally({ ...actor, subject: "another-attendee" }, result.value.event, now).ok, false);
});
test("cancellation requires owner and blocks reservations with visible resolution", () => {
 assert.equal(cancelEvent({ ...actor, subject: "other" }, draft(), now).code, "forbidden");
 const event = cancelEvent(actor, draft(), now).value; assert.equal(event.cancellationResolution, "planning-required"); assert.equal(reserveLocally(actor, event, now).ok, false);
});
test("invalid capacity and cross-tenant reservation are rejected", () => {
 assert.equal(createEventDraft(actor, { id: "e", title: "test", category: "C", capacity: 0, ticketType: "free" }, now).ok, false);
 assert.equal(reserveLocally({ ...actor, organizationId: "other" }, draft(), now).code, "forbidden");
});
