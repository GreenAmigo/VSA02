import { beforeEach, describe, expect, test, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { api } from "../../convex/_generated/api";

import { ConsultantHomeHeader } from "./consultant-home-header";
import { ConsultantWorkspaceOverviewPage, ConsultantWorkspacePeoplePage, ConsultantWorkspaceProjectDetailPage, ConsultantWorkspaceProjectsPage, ConsultantWorkspaceScoringPage, ConsultantWorkspaceVendorContactsPage, ConsultantWorkspaceVendorsPage, VendorProjectAnswerRequirementsPage, isStarterDepartment } from "./consultant-workspace-pages";

const { useQueryMock, useMutationMock, useAuthMock, useConvexAuthMock } = vi.hoisted(() => ({
  useQueryMock: vi.fn(),
  useMutationMock: vi.fn(() => vi.fn()),
  useAuthMock: vi.fn(),
  useConvexAuthMock: vi.fn(),
}));

// The "My to-do" widgets make their own data requests; set them aside so each test's ordered pretend answers stay in step.
vi.mock("convex/react", async () => {
  const { getFunctionName } = await import("convex/server");
  return {
    useQuery: (ref: any, args: any) => (getFunctionName(ref).startsWith("todo:") ? undefined : useQueryMock(ref, args)),
    useMutation: useMutationMock,
    useConvexAuth: useConvexAuthMock,
  };
});

vi.mock("@workos-inc/authkit-nextjs/components", () => ({
  useAuth: useAuthMock,
}));

vi.mock("./sign-out-button", () => ({
  SignOutButton: ({ className = "" }: { className?: string }) => <button type="button" className={className}>Sign out</button>,
}));

describe("ConsultantHomeHeader", () => {
  test("shows New workspace button for a consultant", () => {
    const html = renderToStaticMarkup(
      <ConsultantHomeHeader
        isConsultant={true}
        displayRole="VS Consultant"
        email="consultant@example.com"
        onToggleCreate={() => {}}
      />,
    );

    expect(html).toContain("Consultant home");
    expect(html).toContain("New workspace");
  });

  describe("workspace name editors", () => {
    beforeEach(() => {
      useQueryMock.mockReset();
      useMutationMock.mockClear();
      useAuthMock.mockReturnValue({ user: { email: "admin@example.com" }, loading: false });
      useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: true });
      useQueryMock.mockImplementationOnce(() => ({ email: "admin@example.com", role: "company-admin" }));
      useQueryMock.mockImplementationOnce(() => [{ _id: "company-1", name: "Workspace" }]);
    });

    test("People offers name editing for members and pending invites", () => {
      useQueryMock.mockImplementationOnce(() => [
        { id: "member-1", name: "Real Name", email: "person@example.com", role: "company-scorer", status: "active", source: "member" },
        { id: "invite-1", name: "Invited Name", email: "invite@example.com", role: "company-scorer", status: "invited", source: "invite" },
      ]);
      useQueryMock.mockImplementationOnce(() => []);
      const html = renderToStaticMarkup(<ConsultantWorkspacePeoplePage companyId="company-1" />);
      expect(html.match(/Edit name/g)).toHaveLength(2);
      expect(useMutationMock).toHaveBeenCalledWith(api.admin.updateWorkspacePersonName);
    });

    test("pending invitations offer Copy invitation and Open in email", () => {
      useQueryMock.mockImplementationOnce(() => [
        { id: "invite-1", name: "Green Test1", email: "green1@example.com", role: "company-scorer", status: "invited", source: "invite", departmentName: "General" },
      ]);
      useQueryMock.mockImplementationOnce(() => []);
      const html = renderToStaticMarkup(<ConsultantWorkspacePeoplePage companyId="company-1" />);
      expect(html).toContain("Copy invitation");
      expect(html).toContain("Open in email");
      expect(html).toContain("mailto:green1%40example.com?subject=Invitation%3A%20Workspace%20-%20Vendor%20Selection");
    });

    test("People folds cancelled and expired invitations into Past invitations", () => {
      useQueryMock.mockImplementationOnce(() => [
        { id: "invite-1", name: "Pending Person", email: "pending@example.com", role: "company-scorer", status: "invited", source: "invite", departmentName: "General" },
        { id: "invite-2", name: "Cancelled Person", email: "cancelled@example.com", role: "company-scorer", status: "cancelled", source: "invite", departmentName: "General" },
        { id: "invite-3", name: "Expired Person", email: "expired@example.com", role: "company-scorer", status: "expired", source: "invite", departmentName: "General" },
      ]);
      useQueryMock.mockImplementationOnce(() => []);
      const html = renderToStaticMarkup(<ConsultantWorkspacePeoplePage companyId="company-1" />);
      expect(html).toContain("1 pending");
      expect(html).toContain("Past invitations (2)");
      expect(html).toMatch(/<details(?![^>]*open)[^>]*>(?:(?!<\/details>)[\s\S])*Cancelled Person/);
    });

    test("People shows the Consultant as a read-only Consultant in Consultancy", () => {
      useQueryMock.mockImplementationOnce(() => [
        { id: "consultant:user_1", userId: "user_1", name: "Frazer Maxwell", email: "frazer@example.com", role: "vs-consultant", departmentId: null, departmentName: "Consultancy", status: "active", source: "consultant" },
      ]);
      useQueryMock.mockImplementationOnce(() => []);
      const html = renderToStaticMarkup(<ConsultantWorkspacePeoplePage companyId="company-1" />);
      expect(html).toContain("Frazer Maxwell");
      expect(html).toContain("Consultant");
      expect(html).toContain("Department: Consultancy");
      expect(html).not.toContain("No workspace members yet.");
      expect(html).not.toContain("Edit name");
      expect(html).not.toContain("Deactivate");
      expect(html).not.toContain("Save department");
    });

    test("vendor contacts lists deactivated contacts with a Reactivate button", () => {
      useQueryMock.mockImplementationOnce(() => [{ vendorId: "vendor-1", name: "Vendor" }]);
      useQueryMock.mockImplementationOnce(() => [
        { id: "member-1", userId: "user-1", name: "Active Contact", email: "active@example.com", role: "vendor", status: "active", source: "member" },
        { id: "member-2", userId: "user-2", name: "Former Contact", email: "former@example.com", role: "vendor", status: "deactivated", source: "member" },
      ]);
      const html = renderToStaticMarkup(<ConsultantWorkspaceVendorContactsPage companyId="company-1" vendorId="vendor-1" />);
      expect(html).toContain("Deactivated contacts");
      expect(html).toContain("Former Contact");
      expect(html).toMatch(/<button[^>]*>Reactivate<\/button>/);
    });

    test("vendor contacts offers the same name editor", () => {
      useQueryMock.mockImplementationOnce(() => [{ vendorId: "vendor-1", name: "Vendor" }]);
      useQueryMock.mockImplementationOnce(() => [
        { id: "member-1", name: "Contact Name", email: "contact@example.com", role: "vendor", status: "active", source: "member" },
        { id: "invite-1", name: "Invited Contact", email: "invite@example.com", role: "vendor", status: "invited", source: "invite" },
      ]);
      const html = renderToStaticMarkup(<ConsultantWorkspaceVendorContactsPage companyId="company-1" vendorId="vendor-1" />);
      expect(html.match(/Edit name/g)).toHaveLength(2);
      expect(useMutationMock).toHaveBeenCalledWith(api.admin.updateWorkspacePersonName);
    });

    test("vendor contacts explains when legacy data has multiple active contacts", () => {
      useQueryMock.mockImplementationOnce(() => [{ vendorId: "vendor-1", name: "Vendor" }]);
      useQueryMock.mockImplementationOnce(() => [
        { id: "member-1", userId: "first", name: "First", email: "first@example.com", role: "vendor", status: "active", source: "member" },
        { id: "member-2", userId: "second", name: "Second", email: "second@example.com", role: "vendor", status: "active", source: "member" },
      ]);
      const html = renderToStaticMarkup(<ConsultantWorkspaceVendorContactsPage companyId="company-1" vendorId="vendor-1" />);
      expect(html).toContain("This vendor has more than one active contact");
      expect(html).toContain("Deactivate the extra contacts");
    });

    test("adding a vendor directs admins to Manage contacts instead of asking for an email", () => {
      useQueryMock.mockImplementationOnce(() => null);
      useQueryMock.mockImplementationOnce(() => [{ vendorId: "vendor-1", name: "Vendor", contactEmail: "reference@example.com", status: "active", contactCount: 0 }]);
      useQueryMock.mockImplementationOnce(() => undefined);
      const html = renderToStaticMarkup(<ConsultantWorkspaceVendorsPage companyId="company-1" />);
      expect(html).toContain("Invite contacts from Manage contacts");
      expect(html).not.toContain("Primary contact email");
      expect(html).toContain("Reference email: reference@example.com");
    });
  });

  test("does not show New workspace button for a company admin", () => {
    const html = renderToStaticMarkup(
      <ConsultantHomeHeader
        isConsultant={false}
        displayRole="company-admin"
        email="admin@example.com"
        onToggleCreate={() => {}}
      />,
    );

    expect(html).toContain("Workspace directory");
    expect(html).not.toContain("New workspace");
  });
});

