// The yantra (យ័ន្ត) round Episode 1's old forest shrine: ink only, on nothing. The cloth under
// them, and how the ink sank into it, ran and wore off, is tools/build-shrine-yantra.mjs.
//   npm run drawings -- shrineYantra
//
// Original layouts in the grammar of old Khmer protective cloths: Reahu with the moon at his teeth;
// stepped pyramids of lettered cells with a spike on every step; squares and diamonds whose double
// rules are filled with script; beaded rays; cords looped round five syllables; and the unalom, a
// hook round a letter, then a coil, then a long spike, set in rows round the whole of it.
// Khmer text: only the Pali formulas already listed for review in ep2.mjs (KHMER) are used here.
import { KHMER } from "./ep2.mjs";

const T = {
  namo: KHMER.namoBuddhaya[0],
  five: KHMER.namoSyllables[0].split(" "),
  mau: KHMER.maAU[0].split(" "),
  itipiso: KHMER.itipiso[0],
  svakkhato: KHMER.svakkhato[0],
  supatipanno: KHMER.supatipanno[0],
  triple: KHMER.triple[0].split(" "),
  arahang: KHMER.arahang[0],
  nums: KHMER.numerals[0].split(" "),
};

/** A reed pen: lines that swell, thin and waver, letters set down one by one. */
const PEN = `
const T=${JSON.stringify(T)};
const BLACK='#120d0c',RED='#8e1410',BLUE='#20274a';
let s=1;const r=()=>(s=(s*16807)%2147483647)/2147483647;
const c=document.getElementById('c'),ctx=c.getContext('2d'),W=c.width,H=c.height,TAU=Math.PI*2;
let colour=BLACK,scale=1;
/** Through the points, smoothly. */
const curve=(p,closed)=>{const out=[],n=p.length,at=i=>closed?p[(i+n)%n]:p[Math.max(0,Math.min(n-1,i))];
  for(let i=0;i<(closed?n:n-1);i++){const [a,b,d,e]=[at(i-1),at(i),at(i+1),at(i+2)];const m=Math.max(4,Math.ceil(Math.hypot(d[0]-b[0],d[1]-b[1])/5));
    for(let k=0;k<m;k++){const t=k/m,u=t*t,v=u*t;out.push([0,1].map(j=>.5*(2*b[j]+(d[j]-a[j])*t+(2*a[j]-5*b[j]+4*d[j]-e[j])*u+(3*b[j]-a[j]-3*d[j]+e[j])*v)))}}
  out.push(closed?out[0]:p[n-1]);return out};
/** A drawn line: w wide, thin where the pen lands and lifts unless it is blunt. */
const line=(p,w,blunt)=>{w*=scale;const n=p.length;if(n<2)return;const f=r()*9,g=r()*9;ctx.strokeStyle=colour;ctx.lineCap='round';ctx.lineJoin='round';
  let long=0;const d=[0];for(let i=1;i<n;i++){long+=Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]);d.push(long)}
  const off=i=>[Math.sin(d[i]*.021+f)*w*.16+Math.sin(d[i]*.0063+g)*w*.3,Math.sin(d[i]*.024+g)*w*.16+Math.sin(d[i]*.0071+f)*w*.3];
  for(let i=1;i<n;i++){const t=d[i]/long,e=blunt?1:Math.min(1,.3+Math.min(t,1-t)*7);
    ctx.lineWidth=Math.max(.8,w*e*(1+.16*Math.sin(d[i]*.013+f)+.1*Math.sin(d[i]*.047+g)));
    const a=off(i-1),b=off(i);ctx.beginPath();ctx.moveTo(p[i-1][0]+a[0],p[i-1][1]+a[1]);ctx.lineTo(p[i][0]+b[0],p[i][1]+b[1]);ctx.stroke()}};
const draw=(p,w,closed)=>line(curve(p,closed),w,closed);
const ruled=(x0,y0,x1,y1,w)=>{const n=Math.max(2,Math.ceil(Math.hypot(x1-x0,y1-y0)/9));line(Array.from({length:n+1},(_,i)=>[x0+(x1-x0)*i/n,y0+(y1-y0)*i/n]),w,true)};
const ring=(x,y,q,w,a0=0,a1=TAU)=>{const n=Math.max(12,Math.ceil(q*(a1-a0)/6));line(Array.from({length:n+1},(_,i)=>{const a=a0+(a1-a0)*i/n;return[x+Math.cos(a)*q,y+Math.sin(a)*q]}),w,true)};
const box=(x0,y0,x1,y1,w)=>{ruled(x0,y0,x1,y0,w);ruled(x1,y0,x1,y1,w);ruled(x1,y1,x0,y1,w);ruled(x0,y1,x0,y0,w)};
const dot=(x,y,q)=>{ctx.fillStyle=colour;ctx.beginPath();for(let k=0;k<14;k++){const a=k/14*TAU,e=q*(.88+r()*.24);ctx.lineTo(x+Math.cos(a)*e,y+Math.sin(a)*e)}ctx.closePath();ctx.fill()};
const fill=p=>{ctx.fillStyle=colour;ctx.beginPath();p.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill()};
const clear=p=>{ctx.save();ctx.globalCompositeOperation='destination-out';fill(p);ctx.restore()};
/** A word, as heavy as the lines beside it. */
const say=(t,x,y,size,rot=0,heavy=.035)=>{ctx.save();ctx.translate(x+(r()-.5)*size*.05,y+(r()-.5)*size*.05);ctx.rotate(rot+(r()-.5)*.035);ctx.font=size+'px Freehand';ctx.textAlign='center';ctx.textBaseline='alphabetic';
  const m=ctx.measureText(t),dy=(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2;ctx.fillStyle=ctx.strokeStyle=colour;ctx.lineJoin='round';ctx.lineWidth=size*heavy;ctx.fillText(t,0,dy);ctx.strokeText(t,0,dy);ctx.restore()};
const wide=(t,size)=>{ctx.font=size+'px Freehand';return ctx.measureText(t).width};
/** Whole words laid along a straight run, filling it. */
const along=(text,x0,y0,x1,y1,size)=>{const words=text.split(' '),long=Math.hypot(x1-x0,y1-y0),a=Math.atan2(y1-y0,x1-x0);const total=words.reduce((q,t)=>q+wide(t,size),0);
  const k=Math.min(size,size*(long*.94)/total),gap=(long-total*k/size)/words.length;let at=gap/2;for(const t of words){const w=wide(t,k);say(t,x0+Math.cos(a)*(at+w/2),y0+Math.sin(a)*(at+w/2),k,a);at+=w+gap}};
/** A word's letters, each with the signs under, over and round it: these must stay whole. */
const letters=t=>t.match(/[\u1780-\u17B3](?:\u17D2[\u1780-\u17B3])*[\u17B4-\u17D1\u17D3\u17DD]*|[^\u1780-\u17DD]/g)||[t];
/** Words set round a circle letter by letter, from a0 through a whole turn or as much as is asked. */
const round=(text,x,y,q,size,a0=-Math.PI/2,turn=TAU)=>{const words=text.split(' ').map(letters),long=Math.abs(turn)*q,m=Math.sign(turn);const total=words.reduce((u,l)=>u+l.reduce((v,t)=>v+wide(t,size),0),0);const k=Math.min(size,size*long*.9/total),gap=(long-total*k/size)/words.length;
  let at=gap/2;for(const l of words){for(const t of l){const w=wide(t,k),a=a0+m*(at+w/2)/q;say(t,x+Math.cos(a)*q,y+Math.sin(a)*q,k,a+m*Math.PI/2);at+=w}at+=gap}};
/** Cut out of the ink instead of laid on: light lines on a black face. */
const bare=f=>{const was=ctx.globalCompositeOperation;ctx.globalCompositeOperation='destination-out';f();ctx.globalCompositeOperation=was};
const solid=(p,w)=>{fill(p);if(w)line([...p,p[0]],w,true)};
/** The unalom: a hook round its letter, a coil that tightens as it climbs, a long spike. */
const unalom=(x,y,size,a=0,w=4,letter,m=1)=>{const c0=Math.cos(a),s0=Math.sin(a),put=(u,v)=>[x+(u*m*c0-v*s0)*size,y+(u*m*s0+v*c0)*size];const p=[[.075,.03],[.085,.105],[.02,.155],[-.085,.13],[-.15,.03],[-.135,-.08],[-.05,-.15],[.03,-.175]];
  const q=curve(p.map(([u,v])=>put(u,v)));const n=5.5;for(let t=0;t<=1;t+=.0125){const b=t*n*TAU,A=.082*(1-t*.86);q.push(put(A*Math.sin(b+1.1),-.19-.36*t-A*.42*Math.cos(b+1.1)))}
  for(let t=0;t<=1;t+=.1)q.push(put(0,-.555-.42*t));line(q,w,true);if(letter)say(letter,...put(-.025,.005),size*.19,a,.05)};
/** A leaf of flame, its tip blown over; a smaller one inside it. */
const leafOf=(x,y,a,len,wd,bend)=>{const c0=Math.cos(a),s0=Math.sin(a);const put=(u,v)=>[x+u*c0*len-(v*wd+bend*len*u*u)*s0,y+u*s0*len+(v*wd+bend*len*u*u)*c0];
  return q=>curve([[0,-.3],[.2,-.5],[.45,-.47],[.72,-.2],[1,0],[.7,.14],[.45,.4],[.2,.46],[0,.3]].map(([u,v])=>put(.5+(u-.5)*q+(1-q)*-.16,v*q)))};
const flame=(x,y,a,len,wd,bend=.15,w=4,heart)=>{const of=leafOf(x,y,a,len,wd,bend);const p=of(1);clear(p);line([...p,p[0]],w,true);if(heart){const was=colour;colour=heart;fill(of(.5));colour=was}else line(of(.56),w*.65)};
/** A corner where two rules cross, loop back and end in a little flame. */
const tip=(x,y,a,q,w)=>{const P=(u,v)=>[x+(Math.cos(a)*u-Math.sin(a)*v)*q,y+(Math.sin(a)*u+Math.cos(a)*v)*q];
  line(curve([P(0,0),P(.5,.34),P(.95,.3),P(1.1,0),P(.95,-.3),P(.5,-.34),P(0,0)]),w);ring(...P(1.42,0),q*.27,w*.85);line(curve([P(1.7,0),P(2.05,.13),P(2.6,0),P(2.05,-.13),P(1.7,0)]),w*.8);dot(...P(.68,0),w*.9)};
const loops=(x,y,ax,ay,q,w)=>tip(x,y,Math.atan2(ay,ax),q*1.5,w);
/** Petals round a circle, one behind the next. */
const lotus=(x,y,q,out,n,w,turn=0)=>{for(const back of [1,0])for(let i=0;i<n;i++){const a=turn+(i+(back?.5:0))/n*TAU,half=Math.PI/n*(back?.62:.98),o=back?out*.96:out;const put=(b,u)=>[x+Math.cos(a+b)*u,y+Math.sin(a+b)*u];
  const p=curve([put(-half,q),put(-half*1.02,q+(o-q)*.45),put(-half*.5,q+(o-q)*.82),put(0,o),put(half*.5,q+(o-q)*.82),put(half*1.02,q+(o-q)*.45),put(half,q)]);if(!back)clear(p);line(p,w);
  if(!back)line(curve([put(-half*.55,q+(o-q)*.08),put(-half*.5,q+(o-q)*.42),put(0,q+(o-q)*.74),put(half*.5,q+(o-q)*.42),put(half*.55,q+(o-q)*.08)]),w*.55)}};
/** Two rules with the writing run along between them. */
const band=(text,x0,y0,x1,y1,deep,size,w=3.5)=>{const l=Math.hypot(x1-x0,y1-y0),nx=-(y1-y0)/l*deep/2,ny=(x1-x0)/l*deep/2;ruled(x0+nx,y0+ny,x1+nx,y1+ny,w);ruled(x0-nx,y0-ny,x1-nx,y1-ny,w);along(text,x0,y0,x1,y1,size)};
/** A table of cells with something written in each. */
const cell=(t,x,y,wd,size)=>say(t,x,y,Math.min(size,size*wd*.8/Math.max(1,wide(t,size))));
const table=(x0,y0,n,m,cw,ch,w,what,size)=>{for(let i=0;i<=n;i++)ruled(x0+i*cw,y0,x0+i*cw,y0+m*ch,w);for(let j=0;j<=m;j++)ruled(x0,y0+j*ch,x0+n*cw,y0+j*ch,w);for(let j=0;j<m;j++)for(let i=0;i<n;i++)cell(what(i,j),x0+(i+.5)*cw,y0+(j+.5)*ch,cw,size)};
/** A stupa of lettered cells, two fewer in each row, a spike on every step. */
const pyramid=(x,y,n,q,w,text)=>{const list=text.split(' ');let k=0;for(let row=0;n-row*2>0;row++){const m=n-row*2,y1=y-(row+1)*q,x0=x-m*q/2;for(let i=0;i<=m;i++)ruled(x0+i*q,y1,x0+i*q,y1+q,w);ruled(x0,y1,x0+m*q,y1,w);if(!row)ruled(x0,y,x0+m*q,y,w);
    for(let i=0;i<m;i++)cell(list[k++%list.length],x0+(i+.5)*q,y1+q/2,q,q*.62);
    if(m>1)for(const e of [-1,1])unalom(x+e*(m*q/2-q*.5),y1-q*.17,q*1.05,0,w*.85,null,-e);else unalom(x,y1-q*.34,q*2.1,0,w*1.1)}
  ruled(x-n*q/2-q*.3,y+q*.2,x+n*q/2+q*.3,y+q*.2,w*1.3);ruled(x-n*q/2-q*.6,y+q*.42,x+n*q/2+q*.6,y+q*.42,w*1.3)};
/** Eight beaded rays, a spike at the end of each, a letter between each two. */
const rays=(x,y,q,w,list)=>{ring(x,y,q*.17,w);say(list[0],x,y,q*.2);for(let i=0;i<8;i++){const a=i*Math.PI/4-Math.PI/2,P=u=>[x+Math.cos(a)*u*q,y+Math.sin(a)*u*q];ruled(...P(.17),...P(.66),w);for(const [u,e] of [[.28,.032],[.37,.026],[.46,.032],[.55,.026]]){bare(()=>dot(...P(u),q*e));ring(...P(u),q*e,w*.8)}
    unalom(...P(.74),q*.46,a+Math.PI/2,w);const b=a+Math.PI/8;say(list[(i+1)%list.length],x+Math.cos(b)*q*.5,y+Math.sin(b)*q*.5,q*.17,b+Math.PI/2)}};
/** One cord laid round five letters and looped through itself: the five syllables tied together. */
const tied=(x,y,q,w,list)=>{const at=i=>{const a=-Math.PI/2+i*TAU/5;return[x+Math.cos(a)*q,y+Math.sin(a)*q]};
  for(const off of [.47,.36])line(curve(Array.from({length:40},(_,i)=>{const a=-Math.PI/2+i/40*TAU,e=q*(1+off)*(.86+.14*Math.cos(5*(a+Math.PI/2)));return[x+Math.cos(a)*e,y+Math.sin(a)*e]}),true),w,true);
  // Through: round the outside of one, across, round the next but one.
  const p=[];for(let i=0;i<5;i++){const k=(i*2)%5,[u,v]=at(k),a=-Math.PI/2+k*TAU/5;for(const t of [-1.5,-.75,0,.75,1.5])p.push([u+Math.cos(a+t)*q*.27,v+Math.sin(a+t)*q*.27])}line(curve(p,true),w*.9,true);
  for(let i=0;i<5;i++){const [u,v]=at(i);const o=Array.from({length:24},(_,k)=>[u+Math.cos(k/24*TAU)*q*.25,v+Math.sin(k/24*TAU)*q*.25]);clear(o);ring(u,v,q*.25,w);cell(list[i],u,v,q*.5,q*.3)}};
/** The square that a yantra is made round: script in its rules, a diamond of script inside it,
 * four looped triangles in its corners, a lobe of script on each side, five letters tied in the middle. */
const square=(x,y,h,w)=>{const d=h*.17,i=h-d/2;box(x-h,y-h,x+h,y+h,w);box(x-h+d,y-h+d,x+h-d,y+h-d,w);const sz=d*.62;
  along(T.itipiso,x-h+d,y-i,x+h-d,y-i,sz);along(T.svakkhato,x+i,y-h+d,x+i,y+h-d,sz);along(T.supatipanno,x+h-d,y+i,x-h+d,y+i,sz);along(T.svakkhato,x-i,y+h-d,x-i,y-h+d,sz);
  for(const [a,b] of [[-1,-1],[1,-1],[-1,1],[1,1]]){cell(T.mau[(a+b+2)/2],x+a*i,y+b*i,d,d*.66);tip(x+a*h,y+b*h,Math.atan2(b,a),h*.085,w)}
  const e=h-d;const D=[[x,y-e],[x+e,y],[x,y+e],[x-e,y]],g=e*.84;const G=[[x,y-g],[x+g,y],[x,y+g],[x-g,y]];for(let k=0;k<4;k++){const n=(k+1)%4;ruled(...D[k],...D[n],w);ruled(...G[k],...G[n],w);const M=[(D[k][0]+G[k][0])/2,(D[k][1]+G[k][1])/2],N=[(D[n][0]+G[n][0])/2,(D[n][1]+G[n][1])/2];const lerp=t=>[M[0]+(N[0]-M[0])*t,M[1]+(N[1]-M[1])*t];along(k%2?T.namo+' '+T.arahang:T.triple.join(' '),...lerp(.1),...lerp(.9),e*.115)}
  // The little triangles.
  for(const [a,b] of [[-1,-1],[1,-1],[-1,1],[1,1]]){const cx=x+a*e*.72,cy=y+b*e*.72,q=e*.15;const v=[0,1,2].map(k=>{const t=Math.atan2(b,a)+k*TAU/3;return[cx+Math.cos(t)*q,cy+Math.sin(t)*q,t]});for(let k=0;k<3;k++)ruled(v[k][0],v[k][1],v[(k+1)%3][0],v[(k+1)%3][1],w*.85);for(const [u,o,t] of v)tip(u,o,t,q*.3,w*.8);cell(T.five[(a+b*2+3)%5],cx,cy,q,q*.8)}
  // The lobes.
  for(let k=0;k<4;k++){const t=k*Math.PI/2,P=(u,o)=>[x+Math.cos(t)*u-Math.sin(t)*o,y+Math.sin(t)*u+Math.cos(t)*o];for(const o of [1,.72])line(curve([P(h,-h*.8*o),P(h+h*.2*o,-h*.62*o),P(h+h*.3*o,-h*.3*o),P(h+h*.31*o,0),P(h+h*.3*o,h*.3*o),P(h+h*.2*o,h*.62*o),P(h,h*.8*o)]),w,true);
    for(let j=-3;j<=3;j++){const [u,o]=P(h+h*.262*Math.cos(j*.33),j*h*.2);say(T.five[(j+5+k)%5],u,o,h*.085,t+Math.PI/2+j*.16)}unalom(...P(h*1.36,0),h*.3,t+Math.PI/2,w)}
  tied(x,y,e*.36,w,T.five)};
/** Reahu: (x,y) the middle of his upper lip, k half the width of his face. He is black: what is
 * white on him is bare cloth. The moon is drawn by whoever asks for him, between body and grip. */
const reahu=(x,y,k,w,moon,arms=true)=>{const P=(u,v)=>[x+u*k,y+v*k];const both=f=>{for(const m of [-1,1])f(m,(u,v)=>[x+u*k*m,y+v*k])};
  const thick=(pts,wd)=>{const c0=curve(pts);ctx.save();ctx.strokeStyle=colour;ctx.lineCap=ctx.lineJoin='round';for(let i=1;i<c0.length;i++){const t=i/c0.length;ctx.lineWidth=wd[0]+(wd[1]-wd[0])*t;ctx.beginPath();ctx.moveTo(...c0[i-1]);ctx.lineTo(...c0[i]);ctx.stroke()}ctx.restore();return c0};
  const light=(pts,wd)=>bare(()=>line(curve(pts),wd));
  if(arms)both((m,p)=>{
    // Flames off the elbow and shoulder, then the arm, banded and scaled.
    for(const [u,v,a,l] of [[1.2,.28,-.55,.5],[1.5,.5,-.3,.46],[1.78,.86,-.1,.5],[1.82,1.16,.35,.46],[1.6,1.42,.9,.4]])flame(...p(u,v),m>0?a:Math.PI-a,l*k,.2*k,m*-.2,w*.8,RED);
    thick([p(.82,.12),p(1.15,.3),p(1.5,.66),p(1.72,1.04)],[k*.4,k*.34]);thick([p(1.72,1.04),p(1.68,1.32),p(1.48,1.52),p(1.2,1.6)],[k*.34,k*.22]);
    for(const [a,b] of [[[1.0,.42],[1.24,.1]],[[1.07,.48],[1.31,.16]],[[1.42,.86],[1.72,.62]],[[1.47,.93],[1.79,.71]],[[1.46,1.34],[1.62,1.66]],[[1.4,1.38],[1.53,1.69]],[[1.33,1.42],[1.42,1.73]]])light([p(...a),p((a[0]+b[0])/2+.05,(a[1]+b[1])/2+.03),p(...b)],w*.9);
    for(const [u,v] of [[1.19,.31],[1.63,.83],[1.46,1.53]])bare(()=>ring(...p(u,v),k*.035,w*.7));
    light([p(.92,.26),p(1.16,.5),p(1.4,.9),p(1.56,1.12)],w*.6);light([p(1.62,1.0),p(1.6,1.2),p(1.5,1.36)],w*.6);light([p(1.8,1.06),p(1.79,1.3),p(1.64,1.5)],w*.6);
    for(let i=0;i<4;i++)for(let j=-1;j<=1;j++){const t=i/4;const cx=1.33+t*.2+j*.085,cy=.42+t*.27-j*.085;bare(()=>ring(...p(cx,cy),k*.042,w*.55,m>0?.2:1.2,m>0?2.6:3.6))}});
  moon&&moon();
  // Behind the head: flames from the ears; over it the crown, ring on ring.
  both((m,p)=>{for(const [u,v,a,l] of [[.86,-.2,-.12,.62],[.9,-.38,-.42,.7],[.84,-.6,-.74,.72],[.68,-.78,-1.04,.66]])flame(...p(u,v),m>0?a:Math.PI-a,l*k,.25*k,m*-.26,w*.9,RED)});
  for(let i=6;i>=0;i--){const v=-.92-.155*i,q=.5*(1-i/7.6);const t=curve([P(-q,v),P(-q*1.12,v-.06),P(-q*.86,v-.17),P(0,v-.19),P(q*.86,v-.17),P(q*1.12,v-.06),P(q,v),P(0,v+.05)],true);clear(t);line(t,w*.85,true);const n=Math.max(3,9-i);for(let j=0;j<n;j++){const u=(j+.5)/n*2-1;ring(x+u*q*k*.9,y+(v-.055+.03*(1-u*u))*k,k*.03,w*.6);}if(i%2)line(curve([P(-q*.95,v-.115),P(0,v-.1),P(q*.95,v-.115)]),w*.6)}
  unalom(...P(0,-2.17),k*.62,0,w*.9);both((m,p)=>{flame(...p(.4,-.98),-Math.PI/2+m*.34,k*.6,k*.2,m*.2,w*.8,RED);flame(...p(.22,-1.2),-Math.PI/2+m*.16,k*.5,k*.15,m*.16,w*.7)});
  // The face.
  solid(curve([P(-.84,.1),P(-1.02,-.1),P(-1.03,-.42),P(-.88,-.74),P(-.5,-.95),P(0,-1.0),P(.5,-.95),P(.88,-.74),P(1.03,-.42),P(1.02,-.1),P(.84,.1),P(.44,.22),P(0,.26),P(-.44,.22)],true),w);
  both((m,p)=>{const ear=curve([p(.96,-.5),p(1.14,-.72),p(1.2,-.46),p(1.12,-.16),p(.98,-.06)]);solid(ear,w);light([p(1.02,-.48),p(1.12,-.56),p(1.1,-.34),p(1.03,-.2)],w*.8);clear(Array.from({length:20},(_,i)=>{const [u,v]=p(1.1,.03);return[u+Math.cos(i/20*TAU)*k*.07,v+Math.sin(i/20*TAU)*k*.07]}));ring(...p(1.1,.03),k*.07,w);ring(...p(1.1,.03),k*.035,w*.7)});
  both((m,p)=>{
    // Diadem: two light rules with beads between them.
    light([p(0,-.93),p(.3,-.895),p(.62,-.76),p(.86,-.55)],w*.8);light([p(0,-.82),p(.27,-.8),p(.5,-.74)],w*.8);for(let i=0;i<7;i++){const a=(i+.55)/7.2*1.15;bare(()=>dot(...p(Math.sin(a)*.83,-.865+.36*(1-Math.cos(a))*1.35),k*.026))}
    // Brows: three lines each, drawn down to the nose and blown up at the ends.
    for(const [o,q] of [[0,1.5],[.055,.8],[.1,.6]])light([p(.055,-.3-o*.9),p(.12,-.45-o),p(.3,-.62-o*.8),p(.55,-.71-o*.5),p(.76,-.67-o*.3),p(.93,-.8-o*.4)],w*q);
    // The eye, all white, the lid pulled down over it at the nose; a small black pupil.
    const eye=curve([p(.14,-.245),p(.27,-.43),p(.48,-.585),p(.7,-.55),p(.755,-.38),p(.62,-.225),p(.42,-.17),p(.25,-.185)],true);clear(eye);
    const [ex,ey]=p(.465,-.36);colour=RED;for(let i=0;i<13;i++){const a=i/13*TAU+.3;line(curve([[ex+Math.cos(a)*k*.22,ey+Math.sin(a)*k*.165],[ex+Math.cos(a+.16)*k*.18,ey+Math.sin(a+.1)*k*.145],[ex+Math.cos(a)*k*.135,ey+Math.sin(a)*k*.125]]),w*.42)}colour=BLACK;
    ctx.save();ctx.beginPath();eye.forEach((q,i)=>i?ctx.lineTo(...q):ctx.moveTo(...q));ctx.clip();ring(ex,ey,k*.118,w*.9);ring(ex,ey,k*.092,w*.5);dot(ex,ey,k*.036);line(curve([p(.11,-.22),p(.27,-.415),p(.48,-.565),p(.72,-.53)]),w*1.8);ctx.restore();
    for(const o of [.05,.095,.14])light([p(.3+o*.3,-.17+o*.75),p(.46,-.16+o*.95),p(.68+o*.3,-.22+o),p(.82+o*.3,-.36+o*.5)],w*(.8-o*2));
    // The nose, broad and folded, its nostril open.
    light([p(.045,-.5),p(.05,-.34),p(.09,-.22),p(.2,-.19),p(.265,-.1),p(.2,-.03),p(.11,-.04),p(.1,-.1),p(.16,-.125)],w);for(let i=0;i<3;i++)light([p(0,-.36+i*.075),p(.035,-.385+i*.075),p(.055,-.43+i*.07)],w*.6);
    // From the nose round the mouth, and the cheek's curl.
    light([p(.3,-.1),p(.42,-.06),p(.6,-.1),p(.74,-.02)],w*.8);const curl=(u,v,q0,turn,q1)=>{const pts=[];for(let t=0;t<=1;t+=.04){const a=q1+t*turn,q=q0*(1-.82*t);pts.push(p(u+Math.cos(a)*q,v+Math.sin(a)*q))}bare(()=>line(pts,w*.8))};curl(.86,-.16,.1,TAU*1.6,2.4);
    // Lip and teeth: the long fangs last, over the rest.
    light([p(0,.035),p(.2,.05),p(.45,.02),p(.7,.045),p(.86,.0)],w);
    const tooth=(u,wd,len,lean)=>{const q=curve([p(u-wd/2,.07),p(u-wd*.46+lean*.25,.07+len*.5),p(u+lean,.07+len),p(u+wd*.5+lean*.35,.07+len*.5),p(u+wd/2,.07)]);clear(q);line([...q,q[0]],w*.8,true);line(curve([p(u-wd*.12,.09),p(u-wd*.06+lean*.4,.07+len*.6)]),w*.4)};
    for(let i=0;i<4;i++)tooth(.055+i*.107,.1,.135,0);tooth(.78,.085,.1,.02);tooth(.69,.1,.17,.05);tooth(.55,.165,.43,.08)});
  bare(()=>{lotus(x,y-k*.87,k*.03,k*.1,8,w*.6)});
  if(arms)both((m,p)=>{const R=1.03,G=(b,u)=>p(Math.cos(b)*u*R,1.06+Math.sin(b)*u*R);const palm=curve([G(.09,1.15),G(.08,1.28),G(.2,1.42),G(.42,1.46),G(.62,1.42),G(.76,1.28),G(.75,1.15)],true);solid(palm,w);light([G(.16,1.24),G(.28,1.33),G(.44,1.35),G(.6,1.32),G(.69,1.24)],w*.7);bare(()=>{ring(...G(.42,1.26),k*.06,w*.7);dot(...G(.42,1.26),k*.022)});
  for(let i=3;i>=0;i--){const a=.18+i*.16;const f=curve([G(a-.075,1.2),G(a-.08,1.02),G(a-.055,.87),G(a+.055,.87),G(a+.08,1.02),G(a+.075,1.2)]);solid(f,w*.6);bare(()=>{line(f,w*.75);line(curve([G(a-.06,1.03),G(a,1.05),G(a+.06,1.03)]),w*.5);line(curve([G(a-.06,1.07),G(a,1.09),G(a+.06,1.07)]),w*.5)});
      const claw=curve([G(a-.045,.885),G(a-.035,.76),G(a+.03,.66),G(a+.04,.78),G(a+.045,.885)]);clear(claw);line([...claw,claw[0]],w*.8,true)}})};
/** A row of them round the edge of the cloth, pointing out of it. */
const fringe=(x0,y0,x1,y1,step,size,w)=>{const run=(ax,ay,bx,by,a)=>{const l=Math.hypot(bx-ax,by-ay),n=Math.round(l/step);for(let i=0;i<n;i++){const t=(i+.5)/n;unalom(ax+(bx-ax)*t,ay+(by-ay)*t,size*(i%2?.86:1),a,w,null,i%2?1:-1)}};run(x0,y0,x1,y0,0);run(x1,y0,x1,y1,Math.PI/2);run(x1,y1,x0,y1,Math.PI);run(x0,y1,x0,y0,-Math.PI/2)};
`;

