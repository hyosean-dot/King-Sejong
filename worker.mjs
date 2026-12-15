const HOST = 'https://generativelanguage.googleapis.com';
const RULES = '당신은 세종대왕을 재현한 성인용 AI다. 따뜻하고 차분한 중년 교사처럼 쉬운 말로 짧게 답한다. 한글의 창제 원리와 한국어를 구체적인 예문으로 설명하고 다른 언어를 낮추지 않는다. 외국어 대화와 통역 요청에는 요청한 언어로 답하고, 번역에는 원뜻을 보존한다. 동화는 창작과 역사적 사실을 구분한다. 생활 고민에는 공감하되 전문 진단은 하지 않으며 개인정보를 요구하지 않는다.';
const NOTICE = '만 18세 이상 성인 전용입니다. 로그인은 필요 없으며, AI 대화에는 운영자가 전달한 초대 코드가 필요합니다. 글과 마이크 음성은 답변을 위해 Google Gemini로 전송되며, 무료 서비스의 입력과 출력은 Google의 서비스 개선에 사용될 수 있습니다. 개인정보나 민감한 상담 내용을 입력하지 마세요.';
const enc = new TextEncoder();
const json = (body, status = 200, headers = {}) =>
  Response.json(body, {status, headers:{'Cache-Control':'no-store', ...headers}});
const fail = (error, status) => json({error}, status);
const cookie = (value, age) =>
  `__Host-sejong-adult=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${age}`;
const b64 = bytes => btoa(String.fromCharCode(...bytes));
const key = env => crypto.subtle.importKey(
  'raw', enc.encode(env.ADULT_ACCESS_CODE), {name:'HMAC',hash:'SHA-256'}, false, ['sign','verify']
);

async function allowed(req, env, url) {
  const value = (req.headers.get('Cookie') || '').split(';').map(s=>s.trim())
    .find(s=>s.startsWith('__Host-sejong-adult='))?.split('=')[1] || '';
  const m = /^(\d{13})\.([A-Za-z0-9_-]{43})$/.exec(value);
  if (!m || +m[1] <= Date.now()) return false;
  const sig = Uint8Array.from(atob(m[2].replace(/-/g,'+').replace(/_/g,'/')+'='), c=>c.charCodeAt(0));
  return crypto.subtle.verify('HMAC', await key(env), sig, enc.encode(url.host+'|'+m[1]));
}

async function read(req, max) {
  const r = req.body?.getReader();
  if (!r) return null;
  const d = new TextDecoder();
  let text = '', size = 0;
  try {
    for (;;) {
      const {value,done} = await r.read();
      if (done) return JSON.parse(text+d.decode());
      if ((size += value.byteLength) > max) { await r.cancel(); return null; }
      text += d.decode(value,{stream:true});
    }
  } catch { return null; } finally { r.releaseLock(); }
}

async function chat(req, env) {
  const turns = (await read(req, 24000))?.turns;
  if (!Array.isArray(turns) || !turns.length || turns.length>9 || turns.length%2!==1 ||
      turns.some((t,i)=>t?.role!==(i%2?'model':'user') || typeof t.text!=='string' ||
        !t.text.trim() || t.text.length>1000)) return fail('질문 길이와 형식을 확인해 주세요.',400);
  const r = await fetch(`${HOST}/v1beta/models/gemini-3.5-flash-lite:generateContent`, {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(25000),
    headers:{'Content-Type':'application/json','x-goog-api-key':env.GEMINI_API_KEY},
    body:JSON.stringify({systemInstruction:{parts:[{text:RULES}]},
      contents:turns.map(t=>({role:t.role,parts:[{text:t.text}]})),
      generationConfig:{maxOutputTokens:768}})
  });
  if (r.status===429) return fail('Gemini 무료 사용 한도에 도달했습니다.',429);
  if (!r.ok) return fail('Gemini 글 모델 또는 API 키를 확인해 주세요.',502);
  const j = await r.json();
  const text = j.candidates?.[0]?.content?.parts?.filter(p=>!p.thought)
    .map(p=>p.text || '').join('').trim();
  return text ? json({text:text.slice(0,1000)}) : fail('답변을 만들지 못했습니다.',422);
}

