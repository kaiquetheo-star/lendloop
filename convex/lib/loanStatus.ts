import { internal } from "../_generated/api";
import { Doc } from "../_generated/dataModel";
import { MutationCtx } from "../_generated/server";

/**
 * The single place where a loan changes status. The notification record and the
 * delivery job are written in the same transaction, so none is ever lost.
 */
export async function changeStatus(ctx: MutationCtx, loan: Doc<"loans">, status: Doc<"loans">["status"]) {
  if (loan.status !== status) await ctx.db.patch(loan._id, { status });
  const key = `${loan._id}:${status}`;
  const existing = await ctx.db
    .query("automationEvents")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();
  if (existing) return;
  const eventId = await ctx.db.insert("automationEvents", {
    key,
    loanId: loan._id,
    kind: "notification",
    status: "pending",
    updatedAt: Date.now(),
    attempts: 0,
  });
  await ctx.scheduler.runAfter(0, internal.notify.deliver, { eventId });
}
