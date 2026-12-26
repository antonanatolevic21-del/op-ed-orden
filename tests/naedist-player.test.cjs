const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
let isNaedist, bufferWebm;
test.before(async () => { ({ isNaedist, bufferWebm } = await import('../naedist-buffer.js')); });

// Fake header and bytes for transport tests only. No test connects to the CDN.
const url = 'https://naedist.animemusicquiz.com/fixture.webm?q=1';
const bytes = Uint8Array.from([0x1a,0x45,0xdf,0xa3,4,5,6,7,8,9,10,11,12,13]);
const options = (fetcher, extras) => ({
  signal:new AbortController().signal, chunkSize:5, retryMs:1, timeoutMs:200, fetcher, ...extras
});
function range(start, end, extra={}) {
  const part = bytes.slice(start,end+1);
  return new Response(part,{status:206,headers:{'Content-Type':'video/webm',
    'Content-Range':'bytes '+start+'-'+end+'/'+bytes.length,'Content-Length':part.length,...extra}});
}
async function matches(blob, data=bytes) {
  assert.equal(blob.type,'video/webm');
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()),data);
}

test('only direct HTTPS Naedist and Nawdist WebM can run the fallback, with explicit CSP on both pages', async()=>{
  assert(isNaedist(url));
  assert(isNaedist(url.replace('naedist','nawdist')));
  assert(!isNaedist(url.replace('naedist','other')));
  for (const link of ['javascript:x','blob:'+url,'https://naedist.animemusicquiz.com.evil.example/a.webm',
    'https://user@naedist.animemusicquiz.com/a.webm',url.replace('https','http'),url.replace('webm','mp4')]) {
    assert(!isNaedist(link));
    await assert.rejects(bufferWebm(link,options(()=>assert.fail())),/ссылка/);
  }
  for(const file of ['index.html','events.html']){
    const source=fs.readFileSync(file,'utf8');
    assert.match(source,/connect-src [^;]* https:\/\/naedist\.animemusicquiz\.com[ ;]/);
    assert.match(source,/connect-src [^;]* https:\/\/nawdist\.animemusicquiz\.com[ ;]/);
    assert.match(source,/media-src [^;]*blob:/);
    assert.match(source,/src="aboba-player\.js\?/);
  }
});

test('206 retries only the interrupted range, with accurate boundaries and total',async()=>{
  const requests=[], updates=[];
  const file=await bufferWebm(url,options(async(link,init)=>{
    assert.equal(link,url);assert.equal(init.credentials,'omit');
    const r=init.headers.Range; requests.push(r);
    switch(requests.length){
      case 1:return range(0,4);
      case 2:return new Response(null,{status:503});
      case 3:return new Response(bytes.slice(5,7),{status:206,headers:{'Content-Range':'bytes 5-9/14'}});
      case 4:return range(5,9);
      default:return range(10,13);
    }
  },{progress:p=>updates.push(p)}));
  await matches(file);
  assert.deepEqual(requests,['bytes=0-4','bytes=5-9','bytes=5-9','bytes=5-9','bytes=10-13']);
  assert.deepEqual(updates.at(-1),{loaded:14,total:14,attempt:0});
  assert(updates.some(p=>p.attempt===2));
});

test('CORS hidden Content-Range uses full HEAD length or a short final piece, never first 206 length',async()=>{
  for(const headStatus of [200,405]) {
    let calls=0;
    const blob=await bufferWebm(url,options(async(_,req)=>{
      if(req.method==='HEAD')return new Response(null,{status:headStatus,headers:{'Content-Length':14}});
      const offset=5*calls++;
      const part=bytes.slice(offset,offset+5);
      return new Response(part,{status:206,headers:{'Content-Length':part.length}});
    }));
    await matches(blob);assert.equal(calls,3);
  }
});

test('unknown size on an exact chunk boundary ends at 416, and 200 replaces earlier ranges',async()=>{
  let n=0;
  await matches(await bufferWebm(url,options(async(_,req)=>{
    if(req.method==='HEAD')throw new Error('not supported');
    if(++n===3)return new Response(null,{status:416});
    return new Response(bytes.slice((n-1)*5,n*5),{status:206});
  })),bytes.slice(0,10));
  n=0;
  await matches(await bufferWebm(url,options(async()=>++n===1?range(0,4):new Response(bytes))));
  assert.equal(n,2);
});

test('stale, malformed, oversized or non-WebM responses cannot be joined into a movie',async()=>{
  const cases=[
    [()=>range(5,9),/другую часть/],
    [()=>range(0,4,{'Content-Range':'bytes 0-4/536870912'}),/большое/],
    [()=>new Response('not a video',{headers:{'Content-Type':'text/html'}}),/нет видео/],
    [()=>new Response('error',{headers:{'Content-Type':'video/webm'}}),/распознать/],
    [n=>n===1?range(0,4,{ETag:'a'}):range(5,9,{ETag:'b'}),/изменилось/],
    [()=>new Response(null,{status:403}),/403/]
  ];
  for (const [result,reason] of cases){
    let attempts=0;
    await assert.rejects(bufferWebm(url,options(async()=>result(++attempts))),reason);
    assert(attempts<=2);
  }
});

test('hanging body aborts and retries are bounded, cancellation stops active request and backoff', async()=>{
  let attempts=0;
  const stalled=async(_,req)=>{
    attempts++;
    return new Response(new ReadableStream({ start(c) {
      req.signal.addEventListener('abort',()=>c.error(req.signal.reason),{once:true});
    }}),{status:206});
  };
  await assert.rejects(bufferWebm(url,options(stalled,{timeoutMs:10})),/долго/);
  assert.equal(attempts,3);
  for(const fetcher of [stalled,async()=>{attempts++;throw new Error('offline');}]) {
    attempts=0;
    const controller=new AbortController();
    const pending=bufferWebm(url,options(fetcher,{signal:controller.signal,retryMs:1000}));
    setTimeout(()=>controller.abort(),10);
    await assert.rejects(pending,{name:'AbortError'});
    assert.equal(attempts,1);
  }
});

test('default ranges cover a 46,314,080-byte fixture without gaps, overlap or overrun', async () => {
  const size = 46314080;
  const fullPart = 1024 * 1024;
  let next = 0, calls = 0;
  const blob = await bufferWebm(url, {
    signal: new AbortController().signal,
    fetcher: async (_, req) => {
      const end = Math.min(next + fullPart, size) - 1;
      assert.equal(req.headers.Range, 'bytes=' + next + '-' + end);
      const data = new Uint8Array(end - next + 1);
      data[0] = ++calls;
      if (!next) data.set(bytes);
      const headers = { 'Content-Range': 'bytes ' + next + '-' + end + '/' + size };
      next = end + 1;
      return new Response(data, { status: 206, headers });
    }
  });
  assert.equal(blob.size, size);
  assert.equal(calls, 45);
  for (let i = 1; i < calls; i++) {
    const start = fullPart * i;
    assert.equal(new Uint8Array(await blob.slice(start, start + 1).arrayBuffer())[0], i + 1);
  }
});

test('late route restoration keeps an open video card, Back still closes it', async () => {
  const events = {};
  let restore, start, closed = 0;
  const window = {
    OC_ACCOUNT_READY: new Promise(resolve => { restore = resolve; }),
    location: { href: 'https://local.test/' },
    setTimeout: (callback, ms) => { if (ms === 120) start = callback; },
    addEventListener: (name, callback) => { events[name] = callback; }
  };
  const modal = {
    classList: { contains: () => false },
    querySelector: () => ({ click: () => { closed++; } })
  };
  const document = {
    readyState: 'complete',
    addEventListener: () => {},
    querySelectorAll: () => [],
    querySelector: selector => selector.startsWith('#oc-opening-modal') ? modal : null
  };
  require('node:vm').runInNewContext(fs.readFileSync('deep-links.js', 'utf8'), { window, document, URL });
  start();
  restore();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(closed, 0);
  events.popstate();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(closed, 1);
});

test('the decoder sees complete parts before EOF, never a partial attempt', async () => {
  const events = [];
  let call = 0;
  const file = await bufferWebm(url, options(async () => {
    events.push('fetch');
    switch (++call) {
      case 1: return range(0,4);
      case 2: return new Response(bytes.slice(5,7),{status:206,headers:{'Content-Range':'bytes 5-9/14'}});
      case 3: return range(5,9);
      default: return range(10,13);
    }
  }, {
    async onPart(blob, { offset }) {
      assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), bytes.slice(offset,offset+5));
      events.push(offset);
    }
  }));
  assert.deepEqual(events, ['fetch',0,'fetch','fetch',5,'fetch',10]);
  await matches(file);
});

