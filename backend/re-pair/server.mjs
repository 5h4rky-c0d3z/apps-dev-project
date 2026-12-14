import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 3000);
const demo = process.env.REPAIR_DEMO === '1' || (process.env.REPAIR_DEMO !== '0' && host === '127.0.0.1');
const dbPath = process.env.REPAIR_DB || fileURLToPath(new URL('./data/repair.sqlite',import.meta.url));
mkdirSync(dirname(dbPath),{recursive:true});
const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
const get = (sql,...params) => db.prepare(sql).get(...params);
const all = (sql,...params) => db.prepare(sql).all(...params);
const run = (sql,...params) => db.prepare(sql).run(...params);
const now = () => new Date().toISOString();
// Additive upgrade for databases created by v0.1.
for (const [table,columns] of Object.entries({
 users:{avatar:'TEXT',suspension_reason:'TEXT',bio:"TEXT NOT NULL DEFAULT ''"},
 assets:{other_item:"TEXT NOT NULL DEFAULT ''"},
 requests:{other_item:"TEXT NOT NULL DEFAULT ''",item_description:"TEXT NOT NULL DEFAULT ''",ranking:"TEXT NOT NULL DEFAULT '[]'",extra_photos:"TEXT NOT NULL DEFAULT '[]'"},
 notifications:{actor:'INTEGER',name_source:'TEXT',detail:'TEXT',category:'TEXT',request_ref:'INTEGER',report_ref:'INTEGER'}
})) {
 const existing=new Set(all('PRAGMA table_info('+table+')').map(c=>c.name));
 for(const [name,type] of Object.entries(columns)) if(!existing.has(name)) db.exec('ALTER TABLE '+table+' ADD COLUMN '+name+' '+type);
}
// Replace the old (client, provider) uniqueness while keeping review IDs and their report links.
if(!all('PRAGMA table_info(reviews)').some(column=>column.name==='request_id')){
 db.exec('PRAGMA foreign_keys=OFF');
 try{
  txn(()=>{
   db.exec(`CREATE TABLE reviews_next (
    id INTEGER PRIMARY KEY,client INTEGER NOT NULL REFERENCES users(id),provider INTEGER NOT NULL REFERENCES providers(user_id),
    request_id INTEGER REFERENCES requests(id),rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
    body TEXT NOT NULL,photos TEXT NOT NULL DEFAULT '[]',created TEXT NOT NULL,updated_at TEXT
   );
   INSERT INTO reviews_next (id,client,provider,rating,body,photos,created)
   SELECT id,client,provider,rating,body,photos,created FROM reviews;
   DROP TABLE reviews;
   ALTER TABLE reviews_next RENAME TO reviews;`);
   if(all('PRAGMA foreign_key_check').length)throw new Error('Review migration did not preserve foreign keys.');
  });
 } finally {
  db.exec('PRAGMA foreign_keys=ON');
 }
}
db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS one_review_per_request_provider ON reviews(request_id,provider) WHERE request_id IS NOT NULL;
 CREATE INDEX IF NOT EXISTS provider_reviews_lookup ON reviews(provider,id);
 CREATE INDEX IF NOT EXISTS review_edit_day ON review_edits(client,day);`);
const vehicles=['Motorcycle','Tricycle','Car','Van','Truck','Jeepney','Bicycle','Other vehicle'];
const hardware=['Phone','Laptop','Desktop','Tablet','Appliance','Other device'];
const isOther=item=>item==='Other vehicle'||item==='Other device';
const itemName=r=>r.other_item||r.item;
const localTime=value=>new Intl.DateTimeFormat('en-PH',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Manila'}).format(new Date(value));
const day = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',dateStyle:'short'}).format(new Date());
const parse = JSON.parse;
const json = JSON.stringify;
const send = (res,data,status=200) => {
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
 res.end(json(data));
};
function requireThat(ok,message,status=400) {
 if (!ok) throw Object.assign(new Error(message),{status});
}
function txn(work) {
 db.exec('BEGIN IMMEDIATE');
 try { const result=work(); db.exec('COMMIT'); return result; }
 catch(error) { db.exec('ROLLBACK'); throw error; }
}
function clean(value,max=4000) {
 return typeof value==='string' ? value.trim().slice(0,max) : '';
}
function number(value,min,max) {
 if (value==='' || value==null) return null;
 const result=Number(value);
 return Number.isFinite(result) && result>=min && result<=max ? result : null;
}
function image(value,required=false) {
 if (!value) {
  requireThat(!required,'Please attach a photo.');
  return null;
 }
 requireThat(typeof value==='string' && value.length<=2_900_000,'Each photo must be under 2 MB.');
 const match=/^data:image\/(png|jpeg|webp);base64,([a-z\d+/=]+)$/i.exec(value);
 requireThat(match,'Use a PNG, JPEG, or WebP photo.');
 const bytes=Buffer.from(match[2],'base64');
 const valid=match[1]==='png' ? bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))
  : match[1]==='jpeg' ? bytes[0]===255 && bytes[1]===216
  : bytes.toString('ascii',0,4)==='RIFF' && bytes.toString('ascii',8,12)==='WEBP';
 requireThat(valid && bytes.length<=2*1024*1024,'The photo is invalid or too large.');
 return value;
}
const requestImages = r => [r.photo,...parse(r.extra_photos)].filter(Boolean);
function requestUploads(b,required){
 const files=b.photos??(b.photo?[b.photo]:[]);
 requireThat(Array.isArray(files)&&files.length<=10,'Attach up to ten request photos.');
 requireThat(!required||files.length>0,'Please attach at least one distress photo.');
 return files.map(file=>image(file,true));
}
const images = value => (Array.isArray(value)?value.slice(0,3):[]).map(x=>image(x,true));
function passwordHash(password,salt=randomBytes(16).toString('hex')) {
 return salt+':'+scryptSync(password,salt,64).toString('hex');
}
function passwordMatches(password,digest) {
 if (!digest) return false;
 return timingSafeEqual(Buffer.from(passwordHash(password,digest.split(':')[0])),Buffer.from(digest));
}
function createAccount(b,role) {
 const name=clean(b.name,100), email=clean(b.email,160).toLowerCase(), password=clean(b.password,128);
 requireThat(name && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Enter a name and valid email.');
 requireThat(password.length>=8,'Use a password of at least eight characters.');
 requireThat(!get('SELECT id FROM users WHERE email=?',email),'This email is already registered.',409);
 const id=Number(run('INSERT INTO users(role,name,email,password,created) VALUES(?,?,?,?,?)',role,name,email,passwordHash(password),now()).lastInsertRowid);
 if(role==='provider') run('INSERT INTO providers(user_id) VALUES(?)',id);
 return id;
}
function active(u) {
 return u && (!u.suspended_until || u.suspended_until<=now());
}
function safeUser(u) {
 return {id:u.id,role:u.role,name:u.name,email:u.email,phone:u.phone,address:u.address,avatar:u.avatar,bio:u.bio,prefs:parse(u.prefs)};
}
function cookie(value,maxAge) {
 return 'repair_session='+value+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+maxAge+(process.env.REPAIR_HTTPS==='1'?'; Secure':'');
}
const tokenHash = token => createHash('sha256').update(token).digest('hex');
const sessionToken = req => (req.headers.cookie||'').match(/(?:^|;\s*)repair_session=([a-f\d]{64})/)?.[1];
function login(res,id) {
 const token=randomBytes(32).toString('hex');
 run('INSERT INTO sessions VALUES(?,?,?)',tokenHash(token),id,Date.now()+86_400_000);
 res.setHeader('Set-Cookie',cookie(token,86400));
}
function notify(id,body,href,actor=null,nameSource=null,detail=null,context={}) {
 const prefs=parse(get('SELECT prefs FROM users WHERE id=?',id).prefs);
 const messageAlert=body.startsWith('New message');
 const requestAlert=href.startsWith('#request/') || body.includes('accepted your ');
 if((messageAlert && prefs.messages===false) || (requestAlert && prefs.updates===false)) return;
 run('INSERT INTO notifications(user_id,body,href,created,actor,name_source,detail,category,request_ref,report_ref) VALUES(?,?,?,?,?,?,?,?,?,?)',
  id,body,href,now(),actor,nameSource,detail,context.category??null,context.request??null,context.report??null);
}
function legacyAlerts() {
 const rows=all("SELECT id,user_id,body,href FROM notifications WHERE actor IS NULL AND href LIKE '#chat/%'");
 for(const n of rows){
  const c=get('SELECT * FROM chats WHERE id=?',Number(n.href.split('/')[1]));
  if(!c || ![c.client,c.provider].includes(n.user_id)) continue;
  const actor=c.client===n.user_id?c.provider:c.client;
  if(n.body.startsWith('New message from ')) run("UPDATE notifications SET body='New message from {name}',actor=?,name_source=? WHERE id=?",actor,actor===c.provider?'provider':'display',n.id);
  else if(/ accepted your (distress|service) request$/.test(n.body)) run("UPDATE notifications SET body=?,actor=?,name_source='provider' WHERE id=?",n.body.replace(/^.+?(?= accepted your )/,'{name}'),actor,n.id);
 }
}
legacyAlerts();
const noticeTitles={
 request:'New repair request',distress:'New vehicle distress request',accepted:'Request accepted',
 claimed:'Distress request claimed',cancelled:'Request cancelled',message:'New message',
 verified:'Provider profile verified',changes:'Profile changes requested',suspension:'Notice of suspension',
 lifted:'Suspension lifted',report:'Report reviewed',rating:'New rating',rating_update:'Rating updated'
};
function noticeCategory(n){
 if(n.category)return n.category;
 const rules=[
  ['New vehicle distress','distress'],['New service request','request'],['New message','message'],
  ['Distress request already claimed','claimed'],['A request was cancelled','cancelled'],
  ['Your provider profile was verified','verified'],['Profile changes requested','changes'],
  ['Account suspended','suspension'],['Account suspension lifted','lifted'],['Your report was reviewed','report']
 ];
 return rules.find(([prefix])=>n.body.startsWith(prefix))?.[1] ||
  (n.body.includes('accepted your ')?'accepted':null);
}
function notificationView(n,u,full=false){
 const actor=n.actor?get('SELECT u.name,p.name listing FROM users u LEFT JOIN providers p ON p.user_id=u.id WHERE u.id=?',n.actor):null;
 const name=n.name_source==='provider'?actor?.listing:actor?.name;
 const category=noticeCategory(n),body=n.body.replaceAll('{name}',()=>name||actor?.name||'A participant');
 const view={id:n.id,title:noticeTitles[category]||'Notification',body,detail:n.detail,read:n.read,created:n.created,category};
 if(!full)return view;
 const requestId=n.request_ref || Number(n.href.match(/^#request\/(\d+)$/)?.[1]);
 if(requestId){
  const r=get(`SELECT id,kind,item,other_item,problem,status,photo,extra_photos FROM requests
   WHERE id=? AND (client=? OR EXISTS(SELECT 1 FROM recipients WHERE request_id=requests.id AND provider=?))`,requestId,u.id,u.id);
  if(r)view.request={id:r.id,item:itemName(r),problem:r.problem.slice(0,400),status:r.status,photo:r.photo,photos:requestImages(r)};
 }
 if(category==='report'){
  let report=n.report_ref?get('SELECT * FROM reports WHERE id=? AND reporter=? AND status=?',n.report_ref,u.id,'resolved'):null;
  if(!report && !n.report_ref){
   const candidates=all(`SELECT * FROM reports WHERE reporter=? AND status='resolved'
    AND abs(julianday(resolved)-julianday(?))*86400<=2 LIMIT 2`,u.id,n.created);
   if(candidates.length===1)report=candidates[0];
  }
  if(report){
   const target=get('SELECT u.name,p.name listing FROM users u LEFT JOIN providers p ON p.user_id=u.id WHERE u.id=?',report.target);
   view.report={id:report.id,target:target?.listing||target?.name||'Reported account',
    submitted:report.created,original_reason:report.reason,photos:parse(report.photos),
    source:report.review_id?'Review':report.chat_id?'Conversation':'Request',request_id:report.request_id,
    outcome:{dismiss:'Dismissed',cancel:'Linked request cancelled',suspend:'Account suspended'}[report.resolution],
    reason:report.resolution_reason};
  }
 }
 if(n.href.startsWith('#chat/')){
  const id=Number(n.href.split('/')[1]);
  if(get('SELECT 1 FROM chats WHERE id=? AND (client=? OR provider=?)',id,u.id,u.id)){
   view.action={href:'#chat/'+id,label:'Open conversation'};
  }
 }else if(n.href==='#reviews' && u.role==='provider' && ['rating','rating_update'].includes(category)){
  view.action={href:'#reviews',label:'View ratings and reviews'};
 }else if(view.request){
  view.action={href:'#request/'+view.request.id,label:'View request'};
 }else if(n.href==='#profile' && ['verified','changes'].includes(category)){
  view.action={href:'#profile',label:'Open provider profile'};
 }
 return view;
}
function log(admin,action,details) {
 run('INSERT INTO audit(admin_id,action,details,created) VALUES(?,?,?,?)',admin,action,details,now());
}
const providerFields=`p.*, coalesce((SELECT round(avg(rating),1) FROM reviews WHERE provider=p.user_id),0) rating,
 (SELECT count(*) FROM reviews WHERE provider=p.user_id) review_count`;
const publicWhere=`p.status='verified' AND p.submitted=1 AND (u.suspended_until IS NULL OR u.suspended_until<=?)`;
function directory() {
 return all(`SELECT ${providerFields} FROM providers p JOIN users u ON u.id=p.user_id WHERE ${publicWhere} ORDER BY p.name`,now()).map(providerView);
}
function providerView(p) {
 return p && {...p,categories:parse(p.categories),photos:parse(p.photos)};
}
function providerById(id) {
 return providerView(get(`SELECT ${providerFields} FROM providers p JOIN users u ON u.id=p.user_id WHERE p.user_id=? AND ${publicWhere}`,id,now()));
}
function distance(a,b) {
 if (a.lat==null || a.lng==null || b.lat==null || b.lng==null) return null;
 const rad=x=>x*Math.PI/180;
 const h=Math.sin(rad(b.lat-a.lat)/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(rad(b.lng-a.lng)/2)**2;
 return Math.round(12742*Math.asin(Math.sqrt(Math.min(1,h)))*10)/10;
}
function terms(value) {
 return [...new Set(clean(value).toLowerCase().match(/[a-z0-9]{2,}/g)||[])];
}
function rank(b) {
 const keys=terms([b.item,b.other_item,b.tag,b.item_description,b.problem].join(' '));
 return directory().filter(p=>p.available && p.categories.includes(b.kind)).map(p=>{
  const km=distance(b,p), special=terms(p.tags);
  const hits=keys.filter(k=>special.includes(k));
  const score=Math.round(20+Math.min(hits.length*10,40)+(km===null?0:Math.max(0,25-km*3))+p.rating*3);
  return {...p,km,score,hits};
 }).sort((a,b)=>b.score-a.score || (a.km??Infinity)-(b.km??Infinity) || a.name.localeCompare(b.name));
}
function chat(client,provider) {
 run('INSERT OR IGNORE INTO chats(client,provider) VALUES(?,?)',client,provider);
 return get('SELECT id FROM chats WHERE client=? AND provider=?',client,provider).id;
}
function accessChat(id,u) {
 const c=get('SELECT * FROM chats WHERE id=? AND (client=? OR provider=?)',id,u.id,u.id);
 requireThat(c,'Conversation unavailable.',404);
 return c;
}
function editsLeft(client){
 return Math.max(0,3-get('SELECT count(*) n FROM review_edits WHERE client=? AND day=?',client,day()).n);
}
const reviewRows=`SELECT rv.*,u.name,r.kind request_kind,r.item request_item,r.other_item request_other_item
 FROM reviews rv JOIN users u ON u.id=rv.client LEFT JOIN requests r ON r.id=rv.request_id`;
function reviewView(r){
 return {...r,photos:parse(r.photos),photo_revision:photoRevision(r.photos),
  request_label:r.request_id?(r.request_other_item||r.request_item)+' #'+r.request_id:null};
}
function reviewInput(b,previous){
 const rating=Number(b.rating), body=clean(b.body), saved=previous?parse(previous.photos):[];
 const removed=b.remove_photos??[], extra=b.photos??[];
 requireThat(Number.isInteger(rating)&&rating>=1&&rating<=5&&body,'Select a rating and add a comment.');
 requireThat(Array.isArray(removed)&&removed.every(i=>Number.isInteger(i)&&i>=0&&i<saved.length),'Select valid photos to remove.');
 requireThat(Array.isArray(extra)&&extra.length<=3,'Choose up to three review photos.');
 const retained=saved.filter((_,i)=>!removed.includes(i));
 requireThat(retained.length+extra.length<=3,'Keep up to three review photos in total.');
 return {rating,body,photos:json([...retained,...images(extra)])};
}
function requestInput(b) {
 const kind=clean(b.kind,12), item=clean(b.item,100), problem=clean(b.problem), address=clean(b.address,250);
 const brand=clean(b.brand,100), model=clean(b.model,100), tag=clean(b.tag,100);
 const other_item=isOther(item)?clean(b.other_item,100):'', item_description=clean(b.item_description);
 const lat=number(b.lat,-90,90), lng=number(b.lng,-180,180);
 requireThat(['hardware','vehicle','distress'].includes(kind) && (kind==='hardware'?hardware:vehicles).includes(item) && problem && address,'Choose an item and provide the address and problem.');
 requireThat(!isOther(item)||other_item,'Specify the other item.');
 requireThat(kind==='distress' || (brand && tag && item_description),'Brand, item description, and service or problem tag are required.');
 requireThat(kind!=='distress' || (lat!==null && lng!==null),'Distress requests need exact map coordinates.');
 requireThat((b.lat==null||b.lat===''||lat!==null)&&(b.lng==null||b.lng===''||lng!==null),'Enter valid map coordinates.');
 return {kind,item,other_item,item_description,problem,address,lat,lng,brand,model,tag};
}
const rankingSummary=rows=>rows.map(({user_id,name,km,score,hits,rating})=>({user_id,name,km,score,hits,rating}));
function requestDetail(id,u,withPhotos=true) {
 const fieldsSql=withPhotos?'r.*':`r.id,r.client,r.kind,r.item,r.other_item,r.brand,r.model,r.tag,r.item_description,
 r.problem,r.address,r.lat,r.lng,r.created,r.status,r.claimed_by,r.ranking`;
 const r=get(`SELECT ${fieldsSql}, u.name client_name FROM requests r JOIN users u ON u.id=r.client WHERE r.id=?`,id);
 requireThat(r,'Request unavailable.',404);
 if(u.role==='client') requireThat(r.client===u.id,'Request unavailable.',404);
 if(u.role==='provider') requireThat(get('SELECT 1 FROM recipients WHERE request_id=? AND provider=?',id,u.id),'Request unavailable.',404);
 const {extra_photos,...fields}=r;
 let visible={...fields,photos:withPhotos?requestImages(r):[],ranking:u.role==='client'?parse(r.ranking):[],notice_cursor:contextCursor(u.id,'request',id)};
 if(u.role==='provider' && r.kind==='distress' && r.claimed_by!==u.id) visible={...visible,address:'Exact location shared after claiming',lat:null,lng:null};
 visible.recipients=all(`SELECT e.provider,e.status,e.accepted,p.name,
 (SELECT id FROM chats WHERE client=? AND provider=e.provider) chat_id,
 (SELECT round(avg(rating),1) FROM reviews WHERE provider=e.provider) rating
 FROM recipients e JOIN providers p ON p.user_id=e.provider WHERE e.request_id=? AND (?<>'provider' OR e.provider=?) ORDER BY e.provider`,r.client,id,u.role,u.id);
 if(u.role==='client' && r.kind!=='distress' && r.status==='open' && visible.recipients.length<5){
  const already=new Set(visible.recipients.map(e=>e.provider));
  visible.addable=rankingSummary(rank(r)).filter(p=>!already.has(p.user_id));
 }
 return visible;
}
const photoRevision=value=>createHash('sha256').update(value).digest('hex');
function profileUpdate(user,body) {
 const phone=clean(body.contact_phone,40);
 requireThat(!phone || /^09\d{9}$/.test(phone),'Enter an 11-digit mobile number starting with 09.');
 const name=clean(body.name,120), address=clean(body.address,250), description=clean(body.description);
 const lat=number(body.lat,-90,90),lng=number(body.lng,-180,180);
 const cats=(Array.isArray(body.categories)?body.categories:[]).filter(x=>['vehicle','hardware'].includes(x));
 requireThat(name && address && description && cats.length && lat!==null && lng!==null,'Fill in the profile, categories, and coordinates.');
 const old=get('SELECT * FROM providers WHERE user_id=?',user.id);
 const kept=parse(old.photos);
 const removal=body.remove_photos??[];
 requireThat(Array.isArray(removal) && removal.every(i=>Number.isInteger(i)&&i>=0&&i<kept.length),'Select valid photos to remove.');
 if(removal.length)requireThat(body.photo_revision===photoRevision(old.photos),'Photos changed in another session. Reopen your profile and try again.',409);
 requireThat(!Array.isArray(body.photos)||body.photos.length<=3,'Keep up to three provider photos.');
 const photos=[...kept.filter((_,i)=>!removal.includes(i)),...images(body.photos)];
 requireThat(photos.length>0 && photos.length<=3,'Keep one to three provider photos. Remove a saved photo before adding more if needed.');
 requireThat(['shop','independent'].includes(body.type),'Choose a provider type.');
 const changedLocation=old.lat!==lat || old.lng!==lng || old.name!==name;
 const needsReview=old.status!=='verified' || changedLocation;
 run(`UPDATE providers SET name=?,address=?,description=?,lat=?,lng=?,categories=?,tags=?,employees=?,type=?,photos=?,status=?,
 reason=CASE WHEN ? THEN '' ELSE reason END,submitted=1 WHERE user_id=?`,
 name,address,description,lat,lng,json([...new Set(cats)]),clean(body.tags),clean(body.employees),body.type,
 json(photos),needsReview?'pending':'verified',Number(needsReview),user.id);
 if(body.contact_phone!==undefined) run('UPDATE users SET phone=? WHERE id=?',phone,user.id);
}
async function readBody(req,maxBytes) {
 requireThat(req.headers['content-type']?.startsWith('application/json'),'JSON body required.',415);
 let bytes=0;
 const chunks=[];
 for await (const chunk of req) {
  bytes+=chunk.length;
  requireThat(bytes<=maxBytes,'Upload too large.',413);
  chunks.push(chunk);
 }
 try { return parse(Buffer.concat(chunks).toString()); } catch { requireThat(false,'Invalid JSON.'); }
}

const routes=[];
function route(method,path,role,handler) {
 routes.push({method,pattern:new RegExp('^'+path+'$'),role,handler});
}
route('POST','/register',null,({b,res})=>{
 requireThat(['client','provider'].includes(b.role),'Choose a client or service provider account.');
 const id=txn(()=>createAccount(b,b.role));
 login(res,id);
 return {user:safeUser(get('SELECT * FROM users WHERE id=?',id))};
});
const attempts=new Map();
route('POST','/login',null,({b,req,res})=>{
 const key=req.socket.remoteAddress, current=Date.now();
 for(const [ip,a] of attempts) if(a.until<current) attempts.delete(ip);
 const attempt=attempts.get(key)||{count:0,until:current+60_000};
 requireThat(attempt.count<15,'Too many attempts. Try again in a minute.',429);
 attempts.set(key,{...attempt,count:attempt.count+1});
 const u=get('SELECT * FROM users WHERE email=?',clean(b.email,160).toLowerCase());
 requireThat(u && passwordMatches(clean(b.password,128),u.password) && (!b.admin || u.role==='admin'),'Invalid credentials.',401);
 if(!active(u)){
  const duration=Math.max(1,Math.ceil((Date.parse(u.suspended_until)-Date.now())/86_400_000));
  const message='This account is suspended until '+localTime(u.suspended_until)+' (about '+duration+' day'+(duration===1?'':'s')+' remaining).';
  throw Object.assign(new Error(message),{status:403,notice:{title:'Notice of suspension',until:u.suspended_until,reason:u.suspension_reason}});
 }
 attempts.delete(key);
 login(res,u.id);
 return {user:safeUser(u)};
});
route('POST','/logout','*',({req,res})=>{
 run('DELETE FROM sessions WHERE id=?',tokenHash(sessionToken(req)));
 res.setHeader('Set-Cookie',cookie('',0));
 return {ok:true};
});
route('GET','/me',null,({u})=>({user:u?safeUser(u):null}));
route('GET','/providers','client',()=>directory());
route('GET','/providers/(\\d+)','client',({u,id})=>{
 const p=providerById(id);
 requireThat(p,'Provider unavailable.',404);
 const reviews=all(reviewRows+' WHERE rv.provider=? ORDER BY rv.id DESC',id).map(reviewView);
 const eligible=all(`SELECT r.id,r.kind,r.item,r.other_item,e.accepted FROM recipients e JOIN requests r ON r.id=e.request_id
  WHERE r.client=? AND e.provider=? AND e.status='accepted' AND r.status<>'cancelled'
  AND NOT EXISTS (SELECT 1 FROM reviews v WHERE v.request_id=r.id AND v.provider=e.provider)
  ORDER BY e.accepted DESC,r.id DESC`,u.id,id);
 return {provider:p,reviews,eligible,edits_left:editsLeft(u.id)};
});
route('POST','/providers/(\\d+)/contact','client',({u,id})=>{
 requireThat(providerById(id),'Provider unavailable.',404);
 return {chat:chat(u.id,id)};
});
route('POST','/providers/(\\d+)/review','client',({u,id,b})=>txn(()=>{
 requireThat(providerById(id),'Provider unavailable.',404);
 const requestId=Number(b.request_id), req=get(`SELECT r.* FROM requests r JOIN recipients e ON e.request_id=r.id
  WHERE r.id=? AND r.client=? AND e.provider=? AND e.status='accepted' AND r.status<>'cancelled'`,requestId,u.id,id);
 requireThat(req,'Select a request accepted by this provider.',403);
 requireThat(!get('SELECT 1 FROM reviews WHERE request_id=? AND provider=?',requestId,id),'You already rated this provider for that request. Edit the existing rating from its menu.',409);
 const review=reviewInput(b);
 const result=run('INSERT INTO reviews(client,provider,request_id,rating,body,photos,created) VALUES(?,?,?,?,?,?,?)',
  u.id,id,requestId,review.rating,review.body,review.photos,now());
 notify(id,'{name} rated your service.','#reviews',u.id,'display',
  itemName(req)+' #'+requestId+' · '+review.rating+'/5 stars · '+review.body,{category:'rating',request:requestId});
 return {ok:true,id:Number(result.lastInsertRowid),edits_left:editsLeft(u.id)};
}));
route('POST','/reviews/(\\d+)/edit','client',({u,id,b})=>txn(()=>{
 const previous=get('SELECT * FROM reviews WHERE id=? AND client=?',id,u.id);
 requireThat(previous,'Rating unavailable.',404);
 requireThat(previous.request_id,'This older rating is not linked to an accepted request and cannot be edited.',409);
 requireThat(b.photo_revision===photoRevision(previous.photos)&&b.revision===(previous.updated_at||previous.created),
  'The rating changed in another window. Reload it before editing.',409);
 const review=reviewInput(b,previous);
 if(review.rating===previous.rating && review.body===previous.body && review.photos===previous.photos){
  return {ok:true,changed:false,edits_left:editsLeft(u.id)};
 }
 requireThat(editsLeft(u.id)>0,'Daily rating-edit limit reached. You can edit again after midnight in Manila.',429);
 const stamp=new Date(Math.max(Date.now(),Date.parse(previous.updated_at||previous.created)+1)).toISOString();
 run('UPDATE reviews SET rating=?,body=?,photos=?,updated_at=? WHERE id=?',review.rating,review.body,review.photos,stamp,id);
 run('INSERT INTO review_edits(review_id,client,day,created) VALUES(?,?,?,?)',id,u.id,day(),stamp);
 notify(previous.provider,'{name} updated their rating.','#reviews',u.id,'display',
  'Request #'+previous.request_id+' · '+review.rating+'/5 stars · '+review.body,
  {category:'rating_update',request:previous.request_id});
 return {ok:true,changed:true,edits_left:editsLeft(u.id)};
}));
route('POST','/profile','*',({u,b})=>{
 const name=clean(b.name,100);
 requireThat(name,'Enter your name.');
 const phone=clean(b.phone,40);
 requireThat(!phone || /^09\d{9}$/.test(phone),'Enter an 11-digit mobile number starting with 09.');
 run('UPDATE users SET name=?,phone=?,address=?,avatar=?,bio=? WHERE id=?',name,phone,clean(b.address,250),b.photo?image(b.photo):u.avatar,
  b.bio===undefined?u.bio:clean(b.bio,500),u.id);
 return {ok:true};
});
route('POST','/settings','*',({u,b})=>{
 const prefs={messages:!!b.messages,updates:!!b.updates,location:!!b.location,language:'English'};
 txn(()=>{
  run('UPDATE users SET prefs=? WHERE id=?',json(prefs),u.id);
  if(u.role==='provider') run('UPDATE providers SET available=?,distress=? WHERE user_id=?',Number(!!b.available),Number(!!b.distress),u.id);
 });
 return {ok:true};
});
route('GET','/assets','client',({u})=>all('SELECT * FROM assets WHERE user_id=? ORDER BY id DESC',u.id));
route('POST','/assets','client',({u,b})=>{
 const item=clean(b.item,100);
 const other=isOther(item)?clean(b.other_item,100):'';
 requireThat((b.category==='vehicle'?vehicles:b.category==='hardware'?hardware:[]).includes(item),'Choose an item that matches the saved category.');
 requireThat(!isOther(item)||other,'Specify the other item.');
 const fields=[b.category,item,clean(b.brand,100),clean(b.model,100),clean(b.description),other];
 if(b.id) requireThat(run('UPDATE assets SET category=?,item=?,brand=?,model=?,description=?,other_item=? WHERE user_id=? AND id=?',...fields,u.id,Number(b.id)).changes,'Saved item unavailable.',404);
 else run('INSERT INTO assets(user_id,category,item,brand,model,description,other_item) VALUES(?,?,?,?,?,?,?)',u.id,...fields);
 return {ok:true};
});
route('POST','/assets/(\\d+)/remove','client',({u,id})=>{
 run('DELETE FROM assets WHERE id=? AND user_id=?',id,u.id);
 return {ok:true};
});
route('GET','/provider-profile','provider',({u})=>{
 const row=get(`SELECT ${providerFields} FROM providers p WHERE p.user_id=?`,u.id);
 return {...providerView(row),contact_phone:u.phone,photo_revision:photoRevision(row.photos)};
});
route('POST','/provider-profile','provider',({u,b})=>{
 txn(()=>profileUpdate(u,b));
 return {ok:true};
});
route('GET','/provider-reviews','provider',({u,req})=>{
 const reviews=all(reviewRows+' WHERE rv.provider=? ORDER BY rv.id DESC',u.id).map(reviewView);
 if(new URL(req.url,'http://localhost').searchParams.has('with_context'))return {reviews,notice_cursor:contextCursor(u.id,'reviews',0)};
 return reviews;
});
route('POST','/match','client',({b})=>{
 const input=requestInput(b);
 requireThat(input.kind!=='distress','Use the distress request form.');
 return rank(input);
});
route('POST','/requests','client',({u,b})=>txn(()=>{
 const token=clean(b.token,80)||null;
 const prior=token?get('SELECT id FROM requests WHERE client=? AND client_token=?',u.id,token):null;
 if(prior) return {id:prior.id,recipients:get('SELECT count(*) n FROM recipients WHERE request_id=?',prior.id).n};
 const r=requestInput(b);
 const [photo=null,...extraPhotos]=requestUploads(b,r.kind==='distress');
 const d=day();
 requireThat(get('SELECT count(*) n FROM requests WHERE client=? AND kind=? AND day=?',u.id,r.kind,d).n<3,'Daily limit reached for this request type.',429);
 let providers, ranking=[];
 if(r.kind==='distress') {
  requireThat(!get("SELECT 1 FROM requests WHERE client=? AND kind='distress' AND status='open'",u.id),'You already have a pending distress request. Cancel it or wait for a provider to claim it.',409);
  providers=directory().filter(p=>p.available && p.distress && p.categories.includes('vehicle')).map(p=>p.user_id);
 } else {
  providers=[...new Set((Array.isArray(b.providers)?b.providers:[]).map(Number))];
  requireThat(providers.length>0 && providers.length<=5,'Select one to five providers.');
  ranking=rankingSummary(rank(r));
  const allowed=new Set(ranking.map(p=>p.user_id));
  requireThat(providers.every(p=>allowed.has(p)),'A selected provider is no longer eligible. Run matching again.',409);
 }
 const id=Number(run(`INSERT INTO requests(client,kind,item,brand,model,tag,problem,address,lat,lng,photo,created,day,client_token,other_item,item_description,ranking,extra_photos)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,u.id,r.kind,r.item,r.brand,r.model,r.tag,r.problem,r.address,r.lat,r.lng,photo,now(),d,token,r.other_item,r.item_description,json(ranking),json(extraPhotos)).lastInsertRowid);
 for(const provider of providers){
  run('INSERT INTO recipients(request_id,provider) VALUES(?,?)',id,provider);
  notify(provider,r.kind==='distress'?'New vehicle distress request from {name}':'New service request from {name}','#request/'+id,u.id,'display',null,{category:r.kind==='distress'?'distress':'request',request:id});
 }
 return {id,recipients:providers.length};
}));
route('POST','/requests/(\\d+)/providers','client',({u,id,b})=>txn(()=>{
 const r=requestDetail(id,u,false);
 requireThat(r.kind!=='distress' && r.status==='open','Add providers only while a regular request is pending.',409);
 const provider=Number(b.provider);
 if(r.recipients.some(p=>p.provider===provider)) return {ok:true};
 requireThat(r.recipients.length<5 && r.addable?.some(p=>p.user_id===provider),'Choose an eligible provider. Up to five are allowed.',409);
 const latest=r.addable.find(p=>p.user_id===provider);
 if(!r.ranking.some(p=>p.user_id===provider)) run('UPDATE requests SET ranking=? WHERE id=?',json([...r.ranking,latest].sort((a,b)=>b.score-a.score)),id);
 run('INSERT INTO recipients(request_id,provider) VALUES(?,?)',id,provider);
 notify(provider,'New service request from {name}','#request/'+id,u.id,'display',null,{category:'request',request:id});
 return {ok:true};
}));
route('GET','/requests','client',({u})=>all('SELECT id,kind,item,other_item,status,created FROM requests WHERE client=? ORDER BY id DESC',u.id));
route('GET','/requests/(\\d+)','*',({u,id,req})=>requestDetail(id,u,!new URL(req.url,'http://localhost').searchParams.has('status_only')));
route('GET','/inbox','provider',({u})=>all(`SELECT q.id,q.kind,q.item,q.other_item,q.problem,q.created,q.status request_status,e.status,e.accepted,
 usr.name client_name, c.id chat_id, (SELECT max(m.created) FROM messages m WHERE m.chat_id=c.id) last_message
 FROM recipients e JOIN requests q ON q.id=e.request_id JOIN users usr ON usr.id=q.client
 LEFT JOIN chats c ON c.provider=e.provider AND c.client=q.client WHERE e.provider=? ORDER BY q.id DESC`,u.id));
