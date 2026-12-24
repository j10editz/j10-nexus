"use client";
import Link from "next/link";
import {useEffect,useMemo,useRef,useState,type RefObject} from "react";
import {ArrowLeft,ArrowRight,BookOpen,CalendarDays,CircleDollarSign,Database,Headphones,MessageCircle,MessageSquareText,UserRoundCheck} from "lucide-react";
import {FOUNDING_SEATS,OFFERS} from "@/lib/billing/offer-prices";
import MascotPortal from "./MascotPortal";
import s from "./royal.module.css";
const services=[["AI Receptionist",Headphones],["Lead\nQualification",UserRoundCheck],["Human\nTakeover",MessageCircle],["Appointment\nBooking",CalendarDays],["Unified\nInbox",MessageSquareText],["CRM",Database],["Payment\nLinks",CircleDollarSign],["Knowledge\nBase",BookOpen]] as const;
const nodes=[["AI receptionist","Answers leads","instantly",MessageCircle],["Lead qualification","Finds the","right leads",UserRoundCheck],["Appointment booking","Collects the","best time",CalendarDays],["Payments","Sends secure","payment links",CircleDollarSign]] as const;
const reducedMotion=()=>window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Walks the four capabilities in the same order as the example conversation. */
function useStoryStep(){
 const [step,setStep]=useState(-1);
 useEffect(()=>{
  if(reducedMotion())return;
  let loop:number|undefined;
  const start=window.setTimeout(()=>{setStep(0);loop=window.setInterval(()=>setStep(v=>(v+1)%nodes.length),2800)},3200);
  return()=>{window.clearTimeout(start);window.clearInterval(loop)};
 },[]);
 return step;
}

/** Slow, endless glide for the service rail. Holds while the visitor is using it. */
function useRailGlide(rail:RefObject<HTMLDivElement|null>){
 const hold=useRef({pointer:false,focus:false,until:0});
 useEffect(()=>{
  const el=rail.current;
  if(!el||reducedMotion())return;
  let frame=0,last=performance.now(),position=el.scrollLeft;
  const tick=(now:number)=>{
   const elapsed=Math.min(now-last,50);last=now;
   const {pointer,focus,until}=hold.current;
   const items=el.firstElementChild?.children;
   const period=items?(items[services.length] as HTMLElement).offsetLeft-(items[0] as HTMLElement).offsetLeft:0;
   if(pointer||focus||now<until||!period)position=el.scrollLeft;
   else{position=(position+elapsed*0.028)%period;el.scrollLeft=position}
   frame=requestAnimationFrame(tick);
  };
  frame=requestAnimationFrame(tick);
  return()=>cancelAnimationFrame(frame);
 },[rail]);
 return useMemo(()=>{
  // Give a touch swipe time to coast before the glide takes over again.
  const release=(e:{pointerType:string})=>{hold.current.pointer=false;if(e.pointerType==="touch")hold.current.until=performance.now()+2500};
  return{
  pause:(ms:number)=>{hold.current.until=performance.now()+ms},
  handlers:{
   onPointerEnter:()=>{hold.current.pointer=true},onPointerLeave:release,onPointerCancel:release,
   onFocus:()=>{hold.current.focus=true},onBlur:()=>{hold.current.focus=false},
  },
 };},[]);
}

export default function RoyalHero(){
 const rail=useRef<HTMLDivElement>(null);
 const step=useStoryStep(),glide=useRailGlide(rail);
 function nudge(distance:number){
  const el=rail.current,items=el?.firstElementChild?.children;
  if(!el||!items)return;
  const period=(items[services.length] as HTMLElement).offsetLeft-(items[0] as HTMLElement).offsetLeft;
  if(distance<0&&el.scrollLeft<-distance)el.scrollLeft+=period;
  else if(distance>0&&el.scrollLeft>=period)el.scrollLeft-=period;
  glide.pause(2500);
  el.scrollBy({left:distance,behavior:reducedMotion()?"auto":"smooth"});
 }
 return <div className={s.page}><section className={s.stage} aria-label="J10 overview"><div className={s.hero} id="product">
 <div className={s.copy}><p className={s.eyebrow}>AI front desk for plumbers &amp; HVAC</p><h1>Your AI operator<span>is already on it.</span></h1><p>Answers customers while you&apos;re on a job, asks the right<br/>questions, and hands you work that&apos;s ready to go.</p><div className={s.cta}><Link href="/login?intent=signup&plan=growth&trial=1">Start Free 72-Hour Trial <ArrowRight size={22}/></Link><p>Your 72-hour free trial starts after you complete and approve Outcome Onboarding.</p></div><Link className={s.priceLink} href="/pricing">First {FOUNDING_SEATS} clients: ${OFFERS.founding.setup} setup + ${OFFERS.founding.monthly}/month</Link></div>
 <div className={s.art}><MascotPortal className={s.portal} priority/>{nodes.map(([title,first,second,Icon],i)=><div className={s.node} key={title} data-active={step===i||undefined}><i><Icon size={18}/></i><strong>{title}</strong><small>{first} {second}</small></div>)}</div>
 <aside className={s.conversation}><p className={s.example}>Example conversation</p><div className={s.message} data-active={step===0||undefined}><UserRoundCheck/><header><strong>New lead</strong><time>10:14 AM</time></header><div className={s.bubble}>Our water heater is leaking. Can someone come today?</div></div><div className={s.message} data-active={step===1||undefined}><MessageCircle/><header><strong>J10 NEXUS</strong><time>10:15 AM</time></header><div className={s.bubble}>Sorry to hear that. Is the water still running, and what&apos;s the address?</div></div><div className={s.message} data-active={step===2||undefined}><CalendarDays/><header><strong>Ready to confirm</strong><time>10:18 AM</time></header><div className={s.bubble}>Got it: 24 Oak Street, around 3 PM. The team will confirm with you shortly.</div></div><div className={s.message} data-active={step===3||undefined}><CircleDollarSign/><header><strong>Payment link</strong><time>10:18 AM</time></header><div className={s.bubble}>Here is your secure payment link:<span className={s.deposit}>Pay with Stripe <ArrowRight size={17}/></span></div></div></aside>
 </div><div className={s.rail} id="services"><button aria-label="Scroll services left" onClick={()=>nudge(-260)}><ArrowLeft size={18}/></button><span className={s.railLabel}>What J10 can do</span><div className={s.scroller} ref={rail} tabIndex={0} role="region" aria-label="Service showcase" {...glide.handlers}><div className={s.services}>{[0,1,2].map(copy=>services.map(([label,Icon])=><div className={s.service} key={`${copy}-${label}`} aria-hidden={copy>0||undefined}><Icon size={22}/><span>{label}</span></div>))}</div></div><button aria-label="Scroll services right" onClick={()=>nudge(260)}><ArrowRight size={18}/></button></div>
 </section></div>
}
