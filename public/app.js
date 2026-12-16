const $=id=>document.getElementById(id),cv=$('face'),ctx=cv.getContext('2d'),img=new Image(),sheet=new Image(),synth=window.speechSynthesis,R=window.SpeechRecognition||window.webkitSpeechRecognition;
let mode='idle',auto=false,rec=null,restart,commit,epoch=0,controller,history=[],lastResult=0,cadence=640,speech=null,mood='인자함',action='정면 응시',level=0,round=0,lastDraw=0,tilt=0,nod=0,headYaw=0,lastActivity=performance.now(),watch;
let agreed=false,sheetReady=false,actionUntil=0,actionPulse=0;
let vowelType='A';

// 시트 레퍼런스(sejong-sheet.jpg) 컷 좌표
const SHEET_POSES={
  '기쁨':{sx:.08,sy:.22,sw:.08,sh:.12},
  '슬픔':{sx:.08,sy:.35,sw:.08,sh:.12},
  '놀람':{sx:.08,sy:.61,sw:.08,sh:.12},
  '호기심':{sx:.08,sy:.84,sw:.08,sh:.14},
  '집중':{sx:.08,sy:.48,sw:.08,sh:.12},
  '앞으로 다가오며 확대':{sx:.01,sy:.84,sw:.15,sh:.15},
  '팔짱을 끼고 관찰':{sx:.17,sy:.84,sw:.15,sh:.15},
  '뒤로 물러서며 방어':{sx:.33,sy:.84,sw:.15,sh:.15},
  '화면 아래로 숨기':{sx:.49,sy:.84,sw:.15,sh:.15},
  '손 흔들기':{sx:.65,sy:.84,sw:.16,sh:.15},
  '손가락 하트':{sx:.82,sy:.84,sw:.17,sh:.15},
  '고개 끄덕임':{sx:.08,sy:.22,sw:.08,sh:.12},
  '주변 두리번':{sx:.74,sy:.22,sw:.08,sh:.12}
};

window.setAgreed=v=>{
  agreed=Boolean(v);
  if($('adult'))$('adult').checked=agreed;
  window.dispatchEvent(new CustomEvent('sejong:consent',{detail:{agreed}}));
};
const isAgreed=()=>agreed;

function summarize(t){
  const clean=(t||'').replace(/\s+/g,' ').trim();
  if(!clean)return '';
  const first=clean.split(/(?<=[.!?…。！？])\s+/)[0]||clean;
  return first.length>62?first.slice(0,61)+'…':first;
}
function setSummary(t){
  const s=summarize(t);
  if(s&&$('summaryText'))$('summaryText').textContent=s;
}
const sayStatus=t=>{$('status').textContent=t;setSummary(t)},now=()=>performance.now(),clip=(x,a,b)=>Math.max(a,Math.min(b,x));
function line(w,t){
  let p=document.createElement('p'),b=document.createElement('b');
  b.textContent=w+'\u3000';
  p.append(b,document.createTextNode(t));
  $('log').append(p);
  $('log').scrollTop=$('log').scrollHeight;
}
function updateToneBadge(){
  if($('tone'))$('tone').textContent=`${mood} · ${action}`;
}

img.onload=()=>requestAnimationFrame(draw);
img.onerror=()=>{$('photo').textContent='배포 폴더에 portrait.jpg를 넣어 주세요.';setSummary('portrait.jpg 파일을 확인해 주세요.')};
img.src='portrait.jpg';

sheet.onload=()=>{sheetReady=true};
sheet.onerror=()=>{sheetReady=false};
sheet.src='sejong-sheet.jpg';

