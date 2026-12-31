// Install the game before replacing the running copy. A missing shortcut icon isn't a game failure.
const VER='v198',PREFIX='buke-keep3d-',CACHE=PREFIX+VER,BASE=self.registration.scope;
const MARK='name="app-id" content="buke-kassen-3d"';
const MODELS={
  "bld3d.js": "dc7274f7c2d8ae23662769cfab3a9396be286059422c3c210ecec7c0e7792722",
  "foot3d.js": "750eae46b8c297b8c5419cc0c6ffb57663589b5a9d5c0d24c75d458623757650",
  "gfx.js": "89d29734de74749f22c0ddcc4d93c66780876cb1437d2063295886295b19bc33",
  "gfx3d.js": "d95aa8b892961e074d0403e8403a6673cd5a508c01fafaa825f12434d9b736c9",
  "hero3d.js": "4b8ea2c56e7d6d547020ee896e6b53fc4d79a4aadf7d568e69c7917879eac15f",
  "mount3d.js": "cf38baf7977ea19bad84cc26a39b9d28b6752b8c637b1d6b7c0953935afd886b"
};
// Keep install metadata independent of the game's release number.
// An update may reuse only the original, unpadded resources.
const HOME={
  "manifest.webmanifest": "dbd377da8ca457d4a520998c1da94921baf934b1e68041346100268774cd0e1c",
  "buke-round-192.png": "d2fd81147e1bef47e4f78e65b7e64e2ebb50b646e82e42b9a1d3d9d53e69bd14",
  "buke-round-512.png": "be583c94864c378de3d34ffed652a9eae514eda7c117ef89bab054f849eee9e2",
  "buke-edge-192.png": "06e90de51c056f9f7f9412d67c4f3a98785b6e0fe7b76f14220aac12e3fbab05",
  "buke-edge-512.png": "9028adb8dd8fabf7c30299102ec81df05cb4a9fbf13f1a1ea435a06e03db6550"
};
const EXTRAS=Object.keys(HOME);
const url=name=>new URL(name,BASE).href;
const mine=()=>caches.open(CACHE);
const version=t=>t.length>50000&&t.slice(0,4096).includes(MARK)&&t.slice(0,4096).includes('rel="manifest"')&&t.trimEnd().endsWith('</html>')&&t.match(/const APP_VER='(v\d+)'/)?.[1];
async function download(name,ms=16000){
  const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),ms);
  try{
    const r=await fetch(url(name),{cache:'no-store',signal:ac.signal});
    if(!r.ok||r.redirected)throw Error(name+' HTTP '+r.status);
    return {r,bytes:await r.clone().arrayBuffer()};
  }finally{clearTimeout(timer);}
}
async function page(){
  let error;
  for(const path of ['index.html','./']){
    try{
      const {r,bytes}=await download(path+'?u='+Date.now());
      if(version(new TextDecoder().decode(bytes))===VER)return r;
      error='version';
    }catch(e){error=error||'index.html';}
  }
  throw Error(error);
}
async function digest(bytes){
  const sum=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(sum),v=>v.toString(16).padStart(2,'0')).join('');
}
async function installGame(){
  const cache=await mine();
  const previous=(await caches.keys()).filter(n=>n.startsWith(PREFIX)&&n!==CACHE).reverse();
  // Reuse only the exact bytes expected by this release, scoped to this Pages directory.
  async function asset(name,hash){
    for(const key of previous){
      const old=await caches.match(url(name),{cacheName:key});
      if(old?.ok&&(!hash||await digest(await old.clone().arrayBuffer())===hash))return old;
    }
    const {r,bytes}=await download(name+(hash?'?u='+VER:''),hash?22000:5000);
    if(hash&&await digest(bytes)!==hash)throw Error(name);
    return r;
  }
  let file='index.html';
  try{
    const html=await page();
    const files=Object.entries(MODELS);
    for(let i=0;i<files.length;i+=2){
      const pair=files.slice(i,i+2);
      const jobs=await Promise.allSettled(pair.map(async([name,hash])=>cache.put(url(name),await asset(name,hash))));
      const j=jobs.findIndex(a=>a.status==='rejected');
      if(j>=0){file=pair[j][0];throw jobs[j].reason;}
    }
    // A valid cached index is the completion marker used by earlier versions.
    file='index.html';await cache.put(url(file),html);
    await Promise.allSettled(EXTRAS.map(async name=>cache.put(url(name),await asset(name,HOME[name]))));
    await self.skipWaiting();
  }catch(e){
    const reason=e.name==='QuotaExceededError'?'quota':e.message==='version'?'version':file;
    const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for(const client of clients)if(client.url.startsWith(BASE))client.postMessage({type:'buke-failed',version:VER,reason});
    throw e;
  }
}
self.addEventListener('install',event=>event.waitUntil(installGame()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await self.clients.claim();
  for(const name of await caches.keys()){
    if(name===CACHE||!name.startsWith(PREFIX))continue;
    const old=await caches.open(name);
    if(await old.match(url('index.html')))await caches.delete(name);
  }
})()));
self.addEventListener('message',event=>{
  if(event.data==='buke-version'&&event.ports[0])event.ports[0].postMessage(VER);
});
self.addEventListener('fetch',event=>{
  const req=event.request;if(req.method!=='GET')return;
  if(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(req.url)){
    event.respondWith((async()=>{
      const cache=await mine(),hit=await cache.match(req);
      if(hit)return hit;
      const res=await fetch(req);
      if(res.ok||res.type==='opaque')await cache.put(req,res.clone()).catch(()=>{});
      return res;
    })());
    return;
  }
  if(!req.url.startsWith(BASE))return;
  const u=new URL(req.url);
  const path=u.pathname.slice(new URL(BASE).pathname.length);
  if(req.mode==='navigate'&&!u.searchParams.has('u')&&(!path||path==='index.html')){
    event.respondWith(mine().then(c=>c.match(url('index.html'))).then(hit=>hit||fetch(req)));
    return;
  }
  // Installed copies may still request a historic manifest or icon.
  // Never select a legacy asset from a repository or a previous cache.
  const old=/^(?:icon-(?:maskable|plain|full)(?:-[^/]+)?|buke-home)-(192|512)\.png$/i.exec(path);
  const touch=/^apple-touch-icon(?:-\d+x\d+)?(?:-precomposed)?\.png$/i.test(path);
  const name=old?'buke-edge-'+old[1]+'.png':touch?'buke-edge-192.png':path;
  if(u.searchParams.has('u')&&!EXTRAS.includes(name))return;
  if(!Object.prototype.hasOwnProperty.call(MODELS,name)&&!EXTRAS.includes(name))return;
  event.respondWith((async()=>{
    const cache=await mine(),key=url(name),hit=await cache.match(key);
    if(hit)return hit;
    if(EXTRAS.includes(name)){
      const {r,bytes}=await download(name+'?u='+VER,5000);
      if(await digest(bytes)!==HOME[name])return Response.error();
      await cache.put(key,r.clone()).catch(()=>{});
      return r;
    }
    const r=await fetch(key);
    if(r.ok&&!r.redirected)await cache.put(key,r.clone()).catch(()=>{});
    return r;
  })());
});
