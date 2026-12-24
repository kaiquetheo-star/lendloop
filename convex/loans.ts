import { ConvexError, v } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import { mutation, MutationCtx, query, QueryCtx } from "./_generated/server";
import { requireAdmin, requireUser } from "./lib/auth";
import { isIsoDate, overlaps, today } from "./lib/dates";
import { changeStatus } from "./lib/loanStatus";

async function clashes(ctx: QueryCtx, toolId: Id<"tools">, start: string, end: string) {
  const approved = await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "approved"))
    .collect();
  // An overdue tool is still out, so it blocks everything from its start on.
  return approved.some((l) => overlaps(l.startDate, l.endDate < today() ? "9999-12-31" : l.endDate, start, end));
}

export const request = mutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string() },
  handler: async (ctx, { toolId, startDate, endDate }) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removed) throw new ConvexError("Tool not found.");
    if (tool.ownerId === user._id) throw new ConvexError("You cannot borrow your own tool.");
    if (!isIsoDate(startDate) || !isIsoDate(endDate)) throw new ConvexError("Invalid date.");
    if (startDate < today() || endDate < startDate) throw new ConvexError("Pick a date range starting today or later.");
    if (await clashes(ctx, toolId, startDate, endDate)) throw new ConvexError("The tool is already booked for those dates.");
    const mine = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "requested"))
      .collect();
    if (mine.some((l) => l.borrowerId === user._id && overlaps(l.startDate, l.endDate, startDate, endDate))) {
      throw new ConvexError("You already have a pending request for those dates.");
    }
    const loanId = await ctx.db.insert("loans", {
      toolId,
      ownerId: tool.ownerId,
      borrowerId: user._id,
      startDate,
      endDate,
      status: "requested",
    });
    await changeStatus(ctx, (await ctx.db.get(loanId))!, "requested");
    return loanId;
  },
});

async function loanFor(ctx: MutationCtx, loanId: Id<"loans">, party: "ownerId" | "borrowerId", from: Doc<"loans">["status"]) {
  const user = await requireUser(ctx);
  const loan = await ctx.db.get(loanId);
  if (!loan || loan[party] !== user._id) throw new ConvexError("Not allowed.");
  if (loan.status !== from) throw new ConvexError(`This loan is no longer ${from}.`);
  return loan;
}

export const respond = mutation({
  args: { loanId: v.id("loans"), approve: v.boolean() },
  handler: async (ctx, { loanId, approve }) => {
    const loan = await loanFor(ctx, loanId, "ownerId", "requested");
    if (approve) {
      if (loan.endDate < today()) throw new ConvexError("These dates have passed.");
      if (await clashes(ctx, loan.toolId, loan.startDate, loan.endDate)) {
        throw new ConvexError("Those dates overlap an approved loan.");
      }
    }
    await changeStatus(ctx, loan, approve ? "approved" : "declined");
  },
});

export const cancel = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    await changeStatus(ctx, await loanFor(ctx, loanId, "borrowerId", "requested"), "cancelled");
  },
});

export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    await changeStatus(ctx, await loanFor(ctx, loanId, "ownerId", "approved"), "returned");
  },
});

async function view(ctx: QueryCtx, loan: Doc<"loans">) {
  const [tool, owner, borrower, events] = await Promise.all([
    ctx.db.get(loan.toolId),
    ctx.db.get(loan.ownerId),
    ctx.db.get(loan.borrowerId),
    ctx.db
      .query("automationEvents")
      .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
      .collect(),
  ]);
  return {
    _id: loan._id,
    toolName: tool?.name ?? "Removed tool",
    ownerName: owner?.name ?? "Unknown",
    borrowerName: borrower?.name ?? "Unknown",
    startDate: loan.startDate,
    endDate: loan.endDate,
    status: loan.status,
    overdue: loan.status === "approved" && loan.endDate < today(),
    activity: events
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 3)
      .map((e) => ({ kind: e.kind, status: e.status, at: e.updatedAt })),
  };
}

export const myRequests = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
      .order("desc")
      .take(100);
    return Promise.all(loans.map((l) => view(ctx, l)));
  },
});

export const incoming = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .order("desc")
      .take(100);
    return Promise.all(loans.map((l) => view(ctx, l)));
  },
});

export const all = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const loans = await ctx.db.query("loans").order("desc").take(200);
    return Promise.all(loans.map((l) => view(ctx, l)));
  },
});
