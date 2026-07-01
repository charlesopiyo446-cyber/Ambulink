const http=require('http');
const PW='Ambulink@123';
const login=(phone)=>new Promise(r=>{const d=JSON.stringify({phone,password:PW});const q=http.request({host:'localhost',port:3000,path:'/api/v1/auth/login',method:'POST',headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(d)}},res=>{let b='';res.on('data',c=>b+=c);res.on('end',()=>{let j;try{j=JSON.parse(b);}catch{j={};}r({status:res.statusCode,role:j?.data?.user?.role,t:j?.data?.user?.tenantId??j?.data?.user?.tenant_id});});});q.on('error',e=>r({status:0}));q.write(d);q.end();});
const phones=[];
for(const t of[1,2,3])for(let n=1;n<=5;n++)phones.push(`+25671${t}00000${n}`);
for(let n=1;n<=10;n++)phones.push(`+2567200000${String(n).padStart(2,'0')}`);
(async()=>{let p=0,f=0;for(const ph of phones){const r=await login(ph);const ok=r.status===200&&r.role;console.log(`${ok?'✓':'✗'} ${ph} -> ${r.status} ${r.role||''} t=${r.t??'-'}`);ok?p++:f++;}console.log(`\n${p} passed, ${f} failed`);process.exit(0);})();