function analyzeExpression(s,contextText=''){
  const txt=`${s||''} ${contextText||''}`;
  let nextMood='인자함';
  let nextAction='정면 응시';

  if(/안녕|반갑|만나서|어서\s*오|환영|잘\s*지냈|hello|hi|hola|bonjour|salom/i.test(txt)){
    nextAction='손 흔들기';
    nextMood='기쁨';
  }else if(/사랑|고마|감사|응원|좋아해|하트|따뜻|사랑스럽|love|thank/i.test(txt)){
    nextAction='손가락 하트';
    nextMood='기쁨';
  }else if(/숨바꼭질|부끄|쑥스러|살짝|몰래|숨기|peek|shy/i.test(txt)){
    nextAction='화면 아래로 숨기';
    nextMood='호기심';
  }else if(/조심|위험|주의|방어|물러서|피해|걱정|조심스러/i.test(txt)){
    nextAction='뒤로 물러서며 방어';
    nextMood='집중';
  }else if(/자세히|살펴|관찰|분석|비교|원리|창제|과학|왜\s*그럴|어떻게\s*만들/i.test(txt)){
    nextAction='팔짱을 끼고 관찰';
    nextMood='호기심';
  }else if(/가까이|자세히\s*보|이리\s*와|중요한\s*이야기|동화|옛날옛적/i.test(txt)){
    nextAction='앞으로 다가오며 확대';
    nextMood='호기심';
  }else if(/두리번|어디\s*있|둘러보|사방/i.test(txt)){
    nextAction='주변 두리번';
    nextMood='호기심';
  }

  if(/놀랍|정말[!?]|세상에|깜짝|뜻밖|어머|와[!?]|wow|amazing/i.test(txt)){
    nextMood='놀람';
    if(nextAction==='정면 응시')nextAction='앞으로 다가오며 확대';
  }else if(/슬프|눈물|아픔|그리움|이별|안타깝|불쌍|sad|cry/i.test(txt)){
    nextMood='슬픔';
    if(nextAction==='정면 응시')nextAction='고개 끄덕임';
  }else if(/화나|분노|억울|참을\s*수|꾸짖|단호/i.test(txt)){
    nextMood='분노';
    if(nextAction==='정면 응시')nextAction='팔짱을 끼고 관찰';
  }else if(/혼란|헷갈|모르겠|복잡|의문|통역|번역/i.test(txt)){
    nextMood='혼란';
    if(nextAction==='정면 응시')nextAction='주변 두리번';
  }else if(/궁금|호기심|신기|알아보|\?/.test(txt)){
    nextMood='호기심';
  }else if(/기쁘|기뻐|반가|좋[아겠은]|축하|멋|즐거|행복|잘했|우수|훌륭/i.test(txt)){
    nextMood='기쁨';
  }else if(/진지|깊이|생각|훈민정음|백성|철학|배움|설명/i.test(txt)){
    nextMood='집중';
  }

  return {mood:nextMood,action:nextAction};
}

function applyExpression(s,contextText='',durationMs=4200){
  const res=analyzeExpression(s,contextText);
  mood=res.mood;
  action=res.action;
  actionUntil=now()+durationMs;
  actionPulse=1;
  updateToneBadge();
}

function drawActionOverlay(t,yawNorm){
  if(!sheetReady||!sheet.naturalWidth||action==='정면 응시'||now()>actionUntil)return;
  const pose=SHEET_POSES[action];
  if(!pose)return;
  const sw=sheet.naturalWidth*pose.sw,sh=sheet.naturalHeight*pose.sh;
  const sx=sheet.naturalWidth*pose.sx,sy=sheet.naturalHeight*pose.sy;
  const remain=Math.max(0,(actionUntil-now())/900);
  const alpha=Math.min(0.92,remain)*0.88;
  if(alpha<=0.02)return;

  ctx.save();
  ctx.globalAlpha=alpha;
  const bob=Math.sin(t/260)*6;
  const scaleBoost=action==='앞으로 다가오며 확대'?1.14:action==='뒤로 물러서며 방어'?0.88:1;
  const w=270*scaleBoost,h=270*scaleBoost;
  const dx=740+yawNorm*12,dy=680+bob;
  ctx.strokeStyle='rgba(255,250,240,0.85)';
  ctx.lineWidth=4;
  ctx.beginPath();
  ctx.roundRect(dx-3,dy-3,w+6,h+6,14);
  ctx.stroke();
  ctx.drawImage(sheet,sx,sy,sw,sh,dx,dy,w,h);
  ctx.restore();
}

