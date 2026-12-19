// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import relay from '../../api/murya-chat-full.js';

const origin='https://app.murya.ng';
const previous='Ina da naira 5000. Na kashe naira 1200 da naira 2500 a kasuwa.';
const history=[{role:'user',text:previous},{role:'assistant',text:'Na fahimta.'}];
let id=0;
const ask=async (text:string, turns=history)=>{
  const res=await relay.fetch(new Request(origin+'/api/murya-chat-full',{
    method:'POST', headers:{origin,'content-type':'application/json','x-vercel-forwarded-for':'fixture-'+(++id)},
    body:JSON.stringify({text,history:turns})
  }));
  if (!res.ok) return {status:res.status};
  return JSON.parse((await res.text()).slice(6));
};

beforeEach(()=>{
  vi.stubEnv('VITE_MURYA_CHAT_RELAY','1');
  vi.stubEnv('MURYA_OPENROUTER_PREVIEW_KEY','');
  vi.stubEnv('MURYA_APPROVED_QA','');
  vi.stubGlobal('fetch',vi.fn());
});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});

it('answers the four reported classes of incident without routing private history upstream',async()=>{
  expect((await ask('Wa ya ƙirƙiri Murya?')).text).toContain('Adamu Danjuma Abubakar');
  const ci=await ask('A taƙaice, mene ne bambanci tsakanin “ta ci abinci” da “ta ci jarabawa”?');
  expect(ci.text).toContain('samun nasara a jarabawa');
  const gari=await ask('Me ya bambanta ma’anar gari a waɗannan jimloli? Mun isa gari. Mun sayi gari a kasuwa.');
  expect(gari.text).toMatch(/mutane.*niƙa/);
  expect((await ask('Nawa ya rage mini? Ka amsa da Hausa kawai.')).text).toBe('An kashe ₦3700. Saura ₦1300.');
  expect(fetch).not.toHaveBeenCalled();
});

it('supports reordered meanings and changed amounts without guessing on extra context',async()=>{
  expect((await ask('Menene bambanci tsakanin sun ci zaɓe da sun ci wasa?')).text).toMatch(/nasara a zaɓe.*nasara a wasa/);
  expect((await ask('Ina da ₦800. Na kashe ₦250. Nawa ya rage min?')).text).toContain('₦550');
  for(const statement of [previous+' Na kuma biya kuɗin mota.','Ba na da naira 5000.','Ina da ₦400. Na kashe ₦600.']){
    expect((await ask('Nawa ya rage mini?',[{role:'user',text:statement}])).status).toBe(503);
  }
  expect((await ask('Wa ya ƙirƙiri Murya? Amsa da Turanci.')).status).toBe(503);
  expect((await ask('Menene bambanci tsakanin ta ci jarabawa da ta ci abinci jiya?')).status).toBe(503);
});

it('grounds open chat, retries loops on a named free model and preserves context',async()=>{
  vi.stubEnv('MURYA_OPENROUTER_PREVIEW_KEY','mock');
  const result=(content:string)=>Response.json({choices:[{message:{content}}]});
  const mock=vi.fn().mockResolvedValueOnce(result('ga ni nan '.repeat(4))).mockResolvedValueOnce(result('Ta samu nasara a jarabawar.'));
  vi.stubGlobal('fetch',mock);
  expect((await ask('Ta ci jarabawa. Me hakan yake nufi?')).text).toContain('nasara');
  expect(mock).toHaveBeenCalledTimes(2);
  for(const [,opts] of mock.mock.calls){
    const req=JSON.parse(opts.body);
    expect(req.model).toMatch(/^google\/gemma-4-.*:free$/);
    expect(req.messages[0].content).toContain('pass an exam');
    expect(req.messages[0].content).not.toContain('Wane salo');
    expect(req.messages[1].content).toBe(previous);
  }
});
