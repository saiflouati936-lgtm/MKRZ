import { getSupabaseClient } from '../services/supabase.js';
import { escapeHtml, showToast } from '../utils/helpers.js';
import { onAuthChange } from '../services/auth.js';

const client=getSupabaseClient();
let channel=null;
let authListenerRegistered=false;
let lastStoryUserId=null;
export async function initStories(){
 const root=document.getElementById('mkrzStories'); if(!root)return;
 const {data:{session}}=await client.auth.getSession();
 lastStoryUserId=session?.user?.id||null;
 if(channel){await client.removeChannel(channel);channel=null;}
 root.innerHTML=`<section class="mkrz-stories"><div class="mkrz-social-head"><div><span class="posts-eyebrow">MKRZ MOMENTS</span><h2>Stories</h2><p>Stories disappear after 24 hours.</p></div></div>
 <form id="storyForm" class="mkrz-story-form"><label>Share a story <input id="storyFile" type="file" accept="image/*,video/mp4,video/webm" ${session?'':'disabled'}></label><input id="storyCaption" maxlength="240" placeholder="Add a short caption…" ${session?'':'disabled'}><button type="submit" ${session?'':'disabled'}>Share story</button></form>
 <div id="storyList" class="mkrz-story-list">Loading stories…</div></section>`;
 const form=root.querySelector('#storyForm');
 form.addEventListener('submit',async e=>{
  e.preventDefault(); if(!session)return showToast('Sign in required','Sign in to share a story.','warning');
  const file=root.querySelector('#storyFile').files[0], caption=root.querySelector('#storyCaption').value.trim();
  if(!file)return showToast('Choose media','Select a photo or video first.','warning');
  if(file.size>20*1024*1024)return showToast('File too large','Stories must be smaller than 20 MB.','warning');
  if(!(file.type.startsWith('image/')&&file.type!=='image/svg+xml')&&!['video/mp4','video/webm'].includes(file.type))return showToast('Unsupported file','Choose an image, MP4 or WebM video.','warning');
  const btn=form.querySelector('button');btn.disabled=true;btn.textContent='Uploading…';
  try{
   const ext=(file.name.split('.').pop()||'bin').toLowerCase().replace(/[^a-z0-9]/g,'')||'bin', path='stories/'+session.user.id+'/'+crypto.randomUUID()+'.'+ext;
   const {error:up}=await client.storage.from('media').upload(path,file,{upsert:false,cacheControl:'3600'});if(up)throw up;
   const url=client.storage.from('media').getPublicUrl(path).data.publicUrl;
   const {error}=await client.from('stories').insert({user_id:session.user.id,media_url:url,media_type:file.type.startsWith('video/')?'video':'image',caption,expires_at:new Date(Date.now()+86400000).toISOString()});
   if(error){await client.storage.from('media').remove([path]);throw error;}
   form.reset();showToast('Story shared','Your story is available for 24 hours.','success');await loadStories(root,session.user.id);
  }catch(err){showToast('Upload failed',err.message,'error');}
  finally{btn.disabled=false;btn.textContent='Share story';}
 });
 await loadStories(root,session?.user?.id);
 channel=client.channel('mkrz-stories-live')
  .on('postgres_changes',{event:'*',schema:'public',table:'stories'},()=>loadStories(root,session?.user?.id))
  .subscribe();
}

if(!authListenerRegistered){
 authListenerRegistered=true;
 onAuthChange(({session,ready})=>{
  if(!ready)return;
  const nextUserId=session?.user?.id||null;
  if(nextUserId!==lastStoryUserId){lastStoryUserId=nextUserId;initStories();}
 });
}

async function loadStories(root,userId){
 const list=root.querySelector('#storyList');if(!list)return;
 const {data,error}=await client.from('stories').select('id,user_id,media_url,media_type,caption,created_at,expires_at').gt('expires_at',new Date().toISOString()).order('created_at',{ascending:false}).limit(60);
 if(error){list.textContent='Could not load stories.';return;}
 const userIds=[...new Set((data||[]).map(x=>x.user_id))];
 const {data:profiles}=userIds.length?await client.from('profiles').select('id,username').in('id',userIds):{data:[]};
 list.innerHTML='';
 if(!data?.length){list.textContent='No active stories yet. Share the first one!';return;}
 for(const story of data){
  const name=profiles?.find(p=>p.id===story.user_id)?.username||'MKRZ member', card=document.createElement('button');card.type='button';card.className='mkrz-story-card';
  const media=story.media_type==='video'?'<span class="mkrz-story-play">▶</span>':'';
  card.innerHTML=`<span class="mkrz-story-media">${story.media_type==='video'?'<video muted playsinline preload="metadata"></video>':'<img loading="lazy" alt="">'}${media}</span><b>${escapeHtml(name)}</b>${story.caption?`<small>${escapeHtml(story.caption)}</small>`:''}`;
  const visual=card.querySelector('img,video');visual.src=story.media_url;
  card.addEventListener('click',async()=>{
   if(userId&&story.user_id!==userId)await client.from('story_views').insert({story_id:story.id,viewer_id:userId});
   const viewer=document.createElement('div');viewer.className='mkrz-story-viewer';viewer.setAttribute('role','dialog');viewer.setAttribute('aria-modal','true');
   viewer.innerHTML=`<button type="button" class="mkrz-story-close" aria-label="Close">×</button><div class="mkrz-story-stage"></div><p>${escapeHtml(name)} · ${escapeHtml(story.caption||'')}</p>`;
   const stage=viewer.querySelector('.mkrz-story-stage'), element=document.createElement(story.media_type==='video'?'video':'img');element.src=story.media_url;if(story.media_type==='video'){element.controls=true;element.autoplay=true;element.playsInline=true;}stage.append(element);
   viewer.querySelector('button').onclick=()=>{element.pause?.();viewer.remove();};viewer.addEventListener('click',e=>{if(e.target===viewer){element.pause?.();viewer.remove();}});document.body.append(viewer);
  });
  list.append(card);
 }
}