function draw(t){
  requestAnimationFrame(draw);
  if(document.hidden||t-lastDraw<32)return;
  lastDraw=t;

  if(action!=='정면 응시'&&now()>actionUntil){
    action='정면 응시';
    if(mood==='놀람'||mood==='혼란')mood='인자함';
    updateToneBadge();
  }
  actionPulse+=(0-actionPulse)*.08;

  let a=0,o=0;
  if(speech){
    lastActivity=t;
    let f=speech.at+(t-speech.time)/speech.ms,i=Math.floor(f),ch=speech.text[i]||'',c=ch.charCodeAt(0)-44032,v=Math.floor(c/28)%21;
    if(ch.trim()&&!/[.,!?…\s]/.test(ch)){
      let baseAmp=(c>=0&&c<11172?([0,2,4,6].includes(v)?1:[8,12,13,17].includes(v)?.72:.46):.52);
      let env=0.22+0.78*(Math.sin(Math.PI*((f-i)%1))**0.72);
      a=baseAmp*env;
      if([0,1,2,3].includes(v))vowelType='A';
      else if([4,5,6,7,20].includes(v))vowelType='IE';
      else if([8,9,10,11,12].includes(v))vowelType='O';
      else vowelType='U';
      o=(vowelType==='O'||vowelType==='U')?.75:(vowelType==='IE'?-0.3:0.06);
    }else{
      a=0.05;
    }
  }
  if(window.liveMeter){
    a=window.liveMeter();
    o=a*.38;
    if(a>.03)lastActivity=t;
  }

  level+=(a-level)*.55;
  round+=(o-round)*.36;

  const g=window.seraEyes;
  const hasTarget=Boolean(g&&(g.detected!==false)&&(typeof g.tx==='number'||typeof g.x==='number'||typeof g.eyeX==='number'));

  let lookX=0,lookY=0,eyeLookX=0,eyeLookY=0,pitch=0;
  if(g){
    if(typeof g.x!=='number')g.x=0;
    if(typeof g.y!=='number')g.y=0;
    if(typeof g.ex!=='number')g.ex=0;
    if(typeof g.ey!=='number')g.ey=0;
    if(typeof g.pitch!=='number')g.pitch=0;
    if(typeof g.head!=='number')g.head=0;
    let tx=(typeof g.tx==='number')?g.tx:g.x;
    let ty=(typeof g.ty==='number')?g.ty:g.y;
    let rawEx=(typeof g.eyeX==='number')?g.eyeX:(typeof g.ex_t==='number')?g.ex_t:tx;
    let rawEy=(typeof g.eyeY==='number')?g.eyeY:(typeof g.ey_t==='number')?g.ey_t:ty;
    let tp=(typeof g.tpitch==='number')?g.tpitch:g.pitch;
    if(Math.abs(tx)>1.5)tx=tx/512-1;
    if(Math.abs(ty)>1.5)ty=ty/512-1;
    if(Math.abs(rawEx)>1.5)rawEx=rawEx/512-1;
    if(Math.abs(rawEy)>1.5)rawEy=rawEy/512-1;
    if(hasTarget){
      g.x+=(clip(tx,-1,1)-g.x)*.245;
      g.y+=(clip(ty,-1,1)-g.y)*.245;
      g.ex+=(clip(rawEx,-1,1)-g.ex)*.26;
      g.ey+=(clip(rawEy,-1,1)-g.ey)*.26;
      g.pitch+=(clip(tp,-1,1)-g.pitch)*.196;
      g.head+=(g.x-g.head)*.084;
    }else{
      g.x+=(0-g.x)*.112;
      g.y+=(0-g.y)*.112;
      g.ex+=(0-g.ex)*.12;
      g.ey+=(0-g.ey)*.12;
      g.pitch+=(0-g.pitch)*.112;
      g.head+=(0-g.head)*.056;
    }
    lookX=clip(g.x*1.45,-1,1);
    lookY=clip(g.y*1.45,-1,1);
    eyeLookX=clip(g.ex*1.5,-1,1);
    eyeLookY=clip(g.ey*1.5,-1,1);
    pitch=clip(g.pitch*1.35,-1,1);
  }

  let expressive=speech!=null||Boolean(window.liveMeter&&a>.025)||action!=='정면 응시';
  let joy=expressive&&mood==='기쁨';
  let soft=expressive&&(mood==='공감'||mood==='인자함');
  let wow=expressive&&mood==='놀람';
  let qn=expressive&&(mood==='호기심'||mood==='혼란');
  let sry=expressive&&(mood==='슬픔'||mood==='분노');
  let breath=Math.sin(t/1550)*.75+Math.sin(t/4100)*.25;
  let microTilt=hasTarget?0:(expressive?Math.sin(t/780)*.008:0);
  let microNod=expressive?(Math.sin(t/500)*.014+a*.014):0;
  let moodTilt=hasTarget?0:(joy?Math.sin(t/520)*.014:wow?-.014:soft?.01:qn?Math.cos(t/640)*.016:0);
  let moodNod=joy?-0.015:wow?-0.026:soft?.022:qn?-0.012:sry?.028:0;
  if (draw.lastAction !== action) {
    draw.lastAction = action;
    draw.motionStart = t;
  }

  const motionAge = (t - draw.motionStart) / 1000;
  const motionFade = clip((actionUntil - t) / 450, 0, 1);
  const motion = matchMedia('(prefers-reduced-motion: reduce)').matches
    ? 0 : Math.min(1, motionAge * 4) * motionFade;
  const explaining = action === '고개 끄덕임' || action === '팔짱을 끼고 관찰';

  let actionYawOffset = action === '주변 두리번'
    ? Math.sin(motionAge * 5) * 18 * motion : 0;
  let actionZoom = (action === '앞으로 다가오며 확대' ? .085
    : action === '뒤로 물러서며 방어' ? -.045 : 0) * motion;
  let actionDropY = (action === '화면 아래로 숨기' ? 72
    : explaining ? 16 * (1 - Math.cos(motionAge * 8)) / 2 : 0) * motion;

  let targetTurnX=hasTarget?(lookX*56 + (g?g.head*18:0) + actionYawOffset):(lookX*28 + actionYawOffset);
  headYaw+=(targetTurnX-headYaw)*.065;
  let headTurnX=headYaw;
  let targetTilt=(soft?-.016:joy?.015:wow?.009:qn?.02:sry?-.014:0)-lookX*.065+microTilt+moodTilt;
  let targetNod=(soft?.026:qn?-.018:sry?.028:0)+pitch*.065+microNod+moodNod;

  tilt+=(targetTilt-tilt)*.055;
  nod+=(targetNod-nod)*.055;

  ctx.setTransform(.75,0,0,.75,0,0);
  ctx.translate(512,620);
  ctx.translate(headTurnX*.65,nod*160+lookY*18+actionDropY);
  ctx.rotate(tilt);
  ctx.scale(1.02+actionZoom+breath*.0008,1.02+actionZoom+breath*.0018);
  ctx.translate(-512,-620+breath+(expressive?Math.sin(t/(soft?560:330))*2.2:0));

  let W=img.naturalWidth/1024,H=img.naturalHeight/1024;
  ctx.drawImage(img,0,0,img.naturalWidth,img.naturalHeight,0,0,1024,1024);
  let yawNorm=clip(headTurnX/46,-0.75,0.75);
  if(Math.abs(yawNorm)>0.01){
    for(let sx=276;sx<748;sx+=4){
      let nx=(sx-512)/236;
      let persp=1 - yawNorm*nx*0.14;
      let dx=512 + (sx-512)*persp + yawNorm*18*(1 - nx*nx*0.55);
      let dw=4.1*persp;
      ctx.drawImage(img,sx*W,280*H,4.1*W,540*H,dx,280,dw,540);
    }
  }

  // 세종대왕 광대·턱선 근육 움직임 보정 (1024x1024 기준)
  let exprAmp=expressive?1:.65;
  let cheekLift=(joy?-4.6:wow?-3.0:soft?2.0:sry?2.5:0)*exprAmp;
  let cheekPullX=(joy?2.4:wow?-1.2:soft?-0.8:0)*exprAmp;
  let jawShiftY=(joy?-1.8:wow?3.4:soft?1.4:sry?2.2:0)*exprAmp;
  for(let side of [-1,1]){
    let cx=512+side*96;
    for(let mx=cx-44;mx<cx+44;mx+=4){
      let mw=Math.cos((mx-cx)/44*Math.PI/2)**2;
      let pulse=0.75+0.25*Math.sin(t/520+side);
      let mdy=cheekLift*mw*pulse;
      let mdx=side*cheekPullX*mw*pulse;
      if(Math.abs(mdy)>0.15||Math.abs(mdx)>0.15){
        ctx.drawImage(img,mx*W,475*H,4.3*W,85*H,mx+yawNorm*11+mdx,475+mdy,4.3,85);
      }
    }
  }
  if(Math.abs(jawShiftY)>0.2){
    for(let jx=448;jx<576;jx+=4){
      let jw=Math.cos((jx-512)/64*Math.PI/2)**2;
      let jdy=jawShiftY*jw;
      ctx.drawImage(img,jx*W,582*H,4.3*W,115*H,jx+yawNorm*10,582+jdy,4.3,115);
    }
  }

  // 세종대왕 입술 중심선(seam: 556, 가로 476~548, 세로 545~578) 립싱크 좌표 반영
  let mouthLift=(joy?-3.6:wow?2.8:soft?1.2:0);
  let smileBoost=joy?(1.18+Math.max(0,Math.sin(t/450))*.15):wow?1.28:soft?.92:1.0;
  for(let x=476;x<548;x+=2){
    let d=(x-512)/36,k=Math.max(0,1-d*d);
    let seam=556+1.5*Math.cos(d*2.5)+mouthLift*k;
    let heightMult=((vowelType==='A')?1.06:(vowelType==='IE')?.56:(vowelType==='O')?.94:.74)*smileBoost;
    let widthMult=(joy?1.12:wow?.92:(vowelType==='IE')?1.05:(vowelType==='U'||vowelType==='O')?.86:1.0);
    let openH=level*13.5*k*heightMult+(wow&&expressive?2.8*k:0);
    let up=seam-openH*0.36-(joy?2.2:wow?1.8:0)*k;
    let down=seam+openH*0.66+(joy?1.4:wow?2.0:0)*k;
    let dx=512+(x-512)*widthMult-round*1.4*d*k+yawNorm*14;
    let ww=2.25*widthMult;

    ctx.drawImage(img,x*W,545*H,2.2*W,(seam-545)*H,dx,545+mouthLift*.4,ww,Math.max(0,up-(545+mouthLift*.4)));
    if(down-up>0.6){
      ctx.fillStyle='#3b151c';
      ctx.fillRect(dx,up,ww,down-up);
      if(level>0.62&&k>0.38){
        ctx.fillStyle='#78323d';
        ctx.fillRect(dx,up,ww,(down-up)*0.18);
      }
    }
    ctx.drawImage(img,x*W,seam*H,2.2*W,(578-seam)*H,dx,down,ww,Math.max(0,578-down));
  }

  // 세종대왕 눈·눈썹 좌표(y: 404~468, 중심 x: 454 / 570) 반영
  let moodBrow=joy?-3.6:wow?-9.5:soft?4.0:0;
  for(let cx of [454,570])for(let x=cx-46;x<cx+46;x+=3){
    let w=Math.cos((x-cx)/46*Math.PI/2)**2;
    let isLeftEye=cx===454;
    let qnOffset=qn?(isLeftEye?-5:-2.0):0;
    let sryOffset=sry?(w>.5?-3.5:1.2):0;
    let dy=w*(wow?-5.5:soft?-2.0:joy?-1.2:qnOffset+sryOffset)+moodBrow*w;
    if(dy!==0){
      ctx.drawImage(img,x*W,404*H,3.4*W,34*H,x+yawNorm*13,404,3.4,34+dy);
      ctx.drawImage(img,x*W,438*H,3.4*W,26*H,x+yawNorm*13,438+dy,3.4,26-dy);
    }
  }

  if(g&&g.atlas&&g.atlas.naturalWidth){
    let ix=Math.max(-8,Math.min(8,Math.round(8*eyeLookX)));
    let iy=Math.max(-4,Math.min(4,Math.round(4*eyeLookY)));
    ctx.drawImage(g.atlas,(ix+8)*301,(iy+4)*57,301,57,361+yawNorm*14,424,301,57);
  }

if (action === '손 흔들기' && motion > 0) {
    if (!draw.waveArt) {
      draw.waveArt = new Image();
      draw.waveArt.src = '/sejong-gestures.jpg';
    }

    if (draw.waveArt.naturalWidth && !draw.waveLayer) {
      // 원본 제스처 시트에서 손과 소매만 분리합니다.
      const layer = document.createElement('canvas');
      layer.width = 1077;
      layer.height = 976;
      const arm = layer.getContext('2d');

      arm.drawImage(draw.waveArt, 0, 0, 1077, 976);
      arm.globalCompositeOperation = 'destination-in';

      const fade = arm.createLinearGradient(0, 868, 0, 927);
      fade.addColorStop(0, '#fff');
      fade.addColorStop(1, 'transparent');
      arm.fillStyle = fade;
      arm.beginPath();

      const outline = [
        [379, 764], [381, 746], [389, 739], [397, 750],
        [399, 727], [406, 725], [411, 740], [413, 718],
        [420, 717], [424, 742], [426, 719], [434, 723],
        [436, 748], [438, 732], [445, 736], [446, 770],
        [454, 762], [462, 764], [459, 775], [444, 802],
        [447, 834], [436, 880], [421, 922], [383, 924],
        [373, 880], [375, 834], [387, 806], [387, 793],
        [381, 780]
      ];

      arm.moveTo(...outline[0]);
      for (const point of outline.slice(1)) arm.lineTo(...point);
      arm.closePath();
      arm.fill();
      draw.waveLayer = layer;
    }

    if (draw.waveLayer) {
      const smooth = x => { x = clip(x, 0, 1); return x * x * (3 - 2 * x); };
      const up = smooth(motionAge / .65)
        * smooth((Math.min(actionUntil, draw.motionStart + 2050) - t) / 580);
      const sway = Math.sin(Math.max(0, motionAge - .55) * 13)
        * .11 * smooth((motionAge - .45) / .35) * up;

      ctx.save();
      ctx.translate(240 + yawNorm * 10, 1010 + (1 - up) * 380);
      ctx.rotate(-.50 * (1 - up) + sway);
      ctx.scale(2.15, 2.15);
      ctx.drawImage(draw.waveLayer, -410, -911);
      ctx.restore();
    }
  }
}

