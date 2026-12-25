const h=require('http'),f=require('fs'),p=require('path'),R=p.join(__dirname,'..');
const T={'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.mp4':'video/mp4','.woff2':'font/woff2'};
h.createServer((q,s)=>{let u;try{u=decodeURIComponent(q.url.split('?')[0])}catch{return s.writeHead(400).end()}if(u.endsWith('/'))u+='index.html';const x=p.join(R,u);
if(!x.startsWith(R)||/[\\/](\.|supabase[\\/]|src[\\/])|\.md$/i.test(x.slice(R.length)))return s.writeHead(403).end();f.readFile(x,(e,d)=>e?s.writeHead(404).end():s.writeHead(200,{'content-type':T[p.extname(x)]||'text/plain','cache-control':'no-store'}).end(d))}).listen(4173,'127.0.0.1');
