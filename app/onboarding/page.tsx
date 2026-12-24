"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase";
import LegalConsent, { hasLegalConsent } from "@/components/legal/LegalConsent";
import SupportContact from "@/components/legal/SupportContact";
import { legalConsentRecord } from "@/lib/legal";
import J10Buddy from "@/components/brand/J10Buddy";
import ui from "@/components/dashboard/ui.module.css";
import s from "./onboarding.module.css";

export default function OnboardingPage() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [userEmail, setUserEmail] = useState("");
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<"create" | "invite">("create");

  // Create Workspace Form
  const [workspaceName, setWorkspaceName] = useState("");
  const [brandName, setBrandName] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  // Accept Invitation Form
  const [inviteToken, setInviteToken] = useState("");
  const [accepting, setAccepting] = useState(false);
  const [inviteError, setInviteError] = useState("");
  const [trialIntent, setTrialIntent] = useState(false);

  // Google and Apple sign-ins can arrive here without having seen the signup checkboxes.
  const [needsConsent, setNeedsConsent] = useState(false);
  const [consent, setConsent] = useState({ adult: false, terms: false });
  const blocked = needsConsent && !hasLegalConsent(consent);

  async function saveConsent() {
    if (!needsConsent) return;
    const { error } = await supabase.auth.updateUser({ data: legalConsentRecord() });
    if (error) throw new Error("Your confirmation could not be saved. Please try again.");
    setNeedsConsent(false);
  }

  useEffect(() => {
    async function checkAuth() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.push("/login?next=/onboarding");
        return;
      }

      setUserEmail(user.email || "");
      setNeedsConsent(user.user_metadata?.age_confirmed_18 !== true);
      setTrialIntent(window.sessionStorage.getItem("j10_launch_trial") === "1");

      // Check if user already has an active workspace membership
      const { data: memberships } = await supabase
        .from("workspace_memberships")
        .select("workspace_id")
        .eq("user_id", user.id)
        .eq("status", "active")
        .limit(1);

      if (memberships && memberships.length > 0) {
        router.push("/dashboard");
        return;
      }

      setLoading(false);
    }

    void checkAuth();
  }, [supabase, router]);

  async function handleCreateWorkspace(e: React.FormEvent) {
    e.preventDefault();
    if (!workspaceName.trim() || blocked) return;

    setCreating(true);
    setCreateError("");

    try {
      await saveConsent();
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: workspaceName.trim(),
          brandName: brandName.trim() || workspaceName.trim(),
          workspaceType: "client",
          plan: "growth",
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Your business could not be created. Try again.");
      }

      // A workspace alone never starts a trial. The owner must complete and
      // approve outcome onboarding before the database activates one.
      window.sessionStorage.setItem("j10_business_name", brandName.trim() || workspaceName.trim());
      router.push("/onboarding/outcome");
    } catch (err: any) {
      setCreateError(err.message || "Your business could not be created. Try again.");
    } finally {
      setCreating(false);
    }
  }

  async function handleAcceptInvitation(e: React.FormEvent) {
    e.preventDefault();
    if (!inviteToken.trim() || blocked) return;

    setAccepting(true);
    setInviteError("");

    try {
      await saveConsent();
      // Extract token if raw link was pasted
      let token = inviteToken.trim();
      if (token.includes("invitation=")) {
        const url = new URL(token);
        token = url.searchParams.get("invitation") || token;
      }

      const res = await fetch("/api/workspaces/invitations", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "This invitation did not work. Ask for a new link.");
      }

      router.push("/dashboard");
    } catch (err: any) {
      setInviteError(err.message || "This invitation did not work. Ask for a new link.");
    } finally {
      setAccepting(false);
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.push("/login");
  }

  if (loading) return <main className={s.page} aria-busy="true"><J10Buddy mood="think" size={96} /></main>;

  return (
    <main className={s.page}>
      <div className={s.card}>
        <J10Buddy mood="wave" size={104} />
        <h1>{activeTab === "create" ? "What is your business called?" : "Join your team"}</h1>
        <p>{activeTab === "create" ? "You can change this later." : "Paste the link the owner sent you."}</p>

        <form onSubmit={activeTab === "create" ? handleCreateWorkspace : handleAcceptInvitation}>
          {activeTab === "create" ? (
            <>
              <label className={ui.field}>Business name<input required autoFocus autoComplete="organization" value={workspaceName} onChange={(event) => setWorkspaceName(event.target.value)} placeholder="Glow Studio" /></label>
              <label className={ui.field}>Name customers see <small>if it is different</small><input value={brandName} onChange={(event) => setBrandName(event.target.value)} /></label>
            </>
          ) : (
            <label className={ui.field}>Invitation link<input required autoFocus autoComplete="off" value={inviteToken} onChange={(event) => setInviteToken(event.target.value)} /><small>It only works with the email it was sent to: {userEmail}</small></label>
          )}

          {needsConsent && <LegalConsent value={consent} onChange={setConsent} disabled={creating || accepting} />}
          {activeTab === "create" && trialIntent && <p className={ui.good}>Your 72-hour free trial starts when you approve your setup.</p>}
          {(activeTab === "create" ? createError : inviteError) && <p className={ui.error} role="alert">{activeTab === "create" ? createError : inviteError}</p>}

          <button type="submit" className="j10-gold-button" disabled={creating || accepting || blocked || !(activeTab === "create" ? workspaceName : inviteToken).trim()}>
            {creating || accepting ? "One moment…" : activeTab === "create" ? "Continue" : "Join"}
          </button>
        </form>

        <button type="button" className={s.other} onClick={() => setActiveTab(activeTab === "create" ? "invite" : "create")}>
          {activeTab === "create" ? "I was invited to a business" : "I want to add my own business"}
        </button>
      </div>
      <footer className={s.foot}>
        <span>Signed in as {userEmail}</span>
        <button type="button" onClick={handleSignOut}>Sign out</button>
        <span>Need help? <SupportContact subject="Workspace access request" /></span>
      </footer>
    </main>
  );
}