route('POST','/requests/(\\d+)/accept','provider',({u,id})=>txn(()=>{
 const r=requestDetail(id,u,false), p=providerById(u.id);
 const own=r.recipients[0];
 if (own.status==='accepted') return {chat:chat(r.client,u.id)};
 requireThat(r.status!=='cancelled' && own.status==='pending' && (r.kind!=='distress' || r.claimed_by===null),
  r.kind==='distress' && r.claimed_by!==null?'Already claimed by another provider.':'This request is no longer available.',409);
 requireThat(p?.available && p.categories.includes(r.kind==='distress'?'vehicle':r.kind) && (r.kind!=='distress' || p.distress),'Your provider account is not eligible for this request.',403);
 if(r.kind==='distress') {
  requireThat(run("UPDATE requests SET status='assigned',claimed_by=? WHERE id=? AND status='open' AND claimed_by IS NULL",u.id,id).changes,'Already claimed.',409);
  for(const e of all("SELECT provider FROM recipients WHERE request_id=? AND provider<>? AND status='pending'",id,u.id))
   notify(e.provider,'Distress request already claimed','#request/'+id);
  run("UPDATE recipients SET status='closed' WHERE request_id=? AND provider<>? AND status='pending'",id,u.id);
 } else {
  run("UPDATE requests SET status='accepted' WHERE id=? AND status='open'",id);
 }
 run("UPDATE recipients SET status='accepted',accepted=? WHERE request_id=? AND provider=?",now(),id,u.id);
 const c=chat(r.client,u.id);
 if(r.kind==='distress') run('INSERT INTO messages(chat_id,body,created) VALUES(?,?,?)',c,p.name+' accepted your distress request.',now());
 notify(r.client,'{name} accepted your '+(r.kind==='distress'?'distress':'service')+' request','#chat/'+c,u.id,'provider',null,{category:'accepted',request:r.id});
 return {chat:c};
}));
route('POST','/requests/(\\d+)/decline','provider',({u,id})=>txn(()=>{
 const r=requestDetail(id,u,false);
 requireThat(r.recipients[0].status==='pending' && r.status!=='cancelled','Request unavailable.',409);
 run("UPDATE recipients SET status='declined' WHERE request_id=? AND provider=?",id,u.id);
 return {ok:true};
}));
function cancelRequest(id) {
 const r=get('SELECT * FROM requests WHERE id=?',id);
 requireThat(r && r.status!=='cancelled','Request cannot be cancelled.',409);
 run("UPDATE requests SET status='cancelled' WHERE id=?",id);
 run("UPDATE recipients SET status='closed' WHERE request_id=? AND status IN ('pending','accepted')",id);
 for(const target of all('SELECT provider FROM recipients WHERE request_id=?',id)) notify(target.provider,'A request was cancelled','#request/'+id);
 notify(r.client,'A request was cancelled','#request/'+id);
}
route('POST','/requests/(\\d+)/cancel','client',({u,id})=>txn(()=>{
 const r=requestDetail(id,u,false);
 requireThat(r.status==='open','Only an open request can be cancelled here.',409);
 cancelRequest(id);
 return {ok:true};
}));
route('GET','/chats','*',({u})=>all(`SELECT c.id,
 CASE WHEN c.client=? THEN p.name ELSE cu.name END name,
 CASE WHEN c.client=? THEN json_extract(p.photos,'$[0]') ELSE cu.avatar END avatar,
 (SELECT body FROM messages WHERE chat_id=c.id ORDER BY id DESC LIMIT 1) last_message
 FROM chats c JOIN users cu ON cu.id=c.client JOIN providers p ON p.user_id=c.provider
 WHERE c.client=? OR c.provider=? ORDER BY (SELECT max(id) FROM messages WHERE chat_id=c.id) DESC,c.id DESC`,u.id,u.id,u.id,u.id));
