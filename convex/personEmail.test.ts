/// <reference types="vite/client" />

import { describe, expect, test } from "vitest";
import { convexTest } from "convex-test";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules: Record<string, () => Promise<unknown>> = import.meta.glob("./**/*.ts");

async function setup() {
  const t = convexTest({ schema, modules });
  const seeded = await t.mutation(internal.access.seedScenario, {
    companyAName: "Acme Health", companyBName: "Beta Logistics", projectAName: "HR Platform", projectBName: "Supply Chain",
  });
  const admin = t.withIdentity({ tokenIdentifier: "beta-admin", name: "Beta Admin" });
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const scorer = await ctx.db.query("companyMembers")
      .withIndex("by_company_user", (q) => q.eq("companyId", seeded.companyBId).eq("userId", "beta-scorer"))
      .first();
    await ctx.db.patch(scorer!._id, { email: "old.scorer@beta.example" });
    const inviteId = await ctx.db.insert("workspaceInvites", {
      companyId: seeded.companyBId, email: "typo@beta.exmaple", displayName: "New Scorer", role: "company-scorer",
      status: "invited", invitedByUserId: "beta-admin", invitedAt: now - 1000, expiresAt: now + 1000,
    });
    return { scorerMemberId: scorer!._id, inviteId };
  });
  const change = (target: { memberId?: any; inviteId?: any }, email: string, who = admin) =>
    who.mutation((api as any).admin.updateWorkspacePersonEmail, { companyId: seeded.companyBId, ...target, email });
  return { t, seeded, admin, ...ids, change };
}

describe("Changing an email address", () => {
  test("a pending invitation is re-issued to the new address with a fresh expiry", async () => {
    const { t, inviteId, change } = await setup();
    const result = await change({ inviteId }, " New.Scorer@Beta.example ");
    expect(result).toEqual({ email: "new.scorer@beta.example", updated: true, reissued: true });
    const invite = await t.run((ctx) => ctx.db.get(inviteId));
    expect(invite?.email).toBe("new.scorer@beta.example");
    expect(invite!.expiresAt - invite!.invitedAt).toBe(14 * 24 * 60 * 60 * 1000);
  });

  test("an accepted person's record is updated and they keep their access", async () => {
    const { t, seeded, scorerMemberId, change } = await setup();
    const result = await change({ memberId: scorerMemberId }, "new.scorer@beta.example");
    expect(result).toMatchObject({ updated: true, reissued: false });
    expect((await t.run((ctx) => ctx.db.get(scorerMemberId)))?.email).toBe("new.scorer@beta.example");
    const scorer = t.withIdentity({ tokenIdentifier: "beta-scorer" });
    await expect(scorer.query((api as any).scores.getScorerWorkboard, { projectId: seeded.projectBId })).resolves.toBeTruthy();
  });

  test("refuses bad addresses, addresses already in use, and non-admins", async () => {
    const { t, inviteId, scorerMemberId, change } = await setup();
    await expect(change({ inviteId }, "not-an-email")).rejects.toThrow("Enter a valid email address.");
    await expect(change({ inviteId }, "old.scorer@beta.example")).rejects.toThrow("That email address already belongs to someone in this workspace.");
    await expect(change({ memberId: scorerMemberId }, "typo@beta.exmaple")).rejects.toThrow("There is already a pending invitation for that email address.");
    const scorer = t.withIdentity({ tokenIdentifier: "beta-scorer" });
    await expect(change({ inviteId }, "x@beta.example", scorer)).rejects.toThrow();
  });
});