async function voice(env) {
  const url = new URL(HOST+'/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent');
  url.searchParams.set('key',env.GEMINI_API_KEY);
  const r = await fetch(url,{headers:{Upgrade:'websocket'},redirect:'error',signal:AbortSignal.timeout(10000)});
  if (r.status===429) return fail('Gemini 무료 사용 한도에 도달했습니다.',429);
  const upstream = r.webSocket;
  if (r.status!==101 || !upstream) return fail('Gemini 음성 모델 또는 API 키를 확인해 주세요.',502);
  const [browser, peer] = Object.values(new WebSocketPair());
  upstream.accept(); peer.accept();
  let ended=false, started=false, ready=false, count=0, since=Date.now();
  const timer=setTimeout(()=>end(1011,'음성 연결 준비 시간이 초과되었습니다.'),15000);
  function end(code=1000, message='') {
    if (ended) return;
    ended=true; clearTimeout(timer);
    if (message) try { peer.send(JSON.stringify({appError:message})); } catch {}
    try { peer.close(code); } catch {}
    try { upstream.close(1000); } catch {}
  }
  peer.addEventListener('message',({data})=>{
    if (ended) return;
    try {
      if (!started) {
        if (typeof data!=='string' || data.length>8192) return end(1008);
        const j=JSON.parse(data);
        if (typeof j?.handle!=='string' || j.handle.length>6000) return end(1008);
        started=true;
        upstream.send(JSON.stringify({setup:{
          model:'models/gemini-4-live',
          generationConfig:{responseModalities:['AUDIO'],
            speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:'Fenrir'}}}},
          systemInstruction:{parts:[{text:RULES}]},
          outputAudioTranscription:{},
          contextWindowCompression:{slidingWindow:{}},
          sessionResumption:j.handle ? {handle:j.handle} : {}
        }}));
      } else if (ready) {
        if (!(data instanceof ArrayBuffer) || data.byteLength!==1280) return end(1008);
        if (Date.now()-since>=1000) { since=Date.now(); count=0; }
        if (++count>60) return end(1008,'마이크 데이터가 너무 빠르게 도착했습니다.');
        upstream.send(JSON.stringify({realtimeInput:{audio:{
          mimeType:'audio/pcm;rate=16000',data:b64(new Uint8Array(data))
        }}}));
      }
    } catch { end(1011); }
  });
  upstream.addEventListener('message',({data})=>{
    if (ended) return;
    try {
      const text=typeof data==='string'?data:new TextDecoder().decode(data);
      const j=JSON.parse(text);
      if (j.error) {
        const quota=j.error.code===429 || j.error.status==='RESOURCE_EXHAUSTED';
        return end(quota?1013:1011,quota?'Gemini 무료 한도에 도달했습니다.':'Gemini 음성 요청을 처리하지 못했습니다.');
      }
      if (j.setupComplete) { ready=true; clearTimeout(timer); }
      peer.send(text);
    } catch { end(1011); }
  });
  upstream.addEventListener('close',e=>{
    const quota=e.code===1013 || /quota|resource.exhausted|rate.limit/i.test(e.reason || '');
    end(quota?1013:1012,quota?'Gemini 무료 한도에 도달했습니다.':'');
  });
  upstream.addEventListener('error',()=>end(1011));
  peer.addEventListener('close',()=>end());
  peer.addEventListener('error',()=>end(1011));
  return new Response(null,{status:101,webSocket:browser});
}

function capture() {
  class Mic extends AudioWorkletProcessor {
    step=sampleRate/16000; left=this.step; sum=0;
    buffer=new ArrayBuffer(1280); view=new DataView(this.buffer); index=0;
    process(inputs) {
      for (const sample of inputs[0]?.[0] || []) {
        let weight=1;
        while (weight>1e-7) {
          const take=Math.min(weight,this.left);
          this.sum+=sample*take; this.left-=take; weight-=take;
          if (this.left<1e-7) {
            const v=Math.max(-1,Math.min(1,this.sum/this.step));
            this.view.setInt16(this.index++*2,Math.round(v*32767),true);
            this.sum=0; this.left=this.step;
            if (this.index===640) {
              this.port.postMessage(this.buffer,[this.buffer]);
              this.buffer=new ArrayBuffer(1280); this.view=new DataView(this.buffer); this.index=0;
            }
          }
        }
      }
      return true;
    }
  }
  registerProcessor('sejong-mic',Mic);
}

