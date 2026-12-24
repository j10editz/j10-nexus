"use client";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft,ArrowRight,CalendarCheck,Check,ChevronDown,Cpu,CreditCard,Inbox,LayoutDashboard,LockKeyhole,MessageSquareText,ShieldCheck,Target,UserRoundCheck,Workflow } from "lucide-react";
import MascotPortal from "./MascotPortal";
import PlanCard from "./PlanCard";
import s from "./royal-marketing.module.css";

const stages=[
  {name:"Lead captured",summary:"A new inquiry arrives from your website, ad, message or form.",outcome:"The opportunity is saved instantly, with its source and contact details."},
  {name:"J10 answers",summary:"J10 responds using the business information and rules you approved.",outcome:"The customer receives a fast, consistent answer without waiting on your team."},
  {name:"Lead qualified",summary:"The AI operator asks the right questions to understand intent and fit.",outcome:"High-value opportunities are identified and ready for action."},
  {name:"Time requested",summary:"Qualified customers share the time that suits them.",outcome:"You confirm it from your dashboard, or take over the chat yourself."},
  {name:"Payment link sent",summary:"Send a secure Stripe payment link in the same conversation.",outcome:"The payment status stays next to the customer."},
  {name:"Follow-up",summary:"Estimate follow-up and review requests, rolling out to founding clients.",outcome:"Quotes stop going quiet because somebody got busy."},
];
const trades=[
  {name:"Plumbing",lead:"Our water heater is leaking. Can someone come today?",reply:"Sorry to hear that. Is water still running, and what is the service address?",next:"Your escalation rules decide when your team steps in."},
  {name:"Heating",lead:"Furnace is blowing cold air and it is freezing in here.",reply:"That sounds uncomfortable. Is the thermostat on, and is anyone in the home elderly or very young?",next:"Your urgent-job questions are asked every time."},
  {name:"Cooling",lead:"How much for a new AC for a three bedroom house?",reply:"It depends on the home. What is the address, and how old is the current unit?",next:"Quote details are collected before you spend time on it."},
  {name:"Drains",lead:"Kitchen sink is backed up again. Do you do weekends?",reply:"Let me check our hours. Is it only the kitchen, or other drains too?",next:"Hours and prices come from what you approved."},
];
const products=[
  {title:"Command Center",detail:"See leads, conversations, bookings and activity together.",icon:LayoutDashboard},
  {title:"Unified Inbox",detail:"Telegram, WhatsApp and SMS in one place, with instant takeover.",icon:Inbox},
  {title:"AI Receptionist",detail:"Answers from your services, prices and rules. Nothing invented.",icon:Cpu},
  {title:"Lead Center",detail:"Every customer and conversation, saved with contact details.",icon:Target},
  {title:"Booking",detail:"Requested jobs and confirmed times on one simple schedule.",icon:CalendarCheck},
  {title:"Payment links",detail:"Send a secure Stripe link and see when it is paid.",icon:CreditCard},
];
const trustItems=[
  {title:"Protected credentials",copy:"Connection secrets are encrypted and never exposed in the client interface.",icon:LockKeyhole},
  {title:"Workspace isolation",copy:"Access is scoped so each business sees only its own records and activity.",icon:ShieldCheck},
  {title:"Verified webhooks",copy:"Provider events are authenticated before they can trigger business workflows.",icon:Workflow},
  {title:"Human control",copy:"Your team can review, take over and define where automation must stop.",icon:UserRoundCheck},
];
const faqs=[
  {q:"How does the 72-hour trial work?",a:"Your 72-hour trial begins after you complete and approve Outcome Onboarding."},
  {q:"How quickly can we get set up?",a:"Setup depends on your channels, provider approvals and chosen workflows. J10 guides you through every required step."},
  {q:"Which channels are supported?",a:"Channel availability depends on your connected providers and enabled integrations. Connections shows the current status of each one."},
  {q:"Can I cancel anytime?",a:"Your billing controls show the cancellation options available for your active plan."},
  {q:"How is my data protected?",a:"J10 uses workspace-scoped access, encrypted credential storage and authorization checks. See Security and Privacy for details."},
];

