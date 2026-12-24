import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { verify } from "./lib/signing";

const http = httpRouter();
const json = (data: unknown, status = 200) => Response.json(data, { status });

/** Signature covers timestamp, method, path and raw body. */
async function authorized(request: Request, body: string) {
  const secret = process.env.AUTOMATION_SECRET;
  const timestamp = request.headers.get("x-lendloop-timestamp") ?? "";
  const signature = request.headers.get("x-lendloop-signature") ?? "";
  if (!secret) return false;
  const message = `${timestamp}.${request.method}.${new URL(request.url).pathname}.${body}`;
  return verify(secret, message, signature, timestamp);
}

function parse(body: string): { loanId?: unknown; ok?: unknown } {
  try {
    return JSON.parse(body) ?? {};
  } catch {
    return {};
  }
}

http.route({
  path: "/automation/overdue",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    if (!(await authorized(request, ""))) return json({ error: "unauthorized" }, 401);
    return json({ loans: await ctx.runQuery(internal.reminders.overdue, {}) });
  }),
});

http.route({
  path: "/automation/reminders/claim",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const body = await request.text();
    if (!(await authorized(request, body))) return json({ error: "unauthorized" }, 401);
    const { loanId } = parse(body);
    if (typeof loanId !== "string") return json({ error: "bad request" }, 400);
    return json(await ctx.runMutation(internal.reminders.claim, { loanId }));
  }),
});

http.route({
  path: "/automation/reminders/complete",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const body = await request.text();
    if (!(await authorized(request, body))) return json({ error: "unauthorized" }, 401);
    const { loanId, ok } = parse(body);
    if (typeof loanId !== "string" || typeof ok !== "boolean") return json({ error: "bad request" }, 400);
    return json(await ctx.runMutation(internal.reminders.complete, { loanId, ok }));
  }),
});

export default http;