test('cancellation while appending stops the next range, and ignored Range is signaled', async () => {
  const controller = new AbortController();
  let requests = 0, whole = false;
  await assert.rejects(bufferWebm(url, options(async () => {
    requests++;
    return range(0,4);
  }, { signal: controller.signal, onPart() { controller.abort(); } })), { name:'AbortError' });
  assert.equal(requests, 1);
  await matches(await bufferWebm(url, options(async () => new Response(bytes), {
    onPart(part, info) { whole = info.whole; assert.equal(info.offset,0); }
  })));
  assert(whole);
});

test('WebM track hints stop before media payload, unsupported video takes file fallback', async () => {
  const { webmType } = await import('../aboba-stream.js');
  const bytes = s => new Uint8Array(Buffer.from(s, 'latin1'));
  assert.equal(webmType(bytes('V_VP9 A_OPUS')), 'video/webm; codecs="vp9,opus"');
  assert.equal(webmType(bytes('V_VP8 A_VORBIS')), 'video/webm; codecs="vp8,vorbis"');
  assert.equal(webmType(bytes('V_VP9\x1f\x43\xb6\x75A_OPUS')), 'video/webm; codecs="vp9"');
  assert.equal(webmType(bytes('V_AV1 A_OPUS')), '');
});

test('interleaved cluster is ordered for MSE across every split without changing original bytes', async () => {
  const { clusterReader } = await import('../webm-clusters.js');
  const header = [0x18,0x53,0x80,0x67,0xff, 0x1f,0x43,0xb6,0x75,0x91, 0xe7,0x81,0];
  const audio = [0xa3,0x85,0x82,0,12,0x80,8], video = [0xa3,0x85,0x81,0,7,0x80,7];
  const original = [...header,...audio,...video], expected = [...header,...video,...audio];
  const bytes = Uint8Array.from(original);
  for (let split=0; split<=bytes.length; split++) {
    const reader=clusterReader();
    const parts=[...reader.push(bytes.subarray(0,split)),...reader.push(bytes.subarray(split))];
    reader.finish();
    assert.deepEqual(parts,expected);
    assert.deepEqual([...bytes],original);
  }
  const short=clusterReader();
  short.push(bytes.slice(0,-1));
  assert.throws(()=>short.finish(),/structure/);
  const sameTrack=clusterReader();
  assert.throws(()=>sameTrack.push(Uint8Array.from([...header,...audio,0xa3,0x85,0x82,0,1,0x80,1])),/structure/);
});

