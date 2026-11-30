// Episode 3 drawings: the drowned clinic's painted door signs and its papers (November
// 2026). A protectorate dispensary of the 1930s signed its rooms in French with the Khmer
// beneath, hand-painted on boards; its wards kept temperature charts at each bed, labels
// on every bottle and printed notices on the walls.
//
// Khmer text: every string is listed in KHMER below for the native-speaker and
// cultural-advisor review (Cultural Guide, section 4). Keep it to that list.

/** Every Khmer string in these drawings, with its meaning. Review: pending. */
export const KHMER = {
  women: ["បន្ទប់អ្នកជំងឺស្ត្រី", "women's ward (room of women patients), under SALLE DES FEMMES"],
  men: ["បន្ទប់អ្នកជំងឺប្រុស", "men's ward (room of men patients), under SALLE DES HOMMES"],
  pharmacy: ["ឱសថស្ថាន", "pharmacy / dispensary, under PHARMACIE"],
  consult: ["បន្ទប់ពិគ្រោះជំងឺ", "consulting room, under CONSULTATION"],
  operating: ["បន្ទប់វះកាត់", "operating room, under SALLE D'OPÉRATION"],
  baths: ["បន្ទប់ងូតទឹក", "bathing room, under BAINS"],
  waiting: ["កន្លែងរង់ចាំ", "waiting place, under ATTENTE"],
  silence: ["សូមស្ងៀមស្ងាត់", "please keep quiet, under SILENCE"],
  notice: [
    "ហាមចូលសួរសុខទុក្ខក្រោយម៉ោងប្រាំមួយល្ងាច",
    "no visiting after six in the evening (the notice board, under the French)",
  ],
};

const signs = [
  ["SALLE DES FEMMES", KHMER.women[0]],
  ["SALLE DES HOMMES", KHMER.men[0]],
  ["PHARMACIE", KHMER.pharmacy[0]],
  ["CONSULTATION", KHMER.consult[0]],
  ["SALLE D'OPÉRATION", KHMER.operating[0]],
  ["BAINS", KHMER.baths[0]],
  ["ATTENTE", KHMER.waiting[0]],
  ["SILENCE", KHMER.silence[0]],
];

// A seeded random for the canvas (the same texture every render).
const RAND = `let _s=SEED;const rnd=()=>((_s=(_s*16807)%2147483647)-1)/2147483646;`;

// Wear for a painted or paper surface: grime, foxing, flakes, a damp tide at the foot.
const WEAR = `
const wear=(ctx,x,y,w,h,amt,tide)=>{
  ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
  // Foxing: fine rust-brown specks, a few in clusters.
  for(let i=0;i<w*h/2500*amt;i++){const px=x+rnd()*w,py=y+rnd()*h,r=.4+rnd()*rnd()*2.6;
    ctx.fillStyle='rgba(110,70,35,'+(0.08+rnd()*0.25)+')';ctx.beginPath();ctx.arc(px,py,r,0,7);ctx.fill();}
  // Damp stains: soft, irregular, darker at the rim where the water dried.
  for(let i=0;i<amt;i++){const cx=x+rnd()*w,cy=y+rnd()*h,r=30+rnd()*Math.min(w,h)*.3;
    const g=ctx.createRadialGradient(cx,cy,r*.2,cx,cy,r);g.addColorStop(0,'rgba(120,90,50,.04)');
    g.addColorStop(.75,'rgba(110,80,45,.07)');g.addColorStop(.95,'rgba(90,62,32,.1)');g.addColorStop(1,'rgba(90,62,32,0)');
    ctx.fillStyle=g;ctx.beginPath();ctx.ellipse(cx,cy,r,r*(.6+rnd()*.5),rnd()*3,0,7);ctx.fill();}
  // Grime gathers at the edges.
  const e=ctx.createLinearGradient(x,0,x+w,0);e.addColorStop(0,'rgba(60,45,25,.25)');e.addColorStop(.08,'rgba(60,45,25,0)');
  e.addColorStop(.92,'rgba(60,45,25,0)');e.addColorStop(1,'rgba(60,45,25,.25)');ctx.fillStyle=e;ctx.fillRect(x,y,w,h);
  if(tide){const g=ctx.createLinearGradient(0,y+h*(1-tide),0,y+h);g.addColorStop(0,'rgba(70,52,30,0)');
    g.addColorStop(.12,'rgba(70,52,30,.45)');g.addColorStop(.18,'rgba(70,52,30,.2)');g.addColorStop(1,'rgba(50,38,22,.55)');
    ctx.fillStyle=g;ctx.fillRect(x,y,w,h);}
  ctx.restore();
};`;