route('GET','/chats/(\\d+)','*',({u,id})=>{
 const c=accessChat(id,u);
 const customer=get('SELECT name,avatar FROM users WHERE id=?',c.client);
 const provider=providerView(get('SELECT * FROM providers WHERE user_id=?',c.provider));
 const isClient=u.id===c.client;
 const accepted=all(`SELECT e.accepted,r.id,r.kind,r.item,r.other_item FROM recipients e JOIN requests r ON r.id=e.request_id
 WHERE r.client=? AND e.provider=? AND e.accepted IS NOT NULL ORDER BY e.accepted DESC,r.id DESC`,c.client,c.provider);
 const acceptance=accepted.map(r=>({id:r.id,at:r.accepted,text:provider.name+' accepted request "'+itemName(r)+' #'+r.id+'" of '+customer.name+' at '+localTime(r.accepted)+'.'}));
 return {name:isClient?provider.name:customer.name,avatar:isClient?provider.photos[0]:customer.avatar,
  profile:isClient?'shop/'+c.provider:'client/'+c.client,notice_cursor:contextCursor(u.id,'chat',id),acceptance,messages:all('SELECT * FROM messages WHERE chat_id=? ORDER BY id',id)};
});
route('GET','/clients/(\\d+)','provider',({u,id})=>{
 const allowed=get(`SELECT 1 FROM chats WHERE client=? AND provider=? UNION
 SELECT 1 FROM recipients e JOIN requests r ON r.id=e.request_id WHERE r.client=? AND e.provider=?`,id,u.id,id,u.id);
 const client=allowed?get("SELECT id,name,avatar,bio FROM users WHERE id=? AND role='client'",id):null;
 requireThat(client,'Client profile unavailable.',404);
 const reports=get(`SELECT count(DISTINCT r.reporter) n FROM reports r JOIN users u ON u.id=r.reporter
 WHERE r.target=? AND u.role='provider'`,id).n;
 const past_names=all('SELECT DISTINCT name FROM user_names WHERE user_id=? AND name<>? ORDER BY id DESC',id,client.name).map(n=>n.name);
 const reviews=all(`SELECT p.name,r.provider,r.rating,r.body,r.created FROM reviews r JOIN providers p ON p.user_id=r.provider
 WHERE r.client=? ORDER BY r.id DESC`,id);
 return {...client,reports,past_names,reviews};
});
route('POST','/chats/(\\d+)','*',({u,id,b})=>txn(()=>{
 const c=accessChat(id,u), body=clean(b.body,2000);
 requireThat(body,'Enter a message.');
 const other=c.client===u.id?c.provider:c.client;
 requireThat(active(get('SELECT suspended_until FROM users WHERE id=?',other)),'This account cannot receive messages.',409);
 markContextRead(u.id,'chat',id,contextCursor(u.id,'chat',id));
 run('INSERT INTO messages(chat_id,sender,body,created) VALUES(?,?,?,?)',id,u.id,body,now());
 notify(other,'New message from {name}','#chat/'+id,u.id,u.role==='provider'?'provider':'display',body);
 return {ok:true};
}));
route('POST','/reports','*',({u,b})=>{
 let target,chatId=null,reviewId=null,requestId=null;
 if(b.chat) {
  const c=accessChat(Number(b.chat),u);
  chatId=c.id; target=c.client===u.id?c.provider:c.client;
 } else if(b.review && u.role==='provider') {
  const r=get('SELECT * FROM reviews WHERE id=? AND provider=?',Number(b.review),u.id);
  requireThat(r,'Review unavailable.',404);
  reviewId=r.id;target=r.client;
 } else if(b.request) {
  const r=requestDetail(Number(b.request),u,false);
  requireThat(u.role==='provider','Use the report action in the conversation.',403);
  requestId=r.id;target=r.client;
 }
 const reason=clean(b.reason);
 requireThat(target && reason,'Select a valid report target and provide a reason.');
 run(`INSERT INTO reports(reporter,target,chat_id,review_id,request_id,reason,photos,created) VALUES(?,?,?,?,?,?,?,?)`,
 u.id,target,chatId,reviewId,requestId,reason,json(images(b.photos)),now());
 return {ok:true};
});
function contextCriteria(kind,id){
 return kind==='chat'?['href=?',['#chat/'+id]]:kind==='request'?['(href=? OR request_ref=?)',['#request/'+id,id]]:
  ["href='#reviews' AND category IN ('rating','rating_update')",[]];
}
function contextCursor(user,kind,id){
 const [clause,params]=contextCriteria(kind,id);
 return get('SELECT COALESCE(max(id),0) seq FROM notifications WHERE user_id=? AND read=0 AND '+clause,user,...params).seq;
}
function markContextRead(user,kind,id,through){
 const [clause,params]=contextCriteria(kind,id);
 run('UPDATE notifications SET read=1 WHERE user_id=? AND id<=? AND read=0 AND '+clause,user,through,...params);
}
route('POST','/notifications/read-context','*',({u,b})=>{
 const kind=b.kind,id=Number(b.id),through=Number(b.through);
 requireThat(['chat','request','reviews'].includes(kind)&&Number.isSafeInteger(through)&&through>0,'Invalid notification context.');
 if(kind==='chat')accessChat(id,u);
 if(kind==='request'){
  const permitted=get(`SELECT 1 FROM requests r WHERE id=? AND (r.client=? OR EXISTS
   (SELECT 1 FROM recipients e WHERE e.request_id=r.id AND e.provider=?))`,id,u.id,u.id);
  requireThat(permitted,'Request unavailable.',404);
 }
 if(kind==='reviews') requireThat(u.role==='provider','Access denied.',403);
 markContextRead(u.id,kind,id,through);
 return {ok:true};
});
route('GET','/notifications','*',({u})=>all('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 80',u.id).map(n=>notificationView(n,u)));
route('GET','/notifications/(\\d+)','*',({u,id})=>{
 const n=get('SELECT * FROM notifications WHERE id=? AND user_id=?',id,u.id);
 requireThat(n,'Notification unavailable.',404);
 return notificationView(n,u,true);
});
route('POST','/notifications/(\\d+)/read','*',({u,id})=>{
 requireThat(run('UPDATE notifications SET read=1 WHERE id=? AND user_id=?',id,u.id).changes,'Notification unavailable.',404);
 return {ok:true};
});
route('POST','/notifications/read','*',({u})=>{
 run('UPDATE notifications SET read=1 WHERE user_id=?',u.id);
 return {ok:true};
});
route('GET','/admin/overview','admin',()=>({
 providers:all("SELECT user_id,name,type,status FROM providers WHERE submitted=1 AND status='pending' ORDER BY user_id DESC"),
 reports:all("SELECT id,reason,created FROM reports WHERE status='open' ORDER BY id DESC"),
 accounts:get('SELECT count(*) n FROM users').n
}));
route('GET','/admin/providers','admin',()=>all('SELECT * FROM providers WHERE submitted=1 ORDER BY user_id DESC').map(providerView));
route('POST','/admin/providers/(\\d+)','admin',({u,id,b})=>txn(()=>{
 const p=get('SELECT * FROM providers WHERE user_id=? AND submitted=1',id);
 requireThat(p,'Provider application unavailable.',404);
 const reason=clean(b.reason);
 requireThat(b.action==='approve' || (b.action==='changes' && reason),'Enter the reason for requested changes.');
 run('UPDATE providers SET status=?,reason=? WHERE user_id=?',b.action==='approve'?'verified':'changes',b.action==='approve'?'':reason,id);
 const approved=b.action==='approve';
 notify(id,approved?'Your provider profile is now visible in the directory.':'Update your listing and submit it for another review.','#profile',null,null,
  approved?null:reason,{category:approved?'verified':'changes'});
 log(u.id,'provider '+b.action,'#'+id+' '+p.name+(reason?' · '+reason:''));
 return {ok:true};
}));
route('GET','/admin/reports','admin',()=>all(`SELECT r.*,f.name reporter_name,t.name target_name,m.body reported_comment
 FROM reports r JOIN users f ON f.id=r.reporter JOIN users t ON t.id=r.target
 LEFT JOIN reviews m ON m.id=r.review_id ORDER BY r.id DESC`).map(r=>({...r,photos:parse(r.photos)})));
