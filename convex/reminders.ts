import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { today } from "./lib/dates";

const LEASE_MS = 10 * 60 * 1000;
const reminderKey = (loanId: string) => `${loanId}:reminder:${today()}`;

export const overdue = internalQuery({
  args: {},
  handler: async (ctx) => {
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_status_end", (q) => q.eq("status", "approved").lt("endDate", today()))
      .take(200);
    const result = [];
    for (const loan of loans) {
      const done = await ctx.db
        .query("automationEvents")
        .withIndex("by_key", (q) => q.eq("key", reminderKey(loan._id)))
        .unique();
      if (done?.status === "sent") continue;
      const [borrower, tool] = await Promise.all([ctx.db.get(loan.borrowerId), ctx.db.get(loan.toolId)]);
      if (!borrower || !tool) continue;
      result.push({ loanId: loan._id, to: { name: borrower.name, email: borrower.email }, tool: tool.name, endDate: loan.endDate });
    }
    return result;
  },
});

/** Transactional lease: two overlapping runs can never both send. */
export const claim = internalMutation({
  args: { loanId: v.string() },
  handler: async (ctx, args) => {
    const loanId = ctx.db.normalizeId("loans", args.loanId);
    const loan = loanId && (await ctx.db.get(loanId));
    if (!loan || loan.status !== "approved" || loan.endDate >= today()) return { claimed: false };
    const key = reminderKey(loan._id);
    const event = await ctx.db
      .query("automationEvents")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    if (event?.status === "sent") return { claimed: false };
    if (event?.status === "pending" && Date.now() - event.updatedAt < LEASE_MS) return { claimed: false };
    if (event) {
      await ctx.db.patch(event._id, { status: "pending", updatedAt: Date.now(), attempts: event.attempts + 1 });
    } else {
      await ctx.db.insert("automationEvents", {
        key,
        loanId: loan._id,
        kind: "reminder",
        status: "pending",
        updatedAt: Date.now(),
        attempts: 1,
      });
    }
    return { claimed: true };
  },
});

/** Idempotent write-back: repeating it changes nothing. */
export const complete = internalMutation({
  args: { loanId: v.string(), ok: v.boolean() },
  handler: async (ctx, args) => {
    const loanId = ctx.db.normalizeId("loans", args.loanId);
    if (!loanId) return { updated: false };
    const event = await ctx.db
      .query("automationEvents")
      .withIndex("by_key", (q) => q.eq("key", reminderKey(loanId)))
      .unique();
    if (!event || event.status === "sent") return { updated: false };
    await ctx.db.patch(event._id, { status: args.ok ? "sent" : "failed", updatedAt: Date.now() });
    return { updated: true };
  },
});