export const drawings = [
  {
    // Eight painted boards, 1024 x 256 each, two columns of four.
    name: "clinic_signs",
    file: "T_ep3_clinic_signs_BC",
    size: [2048, 1024],
    draw: () => `<canvas id="c" width="2048" height="1024"></canvas><script>
    Promise.all([document.fonts.load('80px Preahvihear'),document.fonts.load('80px PatrickHand')]).then(()=>{
      const ctx=document.getElementById('c').getContext('2d');
      const SEED=1931;${RAND}${WEAR}
      const signs=${JSON.stringify(signs)};
      signs.forEach(([fr,km],i)=>{
        const x=(i%2)*1024,y=Math.floor(i/2)*256;
        // Cream paint over teak boards, the grain and two board joints showing through.
        ctx.fillStyle='#b9ad8c';ctx.fillRect(x,y,1024,256);
        for(let k=0;k<160;k++){ctx.strokeStyle='rgba(90,70,45,'+(0.04+rnd()*0.08)+')';ctx.lineWidth=1+rnd()*2;
          const yy=y+rnd()*256;ctx.beginPath();ctx.moveTo(x,yy);ctx.bezierCurveTo(x+300,yy+rnd()*6-3,x+700,yy+rnd()*6-3,x+1024,yy+rnd()*4-2);ctx.stroke();}
        ctx.fillStyle='rgba(40,28,16,.55)';ctx.fillRect(x,y+84,1024,3);ctx.fillRect(x,y+170,1024,3);
        // A dark green border line, then the lettering in the same green.
        ctx.strokeStyle='#1f3a2c';ctx.lineWidth=7;ctx.strokeRect(x+22,y+20,980,216);
        ctx.fillStyle='#1f3a2c';ctx.textAlign='center';ctx.textBaseline='middle';
        let size=92;ctx.font='bold '+size+'px Georgia, "Times New Roman", serif';
        while(ctx.measureText(fr).width>900){size-=4;ctx.font='bold '+size+'px Georgia, "Times New Roman", serif';}
        ctx.fillText(fr,x+512,y+92);
        ctx.font='58px Preahvihear';ctx.fillText(km,x+512,y+180);
        // The paint has crazed and flaked, worst at the bottom edge where the damp got in.
        wear(ctx,x,y,1024,256,1.6,.18);
        for(let k=0;k<140;k++){const fx=x+rnd()*1024,fy=y+(rnd()<.55?215+rnd()*41:(rnd()<.5?84+rnd()*10:170+rnd()*10)),n=5+(rnd()*4|0),rr=2+rnd()*rnd()*16;
          ctx.beginPath();for(let j=0;j<n;j++){const a=j/n*6.283,q=rr*(.5+rnd()*.7);ctx[j?'lineTo':'moveTo'](fx+Math.cos(a)*q*1.8,fy+Math.sin(a)*q*.7);}ctx.closePath();
          ctx.fillStyle='rgba('+(95+rnd()*25|0)+','+(82+rnd()*20|0)+','+(64+rnd()*15|0)+',.95)';ctx.fill();ctx.strokeStyle='rgba(40,30,18,.6)';ctx.lineWidth=1.2;ctx.stroke();}
      });
      document.title='done';
    });</script>`,
  },
  {
    // Sixteen 512 x 512 papers: temperature charts (0-5), printed notices (6-7), an eye
    // chart (8), bottle labels (9-10), case notes in pen (11-13), a calendar page (14),
    // a blank yellowed sheet (15).
    name: "clinic_papers",
    file: "T_ep3_clinic_papers_BC",
    size: [2048, 2048],
    draw: () => `<canvas id="c" width="2048" height="2048"></canvas><script>
    Promise.all([document.fonts.load('40px Preahvihear'),document.fonts.load('40px PatrickHand')]).then(()=>{
      const ctx=document.getElementById('c').getContext('2d');
      const SEED=1932;${RAND}${WEAR}
      const paper=(x,y,tone)=>{ctx.fillStyle=tone;ctx.fillRect(x,y,512,512);
        for(let k=0;k<400;k++){ctx.fillStyle='rgba(120,95,60,'+(rnd()*0.06)+')';ctx.fillRect(x+rnd()*512,y+rnd()*512,1+rnd()*30,1+rnd()*3);}};
      const pen=(ink,w)=>{ctx.strokeStyle=ink;ctx.fillStyle=ink;ctx.lineWidth=w;};
      const hand=(t,x,y,s,ink)=>{ctx.font=s+'px PatrickHand';ctx.fillStyle=ink||'#1d2438';ctx.textAlign='left';ctx.fillText(t,x,y);};
      const type=(t,x,y,s,al)=>{ctx.font=s+'px "Courier New", monospace';ctx.fillStyle='#262320';ctx.textAlign=al||'left';ctx.fillText(t,x,y);};
      const names=['Mme Sok Chan','Kim Srey','Nhem Sophea','Chea Bopha','Pen Sokha','Ouk Mealea'];
      for(let i=0;i<16;i++){
        const x=(i%4)*512,y=Math.floor(i/4)*512;
        paper(x,y,i===15?'#bfae84':(i===8?'#d8d2bf':'#cfc5a6'));ctx.save();ctx.beginPath();ctx.rect(x+4,y+4,504,504);ctx.clip();
        if(i<6){
          // Feuille de température: printed grid in red, a pencil zigzag across the days.
          type('FEUILLE DE TEMPÉRATURE',x+256,y+42,26,'center');hand(names[i],x+60,y+86,30);
          pen('rgba(170,60,50,.6)',1);for(let k=0;k<=14;k++){ctx.beginPath();ctx.moveTo(x+50+k*29,y+110);ctx.lineTo(x+50+k*29,y+470);ctx.stroke();}
          for(let k=0;k<=12;k++){ctx.beginPath();ctx.moveTo(x+50,y+110+k*30);ctx.lineTo(x+456,y+110+k*30);ctx.stroke();}
          ctx.font='14px "Courier New"';ctx.fillStyle='rgba(150,50,40,.8)';for(let k=0;k<7;k++)ctx.fillText(String(41-k),x+22,y+114+k*60);
          pen('#2a2a33',3);ctx.beginPath();let t=37+rnd();for(let k=0;k<=13;k++){t=Math.min(41,Math.max(36.2,t+(rnd()-.35)*1.4+(k>8&&i<3?.5:0)));
            const py=y+110+(41-t)*60;k?ctx.lineTo(x+50+k*29,py):ctx.moveTo(x+50,py);}ctx.stroke();
          if(i<3)hand('†',x+430,y+150,48,'#3a1a16');
        } else if(i<8){
          type('AVIS',x+256,y+70,44,'center');pen('#262320',2);ctx.beginPath();ctx.moveTo(x+150,y+86);ctx.lineTo(x+362,y+86);ctx.stroke();
          const lines=i===6?['Les visites sont interdites','après six heures du soir.','','Il est défendu de cracher','dans les salles.']
            :['Tout malade doit présenter','sa carte au guichet.','','Le médecin consulte le matin','de sept à onze heures.'];
          lines.forEach((l,k)=>type(l,x+50,y+150+k*34,22));
          if(i===6){ctx.font='26px Preahvihear';ctx.fillStyle='#262320';ctx.textAlign='left';ctx.fillText(${JSON.stringify(KHMER.notice[0])},x+40,y+360);}
          type('Le Médecin-Chef',x+300,y+450,18);
        } else if(i===8){
          // Echelle optométrique: rows of letters getting smaller.
          const rows=['E','F P','T O Z','L P E D','P E C F D','E D F C Z P','F E L O P Z D','D E F P O T E C'];
          rows.forEach((r,k)=>{const s=Math.max(12,86-k*11);ctx.font='bold '+s+'px Arial, sans-serif';ctx.fillStyle='#141414';ctx.textAlign='center';
            ctx.fillText(r.split(' ').join('  '),x+256,y+90+k*52-(k>3?(k-3)*4:0));});
        } else if(i<11){
          // Bottle labels: four to a sheet, the drug's name in Latin, a dose in pen.
          const drugs=i===9?['QUININE','EMETINE','TINCT. IODI','MORPHINE']:['ACIDE BORIQUE','CHLORAL','ARSENIC','ÉTHER'];
          drugs.forEach((d,k)=>{const lx=x+(k%2)*256,ly=y+Math.floor(k/2)*256;ctx.fillStyle=k===3&&i===10?'#c9a64a':'#e2dcc6';
            ctx.fillRect(lx+12,ly+12,232,232);pen(d==='ARSENIC'||d==='MORPHINE'?'#8a1d18':'#1d2a5a',4);ctx.strokeRect(lx+24,ly+24,208,208);
            ctx.font='bold 26px Georgia, serif';ctx.textAlign='center';ctx.fillText(d,lx+128,ly+100);
            if(d==='ARSENIC'||d==='MORPHINE'){ctx.font='bold 20px Georgia';ctx.fillText('POISON',lx+128,ly+140);}
            hand('0,'+(1+k)+' gr.',lx+80,ly+200,28);});
        } else if(i<14){
          // Case notes in iron-gall ink, faded brown, a date at the head.
          hand(['12 mars 1931','3 avril 1931','19 mai 1931'][i-11],x+300,y+56,28,'#4a2c1a');
          for(let k=0;k<12;k++){let px=x+40+rnd()*20;const py=y+110+k*31;ctx.font='24px PatrickHand';ctx.fillStyle='rgba(60,38,24,.85)';
            const words=['fièvre','toux','pouls','faible','accouchement','hémorragie','repos','quinine','enfant','nuit','délire','mieux','pire','eau'];
            while(px<x+400){const wd=words[(rnd()*words.length)|0];ctx.fillText(wd,px,py);px+=ctx.measureText(wd).width+10+rnd()*8;}}
        } else if(i===14){
          type('1932',x+256,y+90,64,'center');type('AVRIL',x+256,y+150,36,'center');
          for(let k=0;k<30;k++){const cx=x+70+(k%7)*62,cy=y+210+Math.floor(k/7)*58;type(String(k+1),cx,cy,24,'center');}
          pen('#7a1a14',3);ctx.beginPath();ctx.arc(x+70+5*62,y+210+2*58-8,22,0,7);ctx.stroke();
        }
        ctx.restore();wear(ctx,x,y,512,512,i===15?3:1.6,i%3===0?.22:0);
      }
      document.title='done';
    });</script>`,
  },
];