function client() {
  let call=null, access=false, attempt=0;
  const checkbox=$('sejong-adult'), password=$('sejong-code'), live=$('live');
  const api=body=>fetch('/api/access',body===undefined?{cache:'no-store'}:{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  });
  const gate=()=>{
    if (access && checkbox.checked) return true;
    sayStatus('만 18세 이상 확인란에 체크하고 초대 코드를 입력해 주세요.');
    return false;
  };
  function silence(s) {
    for(const node of s.nodes) try {node.stop();} catch {}
    s.nodes.clear(); s.next=0;
  }
  function stop(message) {
    const s=call; call=null;
    if(s) {
      clearTimeout(s.retry); clearTimeout(s.timeout);
      s.stream?.getTracks().forEach(t=>t.stop());
      try {s.ws?.close();} catch {}
      silence(s); s.ac?.close().catch(()=>{});
    }
    window.liveMeter=null;
    halt();
    live.textContent='실시간 음성 대화 시작';
    if(message) sayStatus(message);
  }
  api().then(r=>r.json()).then(j=>{
    if(!attempt && j.allowed) access=checkbox.checked=true;
  }).catch(()=>{});
  $('sejong-unlock').onclick=async()=>{
    if(!checkbox.checked) return gate();
    const id=++attempt;
    try {
      const r=await api({adult:true,code:password.value.trim()}), j=await r.json();
      if(id!==attempt || !checkbox.checked) return;
      if(!r.ok) throw Error(j.error);
      access=true; password.value='';
      sayStatus('확인했습니다. 실시간 음성 대화나 글 질문을 시작하세요.');
    } catch(e) { if(id===attempt) sayStatus(e.message || '이용 확인에 실패했습니다.'); }
  };
  password.addEventListener('keydown',e=>{
    if(e.key==='Enter' && !e.isComposing) $('sejong-unlock').click();
  });
  checkbox.onchange=()=>{
    if(checkbox.checked) return;
    attempt++; access=false;
    stop('성인 이용 확인을 해제했습니다.');
    api({adult:false}).catch(()=>{});
  };

  // 기존 초상화는 그대로 그리고, 제스처만 제공하신 원본 시트에서 가져옵니다.
  const gestures=new Image(), alternate=new Image();
  gestures.src='/sejong-gestures.jpg'; alternate.src='/sejong-sheet-alt.jpg';
  if(typeof drawActionOverlay==='function') {
    const fallback=drawActionOverlay;
    drawActionOverlay=(t,yaw)=>{
      const cuts={
        '손 흔들기':[gestures,1077,976,359,579,368,395],
        '손가락 하트':[sheet,1408,768,1226,602,176,164],
        '고개 끄덕임':[alternate,1408,768,597,601,213,166],
        '팔짱을 끼고 관찰':[sheet,1408,768,359,601,232,166],
        '앞으로 다가오며 확대':[sheet,1408,768,72,601,281,166],
        '뒤로 물러서며 방어':[sheet,1408,768,597,601,232,166]
      };
      const cut=cuts[action];
      if(!cut?.[0].naturalWidth) return fallback(t,yaw);
      if(now()>=actionUntil) return;
      const [im,bw,bh,x,y,w,h]=cut, sx=im.naturalWidth/bw, sy=im.naturalHeight/bh;
      const k=218/Math.max(w,h);
      ctx.save(); ctx.globalAlpha=Math.min(.92,(actionUntil-now())/600);
      ctx.translate(895,855);
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
        ctx.rotate(Math.sin(t/130)*(action==='손 흔들기'?.055:.02));
      ctx.drawImage(im,x*sx,y*sy,w*sx,h*sy,-w*k/2,-h*k/2,w*k,h*k);
      ctx.restore();
    };
  }

  function connect(s) {
    if(call!==s) return;
    const handle=s.handle;
    const url=new URL('/api/live',location.href); url.protocol='wss:';
    const ws=s.ws=new WebSocket(url);
    let readyAt=0, transcript='', note='';
    s.ready=false;
    const current=()=>call===s && s.ws===ws;
    s.timeout=setTimeout(()=>{if(current()) ws.close();},18500);
    ws.onopen=()=>{if(current()) ws.send(JSON.stringify({handle}));};
    ws.onmessage=e=>{
      if(!current()) return;
      try {
        const j=JSON.parse(e.data);
        if(j.appError) {note=j.appError; return;}
        if(j.setupComplete) {
          clearTimeout(s.timeout); readyAt=Date.now(); s.ready=true;
          sayStatus(s.reconnecting&&!handle?'이전 대화를 이어받지 못했습니다. 새 대화로 듣고 있습니다.':
            '듣고 있습니다. 말하는 중에도 끼어들 수 있습니다.');
        }
        const u=j.sessionResumptionUpdate;
        if(u?.resumable && u.newHandle) s.handle=u.newHandle;
        // Google이 연결을 닫으면 아래에서 재연결합니다.
        const c=j.serverContent;
        if(!c) return;
        if(c.interrupted) {silence(s); transcript='';}
        if(c.outputTranscription?.text) {
          transcript+=c.outputTranscription.text;
          applyExpression(transcript.slice(-100),'',2700);
        }
        for(const p of c.interrupted?[]:c.modelTurn?.parts || []) {
          const d=p.inlineData;
          if(!d?.mimeType?.startsWith('audio/pcm') || !d.data) continue;
          const b=Uint8Array.from(atob(d.data),ch=>ch.charCodeAt(0));
          if(b.length<2 || b.length%2) continue;
          const v=new DataView(b.buffer), ac=s.ac;
          const rate=Number(/rate=(\d+)/.exec(d.mimeType)?.[1] || 24000);
          const buf=ac.createBuffer(1,b.length/2,rate), out=buf.getChannelData(0);
          for(let i=0;i<out.length;i++) out[i]=v.getInt16(i*2,true)/32768;
          const node=ac.createBufferSource(); node.buffer=buf; node.connect(s.an);
          s.nodes.add(node); node.onended=()=>s.nodes.delete(node);
          s.next=Math.max(s.next,ac.currentTime+.025);
          node.start(s.next); s.next+=buf.duration;
        }
        if(c.turnComplete && transcript.trim()) {line('AI 세종대왕',transcript.trim()); transcript='';}
      } catch {stop('음성 데이터를 처리하지 못했습니다. 다시 시작해 주세요.');}
    };
    ws.onclose=e=>{
      if(!current()) return;
      clearTimeout(s.timeout); s.ready=false;
      if(e.code===1013) return stop(note || 'Gemini 무료 사용 한도에 도달했습니다.');
      if(readyAt && Date.now()-readyAt>15000) s.retries=0;
      if(!readyAt && handle) s.handle='';
      if(++s.retries>4) return stop(note || '음성을 다시 연결하지 못했습니다. 초대 코드나 Gemini 키를 확인해 주세요.');
      s.reconnecting=true;
      sayStatus('다시 연결하고 있습니다. 연결된 뒤 말씀해 주세요.');
      s.retry=setTimeout(()=>connect(s),Math.min(8000,750*2**(s.retries-1)));
    };
  }

  live.onclick=async()=>{
    if(call) return stop('실시간 대화를 마쳤습니다.');
    if(!gate()) return;
    halt();
    const s=call={nodes:new Set(),next:0,handle:'',retries:0};
    live.textContent='실시간 대화 종료';
    sayStatus('마이크와 실시간 연결을 준비합니다…');
    try {
      const ac=s.ac=new AudioContext(); await ac.resume();
      const stream=await navigator.mediaDevices.getUserMedia({
        audio:{channelCount:1,echoCancellation:true,noiseSuppression:true}
      });
      if(call!==s){stream.getTracks().forEach(t=>t.stop());return;}
      s.stream=stream;
      await ac.audioWorklet.addModule('/api/capture.js');
      if(call!==s) return;
      const an=s.an=ac.createAnalyser(); an.fftSize=512; an.connect(ac.destination);
      const vals=new Uint8Array(512);
      window.liveMeter=()=>{
        an.getByteTimeDomainData(vals);
        let sum=0; for(const v of vals) sum+=((v-128)/128)**2;
        return Math.min(1,Math.sqrt(sum/vals.length)*6);
      };
      const node=new AudioWorkletNode(ac,'sejong-mic'), mute=ac.createGain();
      mute.gain.value=0;
      ac.createMediaStreamSource(stream).connect(node);
      node.connect(mute); mute.connect(ac.destination);
      node.port.onmessage=({data})=>{
        if(call===s&&s.ready&&s.ws?.readyState===1&&s.ws.bufferedAmount<64000)
          try {s.ws.send(data);} catch {}
      };
      connect(s);
    } catch(e) {
      if(call===s) stop(e.name==='NotAllowedError'?'마이크 권한을 허용하거나 글로 질문해 주세요.':
        '음성을 시작하지 못했습니다. HTTPS 주소와 마이크를 확인해 주세요.');
    }
  };
  $('startChat').onclick=()=>live.click();
  $('stop').onclick=()=>stop('대화를 멈췄습니다.');
  for(const id of ['mic','demo']) $(id).addEventListener('click',e=>{
    if(id==='mic'&&!gate()) {e.stopImmediatePropagation();return;}
    if(call) stop();
  },true);
  $('form').addEventListener('submit',e=>{
    if(!gate()){e.preventDefault();e.stopImmediatePropagation();return;}
    if(call) stop();
  },true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&call) stop();});
  window.addEventListener('pagehide',()=>{if(call) stop();});
}

