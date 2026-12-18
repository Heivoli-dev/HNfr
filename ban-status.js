import { doc, onSnapshot } from 'https://www.gstatic.com/firebasejs/11.7.3/firebase-firestore.js';
import { identityKeys } from './identity-bans.js';
export function watchBan(db,user,onChange) {
  if(user.emailVerified && user.email?.toLowerCase()==='heivolipro@gmail.com') {onChange({blocked:false,banned:false,message:''});return()=>{};}
  const refs=[['bans',user.uid],...identityKeys(user).map(key=>['identityBans',key])];
  const states=new Map();let stopped=false,timer;
  function render(){
    clearTimeout(timer);if(stopped)return;
    if(states.size<refs.length){onChange({blocked:true,banned:false,message:'Vérification de ton compte…'});return;}
    if([...states.values()].some(s=>s.error)){onChange({blocked:true,banned:false,message:'Impossible de vérifier ton compte. Réessaie dans un instant.'});return;}
    const bans=[...states.values()].filter(s=>s.data && (s.data.expiresAt===null || s.data.expiresAt?.toMillis?.()>Date.now()));
    const ban=bans.find(s=>s.data.expiresAt===null)||bans.sort((a,b)=>b.data.expiresAt.toMillis()-a.data.expiresAt.toMillis())[0];
    const expires=ban?.data.expiresAt?.toMillis?.();
    onChange({blocked:!!ban,banned:!!ban,message:ban?`Ton compte est banni ${expires?'jusqu’au '+new Date(expires).toLocaleString('fr-FR'):'définitivement'}. Motif : ${ban.data.reason}`:''});
    if(expires)timer=setTimeout(render,Math.min(expires-Date.now()+100,2147483647));
  }
  onChange({blocked:true,banned:false,message:'Vérification de ton compte…'});
  const stops=refs.map(([collection,id],index)=>onSnapshot(doc(db,collection,id),snapshot=>{states.set(index,{data:snapshot.data()});render();},()=>{states.set(index,{error:true});render();}));
  return()=>{stopped=true;clearTimeout(timer);stops.forEach(stop=>stop());};
}
