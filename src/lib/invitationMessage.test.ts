import { describe, expect, it } from "vitest";
import { buildInvitationMessage } from "./invitationMessage";

const base = { appUrl: "https://vs.maxwellknight.co.uk/", workspaceName: "Northway Health", senderName: "Frank Admin" };

describe("invitation message", () => {
  it("tells a scorer where to go and which email to use", () => {
    const message = buildInvitationMessage({ ...base, personName: "Green Test1", email: " Green1@Example.com ", role: "company-scorer" });
    expect(message.subject).toBe("Invitation: Northway Health - Vendor Selection");
    expect(message.body).toContain("Hi Green,");
    expect(message.body).toContain("You've been invited to join Northway Health's vendor selection as a Scorer.");
    expect(message.body).toContain("Please use exactly that email address or the invitation won't be linked to you.");
    expect(message.body).toContain("Once your account has been created, you'll be contacted by the Admin/Project Manager for the project to discuss next steps and your role in the Vendor Selection process.");
    expect(message.body).toContain("If you weren't expecting this, please delete this message and contact the IT Department immediately.");
    expect(message.body).toContain("1. Go to https://vs.maxwellknight.co.uk\n");
    expect(message.body).toContain("using this email address: green1@example.com");
    expect(message.body.endsWith("Thanks,\nFrank Admin")).toBe(true);
    expect(message.text.startsWith("Subject: Invitation: Northway Health - Vendor Selection\n\nHi Green,")).toBe(true);
  });

  it("names the vendor organisation for vendor contacts", () => {
    const message = buildInvitationMessage({ ...base, personName: "Vendor Two", email: "v2@acme.example", role: "vendor", vendorName: "Acme Ltd" });
    expect(message.body).toContain("Northway Health has invited you as a contact for Acme Ltd to respond to their vendor selection.");
    expect(message.body).toContain("2. Create an account using this email address: v2@acme.example");
    expect(message.body).not.toContain("(or sign in)");
    expect(message.body).toContain("Please use exactly that email address or the invitation won't be linked to you.");
    expect(message.body).toContain("Once your account has been created, you'll be contacted by the Admin/Project Manager for the project to discuss next steps and your role in the Vendor Selection process.");
    expect(message.body).toContain("If you weren't expecting this, please delete this message and notify Northway Health immediately.");
    expect(message.body).not.toContain("IT Department");
  });

  it("builds an email link with everything filled in, safely encoded", () => {
    const message = buildInvitationMessage({ ...base, personName: "A&B Person", email: "a.b+tag@example.com", role: "company-admin" });
    expect(message.mailto.startsWith("mailto:a.b%2Btag%40example.com?subject=Invitation%3A%20Northway%20Health%20-%20Vendor%20Selection")).toBe(true);
    expect(decodeURIComponent(message.mailto.split("&body=")[1])).toBe(message.body);
    expect(message.body).toContain("as an Admin.");
  });

  it("uses a neutral greeting when no real name is known, and leaves out an empty sign-off", () => {
    const message = buildInvitationMessage({ ...base, senderName: "", personName: "someone@example.com", email: "someone@example.com", role: "company-scorer" });
    expect(message.body.startsWith("Hi there,")).toBe(true);
    expect(message.body).not.toContain("Thanks,");
  });
});