function suspend(actor,id,b) {
 const target=get('SELECT * FROM users WHERE id=?',id), days=Number(b.days),reason=clean(b.reason);
 requireThat(target && id!==actor.id,'Choose another account.');
 requireThat(Number.isInteger(days) && days>=1 && days<=365 && reason,'Provide a reason and a duration from 1 to 365 days.');
 const until=new Date(Date.now()+days*86_400_000).toISOString();
 run('UPDATE users SET suspended_until=?,suspension_reason=? WHERE id=?',until,reason,id);
 run('DELETE FROM sessions WHERE user_id=?',id);
 notify(id,'Your account was suspended until '+localTime(until)+'.','',null,null,reason,{category:'suspension'});
 log(actor.id,'account suspended','#'+id+' · '+days+' days · '+reason);
}
route('POST','/admin/reports/(\\d+)','admin',({u,id,b})=>txn(()=>{
 const r=get("SELECT * FROM reports WHERE id=? AND status='open'",id);
 requireThat(r,'This report is already resolved or unavailable.',409);
 const reason=clean(b.reason);
 requireThat(reason && ['dismiss','cancel','suspend'].includes(b.action),'Select an action and enter a reason.');
 if(b.action==='cancel') {
  requireThat(r.request_id,'This report has no linked request.');
  cancelRequest(r.request_id);
 }
 if(b.action==='suspend') suspend(u,r.target,b);
 run("UPDATE reports SET status='resolved',resolution=?,resolution_reason=?,resolved_by=?,resolved=? WHERE id=?",b.action,reason,u.id,now(),id);
 notify(r.reporter,'A decision was recorded for report #'+id+'.','',null,null,null,{category:'report',report:id});
 log(u.id,'report '+b.action,'#'+id+' · '+reason);
 return {ok:true};
}));
route('GET','/admin/accounts','admin',()=>all(`SELECT u.id,u.role,u.name,u.email,u.created,u.last_seen,u.suspended_until,u.suspension_reason,p.status,
 (SELECT count(*) FROM reports r WHERE r.target=u.id) flags,
 (SELECT count(*) FROM sessions s WHERE s.user_id=u.id AND s.expires>?) active_sessions
 FROM users u LEFT JOIN providers p ON p.user_id=u.id ORDER BY u.role,u.id DESC`,Date.now()));
