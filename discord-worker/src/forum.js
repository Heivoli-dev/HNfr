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
  if(path==='/api/forum/moderate') {
    if(!admin) return {status:403,data:{error:'Accès réservé à la modération.'}};
    if(!uuid(body.id) || !['lock','unlock','hide-topic','hide-post'].includes(body.operation)) return {status:400,data:{error:'Action invalide.'}};
    const update = ['lock','unlock'].includes(body.operation) ? db.prepare('UPDATE forum_topics SET locked=? WHERE id=?').bind(body.operation==='lock'?1:0,body.id) : db.prepare(body.operation==='hide-post' ? 'UPDATE forum_posts SET hidden=1 WHERE id=?' : 'UPDATE forum_topics SET hidden=1 WHERE id=?').bind(body.id);
    await db.batch([update,db.prepare('INSERT INTO forum_moderation (actor_uid,target_id,operation,created_at) VALUES (?,?,?,?)').bind(user.localId,body.id,body.operation,Date.now())]);
    return {data:{ok:true}};
  }
  const topicMode=path==='/api/forum/topics';
  if(topicMode && !admin) return {status:403,data:{error:'Seule la modération peut créer un sujet. Tu peux répondre aux discussions ouvertes.'}};
  if(!topicMode && path!=='/api/forum/reply') return {status:404,data:{error:'Route inconnue.'}};
  const invalid=forumError(body,topicMode);
  if(invalid) return {status:400,data:{error:invalid}};
  if(!topicMode && !uuid(body.topicId)) return {status:400,data:{error:'Discussion invalide.'}};
  if(!topicMode) {
    const topic=await db.prepare('SELECT locked FROM forum_topics WHERE id=? AND hidden=0').bind(body.topicId).first();
    if(!topic) return {status:404,data:{error:'Discussion introuvable.'}};
    if(topic.locked) return {status:403,data:{error:'Cette discussion est fermée.'}};
  }
  const now=Date.now(),id=crypto.randomUUID(),nonce=crypto.randomUUID();
  const guard=db.prepare('INSERT INTO forum_throttle (uid,last_write,nonce,ip_hash) VALUES (?,?,?,?) ON CONFLICT(uid) DO UPDATE SET last_write=excluded.last_write,nonce=excluded.nonce,ip_hash=excluded.ip_hash WHERE forum_throttle.last_write<=?').bind(user.localId,now,nonce,ipHash,now-30000);
  const predicate='EXISTS(SELECT 1 FROM forum_throttle WHERE uid=? AND nonce=?)';
  const insert=topicMode ? db.prepare(`INSERT INTO forum_topics (id,category,title,text,author_uid,author_name,created_at,updated_at) SELECT ?,?,?,?,?,?,?,? WHERE ${predicate}`).bind(id,body.category,body.title.trim(),body.text.trim(),user.localId,name,now,now,user.localId,nonce) : db.prepare(`INSERT INTO forum_posts (id,topic_id,text,author_uid,author_name,created_at) SELECT ?,?,?,?,?,? WHERE ${predicate} AND EXISTS(SELECT 1 FROM forum_topics WHERE id=? AND hidden=0 AND locked=0)`).bind(id,body.topicId,body.text.trim(),user.localId,name,now,user.localId,nonce,body.topicId);
  const statements=[guard,insert];
  if(!topicMode) statements.push(db.prepare('UPDATE forum_topics SET replies=replies+1,updated_at=? WHERE id=? AND EXISTS(SELECT 1 FROM forum_posts WHERE id=?)').bind(now,body.topicId,id));
  const result=await db.batch(statements);
  if(!result[1].meta.changes) return {status:429,data:{error:'Attends 30 secondes entre deux publications. La discussion peut aussi avoir été fermée.'}};
  return {status:201,data:{id:topicMode?id:body.topicId}};
}