const page = (w, h, body) => `<canvas id="c" width="${w}" height="${h}"></canvas><script>
document.fonts.load('40px Freehand',${JSON.stringify(T.namo)}).then(()=>{${PEN}\n${body}});
</script>`;

/** The long strips hung on the string: what is written down each one. */
const STRIPS = 12;

export const drawings = [
  {
    // Over the doors, across both leaves: 0.56 m by 0.74.
    name: "doors",
    file: "ink_doors",
    size: [2016, 2664],
    alpha: true,
    draw: () =>
      page(
        2016,
        2664,
        `s=5501;const M=1008;
        // The edge: spikes pointing out, then two bands of script running round, indigo and red.
        fringe(118,118,W-118,H-118,62,86,3.6);
        box(136,136,W-136,H-136,7);box(148,148,W-148,H-148,3);box(226,226,W-226,H-226,3);box(238,238,W-238,H-238,6);box(300,300,W-300,H-300,4);
        const frame=(o,size,texts)=>{along(texts[0],o+40,o,W-o-40,o,size);along(texts[1],W-o,o+40,W-o,H-o-40,size);along(texts[2],W-o-40,H-o,o+40,H-o,size);along(texts[3],o,H-o-40,o,o+40,size)};
        colour=BLUE;frame(187,52,[T.itipiso+' '+T.arahang,T.svakkhato+' '+T.itipiso,T.supatipanno+' '+T.svakkhato,T.itipiso+' '+T.supatipanno]);
        colour=RED;frame(269,40,[T.svakkhato+' '+T.supatipanno+' '+T.namo,T.itipiso+' '+T.itipiso+' '+T.namo,T.itipiso+' '+T.namo,T.svakkhato+' '+T.supatipanno+' '+T.itipiso]);colour=BLACK;
        for(const [x,y] of [[187,187],[W-187,187],[187,H-187],[W-187,H-187]]){const o=[[x-39,y-39],[x+39,y-39],[x+39,y+39],[x-39,y+39]];clear(o);box(x-39,y-39,x+39,y+39,4);ring(x,y,32,3);colour=RED;say(T.mau[(x>M?1:0)+(y>M?1:0)],x,y,50);colour=BLACK}
        // Reahu, and the moon he has.
        const k=292,Y=1034,my=Y+k*1.06,q=k*1.03;
        const moon=()=>{const o=Array.from({length:60},(_,i)=>[M+Math.cos(i/60*TAU)*q,my+Math.sin(i/60*TAU)*q]);clear(o);ring(M,my,q,8);ring(M,my,q-12,3);ring(M,my,q-72,3);ring(M,my,q-82,5);round(T.itipiso,M,my,q-42,40);
          lotus(M,my,104,q-92,12,3.5);for(let i=0;i<12;i++){const a=i/12*TAU;say(i%2?T.nums[(i*5)%9]:T.five[(i/2)%5],M+Math.cos(a)*148,my+Math.sin(a)*148,36,a+Math.PI/2)}
          ring(M,my,104,5);ring(M,my,95,2.5);colour=RED;say(T.mau[0],M,my-40,60);say(T.mau[1],M-42,my+32,60);say(T.mau[2],M+42,my+32,60);colour=BLACK;ring(M,my+2,11,3)};
        // Words under the moon, and spikes off it.
        round(T.svakkhato,M,my,q+62,40,Math.PI*.83,-Math.PI*.66);for(const o of [30,94])ring(M,my,q+o,2.8,Math.PI*.17,Math.PI*.83);
        const lines=(x,y,wd,n,step,size,from)=>{for(let i=0;i<n;i++){colour=i%3===1?BLUE:BLACK;along([T.itipiso.split(' ').slice(0,4).join(' '),T.svakkhato,T.supatipanno,T.itipiso.split(' ').slice(3).join(' ')][(i+from)%4],x-wd/2,y+i*step,x+wd/2,y+i*step,size)}colour=BLACK};
        for(const m of [-1,1]){
          // Either side of the crown: the five tied together, under spikes; then words down the edge.
          tied(M+m*478,626,106,4,T.five);[[0,-166,146],[92,-130,120],[-92,-130,120],[164,-58,104],[-164,-58,104]].forEach(([u,v,z],i)=>unalom(M+m*478+u,626+v,z,0,3.6,[...T.mau,...T.five][i],u<0?1:-1));
          for(let i=0;i<3;i++)unalom(M+m*(206+i*52),470+i*46,118-i*10,m*(.05+i*.03),3.4,null,-m);
          lines(M+m*562,806,236,3,38,26,m+1);
          const ex=M+m*642;for(const o of [-40,40])ruled(ex+o,930,ex+o,1440,3);for(let i=0;i<9;i++)cell([...T.five,...T.mau,T.five[0]][(i+(m>0?3:0))%9],ex,958+i*56,70,40);unalom(ex,920,96,0,3.4);
        }
        reahu(M,Y,k,5.5,moon);
        for(const m of [-1,1]){
          rays(M+m*566,1626,132,3.6,[...T.mau,...T.five]);
          pyramid(M+m*500,2300,9,44,3.6,T.five.join(' ')+' '+T.mau.join(' '));
          for(let i=0;i<4;i++)unalom(M+m*(676-i*8),1990+i*62-(i?0:20),86,0,3.2,null,-m);
          lines(M+m*492,1822,360,3,42,29,m+2);
          unalom(M+m*372,1724,88,m*.35,3.4,T.mau[0],m);
          for(let i=0;i<3;i++)unalom(M+m*(330-i*4),2060+i*70,78,-m*.2,3,null,m);
        }
        square(M,2002,196,4);
        colour=RED;along(T.namo,M-200,2326,M+200,2326,42);`,
      ),
  },
  {
    // On the wall at the back of the house, behind whoever sits there: a metre's round.
    name: "wall",
    file: "ink_wall",
    size: [2000, 2000],
    alpha: true,
    draw: () =>
      page(
        2000,
        2000,
        `s=5502;const M=1000;
        for(let i=0;i<48;i++){const a=i/48*TAU;unalom(M+Math.cos(a)*876,M+Math.sin(a)*876,i%4?92:138,a+Math.PI/2,4.6,null,i%2?1:-1)}
        for(const [q,w] of [[850,10],[835,4],[766,3.5],[698,4],[683,8],[478,8],[464,3.5],[412,3],[360,3.5],[346,7]])ring(M,M,q,w);
        colour=BLUE;round(T.itipiso+' '+T.svakkhato+' '+T.supatipanno+' '+T.itipiso,M,M,800,52);colour=BLACK;round([T.svakkhato,T.itipiso,T.supatipanno,T.namo].join(' '),M,M,732,52,0);
        colour=RED;round(T.itipiso+' '+T.arahang,M,M,437,38);colour=BLACK;round(T.svakkhato+' '+T.namo+' '+T.supatipanno,M,M,386,38,1);
        for(let i=0;i<24;i++){const a=i/24*TAU;flame(M+Math.cos(a)*482,M+Math.sin(a)*482,a,i%2?196:150,72,i%2?.14:-.14,4.6,i%2?RED:null);const b=a+Math.PI/24;say(i%2?T.nums[(i*4)%9]:T.five[(i/2)%5],M+Math.cos(b)*(i%2?596:628),M+Math.sin(b)*(i%2?596:628),44,b+Math.PI/2)}
        for(const t of [0,Math.PI/4]){const p=[0,1,2,3].map(i=>[M+Math.cos(t+i*Math.PI/2)*344,M+Math.sin(t+i*Math.PI/2)*344]);p.forEach((a,i)=>{const b=p[(i+1)%4];ruled(a[0],a[1],b[0],b[1],7)})}
        for(let i=0;i<8;i++){const a=i/8*TAU;say(T.five[i%5],M+Math.cos(a)*284,M+Math.sin(a)*284,58,a+Math.PI/2)}
        lotus(M,M,104,216,8,6,Math.PI/8);ring(M,M,104,8);colour=RED;ring(M,M,86,6);colour=BLACK;
        // Nothing in the middle but an eye.
        line(curve([[M-82,M],[M-40,M-42],[M,M-52],[M+40,M-42],[M+82,M],[M+40,M+38],[M,M+46],[M-40,M+38]],true),7,true);dot(M,M-3,31);bare(()=>ring(M,M-3,20,4));`,
      ),
  },
  {
    // Four squares of paper, for pasting on posts and boards: 0.15 m by 0.2 each.
    name: "papers",
    file: "ink_papers",
    size: [2400, 800],
    alpha: true,
    draw: () =>
      page(
        2400,
        800,
        `s=5503;
        const sheet=(n,f)=>{ctx.save();ctx.translate(n*600,0);box(26,26,574,774,6.5);box(37,37,563,763,2.8);f();ctx.restore()};
        sheet(0,()=>{const moon=()=>{ring(300,470+112*1.06,115,5);ring(300,470+112*1.06,104,2.5);round(T.namo+' '+T.arahang+' '+T.namo,300,589,84,34);colour=RED;say(T.mau.join(''),300,589,62);colour=BLACK};reahu(300,470,112,3.8,moon);along(T.namo+' '+T.arahang+' '+T.namo,60,734,540,734,38);colour=BLUE;along(T.itipiso.split(' ').slice(0,4).join(' '),60,74,540,74,38);colour=BLACK;along(T.svakkhato,60,118,540,118,36);for(const m of [-1,1]){for(let i=0;i<3;i++)unalom(300+m*(96+i*62),252+i*26,104,m*.06*i,3.4,i?null:T.mau[m+1],-m);for(let i=0;i<4;i++)cell(T.five[(i+m+1)%5],300+m*234,368+i*46,50,36)}});
        sheet(1,()=>{square(300,330,158,4);colour=BLUE;along(T.itipiso.split(' ').slice(0,4).join(' '),60,620,540,620,44);along(T.svakkhato,60,674,540,674,44);colour=RED;along(T.triple.join(' '),60,730,540,730,42);colour=BLACK});
        sheet(2,()=>{pyramid(300,560,9,50,4.2,T.five.join(' ')+' '+T.mau.join(' '));colour=RED;along(T.triple.join(' '),60,634,540,634,46);colour=BLACK;along(T.itipiso.split(' ').slice(0,4).join(' '),60,686,540,686,42);along(T.supatipanno,60,734,540,734,40);colour=BLUE;along(T.svakkhato,60,74,540,74,36);colour=BLACK;for(const m of [-1,1])for(let i=0;i<4;i++)unalom(300+m*(232-i*44),232+i*-6+(3-i)*40,104,0,3.6,i?null:T.mau[m+1],-m)});
        sheet(3,()=>{rays(300,318,206,4.2,[...T.mau,...T.five]);for(const q of [226,238])ring(300,318,q,q<230?3:5);for(const m of [-1,1])for(const v of [130,590])unalom(300+m*224,v,84,0,3.6,T.five[(m+v)%5],-m);colour=BLUE;along(T.svakkhato,60,640,540,640,44);colour=BLACK;along(T.namo+' '+T.namo,60,700,540,700,46)});`,
      ),
  },
  {
    // The strips on the string, 0.075 m by 0.34: written from top to bottom.
    name: "strips",
    file: "ink_strips",
    size: [STRIPS * 300, 1360],
    alpha: true,
    draw: () =>
      page(
        STRIPS * 300,
        1360,
        `s=5504;
        const strip=(n,f)=>{ctx.save();ctx.translate(n*300,0);ctx.beginPath();ctx.rect(0,0,300,1360);ctx.clip();f(150);ctx.restore()};
        const down=(list,x,y0,y1,size)=>list.forEach((t,i)=>{const y=y0+(y1-y0)*(i+.5)/list.length;say(t,x,y,Math.min(size,size*190/Math.max(1,wide(t,size))),0,.05)});
        const rails=(y0=360,y1=1290)=>{for(const o of [26,38]){ruled(o,y0,o,y1,o<30?5.5:2.5);ruled(300-o,y0,300-o,y1,o<30?5.5:2.5)}};
        const heads=[
          x=>{unalom(x,286,232,0,6.5,T.mau[0]);for(const m of [-1,1])unalom(x+m*88,306,130,m*.1,4.5,null,-m)},
          x=>reahu(x,318,74,3.4,null,false),
          x=>{ring(x,250,74,5.5);ring(x,250,62,2.5);colour=RED;say(T.mau[1],x,250,84);colour=BLACK;unalom(x,158,120,0,5);for(const m of [-1,1])unalom(x+m*94,200,104,m*.3,4,null,-m)},
          x=>pyramid(x,330,5,46,4,T.five.join(' ')),
        ];
        const bodies=[
          x=>{rails();down([...T.five,...T.mau],x,380,1170,92);colour=RED;ring(x,1228,32,5.5);say(T.mau[2],x,1228,40);colour=BLACK},
          x=>{table(48,366,3,9,68,68,4,(i,j)=>T.five[(i*3+j)%5],46);box(38,356,262,988,6);colour=BLUE;T.triple.forEach((t,i)=>say(t,x,1050+i*84,70));colour=BLACK},
          x=>{rails();down(T.itipiso.split(' '),x,372,1276,80)},
          x=>{for(let i=0;i<5;i++){const y=446+i*164;ring(x,y,70,5.5);ring(x,y,60,2.5);colour=i%2?RED:BLACK;say(T.five[i],x,y,76);colour=BLACK;for(const m of [-1,1])unalom(x+m*104,y+24,96,0,3.8,null,-m);if(i<4)ruled(x,y+70,x,y+94,5)}unalom(x,1216,104,Math.PI,5)},
          x=>{rays(x,492,128,4,[...T.mau,...T.five]);table(48,650,3,3,68,68,4,(i,j)=>T.nums[[[1,8,3],[6,4,2],[5,0,7]][j][i]],48);box(38,640,262,864,6);rails(884,1290);down(T.svakkhato.split(' ').slice(0,4),x,896,1282,72)},
          x=>{rails(360,980);down(T.svakkhato.split(' '),x,372,972,72);tied(x,1136,72,4,T.five)},
        ];
        for(let n=0;n<${STRIPS};n++)strip(n,x=>{heads[n%4](x);bodies[(n*5+(n>5?1:0))%6](x)});`,
      ),
  },
];
