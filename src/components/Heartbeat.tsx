import {useEffect,useRef,useState} from 'react';
import {Heart, X} from 'lucide-react';
import type {Pattern} from '../core/heartbeat';
import {soundEngine} from '../audio/soundEngine';
import './heartbeat.css';

interface Props {
  plan: Pattern;
  name: string;
  royal: boolean;
  cast: ()=>void;
  finish: (taps:number[])=>void;
  cancel: ()=>void;
  pulse: (amount:number)=>void;
}

// Both the painted target and input use absolute performance timestamps.
export function Heartbeat({plan,name,royal,cast,finish,cancel,pulse}:Props){
  const [phase,setPhase]=useState('Watch');
  const [label,setLabel]=useState('Remember the beat');
  const [count,setCount]=useState(0);
  const [lives,setLives]=useState(3);
  const track=useRef<HTMLDivElement>(null);
  const press=useRef<(time:number)=>void>(()=>{});
  const callbacks=useRef({cast,finish,cancel,pulse});
  callbacks.current={cast,finish,cancel,pulse};
  useEffect(()=>{
    const {beats,windowMs}=plan;
    const node=track.current!;
    const notes=node.querySelectorAll<HTMLElement>('i');
    const cue=new Audio('/heartbeat.wav');
    cue.volume=.43;
    function chime(){
      if(soundEngine.getMuted())return;
      cue.currentTime=0;
      void cue.play().catch(()=>{});
    }
    let state='Watch', remaining=3,frame=0,origin=performance.now()+1250;
    let index=0,taps:number[]=[];
    function begin(next:string,delay:number){
      state=next;setPhase(next);index=0;setCount(0);
      origin=performance.now()+delay;
      setLabel(next==='Watch'?'Remember the beat':'Tap as each spark reaches the heart');
    }
    function miss(reason:string){
      state='Recover';setPhase(state);setLabel(reason);
      setLives(--remaining);origin=performance.now()+950;
    }
    press.current=(time)=>{
      if(state!=='Tap')return;
      const offset=time-origin;
      const error=offset-beats[taps.length];
      if(Math.abs(error)>windowMs){miss(error<0?'Too early':'Too late');return}
      taps.push(offset);setCount(taps.length);chime();
      setLabel(Math.abs(error)<=60?'Perfect!':Math.round(Math.abs(error))+' ms '+(error<0?'early':'late'));
      if(taps.length===beats.length){
        callbacks.current.cast();
        // Reserve time for the successful throw after the last tap.
        state='Done';setPhase(state);origin=performance.now()+1380;
      }
    };
    function draw(){
      const now=performance.now();
      const dt=now-origin;
      if(state==='Recover'||state==='Done'){
        node.style.opacity='.45';
        callbacks.current.pulse(0);
        if(dt>=0){
          if(!remaining||state==='Done'){callbacks.current.finish(taps);return}
          taps=[];begin('Watch',850);
        }
      }else{
        node.style.opacity='1';
        const d=beats.map(b=>b-dt);
        const current=d.find(v=>v>=0)??600;
        const peak=Math.max(0,...d.map(v=>1-Math.abs(v)/145));
        callbacks.current.pulse(Math.max(peak,current<380?Math.sin(Math.PI*current/380)**2*.66:0));
        node.style.setProperty('--pulse',String(peak));
        node.style.setProperty('--ring',String(1+Math.min(1,current/470)*1.13));
        node.style.setProperty('--alpha',String(Math.max(0,Math.min(1,(470-current)/105))));
        notes.forEach((dot,i)=>{
          dot.style.left=(50+d[i]/24)+'%';
          dot.style.opacity=String(Math.max(0,Math.min(1,(1150-d[i])/170,(d[i]+380)/260)));
        });
        while(index<beats.length && dt>=beats[index]){
          index++;
          if(state==='Watch'){chime();setCount(index)}
        }
        if(state==='Watch'&&dt>=beats.at(-1)!+520)begin('Tap',1180);
        else if(state==='Tap'&&dt>beats[taps.length]+windowMs)miss('Missed beat');
      }
      frame=requestAnimationFrame(draw);
    }
    function key(e:KeyboardEvent){
      if(!['KeyE','Space','Enter'].includes(e.code))return;
      e.preventDefault();e.stopImmediatePropagation();
      if(!e.repeat)press.current(e.timeStamp);
    }
    window.addEventListener('keydown',key,true);
    draw();
    return ()=>{cancelAnimationFrame(frame);cue.pause();callbacks.current.pulse(0);window.removeEventListener('keydown',key,true)};
  },[plan]);
  return <section className="sync-screen" data-phase={phase} aria-label="Heartbeat Sync"
    onPointerDown={e=>{if(e.isPrimary&&e.button===0)press.current(e.timeStamp)}}>
    <header><small>{royal?'♛ ROYAL · ':''}HEARTBEAT SYNC</small><strong>{name}</strong></header>
    <button aria-label="Leave encounter" onPointerDown={e=>e.stopPropagation()} onClick={cancel}><X/></button>
    <div className="sync-panel">
      <div className="sync-track" ref={track}>
        {plan.beats.map(b=><i key={b}/>)}
        <div><Heart fill="currentColor"/></div>
      </div>
      <div className="sync-score">{'◆'.repeat(count)}{'◇'.repeat(plan.beats.length-count)} <span>{'♥'.repeat(lives)}{'♡'.repeat(3-lives)}</span></div>
      <b>{phase==='Watch'?'Watch '+name.split(' ').at(-1):phase==='Tap'?'Tap  ·  Space':phase==='Done'?'In sync!':lives?'Try again':'Out of sync'}</b>
      <p aria-live="polite">{label}</p>
    </div>
  </section>
}
