import { ConvexError, v } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import { MutationCtx, mutation, query, QueryCtx } from "./_generated/server";
import { requireUser } from "./lib/auth";
import { today } from "./lib/dates";
import { changeStatus } from "./lib/loanStatus";
import { category, condition } from "./schema";

const fields = { name: v.string(), category, condition, description: v.string() };

function clean(input: { name: string; description: string }) {
  const name = input.name.trim();
  const description = input.description.trim();
  if (!name || name.length > 80) throw new ConvexError("Name must have 1 to 80 characters.");
  if (description.length > 500) throw new ConvexError("Description is limited to 500 characters.");
  return { name, description };
}

async function availability(ctx: QueryCtx, toolId: Id<"tools">) {
  const approved = await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "approved"))
    .collect();
  if (approved.length === 0) return "available" as const;
  return approved.some((l) => l.startDate <= today()) ? ("on loan" as const) : ("reserved" as const);
}

/** Public: name and category only. No ids, owners or descriptions. */
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_removed", (q) => q.eq("removed", false))
      .order("desc")
      .take(100);
    const open = [];
    for (const tool of tools) {
      if ((await availability(ctx, tool._id)) !== "on loan") open.push({ name: tool.name, category: tool.category });
    }
    return open;
  },
});

async function view(ctx: QueryCtx, tool: Doc<"tools">, viewerId: Id<"users">) {
  const owner = await ctx.db.get(tool.ownerId);
  return {
    _id: tool._id,
    name: tool.name,
    category: tool.category,
    condition: tool.condition,
    description: tool.description,
    mine: tool.ownerId === viewerId,
    ownerName: owner?.name ?? "Unknown",
    ownerTrusted: owner?.trustedLender ?? false,
    availability: await availability(ctx, tool._id),
  };
}

export const list = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_removed", (q) => q.eq("removed", false))
      .order("desc")
      .take(200);
    return Promise.all(tools.map((t) => view(ctx, t, user._id)));
  },
});

export const create = mutation({
  args: fields,
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await ctx.db.insert("tools", { ...args, ...clean(args), ownerId: user._id, removed: false });
  },
});

async function ownTool(ctx: MutationCtx, toolId: Id<"tools">) {
  const user = await requireUser(ctx);
  const tool = await ctx.db.get(toolId);
  if (!tool || tool.removed) throw new ConvexError("Tool not found.");
  return { user, tool, isOwner: tool.ownerId === user._id };
}

export const update = mutation({
  args: { toolId: v.id("tools"), ...fields },
  handler: async (ctx, { toolId, ...args }) => {
    const { isOwner } = await ownTool(ctx, toolId);
    if (!isOwner) throw new ConvexError("You can only edit your own listings.");
    await ctx.db.patch(toolId, { ...args, ...clean(args) });
  },
});

export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const { user, isOwner } = await ownTool(ctx, toolId);
    const isAdmin = user.role === "admin";
    if (!isOwner && !isAdmin) throw new ConvexError("You can only delete your own listings.");
    // An owner cannot make an active loan disappear; an admin (moderation) can.
    if (!isAdmin && (await availability(ctx, toolId)) !== "available") {
      throw new ConvexError("This tool has an approved loan. Mark it as returned first.");
    }
    const pending = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "requested"))
      .collect();
    for (const loan of pending) await changeStatus(ctx, loan, "declined");
    await ctx.db.patch(toolId, { removed: true });
  },
});
