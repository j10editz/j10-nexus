import Link from "next/link";
import Image from "next/image";
import PlanUsageCard from "@/components/dashboard/PlanUsageCard";
import { requireUser } from "@/lib/auth";
const groups = [
  { label:"Workspace", items:[["Account","Your name, email and password","/dashboard/settings/account"]] },
  { label:"Platform", items:[["Connections","Channels and business integrations","/dashboard/connections"],["Billing","Plan, invoices and usage","/dashboard/settings/billing"]] },
  { label:"Your AI", items:[["AI Receptionist","Services, prices, hours and test chat","/dashboard/bot-setup?tab=simulator"],["Knowledge","What J10 may tell customers","/dashboard/knowledge"]] },
];
export default async function SettingsPage(){const user=await requireUser();return <div className="j10-settings-page">
  <header className="j10-saas-head"><div><p>J10 SETTINGS</p><h1>Workspace settings</h1><span>Manage your business, team, connections, and account from one place.</span></div></header>
  <div className="j10-settings-layout">
    <aside className="j10-account-card"><Image src="/brand/j10-expression-confident.png" width={112} height={112} alt="J10 mascot"/><div><span>J10 Workspace</span><strong>{user.email??"Workspace owner"}</strong><small>Owner account</small></div><i>Active</i></aside>
    <main className="j10-settings-groups">{groups.map(group=><section key={group.label}><h2>{group.label}</h2>{group.items.map(([title,description,href])=><Link key={title} href={href}><div><strong>{title}</strong><span>{description}</span></div><b>›</b></Link>)}</section>)}</main>
    <PlanUsageCard/>
  </div>
</div>}
