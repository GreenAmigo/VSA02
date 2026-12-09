type ConsultantHomeHeaderProps = {
  isConsultant: boolean;
  displayRole: string;
  email: string;
  onToggleCreate: () => void;
};

export function ConsultantHomeHeader({
  isConsultant,
  displayRole,
  email,
  onToggleCreate,
}: ConsultantHomeHeaderProps) {
  return (
    <header className="border-b border-slate-200 bg-slate-50 px-6 py-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-slate-600">{displayRole}</p>
          <h1 className="mt-2 text-2xl font-semibold text-slate-900">{isConsultant ? "Consultant home" : "Workspace directory"}</h1>
        </div>
        <div className="flex items-center gap-3">
          {isConsultant ? (
            <button
              type="button"
              onClick={onToggleCreate}
              className="rounded-xl bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800"
            >
              New workspace
            </button>
          ) : null}
          <div className="text-right text-sm text-slate-600">
            <div>{email}</div>
            <div className="text-[13px] text-sky-700">{displayRole}</div>
          </div>
        </div>
      </div>
    </header>
  );
}
