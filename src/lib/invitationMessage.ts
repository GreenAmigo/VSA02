// Ready-to-send invitation text, so an admin can invite people from their own
// email (no email service needed). People are linked automatically when they
// sign in with the invited, verified email address.

export type InvitationRole = "company-admin" | "company-scorer" | "vendor";

export type InvitationDetails = {
  personName: string;
  email: string;
  role: InvitationRole | string;
  workspaceName: string;
  /** For vendor contacts: the vendor organisation they represent. */
  vendorName?: string | null;
  /** The sign-in address, e.g. https://vs.maxwellknight.co.uk */
  appUrl: string;
  /** Who is sending it, for the sign-off. */
  senderName?: string | null;
};

function firstName(name: string) {
  const trimmed = name.trim();
  if (!trimmed || trimmed.includes("@")) return "there";
  return trimmed.split(/\s+/)[0];
}

function roleSentence(details: InvitationDetails) {
  if (details.role === "vendor") {
    const vendor = details.vendorName?.trim();
    return `${details.workspaceName} has invited you${vendor ? ` as a contact for ${vendor}` : ""} to respond to their vendor selection.`;
  }
  const role = details.role === "company-admin" ? "an Admin" : "a Scorer";
  return `You've been invited to join ${details.workspaceName}'s vendor selection as ${role}.`;
}

export function buildInvitationMessage(details: InvitationDetails) {
  const appUrl = details.appUrl.replace(/\/+$/, "");
  const email = details.email.trim().toLowerCase();
  const subject = `Invitation: ${details.workspaceName} - Vendor Selection`;
  const isVendor = details.role === "vendor";
  const lines = [
    `Hi ${firstName(details.personName)},`,
    "",
    roleSentence(details),
    "",
    "To get started:",
    `1. Go to ${appUrl}`,
    isVendor
      ? `2. Create an account using this email address: ${email}`
      : `2. Create an account (or sign in) using this email address: ${email}`,
    "3. Verify your email when asked. The project will then appear for you.",
    "",
    "Please use exactly that email address or the invitation won't be linked to you.",
    "",
    "Once your account has been created, you'll be contacted by the Admin/Project Manager for the project to discuss next steps and your role in the Vendor Selection process.",
    "",
    isVendor
      ? `If you weren't expecting this, please delete this message and notify ${details.workspaceName} immediately.`
      : "If you weren't expecting this, please delete this message and contact the IT Department immediately.",
  ];
  const sender = details.senderName?.trim();
  if (sender) {
    lines.push("", "Thanks,", sender);
  }
  const body = lines.join("\n");
  return {
    subject,
    body,
    /** Subject and message together, for pasting anywhere. */
    text: `Subject: ${subject}\n\n${body}`,
    /** Opens the person's own email app with everything filled in. */
    mailto: `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
  };
}
