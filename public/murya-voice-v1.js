/* global self, fetch, crypto, Response, URL, Blob */
// Murya Hausa Piper, HF revision f61d876. Keep speaker names distinct from UI indices.
// Weights CC BY-NC-SA 4.0, ONNX Runtime Web 1.22.0 MIT.
const dist = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
const model = 'https://huggingface.co/adab-tech/murya-piper-hausa-tts/resolve/f61d876c377807cb88df951cc52249bfbc89e9d0/model.onnx';
const symbols = {"_":[0],"^":[1],"$":[2]," ":[3],"!":[4],"'":[5],",":[6],"-":[7],".":[8],":":[9],";":[10],"?":[11],"a":[12],"b":[13],"c":[14],"d":[15],"e":[16],"f":[17],"g":[18],"h":[19],"i":[20],"j":[21],"k":[22],"l":[23],"m":[24],"n":[25],"o":[26],"r":[27],"s":[28],"t":[29],"u":[30],"w":[31],"y":[32],"z":[33],"ɓ":[34],"ɗ":[35],"ƙ":[36],"ƴ":[37],"p":[38],"q":[39],"v":[40],"x":[41]};
const speakers = {"F2":0,"M3":1,"M2":2,"F4":3,"M4":4,"F1":5,"M1":6,"F3":7};

async function asset(url, digest) {
  const cache = await self.caches.open('murya-voice-f61d876-v1').catch(() => null);
  const saved = await cache?.match(url).catch(() => null);
  const res = saved || await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!res.ok) throw Error('Download failed');
  const bytes = await res.arrayBuffer();
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (Array.from(hash, x => x.toString(16).padStart(2,'0')).join('') !== digest) {
    if (saved) await cache.delete(url);
    throw Error('Invalid voice asset');
  }
  if (cache && !saved) await cache.put(url, new Response(bytes)).catch(() => {});
  return bytes;
}

async function load() {
  const [main, glue, wasm, data] = await Promise.all([
    asset(dist+'ort.wasm.min.mjs','6ef726f355b791129f7ddf3f62e7877a16b9b777abe87004b8ab306e6b9cf265'),
    asset(dist+'ort-wasm-simd-threaded.mjs','30dd851d9c00622940500f71ddd2ff8820c5cb65270816080175b958705385a8'),
    asset(dist+'ort-wasm-simd-threaded.wasm','71aef04959c5c1b6de461b6538e2058e306610034a85aad2742d0c7fd4533fe4'),
    asset(model,'7889e1a9e07cabf6e1cbec4ce09d8eed49fc63bb729770f60dcb7de2f1d34c74')
  ]);
  const js = bytes => URL.createObjectURL(new Blob([bytes], {type:'text/javascript'}));
  const ort = await import(js(main));
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { mjs: js(glue), wasm: URL.createObjectURL(new Blob([wasm],{type:'application/wasm'})) };
  const session = await ort.InferenceSession.create(data, {executionProviders:['wasm']});
  return {ort, session};
}

function encode(samples,rate) {
    const wav = new DataView(new ArrayBuffer(44+samples.length*2));
    const tag = (n,s) => [...s].forEach((c,i)=>wav.setUint8(n+i,c.charCodeAt(0)));
    const u32 = (n,v) => wav.setUint32(n,v,true), u16 = (n,v) => wav.setUint16(n,v,true);
    tag(0,'RIFF'); u32(4,wav.byteLength-8); tag(8,'WAVEfmt '); u32(16,16);
    u16(20,1); u16(22,1); u32(24,rate); u32(28,rate*2); u16(32,2); u16(34,16);
    tag(36,'data'); u32(40,samples.length*2);
    samples.forEach((x,i)=>wav.setInt16(44+i*2,32767*Math.max(-1,Math.min(1,x)),true));
    return new Blob([wav], {type:'audio/wav'});
}

let ready;
self.onmessage = async ({data:{text, speaker, id}}) => {
  try {
    const chars = text.normalize('NFD').toLowerCase().replace(/[’‘\x60]/g,"'").replace(/[–—]/g,'-').replace(/\s+/g,' ');
    const ids = [1,0];
    for (const c of chars) if (symbols[c]) ids.push(...symbols[c],0);
    ids.push(2);
    const sid = speakers[['M1','M2','M3','M4','F1','F2','F3','F4'][speaker]];
    if (sid === undefined || ids.length < 5 || /\p{N}/u.test(chars)) throw Error('Unsupported input');
    const {ort,session} = await (ready ??= load());
    const int = (a,d) => new ort.Tensor('int64',BigInt64Array.from(a,BigInt),d);
    const result = await session.run({
      input:int(ids,[1,ids.length]), input_lengths:int([ids.length],[1]),
      scales:new ort.Tensor('float32',Float32Array.of(.667,1,.8),[3]), sid:int([sid],[1])
    });
    const samples = Object.values(result)[0].data;
    if (!samples.length || !samples.every(Number.isFinite)) throw Error('Empty output');
    self.postMessage({id,blob:encode(samples,22050)});
  } catch {
    self.postMessage({id,blob:null});
  }
};