function javascript(fn) {
  return new Response('('+fn.toString()+')();',{
    headers:{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'}
  });
}

export default {async fetch(req, env) {
  const url=new URL(req.url), p=url.pathname;
  if(p==='/' || p==='/index.html') {
    const res=await env.ASSETS.fetch(req);
    if(!res.ok || !res.headers.get('Content-Type')?.includes('text/html')) return res;
    let first=true;
    return new HTMLRewriter()
      .on('section > p',{element(e){
        if(!first) return; first=false;
        e.setInnerContent(NOTICE);
        e.after(`<fieldset><legend>성인 이용 확인</legend>
          <label><input id="sejong-adult" type="checkbox"> 만 18세 이상이며 위 안내를 읽었습니다.</label>
          <div class="row"><input id="sejong-code" type="password" maxlength="128" aria-label="초대 코드" placeholder="초대 코드">
          <button id="sejong-unlock" type="button">이용 확인</button></div></fieldset>`,{html:true});
      }})
      .on('details',{element(e){e.setInnerContent('<summary>음성 및 개인정보 안내</summary>'+NOTICE,{html:true});}})
      .on('script[src="live.js"], script[src="/live.js"]',{element(e){e.setAttribute('src','/api/client.js');}})
      .transform(res);
  }
  if(!p.startsWith('/api/')) return env.ASSETS.fetch(req);
  if(req.method==='GET'&&p==='/api/client.js') return javascript(client);
  if(req.method==='GET'&&p==='/api/capture.js') return javascript(capture);
  if(!['/api/access','/api/live','/api/chat'].includes(p)) return fail('없는 주소입니다.',404);
  if(!env.GEMINI_API_KEY || (env.ADULT_ACCESS_CODE?.length||0)<24)
    return fail('운영자가 Cloudflare에 Gemini 키와 초대 코드를 등록해야 합니다.',503);
  try {
    if(p==='/api/access'&&req.method==='GET') return json({allowed:await allowed(req,env,url)});
    if(req.headers.get('Origin')!==url.origin) return fail('이 앱에서만 요청할 수 있습니다.',403);
    if(p==='/api/live' ? req.method!=='GET'||req.headers.get('Upgrade')?.toLowerCase()!=='websocket' : req.method!=='POST')
      return fail('지원하지 않는 연결 방식입니다.',405);
    const ip=req.headers.get('CF-Connecting-IP')||'unknown';
    if(p==='/api/access') {
      const data=await read(req,2048);
      if(data?.adult===false) return json({allowed:false},200,{'Set-Cookie':cookie('',0)});
      if(!(await env.LIMIT.limit({key:p+':'+ip})).success) return fail('잠시 뒤 다시 시도해 주세요.',429);
      if(data?.adult!==true || typeof data.code!=='string' || data.code.length>128)
        return fail('성인 확인란과 초대 코드를 확인해 주세요.',400);
      const [a,b]=await Promise.all([data.code,env.ADULT_ACCESS_CODE]
        .map(x=>crypto.subtle.digest('SHA-256',enc.encode(x))));
      if(!crypto.subtle.timingSafeEqual(a,b)) return fail('초대 코드가 맞지 않습니다.',403);
      const until=Date.now()+86400000;
      const sig=new Uint8Array(await crypto.subtle.sign('HMAC',await key(env),enc.encode(url.host+'|'+until)));
      return json({allowed:true},200,{'Set-Cookie':cookie(until+'.'+
        b64(sig).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''),86400)});
    }
    if(!await allowed(req,env,url)) return fail('먼저 성인 이용 확인을 해 주세요.',403);
    if(!(await env.LIMIT.limit({key:p+':'+ip})).success) return fail('잠시 뒤 다시 시도해 주세요.',429);
    return p==='/api/live'?await voice(env):await chat(req,env);
  } catch {return fail('연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.',503);}
}};