function endRec(){clearTimeout(restart);clearTimeout(commit);if(rec){let r=rec;rec=null;r.onresult=r.onend=r.onerror=null;try{r.abort()}catch{}}}
function halt(){epoch++;endRec();clearTimeout(watch);auto=false;controller?.abort();speech=null;mode='idle';synth?.cancel();$('mic').textContent='음성 대화 시작';mood='인자함';action='정면 응시';updateToneBadge();sayStatus('대화를 멈췄습니다.')}
function again(delay){clearTimeout(restart);if(auto)restart=setTimeout(listen,delay)}
function deadline(s){let open=/(그런데|그리고|그래서|음|어|저기|하면|지만|는데|하고|다가|,|…)$/.test(s),done=/[.!?。！？]$|(?:요|니다|까요|어요)$/.test(s);return Math.round(clip(cadence*.65+(open?1650:done?350:850),650,2900))}
function listen(){if(!auto||rec||mode!=='idle')return;let r=rec=new R();r.lang='ko-KR';r.interimResults=true;r.continuous=true;let base=$('entry').value.trim();sayStatus('듣고 있습니다…');r.onspeechstart=()=>{lastActivity=now();if(rec===r)clearTimeout(commit)};r.onresult=e=>{if(rec!==r)return;let text=Array.from(e.results,z=>z[0].transcript).join(' ').trim(),s=(base+' '+text).trim().slice(0,1000);$('entry').value=s;setSummary(`듣는 중: ${s}`);let t=now(),gap=t-lastResult;if(gap>150&&gap<2500)cadence=.78*cadence+.22*gap;lastResult=t;clearTimeout(commit);if(s)commit=setTimeout(()=>send(s),deadline(s)+(e.results[e.results.length-1].isFinal?0:550))};r.onerror=e=>{if(e.error==='no-speech'||e.error==='aborted')return;halt();sayStatus('마이크를 사용할 수 없습니다. 권한을 확인하거나 글로 입력해 주세요.')};r.onend=()=>{if(rec!==r)return;rec=null;again(220)};try{r.start()}catch{halt();sayStatus('마이크를 시작할 수 없습니다. 글로 입력할 수 있습니다.')}}
function feeling(s){
  return analyzeExpression(s).mood;
}
function pickElderKoVoice(){
  if(!synth||!synth.getVoices)return null;
  const voices=synth.getVoices().filter(v=>/ko/i.test(v.lang||''));
  if(!voices.length)return null;
  const elderMaleHints=/elder|senior|grand|grandfather|old|inhyeok|hyunsu|junho|minho|male|man|남|남성|할아버지|노인|sejong/i;
  const femaleHints=/female|woman|girl|seon|yuna|sun-hi|sunhi|sora|jiyeon|minji|heami|nara|다은|서연|유나|지연|민지|소라|선희|여|여성/i;
  return voices.find(v=>elderMaleHints.test(v.name||''))
    || voices.find(v=>!femaleHints.test(v.name||''))
    || voices[0];
}
if(synth&&synth.addEventListener){synth.addEventListener('voiceschanged',()=>pickElderKoVoice());}

