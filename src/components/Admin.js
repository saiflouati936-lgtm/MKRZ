import { getSupabaseClient } from '../services/supabase.js';
import { escapeHtml, showToast } from '../utils/helpers.js';
import { createLevelBadge } from '../services/levels.js';

const client = getSupabaseClient();

export async function initAdmin() {
  const guard = document.getElementById('adminGuard');
  const content = document.getElementById('adminContent');
  if (!guard || !content) return;
  const { data: auth } = await client.auth.getSession();
  if (!auth.session) { guard.textContent = 'Sign in with an administrator account to access the dashboard.'; return; }
  const { data: profile, error } = await client.from('profiles').select('level').eq('id', auth.session.user.id).maybeSingle();
  if (error || profile?.level !== 8) { guard.textContent = 'You do not have permission to access the dashboard.'; return; }
  guard.hidden = true; guard.style.display = 'none'; content.style.display = 'block';
  addModerationSections(content);
  await refresh(auth.session.user.id);
}

function addModerationSections(content) {
  if (document.getElementById('adminPosts')) return;
  const section=document.createElement('section');section.className='admin-section';
  section.innerHTML='<h3 class="admin-section-title">Social moderation</h3><div class="admin-box" id="adminPosts">Loading posts…</div><h3 class="admin-section-title">Active stories</h3><div class="admin-box" id="adminStories">Loading stories…</div><h3 class="admin-section-title">Moderation audit</h3><div class="admin-box" id="adminAudit">Loading audit…</div>';
  content.append(section);
}

async function refresh(adminId) {
  const [members, uploads, messages, posts, stories, audit] = await Promise.all([
    client.from('profiles').select('id,username,level,points').order('level',{ascending:false}).order('points',{ascending:false}),
    client.from('uploads').select('file_name,username,created_at').order('created_at',{ascending:false}).limit(50),
    client.from('messages').select('username,content,created_at').order('created_at',{ascending:false}).limit(20),
    client.from('posts').select('id,user_id,content,created_at,profiles(username)').order('created_at',{ascending:false}).limit(30),
    client.from('stories').select('id,user_id,caption,media_type,created_at,expires_at').gt('expires_at',new Date().toISOString()).order('created_at',{ascending:false}).limit(30),
    client.from('moderation_audit').select('action,target_id,created_at').order('created_at',{ascending:false}).limit(30)
  ]);
  document.getElementById('statMembers').textContent=members.data?.length??'—';
  document.getElementById('statFiles').textContent=uploads.data?.length??'—';
  document.getElementById('statMessages').textContent=messages.data?.length??'—';
  const box=document.getElementById('membersTable');
  box.innerHTML=(members.data||[]).map(member=>'<div class="admin-row"><span><b>'+escapeHtml(member.username||'Member')+'</b><br><small>'+createLevelBadge(member.level,member.points)+' · '+Number(member.points||0).toLocaleString('en-US')+' points</small></span><label>Level <select data-member-id="'+member.id+'" aria-label="Change level">'+[1,2,3,4,5,6,7].map(level=>'<option value="'+level+'"'+(member.level===level?' selected':'')+'>'+level+'</option>').join('')+'</select></label></div>').join('')||'<p class="admin-row">No members.</p>';
  box.querySelectorAll('select[data-member-id]').forEach(select=>select.addEventListener('change',async()=>{
    const {error}=await client.rpc('set_member_level',{target_id:select.dataset.memberId,new_level:Number(select.value)});
    if(error){showToast('Unable to change level',error.message,'error');await refresh(adminId);return;}
    showToast('Done','Member level updated.','success');await refresh(adminId);
  }));
  document.getElementById('filesTable').innerHTML=(uploads.data||[]).map(file=>'<div class="admin-row"><span>'+escapeHtml(file.file_name)+'</span><small>'+escapeHtml(file.username||'Member')+'</small></div>').join('')||'<p class="admin-row">No files.</p>';
  document.getElementById('messagesTable').innerHTML=(messages.data||[]).map(message=>'<div class="admin-row"><span><b>'+escapeHtml(message.username||'Member')+'</b><br>'+escapeHtml(message.content||'')+'</span></div>').join('')||'<p class="admin-row">No messages.</p>';
  const postBox=document.getElementById('adminPosts');
  postBox.innerHTML=(posts.data||[]).map(p=>'<div class="admin-row"><span><b>'+escapeHtml(p.profiles?.username||'Member')+'</b><br>'+escapeHtml((p.content||'[Media post]').slice(0,180))+'</span><button type="button" data-delete-post="'+p.id+'">Remove post</button></div>').join('')||'<p class="admin-row">No posts.</p>';
  postBox.querySelectorAll('[data-delete-post]').forEach(btn=>btn.addEventListener('click',()=>moderate('delete_post',btn.dataset.deletePost,adminId)));
  const storyBox=document.getElementById('adminStories');
  const storyUserIds=[...new Set((stories.data||[]).map(s=>s.user_id))];
  const {data:storyProfiles}=storyUserIds.length?await client.from('profiles').select('id,username').in('id',storyUserIds):{data:[]};
  storyBox.innerHTML=(stories.data||[]).map(s=>'<div class="admin-row"><span><b>'+escapeHtml(storyProfiles?.find(p=>p.id===s.user_id)?.username||'Member')+'</b><br>'+escapeHtml(s.caption||s.media_type+' story')+'</span><button type="button" data-delete-story="'+s.id+'">Remove story</button></div>').join('')||'<p class="admin-row">No active stories.</p>';
  storyBox.querySelectorAll('[data-delete-story]').forEach(btn=>btn.addEventListener('click',()=>moderate('delete_story',btn.dataset.deleteStory,adminId)));
  document.getElementById('adminAudit').innerHTML=(audit.data||[]).map(a=>'<div class="admin-row"><span>'+escapeHtml(a.action.replace('_',' '))+'</span><small>'+new Date(a.created_at).toLocaleString()+'</small></div>').join('')||'<p class="admin-row">No moderation actions yet.</p>';
}
function getModeratedMediaPath(publicUrl){
 if(!publicUrl)return null;
 try{const parsed=new URL(publicUrl),marker='/storage/v1/object/public/media/',index=parsed.pathname.indexOf(marker);return index<0?null:decodeURIComponent(parsed.pathname.slice(index+marker.length));}catch{return null;}
}
async function moderate(action,id,adminId){
 if(!window.confirm('Remove this content from MKRZ?'))return;
 const table=action==='delete_post'?'posts':'stories';
 const {data:item,error:readError}=await client.from(table).select('media_url').eq('id',id).maybeSingle();
 if(readError){showToast('Moderation failed',readError.message,'error');return;}
 const {error}=await client.from(table).delete().eq('id',id);
 if(error){showToast('Moderation failed',error.message,'error');return;}
 const mediaPath=getModeratedMediaPath(item?.media_url);
 if(mediaPath){const {error:mediaError}=await client.storage.from('media').remove([mediaPath]);if(mediaError)showToast('Content removed','The database record was removed, but its media file remains in Storage.','warning');}
 const {error:auditError}=await client.from('moderation_audit').insert({admin_id:adminId,action,target_id:id});
 if(auditError)showToast('Removed, audit failed',auditError.message,'warning');
 else showToast('Content removed','The item was removed and recorded.','success');
 await refresh(adminId);
}
export default { initAdmin };
