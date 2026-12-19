// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import relay from '../../api/murya-chat-full.js';

const url = 'https://app.murya.ng';
const send = (body: object, origin = url) => relay.fetch(new Request(url + '/api/murya-chat-full', {
  method: 'POST', headers: { origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
}));

beforeEach(() => {
  vi.stubEnv('VITE_MURYA_CHAT_RELAY', '1');
  vi.stubEnv('MURYA_OPENROUTER_PREVIEW_KEY', 'mock');
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('keeps only six text turns and ignores supplied model, system and memory fields', async () => {
  const fetchMock = vi.fn().mockResolvedValue(Response.json({choices:[{message:{content:'Lafiya lau'}}]}));
  vi.stubGlobal('fetch', fetchMock);
  const history = Array.from({length:8}, (_,i) => ({role:'user',text:String(i)}));
  const res = await send({text:'Yaya gida?',history,model:'paid',memoryPrompt:'private',system:'private'});
  expect(await res.text()).toContain('"isDone":true');
  const body = JSON.parse(fetchMock.mock.calls[0][1].body);
  expect(body.model).toBe('google/gemma-4-31b-it:free');
  expect(body.models).toBeUndefined();
  expect(body.messages).toHaveLength(8);
  expect(body.messages[1].content).toBe('2');
  expect(JSON.stringify(body)).not.toContain('private');
});

it('rejects cross-origin, oversized and attachment requests before provider access', async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  expect((await send({text:'a'},'https://other.example')).status).toBe(403);
  expect((await send({text:'a'.repeat(4001)})).status).toBe(400);
  expect((await send({text:'a',attachments:[{}]})).status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
});

it('does not retry on a paid route when free quota runs out', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response('',{status:429}));
  vi.stubGlobal('fetch',fetchMock);
  expect((await send({text:'Yaya gida?'})).status).toBe(429);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('recovers from empty replies using the second named free model', async () => {
  const mock = vi.fn()
    .mockResolvedValueOnce(Response.json({choices:[{message:{content:''}}]}))
    .mockResolvedValueOnce(Response.json({choices:[{message:{content:'An gama'}}]}));
  vi.stubGlobal('fetch',mock);
  expect(await (await send({text:'An gama?'})).text()).toContain('An gama');
  expect(mock.mock.calls.map(call => { const b = JSON.parse(call[1].body); return b.model ?? b.models[0]; }))
    .toEqual(['google/gemma-4-31b-it:free','google/gemma-4-26b-a4b-it:free']);
});

it('applies the constitution through the relay and marks the responding model', async () => {
  const mock = vi.fn().mockResolvedValue(Response.json({model:'test/free',choices:[{message:{content:"k'asa"}}]}));
  vi.stubGlobal('fetch', mock);
  const res = await send({text:'Gwaji',addresseeGender:'feminine',vibe:'Academic',
    history:[{role:'assistant',text:'Ba a samu amsar tambayar ba.'}]});
  const body = JSON.parse(mock.mock.calls[0][1].body);
  expect(body.messages).toHaveLength(2);
  expect(body.messages[0].content).toContain('kike');
  expect(body.messages[0].content).toContain('Academic');
  expect(JSON.parse((await res.text()).slice(6))).toMatchObject({
    model:'test/free',text:'ƙasa',verified:false,promptVersion:expect.any(String)
  });
});