let speed=172;
function speak(text){endRec();mode='talk';let id=epoch,parts=text.match(/[^.!?。！？\n]+[.!?。！？]*|[.!?。！？]+/g)||[text],idx=0;
function finish(failed){if(id!==epoch)return;clearTimeout(watch);speech=null;mode='idle';mood='인자함';action='정면 응시';updateToneBadge();sayStatus(failed?'낭독할 수 없어 글로 표시했습니다.':'대답을 마쳤습니다.');again(clip(cadence*.45+120,320,850))}
function next(){if(id!==epoch)return;if(idx>=parts.length)return finish(false);let s=parts[idx++].trim();if(!s)return next();if(!synth)return finish(true);let u=new SpeechSynthesisUtterance(s),start=0;u.lang='ko-KR';u.voice=pickElderKoVoice();applyExpression(s,text,Math.max(2600,s.length*140));u.rate=mood==='집중'?.84:.88;u.pitch=(mood==='놀람'?.86:.78);
u.onstart=()=>{if(id!==epoch)return;start=now();lastActivity=start;speech={text:s,at:0,time:start,ms:speed};applyExpression(s,text,Math.max(2800,s.length*150));sayStatus('세종대왕이 말하고 있습니다.')};
u.onboundary=e=>{if(id===epoch&&speech&&e.name!=='sentence'){speech.at=e.charIndex;speech.time=now()}};
u.onend=()=>{if(id!==epoch)return;clearTimeout(watch);if(start&&s.length>3)speed=clip(.65*speed+.35*(now()-start)/s.length,90,280);speech=null;next()};
u.onerror=()=>finish(true);
watch=setTimeout(()=>{if(id!==epoch)return;u.onend=u.onerror=u.onstart=u.onboundary=null;synth.cancel();finish(true)},Math.max(9000,s.length*450+4000));synth.speak(u)}next()}

