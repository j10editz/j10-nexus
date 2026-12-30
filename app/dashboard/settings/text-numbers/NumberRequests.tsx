"use client";

import { useCallback, useEffect, useState } from "react";
import ui from "@/components/dashboard/ui.module.css";
import s from "@/app/dashboard/connections/connections.module.css";
import type { NumberDetails, NumberStatus } from "@/lib/sms/number-request";

interface Request { workspace_id: string; status: NumberStatus; paid: boolean; details: NumberDetails; workspaces: { name: string } | null }

export default function NumberRequests() {
  const [requests, setRequests] = useState<Request[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/text-number/requests", { cache: "no-store" });
      const data = await response.json();
      if (!data.success) throw new Error(data.error);
      setRequests(data.requests);
      setError("");
    } catch (reason) {
      setError((reason instanceof Error && reason.message) || "The list did not load. Try again.");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function change(workspaceId: string, status: string) {
    const response = await fetch("/api/text-number/requests", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ workspaceId, status }) }).catch(() => null);
    if (response?.ok) await load();
    else setError("That did not save. Try again.");
  }

  return (
    <div className={ui.page}>
      <header className={ui.head}><div><h1>Text numbers</h1><p>Businesses that asked for a number. Only you see this page.</p></div></header>
      {error && <p className={ui.error} role="alert">{error}</p>}
      {requests?.length === 0 && <div className={`${ui.panel} ${ui.empty}`}><h2>No requests yet</h2><p>You get an alert when a business sends its details.</p></div>}
      {requests?.map(({ workspace_id, status, paid, details: d, workspaces }) => (
        <section key={workspace_id} className={`${s.box} ${ui.note}`}>
          <strong>{workspaces?.name ?? d.legalName}</strong>
          <p>{paid ? "Paid. You can buy the number." : "Not paid yet. Do not buy the number."}</p>
          <dl className={ui.facts}>
            {[
              ["Register as", d.hasEin ? "Low-Volume Standard. Ask for the EIN when you register." : "Sole Proprietor"],
              ["Legal name", d.legalName],
              ...(d.hasEin ? [["Company type", d.businessType]] : []),
              ["Website", d.website || (d.hasEin ? "None. Carriers check for a working website." : "None")],
              ["Address", `${d.street}, ${d.city}, ${d.state} ${d.zip}`],
              ["Contact", `${d.firstName} ${d.lastName}, ${d.jobTitle}`],
              ["Email", d.email],
              ["Cell", d.cell],
            ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
          <label className={ui.field}>Where it is now
            <select value={status} onChange={(event) => void change(workspace_id, event.target.value)}>
              <option value="requested">Not started</option>
              <option value="waiting">Waiting for phone carriers</option>
              <option value="approved">Approved, texts work</option>
            </select>
          </label>
        </section>
      ))}
    </div>
  );
}
