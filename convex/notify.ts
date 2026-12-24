import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { sign } from "./lib/signing";

const RETRY_DELAYS_MS = [10_000, 60_000, 5 * 60_000, 30 * 60_000];

/** Only what the notification needs: one recipient, the tool and the dates. */
export const payload = internalQuery({
  args: { eventId: v.id("automationEvents") },
  handler: async (ctx, { eventId }) => {
    const event = await ctx.db.get(eventId);
    if (!event || event.status === "sent") return null;
    const loan = await ctx.db.get(event.loanId);
    if (!loan) return null;
    const status = event.key.split(":")[1];
    // Owner hears about new and cancelled requests; borrower about the rest.
    const toOwner = status === "requested" || status === "cancelled";
    const [recipient, tool] = await Promise.all([
      ctx.db.get(toOwner ? loan.ownerId : loan.borrowerId),
      ctx.db.get(loan.toolId),
    ]);
    if (!recipient || !tool) return null;
    return {
      eventId: event.key,
      type: `loan.${status}`,
      to: { name: recipient.name, email: recipient.email },
      tool: tool.name,
      startDate: loan.startDate,
      endDate: loan.endDate,
    };
  },
});

export const record = internalMutation({
  args: { eventId: v.id("automationEvents"), ok: v.boolean() },
  handler: async (ctx, { eventId, ok }) => {
    const event = await ctx.db.get(eventId);
    if (!event || event.status === "sent") return;
    const attempts = event.attempts + 1;
    const retry = ok ? undefined : RETRY_DELAYS_MS[attempts - 1];
    await ctx.db.patch(eventId, {
      attempts,
      updatedAt: Date.now(),
      status: ok ? "sent" : retry === undefined ? "failed" : "pending",
    });
    if (retry !== undefined) await ctx.scheduler.runAfter(retry, internal.notify.deliver, { eventId });
  },
});

export const deliver = internalAction({
  args: { eventId: v.id("automationEvents") },
  handler: async (ctx, { eventId }) => {
    const data = await ctx.runQuery(internal.notify.payload, { eventId });
    if (!data) return;
    const url = process.env.N8N_WEBHOOK_URL;
    const secret = process.env.AUTOMATION_SECRET;
    let ok = false;
    if (url && secret) {
      const body = JSON.stringify(data);
      const timestamp = String(Date.now());
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-lendloop-timestamp": timestamp,
            "x-lendloop-signature": await sign(secret, `${timestamp}.${body}`),
          },
          body,
          signal: AbortSignal.timeout(10_000),
        });
        ok = response.ok;
      } catch (error) {
        console.error("n8n webhook unreachable", error instanceof Error ? error.name : "unknown");
      }
    } else {
      console.error("N8N_WEBHOOK_URL or AUTOMATION_SECRET is not set");
    }
    await ctx.runMutation(internal.notify.record, { eventId, ok });
  },
});
