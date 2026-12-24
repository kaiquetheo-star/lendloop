import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const category = v.union(
  v.literal("power tools"),
  v.literal("hand tools"),
  v.literal("garden"),
  v.literal("kitchen"),
  v.literal("camping"),
  v.literal("other"),
);
export const condition = v.union(v.literal("new"), v.literal("good"), v.literal("fair"), v.literal("worn"));
export const loanStatus = v.union(
  v.literal("requested"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("cancelled"),
  v.literal("returned"),
);

export default defineSchema({
  users: defineTable({
    tokenIdentifier: v.string(),
    name: v.string(),
    email: v.string(),
    role: v.union(v.literal("user"), v.literal("admin")),
    trustedLender: v.boolean(),
  })
    .index("by_token", ["tokenIdentifier"])
    .index("by_email", ["email"]),
  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category,
    condition,
    description: v.string(),
    // Soft delete keeps loan history auditable.
    removed: v.boolean(),
  })
    .index("by_removed", ["removed"])
    .index("by_owner", ["ownerId", "removed"]),
  loans: defineTable({
    toolId: v.id("tools"),
    ownerId: v.id("users"),
    borrowerId: v.id("users"),
    startDate: v.string(), // YYYY-MM-DD (UTC)
    endDate: v.string(),
    status: loanStatus,
  })
    .index("by_tool_status", ["toolId", "status"])
    .index("by_borrower", ["borrowerId"])
    .index("by_owner", ["ownerId"])
    .index("by_status_end", ["status", "endDate"]),
  automationEvents: defineTable({
    key: v.string(), // idempotency key, unique by construction
    loanId: v.id("loans"),
    kind: v.union(v.literal("notification"), v.literal("reminder")),
    status: v.union(v.literal("pending"), v.literal("sent"), v.literal("failed")),
    updatedAt: v.number(),
    attempts: v.number(),
  })
    .index("by_key", ["key"])
    .index("by_loan", ["loanId"]),
});
