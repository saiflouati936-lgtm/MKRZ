import { getSupabaseClient } from '../services/supabase.js';
import { escapeHtml, showToast } from '../utils/helpers.js';
import { onAuthChange } from '../services/auth.js';
const client=getSupabaseClient();
let channel=null;
let authListenerRegistered=false;
let lastNotificationUserId;
export async function initNotifications(){
 if(!authListenerRegistered){
  authListenerRegistered=true;
  onAuthChange(({session,ready})=>{
   if(!ready)return;
   const nextUserId=session?.user?.id||null;
   if(lastNotificationUserId===undefined){lastNotificationUserId=nextUserId;return;}
   if(nextUserId!==lastNotificationUserId){
    lastNotificationUserId=nextUserId;
    if(document.getElementById('mkrzNotifications'))initNotifications();
   }
  });
 }
 const root=document.getElementById('mkrzNotifications');if(!root)return;
 const {data:{session}}=await client.auth.getSession();
 lastNotificationUserId=session?.user?.id||null;
 if(channel){await client.removeChannel(channel);channel=null;}
 if(!session){root.innerHTML='';return;}
 root.innerHTML=`<section class="mkrz-notifications"><button type="button" id="mkrzBell" aria-expanded="false">🔔 Notifications <span id="mkrzUnread">0</span></button><div id="mkrzNotificationPanel" hidden><h3>Your notifications</h3><div id="mkrzNotificationList">Loading…</div></div></section>`;
 const bell=root.querySelector('#mkrzBell'),panel=root.querySelector('#mkrzNotificationPanel');
 bell.addEventListener('click',()=>{panel.hidden=!panel.hidden;bell.setAttribute('aria-expanded',String(!panel.hidden));if(!panel.hidden)loadNotifications(root,session.user.id,true);});
 await loadNotifications(root,session.user.id,false);
 channel=client.channel('mkrz-notifications-'+session.user.id).on('postgres_changes',{event:'INSERT',schema:'public',table:'notifications',filter:'recipient_id=eq.'+session.user.id},()=>loadNotifications(root,session.user.id,false)).subscribe();
}
async function loadNotifications(root,userId,markRead){
 const {data,error}=await client.from('notifications').select('id,actor_id,kind,entity_id,message,created_at,read_at').eq('recipient_id',userId).order('created_at',{ascending:false}).limit(40);
 const list=root.querySelector('#mkrzNotificationList');if(!list)return;if(error){list.textContent='Could not load notifications.';return;}
 const unread=(data||[]).filter(n=>!n.read_at);
 root.querySelector('#mkrzUnread').textContent=String(unread.length);
 if(markRead&&unread.length){await client.from('notifications').update({read_at:new Date().toISOString()}).in('id',unread.map(n=>n.id));}
 const actorIds=[...new Set((data||[]).map(n=>n.actor_id).filter(Boolean))];
 const {data:profiles}=actorIds.length?await client.from('profiles').select('id,username').in('id',actorIds):{data:[]};
 list.innerHTML='';
 if(!data?.length){list.textContent='You are all caught up.';return;}
 for(const n of data){
  const item=document.createElement('article');item.className='mkrz-notification'+(!n.read_at?' unread':'');
  const name=profiles?.find(p=>p.id===n.actor_id)?.username||'A crew member';
  item.innerHTML=`<b>${escapeHtml(name)}</b> ${escapeHtml(n.message)}<time>${new Date(n.created_at).toLocaleString()}</time>`;
  list.append(item);
 }
 if(markRead)root.querySelector('#mkrzUnread').textContent='0';
}