async function send(s){if(!s.trim()||mode!=='idle')return;if(!isAgreed())window.setAgreed(true);s=s.trim().slice(0,1000);endRec();$('entry').value='';mode='wait';applyExpression(s,'',4000);sayStatus('세종대왕이 답을 생각하고 있습니다…');line('나',s);let id=epoch,turns=[...history.slice(-8),{role:'user',text:s}];controller=new AbortController();let timer=setTimeout(()=>controller?.abort(),32000);try{let r=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json','X-Adult-Consent':'yes'},body:JSON.stringify({turns}),signal:controller.signal});let d=await r.json();if(id!==epoch)return;if(!r.ok||!d.text)throw Error(d.error||'연결하지 못했습니다.');history=[...turns,{role:'model',text:d.text}];line('세종대왕',d.text);speak(d.text)}catch(e){if(id===epoch){halt();$('entry').value=s;sayStatus(e.name==='SyntaxError'?'서버 배포가 필요합니다. 미리 듣기는 사용할 수 있습니다.':e.message)}}finally{clearTimeout(timer)}}

$('startChat').onclick=()=>{
  window.setAgreed(true);
  if(mode==='idle'&&!auto){
    auto=true;
    $('mic').textContent='음성 대화 종료';
    sayStatus('대화를 시작합니다. 말씀하시거나 글로 입력해 주세요.');
    listen();
  }
};
$('form').onsubmit=e=>{e.preventDefault();window.setAgreed(true);if(mode!=='idle'){let was=auto;halt();auto=was;if(was)$('mic').textContent='음성 대화 종료'}send($('entry').value)};
$('mic').onclick=()=>{window.setAgreed(true);if(auto)return halt();halt();auto=true;$('mic').textContent='음성 대화 종료';listen()};
$('stop').onclick=halt;
$('demo').onclick=()=>{window.setAgreed(true);halt();let s='오냐, 반갑구나. 짐은 백성을 아끼는 인자한 할아버지 세종이니라. 한글의 슬기와 한국어의 멋을 나누고, 여러 나라 말로도 뜻이 통하게 돕겠으며, 재미난 동화 이야기도 다정히 들려주마.';applyExpression(s,'',4500);line('미리 듣기',s);speak(s)};
if(!R||!window.isSecureContext){$('mic').disabled=true;$('mic').textContent='글로 대화 가능'}
document.addEventListener('visibilitychange',()=>{if(document.hidden)halt()});