describe("vendor answer migration warning", () => {
  test("explains why legacy answers are hidden and editing is unavailable", () => {
    useQueryMock.mockReset();
    useAuthMock.mockReturnValue({ user: { email: "vendor@example.com" }, loading: false });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: true });
    useQueryMock.mockImplementationOnce(() => ({ isVendor: true, role: "vendor" }));
    useQueryMock.mockImplementationOnce(() => [{ _id: "company-1", name: "Workspace" }]);
    useQueryMock.mockImplementationOnce(() => ({
      companyName: "Workspace", projectName: "Project", vendorOrganizationName: "Vendor",
      deadlineLocked: false, status: "in-progress", answeredCount: 0, totalRequirements: 1,
      migrationRequired: true, conflictingRequirementIds: [],
      rows: [{ requirementId: "REQ", text: "Requirement", score: null, comment: "" }],
    }));
    const html = renderToStaticMarkup(<VendorProjectAnswerRequirementsPage companyId="company-1" projectId="project-1" />);
    expect(html).toContain("Some older vendor answers need migration");
    expect(html).toMatch(/type="radio"[^>]*disabled/);
    expect(html).toContain("They are not included in the answers or totals shown");
  });

  test("explains deadline migration and prevents editing and submission", () => {
    useQueryMock.mockReset();
    useAuthMock.mockReturnValue({ user: { email: "vendor@example.com" }, loading: false });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: true });
    useQueryMock.mockImplementationOnce(() => ({ isVendor: true, role: "vendor" }));
    useQueryMock.mockImplementationOnce(() => [{ _id: "company-1", name: "Workspace" }]);
    useQueryMock.mockImplementationOnce(() => ({
      companyName: "Workspace", projectName: "Project", vendorOrganizationName: "Vendor",
      deadlineLocked: false, status: "not-started", answeredCount: 0, totalRequirements: 1,
      deadlineMigrationRequired: true, conflictingRequirementIds: [],
      rows: [{ requirementId: "REQ", text: "Requirement", score: null, comment: "" }],
    }));
    const html = renderToStaticMarkup(<VendorProjectAnswerRequirementsPage companyId="company-1" projectId="project-1" />);
    expect(html).toContain("Some older vendor deadlines need migration");
    expect(html).toMatch(/type="radio"[^>]*disabled/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Review and submit/);
  });

  test("shows answering progress, plain-English answers and a way to the next gap", () => {
    useQueryMock.mockReset();
    useAuthMock.mockReturnValue({ user: { email: "vendor@example.com" }, loading: false });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: true });
    useQueryMock.mockImplementationOnce(() => ({ isVendor: true, role: "vendor" }));
    useQueryMock.mockImplementationOnce(() => [{ _id: "company-1", name: "Workspace" }]);
    useQueryMock.mockImplementationOnce(() => ({
      companyName: "Workspace", projectName: "Project", vendorOrganizationName: "Vendor",
      deadlineLocked: false, status: "in-progress", answeredCount: 1, totalRequirements: 2, conflictingRequirementIds: [],
      rows: [
        { requirementId: "REQ-1", text: "One", score: 1, comment: "Yes" },
        { requirementId: "REQ-2", text: "Two", score: null, comment: "" },
      ],
    }));
    const html = renderToStaticMarkup(<VendorProjectAnswerRequirementsPage companyId="company-1" projectId="project-1" />);
    expect(html).toContain("1 of 2 answered");
    expect(html).toContain("Next unanswered");
    expect(html).toContain("Not met (0)");
    expect(html).toContain("Met (1)");
    expect(html).toMatch(/<button[^>]*>Review and submit/);
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>Review and submit/);
    expect(html).not.toContain("Your answers have been submitted");
  });

  test("offers Partly met to vendors only when the project switches it on", () => {
    const render = (scoringScale?: "three-point") => {
      useQueryMock.mockReset();
      useAuthMock.mockReturnValue({ user: { email: "vendor@example.com" }, loading: false });
      useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: true });
      useQueryMock.mockImplementationOnce(() => ({ isVendor: true, role: "vendor" }));
      useQueryMock.mockImplementationOnce(() => [{ _id: "company-1", name: "Workspace" }]);
      useQueryMock.mockImplementationOnce(() => ({
        companyName: "Workspace", projectName: "Project", vendorOrganizationName: "Vendor", scoringScale,
        deadlineLocked: false, status: "in-progress", answeredCount: 1, totalRequirements: 1, conflictingRequirementIds: [],
        rows: [{ requirementId: "REQ-1", text: "One", score: 0.5, comment: "Premium plan only" }],
      }));
      return renderToStaticMarkup(<VendorProjectAnswerRequirementsPage companyId="company-1" projectId="project-1" />);
    };
    expect(render()).not.toContain("Partly met (0.5)");
    expect(render("three-point")).toContain("Partly met (0.5)");
  });

  test("after submitting, says so and explains what happens next", () => {
    useQueryMock.mockReset();
    useAuthMock.mockReturnValue({ user: { email: "vendor@example.com" }, loading: false });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: true });
    useQueryMock.mockImplementationOnce(() => ({ isVendor: true, role: "vendor" }));
    useQueryMock.mockImplementationOnce(() => [{ _id: "company-1", name: "Harbor Logistics" }]);
    useQueryMock.mockImplementationOnce(() => ({
      companyName: "Harbor Logistics", projectName: "Project", vendorOrganizationName: "Vendor",
      deadlineLocked: false, status: "submitted", submittedAt: Date.now(), deadlineAt: Date.now() + 86_400_000,
      answeredCount: 1, totalRequirements: 1, conflictingRequirementIds: [],
      rows: [{ requirementId: "REQ-1", text: "One", score: 1, comment: "Yes" }],
    }));
    const html = renderToStaticMarkup(<VendorProjectAnswerRequirementsPage companyId="company-1" projectId="project-1" />);
    expect(html).toContain("Your answers have been submitted");
    expect(html).toContain("Harbor Logistics&#x27;s team will now review and score your answers.");
    expect(html).toContain("there&#x27;s no need to submit again");
    expect(html).not.toContain("Review and submit");
  });
});

