"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";

import ui from "@/components/dashboard/ui.module.css";
import s from "./account.module.css";

const PLATFORM_ROLES: Record<string, string> = { platform_founder: "Founder of J10 NEXUS", platform_admin: "J10 NEXUS administrator" };

const reason = (error: unknown) => (error instanceof Error && error.message ? error.message : "That did not save. Try again.");

export default function AccountSettingsPage() {
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [profile, setProfile] = useState({ display_name: "", job_title: "", phone: "", timezone: "UTC" });
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [platformRole, setPlatformRole] = useState<string | null>(null);
  const [workspaceRole, setWorkspaceRole] = useState<string | null>(null);
  const [workspaceName, setWorkspaceName] = useState<string | null>(null);
  const [newEmail, setNewEmail] = useState("");
  const [saving, setSaving] = useState<"profile" | "email" | null>(null);
  const [message, setMessage] = useState<{ form: "profile" | "email"; ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/account/profile", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error();
      setProfile({
        display_name: data.profile?.display_name || "",
        job_title: data.profile?.job_title || "",
        phone: data.profile?.phone || "",
        timezone: data.profile?.timezone || "UTC",
      });
      setAvatarUrl(data.profile?.avatar_url || null);
      setEmail(data.user?.email || "");
      setPlatformRole(data.platformRole);
      setWorkspaceRole(data.activeWorkspaceRole);
      setWorkspaceName(data.activeWorkspaceName);
      setState("ready");
    } catch {
      setState("failed");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const zones = useMemo(() => {
    const known = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
    return [...new Set(["UTC", profile.timezone, ...known])];
  }, [profile.timezone]);

  async function send(form: "profile" | "email", url: string, method: string, body: unknown, done: string) {
    setSaving(form);
    setMessage(null);
    try {
      const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error);
      setMessage({ form, ok: true, text: done });
      return true;
    } catch (error) {
      setMessage({ form, ok: false, text: reason(error) });
      return false;
    } finally {
      setSaving(null);
    }
  }

  function saveProfile(event: FormEvent) {
    event.preventDefault();
    void send("profile", "/api/account/profile", "PATCH", profile, "Saved.");
  }

  async function changeEmail(event: FormEvent) {
    event.preventDefault();
    if (await send("email", "/api/account/email", "POST", { email: newEmail }, `We sent an email to ${email} and to ${newEmail}. Confirm in both to finish the change.`)) setNewEmail("");
  }

  const field = (key: keyof typeof profile) => ({ value: profile[key], onChange: (event: { target: { value: string } }) => setProfile((current) => ({ ...current, [key]: event.target.value })) });
  const note = (form: "profile" | "email") => message?.form === form && <p className={message.ok ? ui.good : ui.error} role={message.ok ? "status" : "alert"}>{message.text}</p>;
  const role = workspaceRole ? workspaceRole.charAt(0).toUpperCase() + workspaceRole.slice(1) : "No Role";

  return (
    <div className={`${ui.page} ${s.page}`}>
      <header className={ui.head}>
        <div>
          <h1>Your account</h1>
          <p>These details are about you, not your business.</p>
        </div>
      </header>

      {state === "loading" ? (
        <div className={s.gap} aria-hidden="true">{[0, 1, 2].map((row) => <div key={row} className={ui.skeleton} />)}</div>
      ) : state === "failed" ? (
        <div className={`${ui.panel} ${ui.empty} ${s.gap}`}>
          <h2>Your account did not load</h2>
          <p>Check your internet and try again.</p>
          <button type="button" className={ui.plain} onClick={() => void load()}>Try again</button>
        </div>
      ) : (
        <>
          <section className={`${ui.panel} ${s.who}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- photo from the sign-in provider */}
            {avatarUrl ? <img src={avatarUrl} alt="" width={52} height={52} referrerPolicy="no-referrer" /> : <span className={ui.avatar}>{(profile.display_name || email || "?").charAt(0).toUpperCase()}</span>}
            <div>
              <strong>{profile.display_name || email}</strong>
              <p>{workspaceName ? `${role} of ${workspaceName}` : "No active workspace"}{platformRole && PLATFORM_ROLES[platformRole] ? `. ${PLATFORM_ROLES[platformRole]}.` : ""}</p>
            </div>
          </section>

          <form className={`${ui.panel} ${s.card}`} onSubmit={saveProfile}>
            <h2>Details</h2>
            <div className={ui.form}>
              <label>Name<input autoComplete="name" {...field("display_name")} /></label>
              <label>Job title<input autoComplete="organization-title" placeholder="Owner" {...field("job_title")} /></label>
              <label>Phone<input type="tel" autoComplete="tel" placeholder="+15551234567" {...field("phone")} /></label>
              <label>Time zone<select {...field("timezone")}>{zones.map((zone) => <option key={zone} value={zone}>{zone.replaceAll("_", " ")}</option>)}</select></label>
            </div>
            {note("profile")}
            <div className={ui.sheetFoot}><button type="submit" className="j10-gold-button" disabled={saving !== null}>{saving === "profile" ? "Saving…" : "Save"}</button></div>
          </form>

          <form className={`${ui.panel} ${s.card}`} onSubmit={(event) => void changeEmail(event)}>
            <h2>Email</h2>
            <p>You sign in with {email}.</p>
            <label className={ui.field}>New email<input type="email" required autoComplete="email" value={newEmail} onChange={(event) => setNewEmail(event.target.value)} /></label>
            {note("email")}
            <div className={ui.sheetFoot}><button type="submit" className={ui.plain} disabled={saving !== null || !newEmail}>{saving === "email" ? "Sending…" : "Change email"}</button></div>
          </form>
        </>
      )}
    </div>
  );
}
