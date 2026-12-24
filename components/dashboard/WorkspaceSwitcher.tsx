"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { createPortal } from "react-dom";
import { Check, ChevronsUpDown, Plus, X } from "lucide-react";

import {
  calculateAgencySubscriptionRevenue,
  PLAN_PRICING,
} from "@/lib/workspaces/service";
import type { Workspace, WorkspacePlan } from "@/types/workspace";
import s from "./workspace-switcher.module.css";

const DEMO_WORKSPACE_ITEM: Workspace = {
  id: "demo-workspace-apex-services",
  name: "Apex Commercial & Home Services",
  slug: "apex-services",
  type: "client",
  plan: "growth",
  monthlySubscriptionPrice: 149,
  status: "active",
  brandName: "Apex Commercial & Home Services",
  accentColor: "#00D9FF",
  clientContactName: "Demo Owner",
  clientContactEmail: "demo.owner@apexservices.com",
  createdAt: new Date().toISOString(),
};

export default function WorkspaceSwitcher() {
  const searchParams = useSearchParams();
  const isDemo = searchParams.get("demo") === "true";
  const switcherRef = useRef<HTMLDivElement>(null);

  const [workspaces, setWorkspaces] = useState<Workspace[]>(() => {
    return isDemo ? [DEMO_WORKSPACE_ITEM] : [];
  });
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>(() => {
    return isDemo ? DEMO_WORKSPACE_ITEM.id : "";
  });
  const [isLoading, setIsLoading] = useState(!isDemo);
  const [menuOpen, setMenuOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [isLivePersisted, setIsLivePersisted] = useState(false);

  // Form state for onboarding new client workspace
  const [clientName, setClientName] = useState("");
  const [brandName, setBrandName] = useState("");
  const [plan, setPlan] = useState<WorkspacePlan>("growth");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [notice, setNotice] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState("");

  // Handle click outside to close dropdown
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        switcherRef.current &&
        !switcherRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  // Handle Escape key to close
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
        setAddModalOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  // Load real authorized workspaces from server when not in demo mode
  useEffect(() => {
    if (isDemo) {
      setWorkspaces([DEMO_WORKSPACE_ITEM]);
      setActiveWorkspaceId(DEMO_WORKSPACE_ITEM.id);
      setIsLoading(false);
      return;
    }

    let isMounted = true;

    async function loadServerWorkspaces() {
      try {
        const res = await fetch("/api/workspaces", { cache: "no-store" });
        if (!res.ok) {
          if (isMounted) {
            setWorkspaces([]);
            setActiveWorkspaceId("");
            setIsLoading(false);
          }
          return;
        }
        const data = await res.json();
        if (isMounted) {
          if (data.success && Array.isArray(data.workspaces) && data.workspaces.length > 0) {
            const mapped: Workspace[] = data.workspaces.map((w: any) => ({
              id: w.id,
              name: w.name,
              slug: w.slug,
              type: w.workspace_type || "client",
              plan: w.plan || "growth",
              monthlySubscriptionPrice: PLAN_PRICING[w.plan as WorkspacePlan] || 149,
              status: w.status || "active",
              brandName: w.brand_name || w.name,
              accentColor: w.accent_color || "#00D9FF",
              clientContactName: "Account Administrator",
              clientContactEmail: "",
              createdAt: w.created_at || new Date().toISOString(),
            }));

            setWorkspaces(mapped);
            setIsLivePersisted(true);
            if (data.activeWorkspace?.id) {
              setActiveWorkspaceId(data.activeWorkspace.id);
            } else {
              setActiveWorkspaceId(mapped[0].id);
            }
          } else {
            setWorkspaces([]);
            setActiveWorkspaceId("");
          }
          setIsLoading(false);
        }
      } catch {
        if (isMounted) {
          setWorkspaces([]);
          setActiveWorkspaceId("");
          setIsLoading(false);
        }
      }
    }

    void loadServerWorkspaces();
    return () => {
      isMounted = false;
    };
  }, [isDemo]);

  const activeWorkspace = useMemo(() => {
    if (workspaces.length === 0) return null;
    return (
      workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0]
    );
  }, [workspaces, activeWorkspaceId]);

  const agencyStats = useMemo(() => {
    return calculateAgencySubscriptionRevenue(workspaces);
  }, [workspaces]);

  async function handleSelectWorkspace(id: string) {
    setMenuOpen(false);
    if (id === activeWorkspaceId || !isLivePersisted) return;
    try {
      const res = await fetch("/api/workspaces/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: id }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      // Every page holds the old business's data, so start fresh.
      window.location.assign("/dashboard");
    } catch {
      setNotice("Could not switch business. Try again.");
      setTimeout(() => setNotice(""), 4000);
    }
  }

  async function handleCreateClientWorkspace(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedName = clientName.trim();
    const trimmedEmail = contactEmail.trim();

    if (trimmedName.length < 2) {
      setModalError("Workspace name must be at least 2 characters.");
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      setModalError("Please provide a valid work or administrator email address.");
      return;
    }

    setIsSubmitting(true);
    setModalError("");

    try {
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          brandName: brandName.trim() || trimmedName,
          plan,
          workspaceType: "client",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.workspace) {
        throw new Error(data.error || "The business was not added. Try again.");
      }

      const w = data.workspace;
      const newWs: Workspace = {
        id: w.id,
        name: w.name,
        slug: w.slug,
        type: "client",
        plan: w.plan || plan,
        monthlySubscriptionPrice: PLAN_PRICING[w.plan as WorkspacePlan] || 149,
        status: "active",
        brandName: w.brand_name || w.name,
        accentColor: w.accent_color || "#7c3aed",
        clientContactName: contactName.trim() || "Account Lead",
        clientContactEmail: trimmedEmail,
        createdAt: w.created_at || new Date().toISOString(),
      };
      setWorkspaces((prev) => [...prev, newWs]);
      setActiveWorkspaceId(newWs.id);
      setAddModalOpen(false);
      setMenuOpen(false);
      setClientName("");
      setBrandName("");
      setContactName("");
      setContactEmail("");
      setNotice(`${newWs.name} was added.`);
      setTimeout(() => setNotice(""), 4500);
    } catch (err: any) {
      setModalError(err.message || "The business was not added. Try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isLoading) return <div className={s.trigger} aria-hidden="true"><i className={s.loading} /></div>;

  const ownsAgency = workspaces.some((w) => w.type === "agency_master");

  return (
    <div className={s.root} ref={switcherRef}>
      <button type="button" onClick={() => setMenuOpen(!menuOpen)} aria-expanded={menuOpen} aria-label="Open workspace selector" className={s.trigger}>
        <i>{activeWorkspace ? activeWorkspace.name.slice(0, 1).toUpperCase() : "–"}</i>
        {/* A person with NO ACCESS sees this name too (tenant unassigned). */}
        <strong>{activeWorkspace?.name ?? "No authorized workspace"}</strong>
        <ChevronsUpDown size={15} aria-hidden="true" />
      </button>

      {menuOpen && (
        <div className={s.menu}>
          {workspaces.map((ws) => (
            <button key={ws.id} type="button" onClick={() => handleSelectWorkspace(ws.id)} aria-current={ws.id === activeWorkspaceId || undefined}>
              <i>{ws.name.slice(0, 1).toUpperCase()}</i>
              <strong>{ws.name}</strong>
              {ws.id === activeWorkspaceId && <Check size={15} aria-hidden="true" />}
            </button>
          ))}
          {workspaces.length === 0 && <p>You are not in a workspace yet. Ask for an invitation, or add your business.</p>}
          {ownsAgency && <p>Client Subscription MRR: ${agencyStats.totalMonthlyRevenue}</p>}
          {!isDemo && (
            <button type="button" className={s.add} onClick={() => { setMenuOpen(false); setAddModalOpen(true); }}>
              <Plus size={15} aria-hidden="true" /> Add a business
            </button>
          )}
        </div>
      )}

      {/* Outside the menu, because the menu slides and would drag the window with it. */}
      {createPortal(
        <>
          {notice && <p className={s.toast} role="status">{notice}</p>}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
          <div className="relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-white/[0.12] bg-[#0c0d12] p-6 shadow-[0_24px_60px_rgba(0,0,0,0.85)]">
            <button
              type="button"
              onClick={() => {
                setAddModalOpen(false);
                setModalError("");
              }}
              className="absolute right-4 top-4 text-slate-400 hover:text-white transition"
            >
              <X size={18} />
            </button>

            <div className="flex items-center gap-3">
              <div>
                <h3 className="text-lg font-bold tracking-tight text-white">Add a business</h3>
                <p className="mt-1 text-sm text-slate-400">It gets its own inbox, customers, and settings.</p>
              </div>
            </div>

            <form onSubmit={handleCreateClientWorkspace} className="mt-5 space-y-4">
              <div>
                <label className="text-sm text-slate-300">
                  Business name
                </label>
                <input
                  type="text"
                  required
                  value={clientName}
                  onChange={(e) => {
                    setClientName(e.target.value);
                    if (modalError) setModalError("");
                  }}
                  placeholder="Your business"
                  disabled={isSubmitting}
                  className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-white/[0.03] px-3.5 py-2.5 text-base text-white placeholder:text-slate-500 focus:border-[#d9b85f] focus:bg-white/[0.05] focus:outline-none transition disabled:opacity-50"
                />
              </div>

              <div>
                <label className="text-sm text-slate-300">
                  Name customers see
                </label>
                <input
                  type="text"
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  placeholder="Same as above if empty"
                  disabled={isSubmitting}
                  className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-white/[0.03] px-3.5 py-2.5 text-base text-white placeholder:text-slate-500 focus:border-[#d9b85f] focus:bg-white/[0.05] focus:outline-none transition disabled:opacity-50"
                />
              </div>

              <div>
                <label className="text-sm text-slate-300">
                  Plan
                </label>
                <div className="mt-1.5 grid grid-cols-3 gap-2">
                  {(["starter", "growth", "enterprise"] as WorkspacePlan[]).map((p) => {
                    const isSelected = plan === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => setPlan(p)}
                        className={`rounded-xl border p-2.5 text-center transition ${
                          isSelected
                            ? "border-[#d9b85f] bg-[#d9b85f]/10 text-white"
                            : "border-white/[0.08] bg-black/40 text-slate-400 hover:border-white/20"
                        }`}
                      >
                        <p className="text-xs font-bold capitalize">{p}</p>
                        <p className="mt-0.5 text-xs text-[#efc76b]">
                          ${PLAN_PRICING[p]}/mo
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="text-sm text-slate-300">
                  Contact email
                </label>
                <input
                  type="email"
                  required
                  value={contactEmail}
                  onChange={(e) => {
                    setContactEmail(e.target.value);
                    if (modalError) setModalError("");
                  }}
                  placeholder="admin@business.com"
                  disabled={isSubmitting}
                  className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-white/[0.03] px-3.5 py-2.5 text-base text-white placeholder:text-slate-500 focus:border-[#d9b85f] focus:bg-white/[0.05] focus:outline-none transition disabled:opacity-50"
                />
              </div>

              {modalError && (
                <div className="rounded-xl border border-red-500/25 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300 leading-relaxed">
                  {modalError}
                </div>
              )}

              <div className="mt-5 flex gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    setAddModalOpen(false);
                    setModalError("");
                  }}
                  className="w-1/2 rounded-xl border border-white/[0.1] py-2.5 text-xs font-semibold text-slate-300 hover:bg-white/[0.05] hover:text-white transition disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="j10-gold-button w-1/2 justify-center"
                >
                  {isSubmitting ? "Adding…" : "Add business"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
        </>,
        document.body,
      )}
    </div>
  );
}