describe("scoring summary migration warnings", () => {
  test("shows incomplete and conflicting history instead of presenting it as final", () => {
    useQueryMock.mockReset();
    useAuthMock.mockReturnValue({ user: { email: "admin@example.com" }, loading: false });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: true });
    useQueryMock.mockImplementationOnce(() => ({ email: "admin@example.com", role: "company-admin" }));
    useQueryMock.mockImplementationOnce(() => [{ _id: "company-1", name: "Workspace" }]);
    useQueryMock.mockImplementationOnce(() => [{
      projectId: "project-1", projectName: "Project", submittedVendors: 0, totalVendors: 1,
      completedScorerVendorPairs: 0, totalScorerVendorPairs: 1,
      deadlineMigrationRequired: true, scorerHistoryMigrationRequired: true, hasHistoryConflicts: true,
    }]);
    const html = renderToStaticMarkup(<ConsultantWorkspaceScoringPage companyId="company-1" />);
    expect(html).toContain("Some older vendor deadlines need migration");
    expect(html).toContain("Some older company scores and completion records need migration");
    expect(html).toContain("Some deadline or scoring records conflict");
  });
});

describe("ConsultantWorkspaceProjectsPage", () => {
  const queueProjectDetailQueries = (access: any) => {
    useQueryMock.mockImplementationOnce(() => access);
    useQueryMock.mockImplementationOnce(() => access?.isVendor ? { vendorId: "ven-1", vendorName: "Northwind Labs" } : null);
    useQueryMock.mockImplementationOnce(() => [{ _id: "company-1", name: "Beta Logistics" }]);
    useQueryMock.mockImplementationOnce(() => ({
      _id: "project-1",
      companyId: "company-1",
      name: "Supply Chain",
      description: "Project detail",
      status: "active",
      vendorDeadline: Date.now() + 3600_000,
      scorerDeadline: Date.now() + 7200_000,
    }));
    useQueryMock.mockImplementationOnce(() => [{ _id: "member-1", projectId: "project-1", userId: "beta-admin", role: "company-admin", displayName: "Beta Admin", isActive: true }]);
    useQueryMock.mockImplementationOnce(() => [{ _id: "req-1", requirementId: "REQ-1", text: "Requirement", status: "active" }]);

    if (access?.isVendor || access?.role === "vendor") {
      useQueryMock.mockImplementationOnce(() => ({
        vendorOrganizationName: "Northwind Labs",
        projectName: "Supply Chain",
        projectDescription: "Vendor scoring project",
        deadlineAt: Date.now() + 3600_000,
        deadlineLocked: false,
        status: "in-progress",
        answeredCount: 3,
        totalRequirements: 16,
      }));
    } else {
      useQueryMock.mockImplementationOnce(() => undefined);
    }

    useQueryMock.mockImplementationOnce(() => [{ id: "person-1", userId: "beta-admin", name: "Beta Admin", email: "admin@beta.example", role: "company-admin", status: "active", source: "member" }]);
    useQueryMock.mockImplementationOnce(() => [{ departmentId: "dep-1", name: "Operations", members: [] }]);
    useQueryMock.mockImplementationOnce(() => [{ vendorId: "ven-1", name: "Northwind Labs", status: "active", contactEmail: "vendor@northwind.example", contactCount: 1 }]);
  };

  beforeEach(() => {
    useAuthMock.mockReturnValue({
      user: { email: "frazer@maxwellknight.co.uk" },
      loading: false,
    });
    useConvexAuthMock.mockReturnValue({
      isLoading: false,
      isAuthenticated: true,
    });
    useMutationMock.mockReturnValue(vi.fn());
    useQueryMock.mockImplementation(() => ({
      email: "frazer@maxwellknight.co.uk",
      isConsultant: true,
      role: "consultant",
    }));

    useQueryMock.mockImplementationOnce(() => ({
      email: "frazer@maxwellknight.co.uk",
      isConsultant: true,
      role: "consultant",
    }));

    useQueryMock.mockImplementationOnce(() => [{
      _id: "company-1",
      name: "Harbor Logistics Test",
    }]);

    useQueryMock.mockImplementationOnce(() => [{
      _id: "project-1",
      name: "ERP RFP",
      description: "Select the ERP partner for the new rollout.",
      status: "active",
      companyId: "company-1",
      createdAt: Date.now(),
    }]);
  });

  test("renders the consultant project list and the New project action", () => {
    const html = renderToStaticMarkup(
      <ConsultantWorkspaceProjectsPage companyId="company-1" />,
    );

    expect(html).toContain("New project");
    expect(html).toContain("ERP RFP");
    expect(html).not.toContain("/api/auth/logout");
  });

  test("renders vendor home in the new frame without developer cards or consultant breadcrumb", () => {
    useQueryMock.mockReset();
    useQueryMock.mockImplementationOnce(() => ({
      email: "vendor@northwind.example",
      displayName: "Northwind Labs",
      tokenIdentifier: "northwind-vendor",
      role: "vendor",
      isVendor: true,
      isConsultant: false,
    }));
    useQueryMock.mockImplementationOnce(() => [{ _id: "company-1", name: "Beta Logistics" }]);
    useQueryMock.mockImplementationOnce(() => [{
      _id: "project-1",
      name: "Supply Chain",
      description: "Vendor scoring project",
      status: "active",
      vendorDeadline: Date.now() + 3600_000,
      companyId: "company-1",
      createdAt: Date.now(),
    }]);
    useQueryMock.mockImplementationOnce(() => ({ vendorId: "vendor-1", vendorName: "Workspace Vendor Organisation" }));

    const html = renderToStaticMarkup(
      <ConsultantWorkspaceOverviewPage companyId="company-1" />,
    );

    expect(html).toContain("Vendor home");
    expect(html).toContain("Workspace Vendor Organisation");
    expect(html).toContain("Score requirements");
    expect(html).not.toContain("All workspaces");
    expect(html).not.toContain("Company ID");
    expect(html).not.toContain("Workspace directory");
    expect(html).not.toContain("Workspace actions");
  });

  test("vendor project detail shows progress and answer CTA without import cards or assigned members", () => {
    useQueryMock.mockReset();
    useQueryMock.mockImplementationOnce(() => ({
      email: "vendor@northwind.example",
      displayName: "Northwind Labs",
      tokenIdentifier: "northwind-vendor",
      role: "vendor",
      isVendor: true,
      isConsultant: false,
    }));
    useQueryMock.mockImplementationOnce(() => ({ vendorId: "ven-1", vendorName: "Northwind Labs" }));
    useQueryMock.mockImplementationOnce(() => [{ _id: "company-1", name: "Beta Logistics" }]);
    useQueryMock.mockImplementationOnce(() => ({
      _id: "project-1",
      companyId: "company-1",
      name: "Supply Chain",
      description: "Vendor scoring project",
      status: "active",
      vendorDeadline: Date.now() + 3600_000,
    }));
    useQueryMock.mockImplementationOnce(() => [{ _id: "vendor-row", projectId: "project-1", userId: "northwind-vendor", role: "vendor", displayName: "Northwind Labs", isActive: true }]);
    useQueryMock.mockImplementationOnce(() => [{ _id: "req-1", requirementId: "REQ-1", text: "Requirement", status: "active" }]);
    useQueryMock.mockImplementationOnce(() => ({
      vendorOrganizationName: "Northwind Labs",
      projectName: "Supply Chain",
      projectDescription: "Vendor scoring project",
      deadlineAt: Date.now() + 3600_000,
      deadlineLocked: false,
      status: "in-progress",
      answeredCount: 3,
      totalRequirements: 16,
    }));
    useQueryMock.mockImplementationOnce(() => []);
    useQueryMock.mockImplementationOnce(() => []);
    useQueryMock.mockImplementationOnce(() => []);

    const html = renderToStaticMarkup(
      <ConsultantWorkspaceProjectDetailPage companyId="company-1" projectId="project-1" />,
    );

    const calledRosterQuery = useQueryMock.mock.calls.some(
      ([queryRef]) => queryRef === api.admin.listProjectMembers,
    );

    expect(html).toContain("3 of 16 answered");
    expect(html).toContain("Score requirements");
    expect(html).not.toContain("Edit project");
    expect(html).not.toContain("Open import / requirements");
    expect(html).not.toContain("Assigned members");
    expect(calledRosterQuery).toBe(false);
  });

  test("consultant project detail shows Edit project controls", () => {
    useQueryMock.mockReset();
    useQueryMock.mockImplementationOnce(() => ({
      email: "frazer@maxwellknight.co.uk",
      tokenIdentifier: "consultant-1",
      role: "consultant",
      isConsultant: true,
    }));
    useQueryMock.mockImplementationOnce(() => null);
    useQueryMock.mockImplementationOnce(() => [{ _id: "company-1", name: "Beta Logistics" }]);
    useQueryMock.mockImplementationOnce(() => ({
      _id: "project-1",
      companyId: "company-1",
      name: "Supply Chain",
      description: "Admin editable project",
      status: "active",
      vendorDeadline: Date.now() + 3600_000,
      scorerDeadline: Date.now() + 7200_000,
    }));
    useQueryMock.mockImplementationOnce(() => [{ _id: "member-1", projectId: "project-1", userId: "beta-admin", role: "company-admin", displayName: "Beta Admin", isActive: true }]);
    useQueryMock.mockImplementationOnce(() => [{ _id: "req-1", requirementId: "REQ-1", text: "Requirement", status: "active" }]);
    useQueryMock.mockImplementationOnce(() => [{ id: "person-1", userId: "beta-admin", name: "Beta Admin", email: "admin@beta.example", role: "company-admin", status: "active", source: "member" }]);
    useQueryMock.mockImplementationOnce(() => [{ departmentId: "dep-1", name: "Operations", members: [] }]);
    useQueryMock.mockImplementationOnce(() => [{ vendorId: "ven-1", name: "Northwind Labs", status: "active", contactEmail: "vendor@northwind.example", contactCount: 1 }]);
    useQueryMock.mockImplementationOnce(() => [{
      vendorId: "ven-1",
      vendorName: "Northwind Labs",
      vendorUserId: "northwind-vendor",
      vendorContactName: "Northwind Contact",
      status: "submitted",
      answeredCount: 12,
      totalRequirements: 16,
      submittedAt: Date.now(),
      deadlineAt: Date.now() - 1,
    }]);
    useQueryMock.mockImplementationOnce(() => undefined);

    const html = renderToStaticMarkup(
      <ConsultantWorkspaceProjectDetailPage companyId="company-1" projectId="project-1" />,
    );

    expect(html).toContain("Edit project");
    expect(html).toContain("Vendor responses");
    expect(html).toContain("Assign scorers");
  });

  test("a Company Admin assigned as a scorer also gets the scoring panel", () => {
    const render = (assignedAsScorer: boolean) => {
      useQueryMock.mockReset();
      useQueryMock.mockImplementationOnce(() => ({ email: "admin@beta.example", tokenIdentifier: "beta-admin", subject: "beta-admin", role: "company-admin", isConsultant: false }));
      useQueryMock.mockImplementationOnce(() => null);
      useQueryMock.mockImplementationOnce(() => [{ _id: "company-1", name: "Beta Logistics" }]);
      useQueryMock.mockImplementationOnce(() => ({ _id: "project-1", companyId: "company-1", name: "Supply Chain", status: "active" }));
      useQueryMock.mockImplementationOnce(() => [
        { _id: "member-1", projectId: "project-1", userId: "beta-admin", role: "company-admin", displayName: "Beta Admin", isActive: true },
        ...(assignedAsScorer ? [{ _id: "member-2", projectId: "project-1", userId: "beta-admin", role: "company-scorer", displayName: "Beta Admin", isActive: true }] : []),
      ]);
      useQueryMock.mockImplementationOnce(() => [{ _id: "req-1", requirementId: "REQ-1", text: "Requirement", status: "active" }]);
      return renderToStaticMarkup(<ConsultantWorkspaceProjectDetailPage companyId="company-1" projectId="project-1" />);
    };
    expect(render(false)).not.toContain("Scorer scoring");
    expect(render(true)).toContain("Scorer scoring");
  });

  test("comparison renders distinct totals for organisations without active contacts", () => {
    useQueryMock.mockReset();
    queueProjectDetailQueries({ email: "admin@example.com", role: "company-admin", isConsultant: false });
    useQueryMock.mockImplementationOnce(() => undefined);
    useQueryMock.mockImplementationOnce(() => ({
      scorerHistoryMigrationRequired: true,
      hasScorerHistoryConflicts: true,
      amendmentMigrationRequired: true,
      vendors: [
        { vendorId: "vendor-1", vendorName: "First vendor", vendorUserId: null, vendorContactName: null },
        { vendorId: "vendor-2", vendorName: "Second vendor", vendorUserId: null, vendorContactName: null },
      ],
      rows: [{
        requirementId: "REQ", text: "Requirement", type: "user-story", priority: 9, status: "active",
        cells: [
          { vendorId: "vendor-1", vendorUserId: null, scorerAverage: 1, scorerScoredCount: 1, totalScorers: 1, vendorScore: 1 },
          { vendorId: "vendor-2", vendorUserId: null, scorerAverage: 0, scorerScoredCount: 1, totalScorers: 1, vendorScore: 0 },
        ],
      }],
      totalsByVendor: [
        { vendorId: "vendor-1", vendorUserId: null, scorer: { requirements: 9, nfr: 0, combined: 9 }, vendor: { requirements: 9, nfr: 0, combined: 9 } },
        { vendorId: "vendor-2", vendorUserId: null, scorer: { requirements: 0, nfr: 0, combined: 0 }, vendor: { requirements: 0, nfr: 0, combined: 0 } },
      ],
    }));
    const html = renderToStaticMarkup(<ConsultantWorkspaceProjectDetailPage companyId="company-1" projectId="project-1" />);
    expect(html).toContain("First vendor");
    expect(html).toContain("Second vendor");
    expect(html).toContain("Combined: 9");
    expect(html).toContain("Combined: 0");
    expect(html).toContain("Some older company scores and completion records need migration");
    expect(html).toContain("Some company scoring records conflict");
    expect(html).toContain("Older vendor answer change history needs migration");
    expect(html).not.toContain("bg-emerald-100");
  });

  test.each([
    [{ scorerHistoryMigrationRequired: true }, false],
    [{ hasScorerHistoryConflicts: true }, false],
    [{ migrationRequired: true, hasVendorAnswerConflicts: true }, true],
    [{}, true],
  ])("comparison highlights scorer totals only when scorer history is complete (%o)", (flags, showsWinner) => {
    useQueryMock.mockReset();
    queueProjectDetailQueries({ email: "admin@example.com", role: "company-admin", isConsultant: false });
    useQueryMock.mockImplementationOnce(() => undefined);
    useQueryMock.mockImplementationOnce(() => ({
      ...flags,
      vendors: [
        { vendorId: "vendor-1", vendorName: "First vendor", vendorUserId: null, vendorContactName: null },
        { vendorId: "vendor-2", vendorName: "Second vendor", vendorUserId: null, vendorContactName: null },
      ],
      rows: [{
        requirementId: "REQ", text: "Requirement", type: "user-story", priority: 9, status: "active",
        cells: [
          { vendorId: "vendor-1", scorerAverage: 1, scorerScoredCount: 1, totalScorers: 1, vendorScore: 1 },
          { vendorId: "vendor-2", scorerAverage: 0, scorerScoredCount: 1, totalScorers: 1, vendorScore: 0 },
        ],
      }],
      totalsByVendor: [
        { vendorId: "vendor-1", vendorUserId: null, scorer: { requirements: 9, nfr: 0, combined: 9 }, vendor: { requirements: 9, nfr: 0, combined: 9 } },
        { vendorId: "vendor-2", vendorUserId: null, scorer: { requirements: 0, nfr: 0, combined: 0 }, vendor: { requirements: 0, nfr: 0, combined: 0 } },
      ],
    }));
    const html = renderToStaticMarkup(<ConsultantWorkspaceProjectDetailPage companyId="company-1" projectId="project-1" />);
    expect(html.includes("bg-emerald-100")).toBe(showsWinner);
  });

  test("vendor responses can be opened when the organisation has no active contact", () => {
    useQueryMock.mockReset();
    queueProjectDetailQueries({ email: "admin@example.com", role: "company-admin", isConsultant: false });
    useQueryMock.mockImplementationOnce(() => undefined);
    useQueryMock.mockImplementationOnce(() => undefined);
    useQueryMock.mockImplementationOnce(() => [{
      vendorId: "vendor-1", vendorName: "Historical vendor", vendorUserId: null, vendorContactName: null,
      status: "submitted", answeredCount: 1, totalRequirements: 1, submittedAt: 1, deadlineAt: 1,
    }]);
    const html = renderToStaticMarkup(<ConsultantWorkspaceProjectDetailPage companyId="company-1" projectId="project-1" />);
    expect(html).toContain("Historical vendor");
    expect(html).toContain("No active contact linked");
    expect(html).toContain("View scores");
    expect(html).not.toContain("Add an active vendor contact to view and amend scores");
  });

  test("scorer workboard lists organisations without active contacts", () => {
    useQueryMock.mockReset();
    queueProjectDetailQueries({ email: "scorer@example.com", role: "company-scorer", isConsultant: false });
    useQueryMock.mockImplementationOnce(() => undefined);
    useQueryMock.mockImplementationOnce(() => undefined);
    useQueryMock.mockImplementationOnce(() => ({
      projectId: "project-1", scorerCanSeePeerScores: false, scorerScopes: [], activeScopeKey: "individual:scorer",
      conflictDeclaration: { conflictVendorIds: [], notes: "", declaredAt: 1, updatedAt: 1 },
      vendors: [{
        vendorId: "vendor-1", vendorName: "Historical vendor", vendorUserId: null, vendorContactName: null,
        answeredCount: 1, totalRequirements: 1, status: "completed", completedAt: 1, lastScoredAt: 1,
      }],
    }));
    const html = renderToStaticMarkup(<ConsultantWorkspaceProjectDetailPage companyId="company-1" projectId="project-1" />);
    expect(html).toContain("Historical vendor");
    expect(html).toContain("No active contact linked");
    expect(html).toContain("Completed");
  });

  test("company admin project detail also shows Vendor responses section", () => {
    useQueryMock.mockReset();
    useQueryMock.mockImplementationOnce(() => ({
      email: "admin@beta.example",
      tokenIdentifier: "beta-admin",
      role: "company-admin",
      isVendor: true,
      isConsultant: false,
    }));
    useQueryMock.mockImplementationOnce(() => null);
    useQueryMock.mockImplementationOnce(() => [{ _id: "company-1", name: "Beta Logistics" }]);
    useQueryMock.mockImplementationOnce(() => ({
      _id: "project-1",
      companyId: "company-1",
      name: "Supply Chain",
      description: "Admin view",
      status: "active",
      vendorDeadline: Date.now() + 3600_000,
      scorerDeadline: Date.now() + 7200_000,
    }));
    useQueryMock.mockImplementationOnce(() => [{ _id: "member-1", projectId: "project-1", userId: "beta-admin", role: "company-admin", displayName: "Beta Admin", isActive: true }]);
    useQueryMock.mockImplementationOnce(() => [{ _id: "req-1", requirementId: "REQ-1", text: "Requirement", status: "active" }]);
    useQueryMock.mockImplementationOnce(() => [{ id: "person-1", userId: "beta-admin", name: "Beta Admin", email: "admin@beta.example", role: "company-admin", status: "active", source: "member" }]);
    useQueryMock.mockImplementationOnce(() => [{ departmentId: "dep-1", name: "Operations", members: [] }]);
    useQueryMock.mockImplementationOnce(() => [{ vendorId: "ven-1", name: "Northwind Labs", status: "active", contactEmail: "vendor@northwind.example", contactCount: 1 }]);
    useQueryMock.mockImplementationOnce(() => [{
      vendorId: "ven-1",
      vendorName: "Northwind Labs",
      vendorUserId: "northwind-vendor",
      vendorContactName: "Northwind Contact",
      status: "in-progress",
      answeredCount: 2,
      totalRequirements: 16,
      submittedAt: null,
      deadlineAt: Date.now() + 3600_000,
    }]);
    useQueryMock.mockImplementationOnce(() => undefined);

    const html = renderToStaticMarkup(
      <ConsultantWorkspaceProjectDetailPage companyId="company-1" projectId="project-1" />,
    );

    expect(html).toContain("Projects");
    expect(html.indexOf("Scoring settings")).toBeLessThan(html.indexOf("Assign scorers"));
    expect(html.indexOf("Assign scorers")).toBeLessThan(html.indexOf("Assign vendors"));
    expect(html.indexOf("Assign vendors")).toBeLessThan(html.indexOf("Requirements"));
    expect(html.indexOf("Assign scorers")).toBeLessThan(html.indexOf("Vendor responses"));
    expect(html).toContain("Vendor responses");
  });

  test("company scorer project detail shows scorer scoring panel", () => {
    useQueryMock.mockReset();
    useQueryMock.mockImplementationOnce(() => ({
      email: "scorer@beta.example",
      tokenIdentifier: "beta-scorer",
      role: "company-scorer",
      isConsultant: false,
    }));
    useQueryMock.mockImplementationOnce(() => null);
    useQueryMock.mockImplementationOnce(() => [{ _id: "company-1", name: "Beta Logistics" }]);
    useQueryMock.mockImplementationOnce(() => ({
      _id: "project-1",
      companyId: "company-1",
      name: "Supply Chain",
      description: "Scorer view",
      status: "active",
      vendorDeadline: Date.now() + 3600_000,
      scorerDeadline: Date.now() + 7200_000,
    }));
    useQueryMock.mockImplementationOnce(() => [{ _id: "member-1", projectId: "project-1", userId: "beta-scorer", role: "company-scorer", displayName: "Beta Scorer", isActive: true }]);
    useQueryMock.mockImplementationOnce(() => [{ _id: "req-1", requirementId: "REQ-1", text: "Requirement", status: "active" }]);
    useQueryMock.mockImplementationOnce(() => undefined);
    useQueryMock.mockImplementationOnce(() => []);
    useQueryMock.mockImplementationOnce(() => []);
    useQueryMock.mockImplementationOnce(() => []);
    useQueryMock.mockImplementationOnce(() => undefined);
    useQueryMock.mockImplementationOnce(() => undefined);
    useQueryMock.mockImplementationOnce(() => ({
      projectId: "project-1",
      scorerCanSeePeerScores: false,
      scorerScopes: [{ scopeKey: "individual:beta-scorer", scopeType: "individual", label: "Beta Scorer" }],
      conflictDeclaration: { conflictVendorIds: [], notes: "", declaredAt: 1, updatedAt: 1 },
      activeScopeKey: "individual:beta-scorer",
      vendors: [{
        vendorId: "ven-1",
        vendorName: "Northwind Labs",
        vendorUserId: "northwind-vendor",
        vendorContactName: "Northwind Contact",
        answeredCount: 1,
        totalRequirements: 10,
        status: "completed",
        completedAt: Date.now(),
        lastScoredAt: Date.now(),
      }],
    }));
    useQueryMock.mockImplementationOnce(() => ({
      projectId: "project-1",
      vendorUserId: "northwind-vendor",
      vendorName: "Northwind Labs",
      vendorContactName: "Northwind Contact",
      scorerScope: { scopeKey: "individual:beta-scorer", scopeType: "individual", label: "Beta Scorer" },
      canSeePeerScores: false,
      isCompleted: true,
      completedAt: Date.now(),
      rows: [{
        requirementId: "REQ-1",
        text: "Requirement",
        type: "user-story",
        ownScore: 1,
        ownComment: "Done",
        ownEnteredByDisplayName: "Beta Scorer",
        ownEnteredAt: Date.now(),
        vendorScore: 1,
        vendorComment: "Vendor note",
        peerScores: [],
      }],
    }));

    const html = renderToStaticMarkup(
      <ConsultantWorkspaceProjectDetailPage companyId="company-1" projectId="project-1" />,
    );

    expect(html).toContain("Scorer scoring");
    expect(html).not.toContain("Vendor responses");
    expect(html).not.toContain("Edit project");
    expect(html).not.toContain("Scorer column");
    expect(html).toContain("Completed on");
    expect(html).toContain("Reopen");
    expect(html).not.toContain("Mark complete");
    // Progress, plain-English score buttons and keyboard scoring.
    expect(html).toContain("1 of 1 scored for Northwind Labs");
    expect(html).toContain("Your score: Met");
    expect(html).toContain("Not met (0)");
    expect(html).toContain("Met (1)");
    expect(html).toContain("press M for Met or N for Not met");
    expect(html).not.toContain("Next unscored");
    expect(html).not.toContain("All workspaces");
    expect(html).not.toContain("Workspace directory");
    expect(html).not.toContain("Workspace actions");
  });

  test("peer scores show display name and never render ID-like values", () => {
    useQueryMock.mockReset();
    useQueryMock.mockImplementationOnce(() => ({
      email: "scorer@beta.example",
      tokenIdentifier: "beta-scorer",
      role: "company-scorer",
      isConsultant: false,
    }));
    useQueryMock.mockImplementationOnce(() => null);
    useQueryMock.mockImplementationOnce(() => [{ _id: "company-1", name: "Beta Logistics" }]);
    useQueryMock.mockImplementationOnce(() => ({
      _id: "project-1",
      companyId: "company-1",
      name: "Supply Chain",
      description: "Scorer view",
      status: "active",
      vendorDeadline: Date.now() + 3600_000,
      scorerDeadline: Date.now() + 7200_000,
    }));
    useQueryMock.mockImplementationOnce(() => [{ _id: "member-1", projectId: "project-1", userId: "beta-scorer", role: "company-scorer", displayName: "Beta Scorer", isActive: true }]);
    useQueryMock.mockImplementationOnce(() => [{ _id: "req-1", requirementId: "REQ-1", text: "Requirement", status: "active" }]);
    useQueryMock.mockImplementationOnce(() => undefined);
    useQueryMock.mockImplementationOnce(() => []);
    useQueryMock.mockImplementationOnce(() => []);
    useQueryMock.mockImplementationOnce(() => []);
    useQueryMock.mockImplementationOnce(() => undefined);
    useQueryMock.mockImplementationOnce(() => undefined);
    useQueryMock.mockImplementationOnce(() => ({
      projectId: "project-1",
      scorerCanSeePeerScores: true,
      scorerScopes: [{ scopeKey: "individual:beta-scorer", scopeType: "individual", label: "Beta Scorer" }],
      conflictDeclaration: { conflictVendorIds: [], notes: "", declaredAt: 1, updatedAt: 1 },
      activeScopeKey: "individual:beta-scorer",
      vendors: [{
        vendorId: "ven-1",
        vendorName: "Northwind Labs",
        vendorUserId: "northwind-vendor",
        vendorContactName: "Northwind Contact",
        answeredCount: 1,
        totalRequirements: 10,
        status: "completed",
        completedAt: Date.now(),
        lastScoredAt: Date.now(),
      }],
    }));
    useQueryMock.mockImplementationOnce(() => ({
      projectId: "project-1",
      vendorUserId: "northwind-vendor",
      vendorName: "Northwind Labs",
      vendorContactName: "Northwind Contact",
      scorerScope: { scopeKey: "individual:beta-scorer", scopeType: "individual", label: "Beta Scorer" },
      canSeePeerScores: true,
      isCompleted: true,
      completedAt: Date.now(),
      rows: [{
        requirementId: "REQ-1",
        text: "Requirement",
        type: "user-story",
        ownScore: 1,
        ownComment: "Done",
        ownEnteredByDisplayName: "Beta Scorer",
        ownEnteredAt: Date.now(),
        vendorScore: 1,
        vendorComment: "Vendor note",
        peerScores: [{
          scopeKey: "individual:workos_user_abc123",
          scopeLabel: "workos_user_abc123",
          score: 1,
          comment: "Strong response",
          enteredByDisplayName: "Green Test1",
          enteredAt: Date.now(),
        }],
      }],
    }));

    const html = renderToStaticMarkup(
      <ConsultantWorkspaceProjectDetailPage companyId="company-1" projectId="project-1" />,
    );

    expect(html).toContain("Green Test1 score: Met");
    expect(html).toContain("Own scorer column: Beta Scorer");
    expect(html).toContain("Comment: Strong response");
    expect(html).not.toContain("workos_user_abc123");
  });

  test("project detail renders for loading, consultant, company admin, scorer, and vendor without errors", () => {
    useQueryMock.mockReset();
    useAuthMock.mockReturnValue({ user: null, loading: true });
    useConvexAuthMock.mockReturnValue({ isLoading: true, isAuthenticated: false });
    useQueryMock.mockImplementation(() => undefined);

    const loadingHtml = renderToStaticMarkup(
      <ConsultantWorkspaceProjectDetailPage companyId="company-1" projectId="project-1" />,
    );
    expect(loadingHtml).toContain("Checking access");

    useAuthMock.mockReturnValue({ user: { email: "consultant@vs.example" }, loading: false });
    useConvexAuthMock.mockReturnValue({ isLoading: false, isAuthenticated: true });

    useQueryMock.mockReset();
    queueProjectDetailQueries({ email: "consultant@vs.example", tokenIdentifier: "consultant-1", role: "consultant", isConsultant: true });
    expect(() => renderToStaticMarkup(<ConsultantWorkspaceProjectDetailPage companyId="company-1" projectId="project-1" />)).not.toThrow();

    useQueryMock.mockReset();
    queueProjectDetailQueries({ email: "admin@beta.example", tokenIdentifier: "admin-1", role: "company-admin", isConsultant: false });
    expect(() => renderToStaticMarkup(<ConsultantWorkspaceProjectDetailPage companyId="company-1" projectId="project-1" />)).not.toThrow();

    useQueryMock.mockReset();
    queueProjectDetailQueries({ email: "scorer@beta.example", tokenIdentifier: "scorer-1", role: "company-scorer", isConsultant: false });
    expect(() => renderToStaticMarkup(<ConsultantWorkspaceProjectDetailPage companyId="company-1" projectId="project-1" />)).not.toThrow();

    useQueryMock.mockReset();
    queueProjectDetailQueries({ email: "vendor@northwind.example", tokenIdentifier: "vendor-1", role: "vendor", isVendor: true, isConsultant: false });
    expect(() => renderToStaticMarkup(<ConsultantWorkspaceProjectDetailPage companyId="company-1" projectId="project-1" />)).not.toThrow();
  });
});

describe("starter department", () => {
  test("recognises the automatic General department, however it is typed", () => {
    expect(isStarterDepartment("General")).toBe(true);
    expect(isStarterDepartment(" general ")).toBe(true);
    expect(isStarterDepartment("IT")).toBe(false);
  });
});
