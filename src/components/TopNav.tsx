'use client';
import Link, {useLinkStatus} from 'next/link';
import {useEffect,useRef,useState} from 'react';
import {usePathname} from 'next/navigation';
import MotionToggle from './MotionToggle';
import {primaryNavigation,researchNavigation} from '@/lib/researchNavigation';
function NavigationIndicator() {
  const { pending } = useLinkStatus();
  return pending ? <span aria-label="Loading" role="status" className="ml-1 h-3 w-3 animate-spin rounded-full border border-current border-b-transparent" /> : null;
}
export default function TopNav(){
  const pathname=usePathname();
  const [prefetchFor, setPrefetchFor] = useState<string | null>(null);
  const [openFor,setOpenFor]=useState<string|null>(null);
  const navRef=useRef<HTMLElement>(null);
  const open=openFor===pathname;
  useEffect(()=>{
    const update=()=>{
      document.documentElement.dataset.compactNav=window.scrollY>160?'true':'false';
      const header=navRef.current?.closest('header');
      if(header)document.documentElement.style.setProperty('--dashboard-header-height',header.getBoundingClientRect().height+'px');
    };
    update();window.addEventListener('scroll',update,{passive:true});window.addEventListener('resize',update);
    const observer=new ResizeObserver(update);const header=navRef.current?.closest('header');if(header)observer.observe(header);
    return()=>{window.removeEventListener('scroll',update);window.removeEventListener('resize',update);observer.disconnect();};
  },[]);
  useEffect(()=>{if(!window.location.hash)window.scrollTo({top:0,left:0,behavior:'instant'});},[pathname]);
  useEffect(()=>{
    const outside=(e:MouseEvent)=>{if(!navRef.current?.contains(e.target as Node))setOpenFor(null);};
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpenFor(null);};
    document.addEventListener('mousedown',outside);document.addEventListener('keydown',escape);
    return()=>{document.removeEventListener('mousedown',outside);document.removeEventListener('keydown',escape);};
  },[]);
  const researchActive=researchNavigation.some(r=>r.href===pathname);
  return <nav ref={navRef} aria-label="Primary" className="relative py-1.5">
    <div className="grid grid-cols-3 gap-1 sm:flex sm:flex-wrap">
      {primaryNavigation.map(item=><Link key={item.href} href={item.href} prefetch={prefetchFor === item.href ? true : null} onPointerEnter={event => { if (event.pointerType === "mouse") setPrefetchFor(item.href); }} onFocus={() => setPrefetchFor(item.href)} aria-current={pathname===item.href?'page':undefined} onClick={()=>setOpenFor(null)} className={'flex min-h-11 items-center justify-center rounded-md px-2 py-2 text-center text-xs font-semibold sm:px-3 '+(pathname===item.href?'bg-emerald-700 text-white':'text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100')}>{item.label}<NavigationIndicator /></Link>)}
      <button type="button" aria-label="More Research & Data" aria-expanded={open} aria-controls="research-navigation" onClick={()=>setOpenFor(open?null:pathname)} className={'min-h-11 rounded-md px-2 text-xs font-semibold sm:px-3 '+(open||researchActive?'bg-emerald-700 text-white':'text-neutral-400 hover:bg-neutral-800')}>More Research &amp; Data ▾</button>
    </div>
    {open&&<div id="research-navigation" className="absolute inset-x-0 top-full z-50 grid max-h-[60vh] gap-1 overflow-y-auto rounded-b-xl border border-neutral-700 bg-neutral-900 p-2 shadow-xl sm:grid-cols-2 lg:grid-cols-3">
      {researchNavigation.map(item=><Link key={item.href} href={item.href} prefetch={prefetchFor === item.href ? true : null} onPointerEnter={event => { if (event.pointerType === "mouse") setPrefetchFor(item.href); }} onFocus={() => setPrefetchFor(item.href)} aria-current={pathname===item.href?'page':undefined} onClick={()=>setOpenFor(null)} className={'rounded-lg p-3 hover:bg-neutral-800 '+(pathname===item.href?'bg-emerald-950':'')}><span className="block text-sm font-semibold text-neutral-200">{item.label}<NavigationIndicator /></span><span className="mt-1 block text-xs leading-5 text-neutral-500">{item.description}</span></Link>)}
      <div className="border-t border-neutral-800 p-3 sm:col-span-2 lg:col-span-3"><MotionToggle/></div>
    </div>}
  </nav>;
}
