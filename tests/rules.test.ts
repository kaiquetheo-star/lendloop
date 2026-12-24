/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.{ts,js}");
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

async function setup() {
  const t = convexTest(schema, modules);
  const login = async (name: string) => {
    const user = t.withIdentity({ tokenIdentifier: `test|${name}`, name, email: `${name}@example.com` });
    const id = await user.mutation(api.users.store);
    return Object.assign(user, { id });
  };
  const [ana, bob, eve, root] = [await login("ana"), await login("bob"), await login("eve"), await login("root")];
  await t.mutation(internal.users.setRole, { email: "root@example.com", role: "admin" });
  const drill = await ana.mutation(api.tools.create, { name: "Drill", category: "power tools", condition: "good", description: "" });
  return { t, ana, bob, eve, root, drill };
}

// Scheduled deliveries are not run: these tests cover rules, not the network.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});

describe("access control", () => {
  test("public listing exposes name and category only", async () => {
    const { t } = await setup();
    expect(await t.query(api.tools.listPublic)).toEqual([{ name: "Drill", category: "power tools" }]);
  });

  test("anonymous callers are rejected", async () => {
    const { t, drill } = await setup();
    await expect(t.query(api.tools.list)).rejects.toThrow("signed in");
    await expect(t.mutation(api.tools.remove, { toolId: drill })).rejects.toThrow("signed in");
  });

  test("only the owner edits or deletes; admins may delete", async () => {
    const { eve, root, drill } = await setup();
    const edit = { toolId: drill, name: "Mine now", category: "other" as const, condition: "new" as const, description: "" };
    await expect(eve.mutation(api.tools.update, edit)).rejects.toThrow("your own");
    await expect(root.mutation(api.tools.update, edit)).rejects.toThrow("your own");
    await expect(eve.mutation(api.tools.remove, { toolId: drill })).rejects.toThrow("your own");
    await root.mutation(api.tools.remove, { toolId: drill });
    expect(await eve.query(api.tools.list)).toEqual([]);
  });

  test("admin-only functions reject users", async () => {
    const { eve, ana } = await setup();
    await expect(eve.query(api.loans.all)).rejects.toThrow("Admins only");
    await expect(eve.query(api.users.listForAdmin)).rejects.toThrow("Admins only");
    await expect(eve.mutation(api.users.setTrusted, { userId: ana.id, trusted: true })).rejects.toThrow("Admins only");
  });
});

describe("loan rules", () => {
  test("only the two parties can act on a loan", async () => {
    const { ana, bob, eve, drill } = await setup();
    const loanId = await bob.mutation(api.loans.request, { toolId: drill, startDate: day(1), endDate: day(3) });
    await expect(eve.mutation(api.loans.respond, { loanId, approve: true })).rejects.toThrow("Not allowed");
    await expect(bob.mutation(api.loans.respond, { loanId, approve: true })).rejects.toThrow("Not allowed");
    await expect(eve.mutation(api.loans.cancel, { loanId })).rejects.toThrow("Not allowed");
    await ana.mutation(api.loans.respond, { loanId, approve: true });
    await expect(bob.mutation(api.loans.markReturned, { loanId })).rejects.toThrow("Not allowed");
    await ana.mutation(api.loans.markReturned, { loanId });
    expect((await bob.query(api.loans.myRequests))[0].status).toBe("returned");
  });

  test("rejects own tool, bad dates and double bookings", async () => {
    const { ana, bob, eve, drill } = await setup();
    const range = { toolId: drill, startDate: day(1), endDate: day(3) };
    await expect(ana.mutation(api.loans.request, range)).rejects.toThrow("own tool");
    await expect(bob.mutation(api.loans.request, { ...range, startDate: day(-1) })).rejects.toThrow("today or later");
    await expect(bob.mutation(api.loans.request, { ...range, startDate: "2027-02-31" })).rejects.toThrow("Invalid date");
    const first = await bob.mutation(api.loans.request, range);
    const second = await eve.mutation(api.loans.request, range);
    await ana.mutation(api.loans.respond, { loanId: first, approve: true });
    await expect(ana.mutation(api.loans.respond, { loanId: second, approve: true })).rejects.toThrow("overlap");
    await expect(ana.mutation(api.tools.remove, { toolId: drill })).rejects.toThrow("approved loan");
  });
});

describe("overdue reminders", () => {
  test("claim and write-back are idempotent", async () => {
    const { t, ana, bob, drill } = await setup();
    const loanId = await bob.mutation(api.loans.request, { toolId: drill, startDate: day(0), endDate: day(0) });
    await ana.mutation(api.loans.respond, { loanId, approve: true });
    expect(await t.query(internal.reminders.overdue)).toEqual([]);
    await t.run((ctx) => ctx.db.patch(loanId, { startDate: day(-3), endDate: day(-1) }));
    expect(await t.query(internal.reminders.overdue)).toHaveLength(1);
    expect(await t.mutation(internal.reminders.claim, { loanId })).toEqual({ claimed: true });
    expect(await t.mutation(internal.reminders.claim, { loanId })).toEqual({ claimed: false });
    expect(await t.mutation(internal.reminders.complete, { loanId, ok: true })).toEqual({ updated: true });
    expect(await t.mutation(internal.reminders.complete, { loanId, ok: true })).toEqual({ updated: false });
    expect(await t.query(internal.reminders.overdue)).toEqual([]);
    const reminders = await t.run(async (ctx) =>
      (await ctx.db.query("automationEvents").collect()).filter((e) => e.kind === "reminder"),
    );
    expect(reminders).toHaveLength(1);
  });

  test("HTTP endpoints refuse unsigned calls", async () => {
    const { t } = await setup();
    vi.stubEnv("AUTOMATION_SECRET", "test-secret");
    expect((await t.fetch("/automation/overdue")).status).toBe(401);
    expect((await t.fetch("/automation/reminders/claim", { method: "POST", body: "{}" })).status).toBe(401);
  });
});
