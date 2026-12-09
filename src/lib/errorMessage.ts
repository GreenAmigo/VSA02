// Turns a server error into a plain sentence for the screen.
// Convex wraps messages as "[CONVEX M(admin:fn)] [Request ID: …] Server Error Uncaught Error: <message> at handler (…) Called by client".
// On the live site Convex hides the message and sends only "Server Error": then the screen's own fallback is shown.

export function friendlyErrorMessage(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  let message = raw;
  const uncaught = message.lastIndexOf("Uncaught Error:");
  if (uncaught !== -1) {
    message = message.slice(uncaught + "Uncaught Error:".length);
  }
  message = message
    .replace(/^\s*\[CONVEX [^\]]*\]\s*/, "")
    .replace(/^\s*\[Request ID: [^\]]*\]\s*/, "")
    .replace(/^\s*Server Error\s*/, "")
    .replace(/\s+at handler[\s\S]*$/, "")
    .replace(/\s+Called by client\s*$/, "")
    .trim();
  return message || fallback;
}
