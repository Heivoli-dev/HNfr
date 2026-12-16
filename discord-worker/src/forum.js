import { commentModerationError } from '../../comment-moderation.js';
export const FORUM_CATEGORIES = [
  {id:'communaute',name:'La communauté',description:'Présentations, discussions et vie du Network.',color:'#7064dd'},
  {id:'3ds',name:'Nintendo 3DS & 2DS',description:'Jeux, consoles, découvertes et entraide.',color:'#05a4d8'},
  {id:'wii',name:'Wii & Wii U',description:'Le salon des passionnés de Wii et Wii U.',color:'#80ab20'},
  {id:'projets',name:'Projets & créations',description:'Vos projets, créations et idées à partager.',color:'#f39b29'},
  {id:'aide',name:'Entraide',description:'Une question ? La communauté est là.',color:'#df6c92'}
];
const uuid = value => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
const fields = 'id, category, title, author_uid, author_name, created_at, updated_at, replies, locked';
export function forumError(body,topic=false) {
  if(topic && (!FORUM_CATEGORIES.some(c=>c.id===body.category) || typeof body.title!=='string' || body.title.trim().length<3 || body.title.length>100)) return 'Choisis une catégorie et un titre de 3 à 100 caractères.';
  if(typeof body.text!=='string' || !body.text.trim() || body.text.length>2500) return 'Écris un message de 1 à 2 500 caractères.';
  if ((topic && commentModerationError(body.title)) || commentModerationError(body.text,2500)) return 'Les messages doivent rester sans insultes ni liens.';
  return '';
}
export async function forumRead(request,env) {
  if(!env.FORUM_DB) return {status:503,data:{error:'Le forum est en préparation. Reviens bientôt !'}};
  const url = new URL(request.url), path=url.pathname;
  if(path==='/api/forum/chat') {
    const before=Number(url.searchParams.get('before'))||Number.MAX_SAFE_INTEGER;
    const {results}=await env.FORUM_DB.prepare('SELECT seq,id,text,author_uid,author_name,created_at FROM forum_chat WHERE hidden=0 AND seq<? ORDER BY seq DESC LIMIT 51').bind(before).all();
    const messages=results.slice(0,50);
    return {data:{messages:messages.reverse(),next:results.length>50?messages[0].seq:null}};
  }
  if(path==='/api/forum/topics') {
    const category=url.searchParams.get('category')||'', before=Number(url.searchParams.get('before'))||Number.MAX_SAFE_INTEGER;
    if(category && !FORUM_CATEGORIES.some(c=>c.id===category)) return {status:400,data:{error:'Catégorie inconnue.'}};
    const {results}=await env.FORUM_DB.prepare(`SELECT seq, ${fields} FROM forum_topics WHERE hidden=0 AND seq<? ${category?'AND category=?':''} ORDER BY seq DESC LIMIT 21`).bind(before,...(category?[category]:[])).all();
    const rows=results.slice(0,20);
    return {data:{categories:FORUM_CATEGORIES,topics:rows,next:results.length>20?rows.at(-1).seq:null}};
  }
  const id=url.searchParams.get('id');
  if(path!=='/api/forum/topic' || !uuid(id)) return {status:404,data:{error:'Discussion introuvable.'}};
  const topic=await env.FORUM_DB.prepare(`SELECT ${fields}, text FROM forum_topics WHERE id=? AND hidden=0`).bind(id).first();
  if(!topic) return {status:404,data:{error:'Cette discussion n’existe plus.'}};
  const after=Math.max(0,Number(url.searchParams.get('after'))||0);
  const {results}=await env.FORUM_DB.prepare('SELECT seq,id,author_uid,author_name,text,created_at FROM forum_posts WHERE topic_id=? AND hidden=0 AND seq>? ORDER BY seq LIMIT 21').bind(id,after).all();
  const posts=results.slice(0,20);
  return {data:{topic,posts,next:results.length>20?posts.at(-1).seq:null}};
}
export async function forumWrite({env,path,body,user,admin,name,ipHash}) {
  const db=env.FORUM_DB;
  if(!db) return {status:503,data:{error:'Le forum est en préparation.'}};
  if(path==='/api/forum/reports') {
    if(!admin) return {status:403,data:{error:'Accès réservé à la modération.'}};
    const {results}=await db.prepare(`SELECT r.id,r.target_id,r.kind,r.reason,r.created_at,CASE r.kind WHEN 'topic' THEN t.text WHEN 'post' THEN p.text ELSE c.text END AS text,p.topic_id FROM forum_reports r LEFT JOIN forum_topics t ON r.kind='topic' AND t.id=r.target_id LEFT JOIN forum_posts p ON r.kind='post' AND p.id=r.target_id LEFT JOIN forum_chat c ON r.kind='chat' AND c.id=r.target_id WHERE r.resolved=0 ORDER BY r.created_at LIMIT 100`).bind().all();
    return {data:{reports:results}};
  }
  if(path==='/api/forum/resolve-report') {
    if(!admin) return {status:403,data:{error:'Accès réservé à la modération.'}};
    if(!uuid(body.id)) return {status:400,data:{error:'Signalement invalide.'}};
    await db.batch([db.prepare('UPDATE forum_reports SET resolved=1 WHERE id=?').bind(body.id),db.prepare('INSERT INTO forum_moderation (actor_uid,target_id,operation,created_at) VALUES (?,?,?,?)').bind(user.localId,body.id,'resolve-report',Date.now())]);
    return {data:{ok:true}};
  }
  if(path==='/api/forum/report') {
    const tables={topic:'forum_topics',post:'forum_posts',chat:'forum_chat'},table=Object.hasOwn(tables,body.kind)?tables[body.kind]:null;
    if(!table||!uuid(body.id)||typeof body.reason!=='string'||!body.reason.trim()||body.reason.length>300) return {status:400,data:{error:'Indique un motif de 1 à 300 caractères.'}};
    if(!await db.prepare(`SELECT id FROM ${table} WHERE id=? AND hidden=0`).bind(body.id).first()) return {status:404,data:{error:'Publication introuvable.'}};
    const now=Date.now();
    const result=await db.batch([db.prepare('INSERT OR IGNORE INTO forum_reports (id,target_id,kind,reporter_uid,reason,created_at) SELECT ?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM forum_reports WHERE reporter_uid=? AND created_at>?)').bind(crypto.randomUUID(),body.id,body.kind,user.localId,body.reason.trim(),now,user.localId,now-30000)]);
    return result[0].meta.changes?{data:{ok:true}}:{status:429,data:{error:'Déjà signalé ou délai de 30 secondes entre signalements.'}};
  }
  if(path==='/api/forum/moderate') {
    if(!admin) return {status:403,data:{error:'Accès réservé à la modération.'}};
    if(!uuid(body.id) || !['lock','unlock','hide-topic','hide-post','hide-chat'].includes(body.operation)) return {status:400,data:{error:'Action invalide.'}};
    const update = ['lock','unlock'].includes(body.operation) ? db.prepare('UPDATE forum_topics SET locked=? WHERE id=?').bind(body.operation==='lock'?1:0,body.id) : db.prepare(body.operation==='hide-chat' ? 'UPDATE forum_chat SET hidden=1 WHERE id=?' : body.operation==='hide-post' ? 'UPDATE forum_posts SET hidden=1 WHERE id=?' : 'UPDATE forum_topics SET hidden=1 WHERE id=?').bind(body.id);
    await db.batch([update,db.prepare('INSERT INTO forum_moderation (actor_uid,target_id,operation,created_at) VALUES (?,?,?,?)').bind(user.localId,body.id,body.operation,Date.now())]);
    return {data:{ok:true}};
  }
  const topicMode=path==='/api/forum/topics';
  const chatMode=path==='/api/forum/chat';
  if(!topicMode && !chatMode && path!=='/api/forum/reply') return {status:404,data:{error:'Route inconnue.'}};
  const invalid=forumError(body,topicMode);
  if(invalid) return {status:400,data:{error:invalid}};
  if(!topicMode && !chatMode && !uuid(body.topicId)) return {status:400,data:{error:'Discussion invalide.'}};
  if(!topicMode && !chatMode) {
    const topic=await db.prepare('SELECT locked FROM forum_topics WHERE id=? AND hidden=0').bind(body.topicId).first();
    if(!topic) return {status:404,data:{error:'Discussion introuvable.'}};
    if(topic.locked) return {status:403,data:{error:'Cette discussion est fermée.'}};
  }
  const now=Date.now(),id=crypto.randomUUID(),nonce=crypto.randomUUID();
  const guard=db.prepare('INSERT INTO forum_throttle (uid,last_write,nonce,ip_hash) VALUES (?,?,?,?) ON CONFLICT(uid) DO UPDATE SET last_write=excluded.last_write,nonce=excluded.nonce,ip_hash=excluded.ip_hash WHERE forum_throttle.last_write<=?').bind(user.localId,now,nonce,ipHash,now-30000);
  // Both checks execute inside the same atomic D1 batch, including concurrent requests.
  const topicGuard=topicMode?' AND NOT EXISTS(SELECT 1 FROM forum_topics WHERE author_uid=? AND created_at>?)':'';
  const predicate='EXISTS(SELECT 1 FROM forum_throttle WHERE uid=? AND nonce=?)'+topicGuard;
  const insert=topicMode ? db.prepare(`INSERT INTO forum_topics (id,category,title,text,author_uid,author_name,created_at,updated_at) SELECT ?,?,?,?,?,?,?,? WHERE ${predicate}`).bind(id,body.category,body.title.trim(),body.text.trim(),user.localId,name,now,now,user.localId,nonce,user.localId,now-300000) : chatMode ? db.prepare(`INSERT INTO forum_chat (id,text,author_uid,author_name,created_at) SELECT ?,?,?,?,? WHERE ${predicate}`).bind(id,body.text.trim(),user.localId,name,now,user.localId,nonce) : db.prepare(`INSERT INTO forum_posts (id,topic_id,text,author_uid,author_name,created_at) SELECT ?,?,?,?,?,? WHERE ${predicate} AND EXISTS(SELECT 1 FROM forum_topics WHERE id=? AND hidden=0 AND locked=0)`).bind(id,body.topicId,body.text.trim(),user.localId,name,now,user.localId,nonce,body.topicId);
  const statements=[guard,insert];
  if(!topicMode && !chatMode) statements.push(db.prepare('UPDATE forum_topics SET replies=replies+1,updated_at=? WHERE id=? AND EXISTS(SELECT 1 FROM forum_posts WHERE id=?)').bind(now,body.topicId,id));
  const result=await db.batch(statements);
  if(!result[1].meta.changes && topicMode) {
    const last=await db.prepare('SELECT MAX(created_at) AS time FROM forum_topics WHERE author_uid=?').bind(user.localId).first();
    const throttle=await db.prepare('SELECT last_write FROM forum_throttle WHERE uid=?').bind(user.localId).first();
    const retryAfter=Math.max(1,Math.ceil((Math.max((last?.time||0)+300000,(throttle?.last_write||0)+30000)-now)/1000));
    return {status:429,data:{retryAfter,error:`Attends encore ${retryAfter} secondes avant de créer un sujet (5 minutes entre deux sujets).`}};
  }
  if(!result[1].meta.changes) return {status:429,data:{error:'Attends 30 secondes entre deux publications. La discussion peut aussi avoir été fermée.'}};
  return {status:201,data:{id:topicMode?id:body.topicId}};
}
