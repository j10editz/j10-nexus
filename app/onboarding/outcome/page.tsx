"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import J10Buddy from "@/components/brand/J10Buddy";
import ui from "@/components/dashboard/ui.module.css";
import { INDUSTRY_OPTIONS, INDUSTRY_PACKS, industryId, parseServices, type IndustryPack } from "@/lib/industries/packs";
import s from "../onboarding.module.css";

type Profile = Record<string, string>;

export default function OutcomeOnboardingPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile>({ timezone: "UTC" });
  const [status, setStatus] = useState("draft");
  const [editing, setEditing] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pack = INDUSTRY_PACKS[industryId(profile.industry)] as IndustryPack;
  const industry = INDUSTRY_OPTIONS.find(({ id }) => id === profile.industry);
  const services = parseServices(profile.services);

  useEffect(() => {
    void fetch("/api/onboarding/outcome")
      .then(async (response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!data?.onboarding) {
          // What is already typed wins over these suggestions.
          setProfile((current) => ({
            ...current,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
            business_name: current.business_name || window.sessionStorage.getItem("j10_business_name") || "",
          }));
          return;
        }
        setProfile((current) => ({ ...data.onboarding.business_profile, ...Object.fromEntries(Object.entries(current).filter(([key, value]) => value && key !== "timezone")) }));
        setStatus(data.onboarding.status);
        setEditing(!data.onboarding.proposed_setup);
      })
      .catch(() => undefined);
  }, []);

  const zones = useMemo(() => {
    const known = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
    return [...new Set([profile.timezone || "UTC", "UTC", ...known])];
  }, [profile.timezone]);

  const field = (key: string) => ({ value: profile[key] ?? "", onChange: (event: { target: { value: string } }) => setProfile((current) => ({ ...current, [key]: event.target.value })) });

  async function run(method: "POST" | "PATCH", fallback: string, done: () => void) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/onboarding/outcome", {
        method,
        headers: { "Content-Type": "application/json" },
        body: method === "POST" ? JSON.stringify(profile) : undefined,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || fallback);
      done();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : fallback);
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void run("POST", "Your answers were not saved. Try again.", () => {
      setStatus("submitted");
      setEditing(false);
    });
  }

  function approve() {
    void run("PATCH", "The trial did not start. Try again.", () => {
      setStatus("activated");
      router.push("/dashboard");
    });
  }

  return (
    <main className={s.page}>
      <div className={`${s.card} ${s.wide}`}>
        <J10Buddy mood={busy ? "think" : editing ? "ask" : "celebrate"} size={104} />
        <h1>{editing ? "Tell J10 about your business" : "Ready to answer your customers"}</h1>
        <p>{editing ? "Two minutes. You can change everything later." : "Check this, then start."}</p>

        {editing ? (
          <form onSubmit={submit}>
            <label className={ui.field}>Business name<input required maxLength={160} autoComplete="organization" {...field("business_name")} /></label>
            <label className={ui.field}>
              Type of business
              <select required value={industry?.id ?? ""} onChange={field("industry").onChange}>
                <option value="" disabled>Choose one</option>
                {INDUSTRY_OPTIONS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
              </select>
              {pack.notice && <small className={s.notice}>{pack.notice}</small>}
            </label>
            <label className={ui.field}>Services and prices <small>one per line</small><textarea rows={4} placeholder={"Consultation $50\nFull service $120"} {...field("services")} /></label>
            <label className={ui.field}>Opening hours<input placeholder="Mon to Fri, 9 to 5" {...field("hours")} /></label>
            <label className={ui.field}>Time zone<select {...field("timezone")}>{zones.map((zone) => <option key={zone} value={zone}>{zone.replaceAll("_", " ")}</option>)}</select></label>
            {error && <p className={ui.error} role="alert">{error}</p>}
            <button type="submit" className="j10-gold-button" disabled={busy}>{busy ? "Saving…" : "Continue"}</button>
          </form>
        ) : (
          <div className={s.review}>
            <dl className={ui.facts}>
              <div><dt>Business</dt><dd>{profile.business_name}</dd></div>
              <div><dt>Type</dt><dd>{industry?.label ?? profile.industry}</dd></div>
              <div><dt>Services</dt><dd>{services.length ? services.map(({ name, price }) => <span key={name}>{name}{price && ` ${price}`}</span>) : "Not added yet"}</dd></div>
              <div><dt>Hours</dt><dd>{profile.hours || "Not added yet"}</dd></div>
              <div><dt>Time zone</dt><dd>{profile.timezone?.replaceAll("_", " ")}</dd></div>
            </dl>
            {error && <p className={ui.error} role="alert">{error}</p>}
            {status === "activated" ? (
              <button type="button" className="j10-gold-button" onClick={() => router.push("/dashboard")}>Open your dashboard</button>
            ) : (
              <>
                <button type="button" className="j10-gold-button" onClick={approve} disabled={busy}>{busy ? "Starting…" : "Approve setup and start my 72-hour trial"}</button>
                <button type="button" className={s.other} onClick={() => setEditing(true)}>Change something</button>
              </>
            )}
          </div>
        )}
      </div>
      {status !== "activated" && (
        <footer className={s.foot}>
          <span>Your 72-hour free trial starts when you approve your setup. No card, and it does not renew by itself.</span>
          <span>WhatsApp is an interactive demo during the trial. No live provider call will be made.</span>
        </footer>
      )}
    </main>
  );
}
