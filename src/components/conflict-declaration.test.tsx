import { describe, expect, test, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("convex/react", () => ({
  useMutation: vi.fn(() => vi.fn()),
  useQuery: vi.fn(() => undefined),
  useConvexAuth: vi.fn(() => ({ isLoading: false, isAuthenticated: true })),
}));
vi.mock("@workos-inc/authkit-nextjs/components", () => ({ useAuth: () => ({ user: null, loading: false }) }));

import { ConflictDeclarationPanel } from "./project-panels";

const vendors = [{ vendorId: "v1", vendorName: "Acme Software" }, { vendorId: "v2", vendorName: "Useful Solutions" }];

describe("conflict of interest declaration", () => {
  test("asks a scorer to declare before scoring", () => {
    const html = renderToStaticMarkup(<ConflictDeclarationPanel projectId="p1" vendors={vendors} declaration={null} />);
    expect(html).toContain("Declare any conflicts of interest");
    expect(html).toContain("I have no conflicts of interest with any of these vendors");
    expect(html).toContain("Save declaration");
  });

  test("summarises a declaration once made", () => {
    const html = renderToStaticMarkup(
      <ConflictDeclarationPanel projectId="p1" vendors={vendors} declaration={{ conflictVendorIds: ["v2"], notes: "", declaredAt: 1, updatedAt: 1 }} />,
    );
    expect(html).toContain("conflict with Useful Solutions");
    expect(html).toContain("Change declaration");
  });
});
