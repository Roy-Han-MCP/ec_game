// AI 대결에서 AI가 달릴 길(index.html의 AI_RUNS)을 게임의 진짜 물리로 찾아서 다시 적는다. 방 모양이나 물리를 바꾸면 돌린다
// 쓰는 법: node tools/ai-runs.mjs (10분쯤 걸린다)
import fs from 'fs';import vm from 'vm';
const page=new URL('../index.html',import.meta.url),html=fs.readFileSync(page,'utf8'),code=html.slice(html.indexOf('<script>')+8,html.lastIndexOf('</script>'));
const mk=()=>new Proxy(function(){},{get:(t,k)=>k in t&&k!='name'&&k!='length'?t[k]:k===Symbol.toPrimitive?()=>0:k==='length'?0:k==='checked'||k==='open'?false:k==='value'||k==='textContent'?'':k===Symbol.iterator?function*(){}:(t[k]=mk()),set:(t,k,v)=>(t[k]=v,true),apply:()=>mk(),construct:()=>mk()});
const els={};const store={};
const ctx={console,Math,JSON,Date,performance,setTimeout(){},setInterval(){},requestAnimationFrame(){},addEventListener(){},ResizeObserver:class{observe(){}},Option:class{},AudioContext:class{},fetch:async()=>{throw 0},crypto:globalThis.crypto,AbortSignal,
 localStorage:{getItem:k=>store[k]??null,setItem(k,v){store[k]=v},removeItem(k){delete store[k]}},
 document:{getElementById:i=>els[i]??=mk(),querySelector:()=>mk(),querySelectorAll:()=>[],createElement:()=>mk(),body:{clientWidth:375,clientHeight:667},addEventListener(){}},innerWidth:375,innerHeight:667,navigator:{},matchMedia:()=>mk(),location:{}};
ctx.window=ctx;vm.createContext(ctx);vm.runInContext(code,ctx);
vm.runInContext(`VW=360;VH=600;fit=()=>{};hud=()=>{};beep=()=>{};let GOAL=0;raceDoor=()=>{GOAL=1};
// 지금 상태를 통째로 적어 두고 되돌린다
const snap=()=>({p:{...p},f:R.f.map(o=>({...o})),t:R.t.map(o=>({...o})),mon:R.mon.map(o=>({...o})),door:{...door},wt,bt,clk,bm:typeof bm=='undefined'?1:bm,hist:/ghost/.test(rooms[n].gm)?hist.slice():[],ghostT});
const put=s=>{p={...s.p};R.f=s.f.map(o=>({...o}));R.t=s.t.map(o=>({...o}));R.mon=s.mon.map(o=>({...o}));door={...s.door};wt=s.wt;bt=s.bt;clk=s.clk;bm=s.bm;hist=s.hist.slice();ghostT=s.ghostT;dead=0;GOAL=0;pinv=0};
const ACT=[[0,1,0],[0,1,1],[1,0,0],[1,0,1],[0,0,0],[0,0,1]];
// 여섯 가지 누르기를 FR프레임씩 이어 보며 문까지 가는 가장 빠른 길을 찾는다. 비슷한 상태는 한 번만 본다
function solve(room,FR,beam,bucket){RACE={};started=true;cd=0;n=room;lastN=-1;load();let layer=[{s:snap(),prev:null}];const seen=new Set(),W=rooms[n].w||360;
 for(let L=1;L<1500*2/FR*.6&&layer.length;L++){const next=[];
  for(const node of layer)for(const [l,r,j] of ACT){put(node.s);if(j){if(p.j<=0)continue;jump()}keys.l=l;keys.r=r;const pts=[];let i=0;for(;i<FR&&!dead&&!GOAL;i++){step(1/60)}
   if(dead)continue;const nn={s:null,prev:node,x:p.x,y:p.y,fr:i,a:[l,r,j]};if(GOAL){const out=[];for(let q=nn;q.prev;q=q.prev)out.push([...q.a,q.fr]);return out.reverse()}
   const key=[Math.round(p.x/6),Math.round(p.y/8),Math.round(p.vy/120),p.j,Math.round(p.vx/50),door.moved,door.rev|0,R.f.map(o=>o.fall).join(''),R.t.map(o=>o.on|0).join(''),bucket?Math.floor(clk/bucket):0].join();
   if(seen.has(key))continue;seen.add(key);nn.s=snap();nn.h=Math.abs(p.x-door.x)*(W>360?1:.25)+Math.abs(p.y+18-door.y)*(W>360?.3:1);next.push(nn)}
  if(next.length>beam){next.sort((a,b)=>a.h-b.h);const keep=next.slice(0,beam*.6|0),rest=next.slice(beam*.6|0);while(keep.length<beam&&rest.length)keep.push(rest.splice(Math.random()*rest.length|0,1)[0]);layer=keep}else layer=next}
 return null}
// 찾은 대로 처음부터 다시 달려 보고 0.1초마다 자리를 적는다
function replay(room,acts){RACE={};started=true;cd=0;GOAL=0;n=room;lastN=-1;load();let text=toSpot(p.x,p.y),i=0;
 for(const [l,r,j,fr] of acts){if(j)jump();keys.l=l;keys.r=r;for(let k=0;k<fr&&!GOAL;k++){step(1/60);if(dead)return null;if(++i%6==0||GOAL)text+=toSpot(p.x,p.y)}}return GOAL?text:null}`,ctx);
const count=vm.runInContext('rooms.length',ctx),runs=[];
for(let i=0;i<count;i++){if(vm.runInContext(`!!rooms[${i}].boss||rooms[${i}].x==4`,ctx))continue;let run=null;
 for(const [f,b,k] of [[6,400,0],[6,1200,.7],[4,2500,.5]]){const acts=vm.runInContext(`solve(${i},${f},${b},${k})`,ctx);if(acts&&(run=vm.runInContext(`replay(${i},${JSON.stringify(acts)})`,ctx)))break}
 if(!run)throw new Error(`${i+1}번 방을 깨는 길을 찾지 못했어요`);console.log(`${i+1}번 방 ${(run.length/4-1)/10}초`);runs.push(`${i}:'${run}'`)}
const next=html.replace(/^const AI_RUNS=.*$/m,`const AI_RUNS={${runs.join(',')}};`);fs.writeFileSync(page,next);