test('only contiguous decoded seconds at the playhead count toward the reserve', async () => {
  const { aheadAt } = await import('../aboba-stream.js');
  const ranges = {length: 2, start: i => [0, 15][i], end: i => [5, 23][i]};
  assert.equal(aheadAt(ranges, 3), 2);
  assert.equal(aheadAt(ranges, 6), 0);
  assert.equal(aheadAt(ranges, 20), 3);
  assert.equal(aheadAt({length: 0}, 0), 0);
});

test('only rebuffer after an underrun, taking throughput, playback rate and remaining time into account', async () => {
  const { reserveSeconds } = await import('../aboba-stream.js');
  const target = overrides => reserveSeconds({
    duration: 90, at: 0, rate: 1, elapsed: 1, delivered: 5, stalls: 0, ...overrides
  });
  assert.equal(target({}), 0);
  assert.equal(target({elapsed: 100}), 0);
  assert.equal(target({stalls: 1}), 9);
  assert.equal(target({stalls: 2}), 16);
  assert.equal(target({at: 88, stalls: 2}), 2);
  assert.equal(target({duration: Infinity, stalls: 1}), 9);
  assert(target({elapsed: 10, stalls: 1}) > 45);
  assert(target({rate: 2, elapsed: 5, stalls: 1}) > target({elapsed: 5, stalls: 1}));
});