route('GET','/admin/audit','admin',()=>all('SELECT a.*,u.name FROM audit a JOIN users u ON u.id=a.admin_id ORDER BY a.id DESC LIMIT 300'));
route('POST','/admin/accounts','admin',({u,b})=>txn(()=>{
 requireThat(['client','provider','admin'].includes(b.role),'Choose an account role.');
 const id=createAccount(b,b.role);
 if(b.role==='provider' && b.verified) {
  profileUpdate({id},{...b,name:b.listing_name || b.name});
  run("UPDATE providers SET status='verified' WHERE user_id=?",id);
 }
 log(u.id,'account created','#'+id+' '+b.role);
 return {id};
}));
route('POST','/admin/accounts/(\\d+)','admin',({u,id,b})=>txn(()=>{
 const target=get('SELECT * FROM users WHERE id=?',id);
 requireThat(target,'Account unavailable.',404);
 if(b.action==='suspend') suspend(u,id,b);
 else if(b.action==='lift') {
  requireThat(target.suspended_until && !active(target),'This account is not currently suspended.',409);
  const reason=clean(b.reason);
  requireThat(reason,'Enter a reason for lifting the suspension.');
  run('UPDATE users SET suspended_until=NULL,suspension_reason=NULL WHERE id=?',id);
  notify(id,'You can sign in and use Re-Pair again.','',null,null,reason,{category:'lifted'});
  log(u.id,'suspension lifted','#'+id+' · '+reason);
 }
 else if(b.action==='delete') {
  requireThat(id!==u.id && clean(b.reason),'Choose another account and supply a reason.');
  try { run('DELETE FROM users WHERE id=?',id); }
  catch(e) {
   if (/FOREIGN KEY/.test(e.message)) requireThat(false,'This account has linked records. Suspend it to preserve its history.',409);
   throw e;
  }
  log(u.id,'account deleted','#'+id+' '+target.role+' · '+clean(b.reason));
 } else if(b.action==='edit') {
  const name=clean(b.name,100),email=clean(b.email,160).toLowerCase();
  requireThat(name && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Enter a valid name and email.');
  requireThat(!get('SELECT 1 FROM users WHERE email=? AND id<>?',email,id),'Email already in use.',409);
  run('UPDATE users SET name=?,email=? WHERE id=?',name,email,id);
  log(u.id,'account edited','#'+id);
 } else if(b.action==='password') {
  const pw=clean(b.password,128);
  requireThat(pw.length>=8,'Use at least eight characters.');
  run('UPDATE users SET password=? WHERE id=?',passwordHash(pw),id);
  run('DELETE FROM sessions WHERE user_id=?',id);
  log(u.id,'password reset','#'+id);
 } else requireThat(false,'Unknown account action.');
 return {ok:true};
}));

function seed() {
 const password='RePairDemo24!';
 const sample=[
  ['Bulan Moto Works','moto@repair.demo',12.6749,123.8759,'motorcycle tricycle tire battery engine brake'],
  ['Sorsogon Roadside Garage','garage@repair.demo',12.6715,123.8807,'car truck tire engine battery electrical'],
  ['Bulan Device Lab','devices@repair.demo',12.6768,123.8775,'laptop phone tablet screen charging keyboard'],
 ];
 txn(()=>{
  if (!get('SELECT id FROM users WHERE email=?','client@repair.demo')) createAccount({name:'Alex Reyes',email:'client@repair.demo',password},'client');
  if (!get('SELECT id FROM users WHERE email=?','admin@repair.demo')) createAccount({name:'Re-Pair Admin',email:'admin@repair.demo',password},'admin');
  sample.forEach(([name,email,lat,lng,tags],i)=>{
   if(get('SELECT id FROM users WHERE email=?',email)) return;
   const id=createAccount({name,email,password},'provider');
   run(`UPDATE providers SET name=?,status='verified',description=?,address='Bulan, Sorsogon',lat=?,lng=?,
    categories=?,tags=?,employees=?,submitted=1 WHERE user_id=?`,name,
    ['Motorcycle and tricycle repairs, tire service, and electrical diagnostics.','Vehicle diagnostics, battery service, and roadside assistance.','Local technician for phones, tablets, and laptops.'][i],
    lat,lng,json([i===2?'hardware':'vehicle']),tags,i===2?'':'Service desk\nRepair technician',id);
  });
 });
}
if(demo) seed();
else if(process.env.REPAIR_ADMIN_EMAIL && process.env.REPAIR_ADMIN_PASSWORD && !get("SELECT id FROM users WHERE role='admin'")) {
 txn(()=>createAccount({name:'Re-Pair Admin',email:process.env.REPAIR_ADMIN_EMAIL,password:process.env.REPAIR_ADMIN_PASSWORD},'admin'));
}
const frontendRoot = new URL('../../frontend-app/', import.meta.url);
const files={
 '/':['index.html','text/html; charset=utf-8'],
 '/app.js':['app.js','text/javascript; charset=utf-8'],
 '/style.css':['style.css','text/css; charset=utf-8']
};
createServer(async (req,res)=>{
 try {
  const path=new URL(req.url,'http://localhost').pathname;
  if(files[path] && req.method==='GET'){
   const [file,mime]=files[path];
   let asset;
   try {
    asset = readFileSync(new URL(file, frontendRoot));
   } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return send(res, {error: 'The Re-Pair UI is missing. Add frontend-app at the repository root.'}, 503);
   }
   res.writeHead(200,{'Content-Type':mime,'X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'self'; img-src 'self' data: https://tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; script-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    'Referrer-Policy':'strict-origin-when-cross-origin'});
   return res.end(asset);
  }
  requireThat(path.startsWith('/api/'),'Page unavailable.',404);
  if(req.method==='POST' && req.headers.origin){
   const origin=new URL(req.headers.origin);
   requireThat(origin.host===req.headers.host,'Cross-origin request rejected.',403);
  }
  const endpoint=path.slice(4);
  const entry=routes.find(r=>r.method===req.method && r.pattern.test(endpoint));
  requireThat(entry,'Endpoint unavailable.',404);
  const token=sessionToken(req);
  let u=token?get('SELECT u.* FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.id=? AND s.expires>?',tokenHash(token),Date.now()):null;
  if(!active(u)) u=null;
  if(entry.role) requireThat(u,'Please sign in.',401);
  if(entry.role && entry.role!=='*') requireThat(u.role===entry.role,'Access denied.',403);
  if(u && (!u.last_seen || Date.now()-Date.parse(u.last_seen)>60_000)) run('UPDATE users SET last_seen=? WHERE id=?',now(),u.id);
  const b=req.method==='POST'?await readBody(req,endpoint==='/requests'?29_000_000:9_000_000):{};
  const id=Number(entry.pattern.exec(endpoint)[1]);
  return send(res,await entry.handler({req,res,b,u,id}));
 } catch(error) {
  if(!error.status) console.error(error);
  if(!res.headersSent) send(res,{error:error.status?error.message:'Unexpected server error.',notice:error.notice},error.status||500);
 }
}).listen(port,host,()=>console.log('Re-Pair at http://'+host+':'+port+(demo?' · demo accounts enabled':'')));
