// Super Admin → Website content: the editor for the marketing site's landing page, pricing copy and guest app.
// Moved out of the old components/SuperAdminViews.tsx (the rest of that file was replaced by workspace/sections).
import { useState } from "react";
import { AuditCategory, PlatformContentState, PlatformState } from "../../platform/platformState";
import { say } from "../../brand";

export type WebsiteContentProps = {
  state: PlatformState;
  onUpdateState: (updater: (prev: PlatformState) => PlatformState, noticeText: string, category?: AuditCategory, target?: string) => void;
};

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <section
      className={`rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(0, 0, 0,0.04),0_6px_18px_-8px_rgba(0, 0, 0,0.08)] ${className}`}
    >
      {children}
    </section>
  );
}

function PanelTitle({
  eyebrow,
  title,
  text,
  action,
}: {
  eyebrow?: string;
  title: string;
  text?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">{eyebrow}</p>}
        <h1 className="mt-1 text-[23px] font-bold tracking-[-0.025em] text-slate-950 sm:text-[25px]">{title}</h1>
        {text && <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-slate-600">{text}</p>}
      </div>
      {action}
    </div>
  );
}

function ToggleControl({ checked, onChange, label }: { checked: boolean; onChange: () => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label || "Toggle setting"}
      onClick={onChange}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? "bg-slate-950" : "bg-slate-200"}`}
    >
      <span
        className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow-xs transition-all ${checked ? "left-6" : "left-1"}`}
      />
    </button>
  );
}

function StatusPill({ value }: { value: string }) {
  const positive = value === "Active" || value === "Verified" || value === "Published" || value === "Paid" || value === "Resolved" || value === "Live" || value === "Enabled";
  const violet = value === "Trialing" || value === "Trial" || value === "Open";
  const warning = value === "Pending" || value === "Awaiting review" || value === "Documents requested" || value === "Draft" || value === "Waiting" || value === "Retrying" || value === "Sandbox" || value === "High";
  const danger = value === "Overdue" || value === "Restricted" || value === "Rejected" || value === "Urgent" || value === "Paused";
  const teal = value === "Normal";

  const cls = positive
    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
    : violet
      ? "border-violet-200 bg-violet-50 text-violet-700"
      : warning
        ? "border-amber-200 bg-amber-50 text-amber-800"
        : danger
          ? "border-rose-200 bg-rose-50 text-rose-700"
          : teal
            ? "border-teal-200 bg-teal-50 text-teal-700"
            : "border-slate-200 bg-slate-100 text-slate-600";

  const dot = positive
    ? "bg-emerald-500"
    : violet
      ? "bg-violet-500"
      : warning
        ? "bg-amber-500"
        : danger
          ? "bg-rose-500"
          : teal
            ? "bg-teal-500"
            : "bg-slate-400";

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {value}
    </span>
  );
}

