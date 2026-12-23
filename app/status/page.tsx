import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  Sliders,
} from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import {
  ComponentStatus,
  probeSystemHealth,
} from "@/lib/health/system-health";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "System Status & Telemetry",
  description:
    "Live operational runtime status of J10 NEXUS services, database, and integration connectors.",
  alternates: { canonical: "/status" },
};

function formatUtcTimestamp(isoString: string): string {
  const d = new Date(isoString);
  const hours = String(d.getUTCHours()).padStart(2, "0");
  const minutes = String(d.getUTCMinutes()).padStart(2, "0");
  const seconds = String(d.getUTCSeconds()).padStart(2, "0");
  return `Checked ${hours}:${minutes}:${seconds} UTC`;
}

function StatusBadge({ status }: { status: ComponentStatus }) {
  switch (status) {
    case "Operational":
      return (
        <span
          role="status"
          aria-label="Component status: Operational"
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 border border-emerald-500/30 text-emerald-400"
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Operational</span>
        </span>
      );

    case "Configured":
      return (
        <span
          role="status"
          aria-label="Component status: Configured"
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-sky-500/10 border border-sky-500/30 text-sky-400"
        >
          <Sliders className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Configured</span>
        </span>
      );

    case "Degraded":
      return (
        <span
          role="status"
          aria-label="Component status: Degraded"
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/10 border border-amber-500/30 text-amber-400"
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Degraded</span>
        </span>
      );

    case "Outage":
      return (
        <span
          role="status"
          aria-label="Component status: Outage"
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-rose-500/10 border border-rose-500/30 text-rose-400"
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Outage</span>
        </span>
      );

    case "Unknown":
    default:
      return (
        <span
          role="status"
          aria-label="Component status: Unknown"
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-slate-500/10 border border-slate-500/30 text-slate-300"
        >
          <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Unknown</span>
        </span>
      );
  }
}

export default async function StatusPage() {
  const health = await probeSystemHealth();
  const dbComponent = health.components.find((c) => c.id === "database");
  const latency = dbComponent?.latencyMs ?? 0;

  return (
    <main className="min-h-screen bg-[#03030a] text-white">
      <Navbar />

      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute left-1/2 top-0 h-80 w-[48rem] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(105,42,221,0.2),transparent_70%)] blur-3xl" />
        <div className="relative mx-auto max-w-5xl px-5 py-16 sm:py-24 lg:px-8">
          {/* Header Telemetry Card */}
          <div className="rounded-[21px] border border-[#8a65c6]/25 bg-[#0e0b1a]/80 p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <Activity className="w-4 h-4 text-[#efc76b]" aria-hidden="true" />
                <span className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-[#efc76b]">
                  Live System Telemetry
                </span>
              </div>
              <h1 className="text-2xl font-extrabold text-white sm:text-3xl">
                Operational Health <span className="text-[#ad71ff]">Overview</span>
              </h1>
            <p className="mt-1 text-xs text-[#8d96a8]">
              Evidence-based status of 6 core infrastructure, automation, and
              gateway connectors.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {latency > 0 && (
              <div className="px-3.5 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.1] text-xs font-mono text-[#cbd3e3]">
                DB Latency: {latency}ms
              </div>
            )}
            <div
              className={`px-3.5 py-1.5 rounded-xl border text-xs font-semibold ${
                health.overallStatus === "Operational"
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                  : health.overallStatus === "Configured"
                  ? "bg-sky-500/10 border-sky-500/30 text-sky-400"
                  : health.overallStatus === "Degraded"
                  ? "bg-amber-500/10 border-amber-500/30 text-amber-400"
                  : health.overallStatus === "Outage"
                  ? "bg-rose-500/10 border-rose-500/30 text-rose-400"
                  : "bg-slate-500/10 border-slate-500/30 text-slate-300"
              }`}
            >
              Overall: {health.overallStatus}
            </div>
          </div>
        </div>

        {/* 6 Monitored Components Table / Grid */}
        <div className="mt-8 rounded-[21px] border border-[#8a65c6]/25 bg-[#0e0b1a]/80 overflow-hidden">
          <div className="px-6 py-4 border-b border-white/[0.08] bg-white/[0.02] flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-white/80">
              Monitored Service Components ({health.components.length})
            </h2>
            <div className="flex items-center gap-1.5 text-xs text-[#5f697d]">
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Service readiness</span>
            </div>
          </div>

          <div className="divide-y divide-white/[0.06]">
            {health.components.map((svc) => (
              <div
                key={svc.id}
                className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition hover:bg-white/[0.01]"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-white">
                      {svc.name}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-md bg-white/[0.05] text-[#8d96a8] border border-white/[0.08]">
                      {svc.category}
                    </span>
                    {typeof svc.latencyMs === "number" && (
                      <span className="text-[10px] font-mono text-[#efc76b] bg-[#161021] px-1.5 py-0.5 rounded border border-[#efc76b]/30">
                        {svc.latencyMs}ms
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#8d96a8]">{svc.explanation}</p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <span className="text-[10px] text-[#5f697d] font-mono">
                    {formatUtcTimestamp(svc.lastChecked)}
                  </span>
                  <StatusBadge status={svc.status} />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Informational Guidance Notice */}
        <div className="mt-6 rounded-2xl bg-[#0e0b1a]/60 border border-[#8a65c6]/20 p-4 text-xs text-[#aaa4ba] space-y-1.5">
          <p className="font-semibold text-white/90">
            Telemetry &amp; Status Governance
          </p>
          <p>
            Statuses reflect genuine, isolated readiness probes executed with
            strict timeout limits and zero external side effects. A component is
            marked <strong className="text-emerald-400">Operational</strong> only
            when an active probe confirms reachability (e.g. Database reachable through server connection),{" "}
            <strong className="text-sky-400">Configured</strong> when credentials
            exist without active verification,{" "}
            <strong className="text-amber-400">Degraded</strong> when a probe
            encounters latency or warning thresholds, and{" "}
            <strong className="text-slate-300">Unknown</strong> when credentials
            are not provisioned in the current environment.
          </p>
        </div>
        </div>
      </section>

      <Footer />
    </main>
  );
}
