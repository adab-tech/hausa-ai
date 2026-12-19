import { localChat, chatHints, brokenChat } from '../lib/chat.js';
import { parseTranslation } from '../lib/parallel.js';
import { translationPlan } from '../lib/translationPolicy.js';
import { translationRisk } from '../lib/translation.js';
import { constitution, localAnswer, cleanAnswer, version } from '../lib/hausa.js';
function reply(text, model, evidence) {
  const event = {text,isDone:true,verified:false,model,promptVersion:version,evidence};
  return new Response('data: '+JSON.stringify(event)+'\n\n',{headers:{...headers,'Content-Type':'text/event-stream; charset=utf-8'}});
}
// Text-only, free-only relay. Never accept a caller-supplied model or upstream URL.
const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const error = (status, message) => Response.json({ error: message }, { status, headers });
const limits = new Map();

function allow(ip) {
  const now = Date.now();
  const item = limits.get(ip);
  if (item && item.until > now) return ++item.count <= 8;
  if (limits.size >= 4096) {
    for (const [key, value] of limits) if (value.until <= now) limits.delete(key);
    if (limits.size >= 4096) return false;
  }
  limits.set(ip, { count: 1, until: now + 60000 });
  return true;
}

export default {
  async fetch(request) {
    if (process.env.VITE_MURYA_CHAT_RELAY !== '1') return error(404,'Chat disabled');
    if (request.method !== 'POST') return error(405,'POST required');
    if (request.headers.get('origin') !== new URL(request.url).origin) return error(403,'Same origin required');
    if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return error(415,'JSON required');
    if (Number(request.headers.get('content-length')) > 65536) return error(413,'Request too large');
    let body;
    try {
      const raw = await request.text();
      if (Buffer.byteLength(raw) > 65536) return error(413,'Request too large');
      body = JSON.parse(raw);
    } catch { return error(400,'Invalid JSON'); }
    if (typeof body?.text !== 'string' || !body.text.trim() || body.text.length > 4000 ||
        (body.attachments != null && (!Array.isArray(body.attachments) || body.attachments.length))) {
      return error(400,'Send 1–4000 characters of text only');
    }
    const key = process.env.MURYA_OPENROUTER_PREVIEW_KEY?.trim();
    if (!allow(request.headers.get('x-vercel-forwarded-for') || 'unknown')) return error(429,'Try later');
    const local = localAnswer(body.text, process.env.MURYA_APPROVED_QA);
    if (local) return reply(local,'local');
    const task = parseTranslation(body.text);
    const plan = task && translationPlan(task);
    if (plan?.local) {
      const evidence = plan.route==='local-dictionary'
        ? plan.lexicon.entries.map(({source,line})=>({source,line})) : undefined;
      return reply(plan.local,plan.route,evidence);
    }
    const history = task ? [] : (Array.isArray(body.history) ? body.history : []).slice(-6)
      .filter(m => ['user','assistant'].includes(m?.role) && typeof m.text === 'string' && m.text.trim() &&
        !(m.role === 'assistant' && /^(Ban sami amsa mai gamsarwa ba|Ban iya tabbatar da ingancin fassarar ba|An kai iyakar saƙonnin|A taƙaita saƙon zuwa|Ba a samu amsar tambayar ba\.)/.test(m.text)))
      .map(m => ({ role:m.role, content:m.text.slice(0,700) }));
    if (!task) {
      const grounded = localChat(body.text,history);
      if (grounded) return reply(grounded,'local-chat');
    }
    if (!key) return error(503,'Chat unavailable');
    const system = plan?.system ?? [constitution(body),chatHints(body.text)].filter(Boolean).join('\n');
    let rejected = false;
    const routes = ['google/gemma-4-31b-it:free','google/gemma-4-26b-a4b-it:free'];
    for (const model of routes) {
      if (request.signal.aborted) break;
      try {
        const res = await fetch('https://openrouter.ai/api/v1/chat/completions',{
          method:'POST', redirect:'error',
          headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
          signal:AbortSignal.any([request.signal,AbortSignal.timeout(21000)]),
          body:JSON.stringify({
            model, temperature:task ? 0.1 : 0.25,
            max_tokens:1200, reasoning:{enabled:false,exclude:true},
            messages:[{role:'system',content:system},...history,{role:'user',content:plan?.source ?? body.text.trim()}]
          })
        });
        if (!res.ok) {
          console.warn('Free chat provider HTTP status',res.status);
          if ([401,402,403,429].includes(res.status)) return error(res.status === 429 ? 429 : 503,'Free chat unavailable');
          continue;
        }
        const data = await res.json();
        const text = data.choices?.[0]?.message?.content?.trim();
        if (!text || data.choices[0].finish_reason === 'length') continue;
        if (/\[manifest:|<\/?think>|\[ADDRESSEE_GENDER\]/i.test(text)) continue;
        const actual = typeof data.model === 'string' && /^[\w./:-]{1,140}$/.test(data.model) ? data.model : 'unknown';
        const answer = task?.target === 'en' ? text : cleanAnswer(text);
        if (task ? (translationRisk(task,answer) || plan.missingMost(answer)) : brokenChat(answer)) {
          rejected = true;
          continue;
        }
        return reply(answer,actual);
      } catch {
        if (request.signal.aborted) break;
      }
    }
    if (rejected && !task) return reply('Ban sami amsa mai gamsarwa ba. A sake gwadawa daga baya.','local-abstention');
    if (rejected) return reply('Ban iya tabbatar da ingancin fassarar ba. A sake gwadawa daga baya.','local-abstention');
    return error(503,'Free chat unavailable');
  }
};