export default function RoyalMarketingSections(){
 const [trade,setTrade]=useState(0),[step,setStep]=useState(0),[openFaq,setOpenFaq]=useState<number|null>(0); 
 return <div className={s.page}>
  <section id="j10-products" className={s.section} aria-labelledby="j10-products-heading">
   <div className={s.headingBlock}><p className={s.kicker}>THE J10 PRODUCT SYSTEM</p><h2 id="j10-products-heading">Six simple tools. <span>One front desk.</span></h2><p className={s.intro}>A connected operating system built around the customer journey, not a pile of disconnected tools.</p></div>
   <div className={s.productSystem}><div className={s.commandCore} data-reveal><MascotPortal className={s.corePortal}/><span>J10 NEXUS</span><strong>Command Center</strong><p>One live view of the work that creates revenue.</p></div><div className={s.productGrid}>{products.map(({title,detail,icon:Icon})=><article key={title} className={s.productCard}><div><Icon size={21}/></div><h3>{title}</h3><p>{detail}</p></article>)}</div></div>
  </section>
  <section id="j10-workflow" className={s.section} aria-labelledby="j10-workflow-heading">
   <div className={s.headingBlock}><p className={s.kicker}>FROM CONVERSATION TO REVENUE</p><h2 id="j10-workflow-heading">One customer journey. <span>No dropped handoffs.</span></h2><p className={s.intro}>Follow the exact path J10 coordinates from first contact to the next follow-up.</p></div>
   <div className={s.journey}><div className={s.stageRail} role="tablist" aria-label="Revenue workflow stages">{stages.map((item,index)=><button key={item.name} type="button" role="tab" aria-selected={step===index} className={step===index?s.activeStage:""} onClick={()=>setStep(index)}><span>{String(index+1).padStart(2,"0")}</span><strong>{item.name}</strong></button>)}</div><div className={s.stagePanel} role="tabpanel" data-reveal><div key={step} className={s.stageVisual}><MessageSquareText size={46}/><span>STEP {String(step+1).padStart(2,"0")}</span></div><div><p className={s.kicker}>ACTIVE WORKFLOW STAGE</p><h3>{stages[step].name}</h3><p>{stages[step].summary}</p></div><div className={s.outcome}><span>EXPECTED RESULT</span><p>{stages[step].outcome}</p></div><div className={s.controls}><button type="button" aria-label="Previous stage" onClick={()=>setStep(v=>(v+stages.length-1)%stages.length)}><ArrowLeft size={18}/></button><span>{step+1} / {stages.length}</span><button type="button" aria-label="Next stage" onClick={()=>setStep(v=>(v+1)%stages.length)}><ArrowRight size={18}/></button></div></div></div>
  </section>
  <section id="j10-trades" className={s.section} aria-labelledby="j10-trades-heading">
   <div className={s.headingBlock}><p className={s.kicker}>BUILT FOR PLUMBERS &amp; HVAC</p><h2 id="j10-trades-heading">Your jobs. <span>Your questions.</span></h2><p className={s.intro}>J10 answers from the business information and rules you approve. Pick a job to see how a first reply can go.</p></div>
   <div className={s.billing} role="group" aria-label="Choose a job type">{trades.map((item,index)=><button key={item.name} type="button" className={trade===index?s.selected:""} aria-pressed={trade===index} onClick={()=>setTrade(index)}>{item.name}</button>)}</div>
   <div className={s.tradeDemo} data-reveal aria-live="polite"><span className={s.tradeTag}>Example conversation</span><div key={trade}><p className={s.tradeLead}>{trades[trade].lead}</p><p className={s.tradeReply}>{trades[trade].reply}</p><p className={s.tradeNext}><Check size={15}/>{trades[trade].next}</p></div></div>
  </section>
  <section id="j10-trust" className={s.section} aria-labelledby="j10-trust-heading">
   <div className={s.headingBlock}><p className={s.kicker}>BUILT FOR TRUST</p><h2 id="j10-trust-heading">Automation with <span>serious infrastructure.</span></h2><p className={s.intro}>J10 is designed to move quickly without taking control away from the business owner.</p></div>
   <div className={s.trustGrid}>{trustItems.map(({title,copy,icon:Icon})=><article key={title}><Icon size={23}/><h3>{title}</h3><p>{copy}</p></article>)}</div>
   <div className={s.founder}><div className={s.founderPortrait} data-reveal><Image src="/brand/royal/founder-jeefthe-2026.webp" alt="Jeefthe Richeder Osne, Founder and CEO of J10 NEXUS" width={1254} height={1254} quality={100} unoptimized sizes="(max-width: 800px) 92vw, 480px"/></div><div className={s.founderCopy} data-reveal><p className={s.kicker}>FROM THE FOUNDER</p><p className={s.founderName}>Jeefthe Richeder Osne <span>Founder &amp; CEO</span></p><blockquote>“I built J10 NEXUS because small service businesses should not lose customers to missed calls, slow follow-ups and disconnected tools. Owners deserve one affordable system that helps them operate and grow.”</blockquote><a href="https://www.linkedin.com/in/jeefthe-osne-143a9126b/" target="_blank" rel="noopener noreferrer">View Jeefthe on LinkedIn <ArrowRight size={17}/></a></div></div>
  </section>
  <section id="j10-pricing" className={s.section} aria-labelledby="j10-pricing-heading">
   <div className={s.headingBlock}><p className={s.kicker}>SIMPLE, TRANSPARENT PRICING</p><h2 id="j10-pricing-heading">One plan. <span>Set up for you.</span></h2><p className={s.intro}>No tiers to compare and no contract. Cancel any time.</p></div>
   <PlanCard/>
   <h3 className={s.faqTitle}>Frequently asked questions</h3><div className={s.faqGrid}>{faqs.map((item,index)=><div key={item.q} className={s.faqItem} data-reveal><button type="button" aria-expanded={openFaq===index} onClick={()=>setOpenFaq(openFaq===index?null:index)}>{item.q}<ChevronDown size={18} className={openFaq===index?s.rotated:""}/></button>{openFaq===index&&<p>{item.a}</p>}</div>)}</div>
   <div className={s.lastCta} data-reveal><ShieldCheck size={29}/><h3>Put J10 to work <span>for your business.</span></h3><p>Capture opportunities, simplify customer operations and give your team more time to focus.</p><div><Link href="/signup">Start Free <ArrowRight size={18}/></Link><a href="#product">See J10 in action <ArrowRight size={18}/></a></div></div>
  </section>
 </div>
}