export default function WebsiteContent(props: WebsiteContentProps) {
  const { state, onUpdateState } = props;
  const [selectedSectionId, setSelectedSectionId] = useState(state.content.sections[0]?.id || "hero");
  const activeSection = state.content.sections.find(s => s.id === selectedSectionId) || state.content.sections[0];

  const patchContent = (patch: Partial<PlatformContentState>, notice: string) => {
    onUpdateState(prev => ({ ...prev, content: { ...prev.content, ...patch } }), notice, "Content", activeSection.label);
  };

  return (
    <>
      <PanelTitle
        eyebrow="Live public CMS"
        title="Website content & customer app"
        text={say("Edit homepage hero copy, service maintenance banners, Play Store / App Store guest app links, and featured buyer apps — updates reflect live on the public DevEngine website.")}
        action={
          <button
            type="button"
            onClick={() =>
              onUpdateState(
                prev => ({
                  ...prev,
                  content: {
                    ...prev.content,
                    sections: prev.content.sections.map(s => ({ ...s, state: "Published", updatedAt: "Just now" })),
                  },
                }),
                "Published all website CMS sections live",
                "Content",
                "All sections",
              )
            }
            className="rounded-xl bg-slate-950 px-4 py-2.5 text-[12px] font-bold text-white"
          >
            Publish all live
          </button>
        }
      />

      <div className="mt-6 grid gap-5 xl:grid-cols-[0.85fr_1.15fr]">
        <div className="space-y-4">
          <Card className="overflow-hidden">
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-[10px] font-black uppercase tracking-[0.14em] text-slate-500">
              Public landing sections
            </div>
            {state.content.sections.map(sec => (
              <button
                key={sec.id}
                type="button"
                onClick={() => setSelectedSectionId(sec.id)}
                className={`flex w-full items-center justify-between border-b border-slate-100 px-4 py-3.5 text-left last:border-0 ${selectedSectionId === sec.id ? "bg-slate-950/[0.04]" : "hover:bg-slate-50"}`}
              >
                <div>
                  <b className="block text-[13px] text-slate-950">{sec.label}</b>
                  <small className="text-[11px] text-slate-500">Updated {sec.updatedAt}</small>
                </div>
                <StatusPill value={sec.state} />
              </button>
            ))}
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <b className="block text-[13px] text-slate-950">Global maintenance banner</b>
                <span className="text-[11px] text-slate-500">Display notice across public landing & tenant POS</span>
              </div>
              <ToggleControl
                checked={state.content.maintenanceBannerEnabled}
                onChange={() =>
                  patchContent(
                    { maintenanceBannerEnabled: !state.content.maintenanceBannerEnabled },
                    `Platform maintenance banner ${!state.content.maintenanceBannerEnabled ? "shown" : "hidden"}`,
                  )
                }
              />
            </div>
            <textarea
              rows={2}
              value={state.content.maintenanceBannerText}
              onChange={e => patchContent({ maintenanceBannerText: e.target.value }, "Updated maintenance banner notice")}
              className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2 text-[12px] outline-none focus:border-slate-950"
            />
          </Card>
        </div>

        <Card className="p-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-500">Live CMS editor</p>
              <h2 className="mt-1 text-[20px] font-black text-slate-950">{activeSection.label}</h2>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateState(
                  prev => ({
                    ...prev,
                    content: {
                      ...prev.content,
                      sections: prev.content.sections.map(s =>
                        s.id === activeSection.id ? { ...s, state: s.state === "Published" ? "Draft" : "Published", updatedAt: "Just now" } : s,
                      ),
                    },
                  }),
                  `${activeSection.label} marked ${activeSection.state === "Published" ? "Draft" : "Published"}`,
                  "Content",
                  activeSection.label,
                )
              }
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-bold text-slate-800 hover:bg-slate-50"
            >
              Toggle {activeSection.state === "Published" ? "Draft" : "Published"}
            </button>
          </div>

          {selectedSectionId === "hero" && (
            <div className="mt-5 space-y-4">
              <label className="block text-[12px] font-semibold text-slate-700">
                Announcement pill badge
                <input
                  value={state.content.heroBadge}
                  onChange={e => patchContent({ heroBadge: e.target.value }, "Updated homepage announcement badge")}
                  className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-[13px]"
                />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-[12px] font-semibold text-slate-700">
                  Headline line 1
                  <input
                    value={state.content.heroHeadlineTop}
                    onChange={e => patchContent({ heroHeadlineTop: e.target.value }, "Updated hero headline")}
                    className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-[13px] font-bold"
                  />
                </label>
                <label className="block text-[12px] font-semibold text-slate-700">
                  Headline line 2 (muted)
                  <input
                    value={state.content.heroHeadlineMuted}
                    onChange={e => patchContent({ heroHeadlineMuted: e.target.value }, "Updated hero subtitle line")}
                    className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-[13px] font-bold"
                  />
                </label>
              </div>
              <label className="block text-[12px] font-semibold text-slate-700">
                Hero lead description
                <textarea
                  rows={3}
                  value={state.content.heroDescription}
                  onChange={e => patchContent({ heroDescription: e.target.value }, "Updated homepage description")}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]"
                />
              </label>
            </div>
          )}

          {selectedSectionId === "apps" && (
            <div className="mt-5 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-[12px] font-semibold text-slate-700">
                  Global Google Play URL
                  <input
                    value={state.content.guestApp.playStoreUrl}
                    placeholder="https://play.google.com/store/apps/..."
                    onChange={e => patchContent({ guestApp: { ...state.content.guestApp, playStoreUrl: e.target.value } }, "Updated Google Play Store URL")}
                    className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-[12px]"
                  />
                </label>
                <label className="block text-[12px] font-semibold text-slate-700">
                  Global App Store URL
                  <input
                    value={state.content.guestApp.appStoreUrl}
                    placeholder="https://apps.apple.com/app/..."
                    onChange={e => patchContent({ guestApp: { ...state.content.guestApp, appStoreUrl: e.target.value } }, "Updated App Store URL")}
                    className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-[12px]"
                  />
                </label>
              </div>
              <label className="block text-[12px] font-semibold text-slate-700">
                Fallback unavailable dialog message
                <textarea
                  rows={2}
                  value={state.content.guestApp.unavailableMessage}
                  onChange={e => patchContent({ guestApp: { ...state.content.guestApp, unavailableMessage: e.target.value } }, "Updated guest app fallback message")}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-[12px]"
                />
              </label>
              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">BuyerAppCarousel featured tenants</p>
                <div className="space-y-2">
                  {state.content.buyerApps.map(app => (
                    <div key={app.tenantId} className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5">
                      <div>
                        <b className="block text-[12px] text-slate-950">{app.name}</b>
                        <span className="text-[11px] text-slate-500">{app.type}</span>
                      </div>
                      <ToggleControl
                        checked={app.featured}
                        onChange={() =>
                          patchContent(
                            {
                              buyerApps: state.content.buyerApps.map(item =>
                                item.tenantId === app.tenantId ? { ...item, featured: !item.featured } : item,
                              ),
                            },
                            `${app.name} showcase visibility ${app.featured ? "hidden" : "featured"}`,
                          )
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {selectedSectionId !== "hero" && selectedSectionId !== "apps" && (
            <div className="mt-5 space-y-4">
              <label className="block text-[12px] font-semibold text-slate-700">
                Section title
                <input
                  value={activeSection.title}
                  onChange={e =>
                    onUpdateState(
                      prev => ({
                        ...prev,
                        content: {
                          ...prev.content,
                          sections: prev.content.sections.map(s => s.id === activeSection.id ? { ...s, title: e.target.value, updatedAt: "Just now" } : s),
                        },
                      }),
                      `Updated title for ${activeSection.label}`,
                      "Content",
                    )
                  }
                  className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-[13px] font-bold"
                />
              </label>
              <label className="block text-[12px] font-semibold text-slate-700">
                Summary note
                <textarea
                  rows={3}
                  value={activeSection.subtitle}
                  onChange={e =>
                    onUpdateState(
                      prev => ({
                        ...prev,
                        content: {
                          ...prev.content,
                          sections: prev.content.sections.map(s => s.id === activeSection.id ? { ...s, subtitle: e.target.value, updatedAt: "Just now" } : s),
                        },
                      }),
                      `Updated notes for ${activeSection.label}`,
                      "Content",
                    )
                  }
                  className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]"
                />
              </label>
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div>
                  <b className="block text-[12px] text-slate-950">Section visible on public website</b>
                  <span className="text-[11px] text-slate-500">Hide section without removing configuration</span>
                </div>
                <ToggleControl
                  checked={activeSection.visible}
                  onChange={() =>
                    onUpdateState(
                      prev => ({
                        ...prev,
                        content: {
                          ...prev.content,
                          sections: prev.content.sections.map(s => s.id === activeSection.id ? { ...s, visible: !s.visible, updatedAt: "Just now" } : s),
                        },
                      }),
                      `${activeSection.label} ${activeSection.visible ? "hidden" : "shown"} on website`,
                      "Content",
                    )
                  }
                />
              </div>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
