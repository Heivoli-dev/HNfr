export function normalizeIdentity(kind, value) {
  if (typeof value !== 'string') return '';
  value = value.trim();
  if (kind === 'email') {
    value = value.toLowerCase();
    return value.length <= 254 && /^[a-z0-9.!#$%&'*+=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,63}$/.test(value) ? value : '';
  }
  return kind === 'discord' && /^\d{17,20}$/.test(value) ? value : '';
}
export function identityKeys(user) {
  const keys=[];
  const email=user.emailVerified && normalizeIdentity('email',user.email);
  if(email) keys.push('email:'+email);
  const discord=/^discord-(\d{17,20})$/.exec(user.uid||user.localId||'');
  if(discord) keys.push('discord:'+discord[1]);
  return keys;
}
