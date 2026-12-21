/// <reference types="vite/client" />

import { describe, expect, test } from "vitest";
import { convexTest } from "convex-test";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import { cleanEvidenceLinks, evidenceLinkProblem, safeEvidenceLinks } from "./evidenceLinks";

const modules: Record<string, () => Promise<unknown>> = import.meta.glob("./**/*.ts");

describe("evidence link rules", () => {
  test("only secure https links with a real web address", () => {
    expect(evidenceLinkProblem("https://acme.sharepoint.com/sites/rfp/ISO27001.pdf")).toBeNull();
    expect(evidenceLinkProblem("http://acme.com/doc")).toBe("Only secure links starting with https:// can be added.");
    expect(evidenceLinkProblem("javascript:alert(1)")).toBe("Only secure links starting with https:// can be added.");
    expect(evidenceLinkProblem("acme.com/doc")).toBe("That doesn't look like a web link. It should start with https://");
    expect(evidenceLinkProblem("https://user:pass@acme.com/doc")).toBe("Links can't include a username or password.");
    expect(evidenceLinkProblem("")).toBe("Enter a link.");
  });

  test("tidies, removes duplicates and limits to five", () => {
    expect(cleanEvidenceLinks([{ url: " https://acme.com/a ", label: " Sheet " }, { url: "https://acme.com/a" }])).toEqual([{ url: "https://acme.com/a", label: "Sheet" }]);
    expect(cleanEvidenceLinks([])).toBeUndefined();
    const six = Array.from({ length: 6 }, (_, index) => ({ url: `https://acme.com/${index}` }));
    expect(() => cleanEvidenceLinks(six)).toThrow("Add up to 5 evidence links per requirement.");
  });

  test("anything unsafe is never handed to the screen", () => {
    expect(safeEvidenceLinks([{ url: "https://acme.com/a" }, { url: "javascript:alert(1)" }])).toEqual([{ url: "https://acme.com/a" }]);
  });
});

describe("vendor evidence links on answers", () => {
  async function setup() {
    const t = convexTest({ schema, modules });
    const seeded = await t.mutation(internal.access.seedScenario, {
      companyAName: "Acme Health", companyBName: "Beta Logistics", projectAName: "HR Platform", projectBName: "Supply Chain",
    });
    const admin = t.withIdentity({ tokenIdentifier: "beta-admin", name: "Beta Admin" });
    const vendor = t.withIdentity({ tokenIdentifier: "northwind-vendor", name: "Northwind Labs" });
    await admin.mutation(api.requirements.applyRequirementImport, {
      projectId: seeded.projectBId,
      rows: [{ id: "REQ-E1", text: "Security certification", type: "nfr", priority: 9, status: "active" }],
      confirm: true,
    });
    return { seeded, vendor };
  }

  test("a vendor saves links with an answer, and keeps them when only the comment changes", async () => {
    const { seeded, vendor } = await setup();
    await vendor.mutation((api as any).scores.saveVendorAnswer, {
      projectId: seeded.projectBId, requirementId: "REQ-E1", score: 1, comment: "Certified",
      evidenceLinks: [{ url: "https://northwind.example/iso27001.pdf", label: "ISO 27001 certificate" }],
    });
    await vendor.mutation((api as any).scores.saveVendorAnswer, {
      projectId: seeded.projectBId, requirementId: "REQ-E1", score: 1, comment: "Certified since 2020",
    });
    const panel = await vendor.query((api as any).scores.listVendorAnswerRequirements, { projectId: seeded.projectBId });
    expect(panel.rows[0].evidenceLinks).toEqual([{ url: "https://northwind.example/iso27001.pdf", label: "ISO 27001 certificate" }]);
  });

  test("insecure links are refused by the server", async () => {
    const { seeded, vendor } = await setup();
    await expect(vendor.mutation((api as any).scores.saveVendorAnswer, {
      projectId: seeded.projectBId, requirementId: "REQ-E1", score: 1,
      evidenceLinks: [{ url: "http://northwind.example/iso.pdf" }],
    })).rejects.toThrow("Only secure links starting with https:// can be added.");
  });
});