test('fast start delivers the first 256 KiB immediately, even when CORS hides the size', async () => {
  const size = 2 * 1024 * 1024 + 17;
  const events = [];
  const file = await bufferWebm(url, {
    signal: new AbortController().signal,
    fastStart: true,
    fetcher: async (_, req) => {
      if (req.method === 'HEAD') return new Response(null, {status: 405});
      const [start, end] = req.headers.Range.slice(6).split('-').map(Number);
      events.push(start);
      const data = new Uint8Array(Math.min(end + 1, size) - start);
      if (!start) data.set(bytes);
      return new Response(data, {status: 206});
    },
    onPart(part, {offset}) {
      if (!offset) {
        assert.equal(events.length, 1);
        assert.equal(part.size, 262144);
      }
    }
  });
  assert.equal(file.size, size);
  assert.deepEqual(events, [0,262144,524288,786432,1048576,2097152]);
});

const sample = Uint8Array.from([...bytes, ...bytes, ...bytes]);
function sampleRange(start, end = start + 4) {
  end = Math.min(end, sample.length - 1);
  return new Response(sample.slice(start, end + 1), {status:206, headers:{
    'Content-Range': 'bytes ' + start + '-' + end + '/' + sample.length
  }});
}
const rangeStart = req => Number(req.headers.Range.slice(6).split('-')[0]);

test('at most four ranges ahead, ordered decoder and progress despite a delayed second range', async () => {
  const starts = [], seen = [], updates = [];
  let release;
  const pending = bufferWebm(url, options(async (_,req) => {
    const start = rangeStart(req);
    starts.push(start);
    if (start === 5) await new Promise(resolve => { release = resolve; });
    return sampleRange(start);
  }, {concurrency: 20, onPart(_,info) { seen.push(info.offset); },
    progress({loaded}) { updates.push(loaded); }}));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(starts,[0,5,10,15,20]);
  assert.deepEqual(seen,[0]);
  assert.equal(updates.at(-1),5);
  release();
  await matches(await pending,sample);
  assert.deepEqual(seen,[0,5,10,15,20,25,30,35,40]);
  assert.deepEqual(starts,seen);
  assert.equal(updates.at(-1),sample.length);
  assert.deepEqual(updates,[...updates].sort((a,b)=>a-b));
});

test('closing the player cancels all four pending ranges', async () => {
  const controller = new AbortController();
  let active = 0, aborted = 0;
  const pending = bufferWebm(url, options(async (_,req) => {
    if (!rangeStart(req)) return sampleRange(0);
    active++;
    return new Promise((_,reject) => {
      req.signal.addEventListener('abort', () => { aborted++; reject(req.signal.reason); });
    });
  }, {concurrency:4,signal:controller.signal}));
  await new Promise(resolve => setImmediate(resolve));
  controller.abort();
  await assert.rejects(pending,{name:'AbortError'});
  assert.equal(active,4);
  assert.equal(aborted,4);
});

test('parallel transfer retries one broken range without re-fetching completed neighbours',async()=>{
  const starts=[];
  await matches(await bufferWebm(url,options(async(_,req)=>{
    const start=rangeStart(req);
    if(start===10 && !starts.includes(start)){
      starts.push(start);
      return new Response(null,{status:500});
    }
    starts.push(start);
    return sampleRange(start);
  },{concurrency:4})),sample);
  assert.deepEqual(starts.sort((a,b)=>a-b),[0,5,10,10,15,20,25,30,35,40]);
});

test('short ranges, throttling or ignored Range after startup cannot corrupt parallel playback',async()=>{
  for(const mode of ['short','throttle','whole']) {
    let encountered=false, active=0, peakAfter=0;
    const file=await bufferWebm(url,options(async(_,req)=>{
      const start=rangeStart(req);
      if(start===10 && !encountered){
        encountered=true;
        if(mode==='short')return sampleRange(10,12);
        if(mode==='throttle')return new Response(null,{status:429});
      }
      if(mode==='whole' && start>=10)return new Response(sample);
      if(start>=25){
        peakAfter=Math.max(peakAfter,++active);
        await new Promise(resolve=>setImmediate(resolve));
        active--;
      }
      return sampleRange(start);
    },{concurrency:4}));
    assert(encountered);
    await matches(file,sample);
    assert(peakAfter<=1,mode);
  }
});
