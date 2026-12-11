// Where the Applications screen gets its data: the prototype's mock store, or (API mode,
// VITE_API_MODULES includes "platform") the server. In API mode nothing comes from the mock.
import { useCallback, useEffect, useState } from "react";
import type { ApplicationView } from "@devengine/contracts/applications";
import type { CatalogResponse } from "@devengine/contracts/context";
import { api } from "../../api/client";
import { apiOn } from "../../api/config";
import { useMockDb } from "../../data/mock/store";
import type { Application, Plan, Vertical } from "../../data/types";
import { decideApplication, setApplicationChecklist } from "../actions";

export type Decision = { kind: "approve"; planId: string; trialDays: number } | { kind: "reject"; reason: string } | { kind: "docs"; message: string };

export type ApplicationsData = {
  apps: Application[];
  plans: Plan[];
  trialDefault: number;
  loading: boolean;
  error: string | null;
  /** server mode: documents are uploaded in a later step, so none are listed yet */
  connected: boolean;
  decide: (id: string, d: Decision) => Promise<void>;
  setChecklist: (id: string, key: string, value: boolean) => Promise<void>;
  reload: () => void;
};

const VERTICALS: Vertical[] = ["electronics", "fashion", "pharmacy", "grocery", "wholesale", "general"];

const fromView = (a: ApplicationView): Application => ({
  id: a.id,
  businessName: a.businessName,
  slug: a.slug,
  ownerName: a.ownerName,
  phone: a.phone,
  email: a.email ?? "",
  vertical: (VERTICALS as string[]).includes(a.vertical) ? (a.vertical as Vertical) : "general",
  district: a.district ?? "",
  address: a.address ?? "",
  submittedAt: a.submittedAt,
  status: a.status,
  docs: [],
  checklist: Object.fromEntries(Object.entries(a.checklist).map(([k, v]) => [k, v === true])),
  requestedPlanId: a.requestedPlanId,
  message: a.message ?? undefined,
  decidedAt: a.decidedAt,
  decidedBy: null,
  tenantId: a.approvedTenantId,
});

function useMockApplications(): ApplicationsData {
  const apps = useMockDb(d => d.platform.applications);
  const plans = useMockDb(d => d.plans.filter(p => !p.archivedAt));
  const trialDefault = useMockDb(d => d.platform.settings.lifecycle.trialDays);
  return {
    apps,
    plans,
    trialDefault,
    loading: false,
    error: null,
    connected: false,
    decide: async (id, d) => decideApplication(id, d),
    setChecklist: async (id, key, value) => setApplicationChecklist(id, key, value),
    reload: () => undefined,
  };
}

function useServerApplications(): ApplicationsData {
  const [apps, setApps] = useState<Application[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => {
    setLoading(true);
    Promise.all([api<ApplicationView[]>("GET", "/platform/applications", undefined, "platform"), api<CatalogResponse>("GET", "/catalog")])
      .then(([list, catalog]) => {
        setApps(list.map(fromView));
        setPlans(catalog.plans.filter(p => !p.archivedAt).map(p => ({ ...p, badge: p.badge ?? undefined })));
        setError(null);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not load applications."))
      .finally(() => setLoading(false));
  }, []);
  useEffect(reload, [reload]);

  const replace = (view: ApplicationView) => setApps(list => list.map(a => (a.id === view.id ? fromView(view) : a)));
  return {
    apps,
    plans,
    trialDefault: 14,
    loading,
    error,
    connected: true,
    reload,
    setChecklist: async (id, key, value) => {
      const current = apps.find(a => a.id === id)?.checklist ?? {};
      replace(await api<ApplicationView>("PATCH", `/platform/applications/${id}/checklist`, { checklist: { ...current, [key]: value } }, "platform"));
    },
    decide: async (id, d) => {
      const view =
        d.kind === "approve"
          ? await api<ApplicationView>("POST", `/platform/applications/${id}/approve`, { planId: d.planId, trialDays: d.trialDays }, "platform")
          : await api<ApplicationView>("POST", `/platform/applications/${id}/${d.kind === "reject" ? "reject" : "request-docs"}`, { message: d.kind === "reject" ? d.reason : d.message }, "platform");
      replace(view);
    },
  };
}

/** Picked once per build: the API flag is fixed when Vite starts. */
export const useApplicationsData: () => ApplicationsData = apiOn("platform") ? useServerApplications : useMockApplications;
