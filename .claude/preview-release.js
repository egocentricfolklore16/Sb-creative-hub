// Shows "ready-to-upload" the way the host will: same security headers, clean addresses, 404 page. This computer only.
const h=require('http'),f=require('fs'),p=require('path'),R=p.join(__dirname,'..','ready-to-upload');
const T={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2','.mp4':'video/mp4','.txt':'text/plain','.xml':'application/xml'};
const heads=u=>{const o={};let on;for(const l of f.readFileSync(R+'/_headers','utf8').split('\n')){if(/^\//.test(l))on=u.startsWith(l.trim().replace('*',''));else if(on&&l.trim()){const i=l.indexOf(':');o[l.slice(0,i).trim()]=l.slice(i+1).trim()}}delete o['Strict-Transport-Security'];return o};
h.createServer((q,s)=>{const [raw,qs]=q.url.split('?');let u;try{u=decodeURIComponent(raw)}catch{return s.writeHead(400).end()}const go=x=>s.writeHead(308,{location:x+(qs?'?'+qs:'')}).end();
if(u.endsWith('/index.html'))return go(u.slice(0,-10));if(u.endsWith('.html'))return go(u.slice(0,-5));
let x=p.join(R,u.endsWith('/')?u+'index.html':p.extname(u)?u:u+'.html'),c=200;if(!x.startsWith(R)||!f.existsSync(x)||f.statSync(x).isDirectory()){if(f.existsSync(p.join(R,u,'index.html')))return go(u+'/');x=R+'/404.html';c=404}
const d=f.readFileSync(x),r=/bytes=(\d+)-(\d*)/.exec(q.headers.range||''),H={...heads(u),'content-type':T[p.extname(x)]||'application/octet-stream','accept-ranges':'bytes'};
if(r){const a=+r[1],b=r[2]?+r[2]:d.length-1;return s.writeHead(206,{...H,'content-range':`bytes ${a}-${b}/${d.length}`}).end(d.subarray(a,b+1))}s.writeHead(c,H).end(d)}).listen(4174,'127.0.0.1');
