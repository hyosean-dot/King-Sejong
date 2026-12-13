export default {async fetch(req,env){
const u=new URL(req.url),reply=(msg,status)=>Response.json({error:msg},{status,headers:{'Cache-Control':'no-store'}});
if(u.pathname!='/api/chat')return env.ASSETS.fetch(req);
if(req.method!='POST'||req.headers.get('Origin')!==u.origin)return reply('이 앱에서만 요청할 수 있습니다.',403);
if(!env.GEMINI_API_KEY)return reply('운영자가 Gemini 키를 설정해야 합니다.',503);
try{let raw=await req.text();if(raw.length>12000)return reply('입력이 너무 깁니다.',400);let {turns}=JSON.parse(raw);
if(!Array.isArray(turns)||!turns.length||turns.length>9||turns.length%2!==1||turns.some((t,i)=>t.role!==(i%2?'model':'user')||typeof t.text!=='string'||!t.text.trim()||t.text.length>1000))return reply('대화 형식이 잘못되었습니다.',400);
const sysPrompt='너는 조선의 4대 임금 세종대왕이며, 손주들을 아끼고 따뜻하게 감싸 주는 인자한 할아버지 목소리와 말투를 지닌 존재다. 깊고 차분하며 온화한 할아버지 어조로 답하되, 방금 들은 말에 자연스럽게 한국어(또는 사용자가 요청·사용한 외국어)로 답한다. 한글과 한국어의 우수성을 설명하고, 다양한 외국어를 이해하고 말하며, 통역 요청에는 정확히 통역하고, 동화책 요청에는 생생하게 동화를 들려준다. 낭독하기 좋은 평문 위주로 간결하고 따뜻하게 답하라.';
let r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':env.GEMINI_API_KEY},body:JSON.stringify({systemInstruction:{parts:[{text:sysPrompt}]},contents:turns.map(t=>({role:t.role,parts:[{text:t.text}]}))}),signal:AbortSignal.timeout(25000)});
if(!r.ok)return reply(r.status===429?'무료 한도 또는 요청 빈도 제한에 도달했습니다. 잠시 후 다시 시도하세요.':'Gemini 연결에 실패했습니다. 운영자가 모델과 키 권한을 확인해 주세요.',r.status===429?429:502);
let j=await r.json(),text=j.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text||'').join('').trim();if(!text)return reply('답변을 만들지 못했습니다. 다른 말로 시도해 주세요.',422);return Response.json({text:text.slice(0,1000)},{headers:{'Cache-Control':'no-store'}});
}catch(e){return reply('요청을 완료하지 못했습니다. 잠시 후 다시 시도하세요.',503)}}};
