"use client";
import Image from "next/image";
import Link from "next/link";
import {useEffect,useMemo,useRef,useState,type RefObject} from "react";
import {ArrowLeft,ArrowRight,BookOpen,CalendarDays,CircleDollarSign,Database,Headphones,Megaphone,MessageCircle,MessageSquareText,PhoneMissed,Settings2,Send,Star,UserRoundCheck,X,Zap} from "lucide-react";
import {answerPublicQuestion} from "@/lib/marketing/public-faq";
import MascotPortal from "./MascotPortal";
import s from "./royal.module.css";
const services=[["AI Receptionist",Headphones],["Missed Call\nText Back",PhoneMissed],["Lead\nQualification",UserRoundCheck],["Instant\nFollow Up",Zap],["Appointment\nBooking",CalendarDays],["Unified\nInbox",MessageSquareText],["CRM",Database],["Payment\nLinks",CircleDollarSign],["Review\nRequests",Star],["Campaigns",Megaphone],["Knowledge\nBase",BookOpen],["Automations",Settings2]] as const;
const nodes=[["AI receptionist","Answers leads","instantly",MessageCircle],["Lead qualification","Finds the","right leads",UserRoundCheck],["Appointment booking","Schedules","appointments",CalendarDays],["Payments","Helps collect","payments",CircleDollarSign]] as const;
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
 const [open,setOpen]=useState(false),[question,setQuestion]=useState("");
 const [messages,setMessages]=useState<{role:string;text:string}[]>([]);
 const rail=useRef<HTMLDivElement>(null),input=useRef<HTMLInputElement>(null),log=useRef<HTMLDivElement>(null),launcher=useRef<HTMLButtonElement>(null);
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
 useEffect(()=>{if(open)input.current?.focus()},[open]);
 useEffect(()=>{log.current?.scrollTo({top:log.current.scrollHeight})},[messages]);
 function close(){setOpen(false);launcher.current?.focus()}
 function ask(value:string){const q=value.trim().slice(0,500);if(!q)return;setMessages(m=>[...m.slice(-18),{role:"user",text:q},{role:"assistant",text:answerPublicQuestion(q)}]);setQuestion("")}
 return <div className={s.page}><section className={s.stage} aria-label="J10 overview"><div className={s.hero} id="product">
 <div className={s.copy}><p className={s.eyebrow}>AI for service businesses</p><h1>Your AI operator<span>is already on it.</span></h1><p>Answers leads. Follows up. Books appointments.<br/>Helps collect payments. All on autopilot.</p><div className={s.cta}><Link href="/login?intent=signup&plan=growth&trial=1">Start Free 72-Hour Trial <ArrowRight size={22}/></Link><p>Your 72-hour free trial starts after you complete and approve Outcome Onboarding.</p></div></div>
 <div className={s.art}><MascotPortal className={s.portal} priority/>{nodes.map(([title,first,second,Icon],i)=><div className={s.node} key={title} data-active={step===i||undefined}><i><Icon size={18}/></i><strong>{title}</strong><small>{first} {second}</small></div>)}</div>
 <aside className={s.conversation}><p className={s.example}>Example conversation</p><div className={s.message} data-active={step===0||undefined}><UserRoundCheck/><header><strong>New lead</strong><time>10:14 AM</time></header><div className={s.bubble}>Hi! Do you offer house cleaning service? I&apos;d like a quote.</div></div><div className={s.message} data-active={step===1||undefined}><MessageCircle/><header><strong>J10 NEXUS</strong><time>10:15 AM</time></header><div className={s.bubble}>Hi! Yes, we do. I can help with a quote. What&apos;s your address and preferred cleaning date?</div></div><div className={s.message} data-active={step===2||undefined}><CalendarDays/><header><strong>Appointment booked</strong><time>10:18 AM</time></header><div className={s.bubble}>Great! You&apos;re confirmed for Saturday at 10:00 AM. We&apos;ll send a reminder the day before.</div></div><div className={s.message} data-active={step===3||undefined}><CircleDollarSign/><header><strong>Deposit request</strong><time>10:18 AM</time></header><div className={s.bubble}>To secure your booking, you can pay a deposit here:<span className={s.deposit}>Pay deposit with Stripe <ArrowRight size={17}/></span></div></div></aside>
 </div><div className={s.rail} id="services"><button aria-label="Scroll services left" onClick={()=>nudge(-260)}><ArrowLeft size={18}/></button><span className={s.railLabel}>What J10 can do</span><div className={s.scroller} ref={rail} tabIndex={0} role="region" aria-label="Service showcase" {...glide.handlers}><div className={s.services}>{[0,1,2].map(copy=>services.map(([label,Icon])=><div className={s.service} key={`${copy}-${label}`} aria-hidden={copy>0||undefined}><Icon size={22}/><span>{label}</span></div>))}</div></div><button aria-label="Scroll services right" onClick={()=>nudge(260)}><ArrowRight size={18}/></button></div>
 <button className={s.launcher} ref={launcher} aria-expanded={open} aria-controls="j10-faq-chat" onClick={()=>setOpen(v=>!v)}><Image src="/brand/j10-mascot-portal.webp" alt="" width={44} height={44} unoptimized/><span>Ask J10<small>Questions &amp; signup help</small></span><ArrowRight size={17}/></button>
 {open&&<section id="j10-faq-chat" className={s.chat} role="region" aria-label="Ask J10" onKeyDown={e=>{if(e.key==="Escape")close()}}><header><div><strong>Ask J10</strong><small>Automated FAQ assistant</small></div><button onClick={close} aria-label="Close chat"><X size={20}/></button></header><div className={s.log} ref={log} role="log" aria-live="polite" aria-relevant="additions">{!messages.length&&<p>What would you like to know? I can help with plans, the trial, and signup. Please don&apos;t share private information.</p>}{messages.map((m,i)=><p key={i} className={m.role==="user"?s.user:undefined}><span className="sr-only">{m.role==="user"?"You":"J10"}: </span>{m.text}</p>)}</div><div className={s.suggestions}>{["Pricing","72-hour trial","Connections"].map(q=><button key={q} onClick={()=>ask(q)}>{q}</button>)}</div><form onSubmit={e=>{e.preventDefault();ask(question)}}><input ref={input} aria-label="Your question" placeholder="Ask a question" maxLength={500} value={question} onChange={e=>setQuestion(e.target.value)}/><button disabled={!question.trim()} aria-label="Send question"><Send size={18}/></button></form><small className="mt-3"><Link href="/pricing">Pricing</Link> · <Link href="/contact">Contact</Link></small></section>}
 </section></div>
}
