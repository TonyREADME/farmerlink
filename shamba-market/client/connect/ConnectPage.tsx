import { useEffect,useState } from 'react';
import { io,type Socket } from 'socket.io-client';
import { api,getToken } from '../api';
import { ConnectSidebar } from './ConnectSidebar';
import { ConnectChat } from './ConnectChat';
import { ConnectStatus } from './ConnectStatus';
import { ConversationInfo,DeleteDialog,EditDialog,ForwardDialog,NewChatDialog,NewGroupDialog,NotificationDialog,SettingsDialog } from './ConnectDialogs';
import { CallInterface } from './CallInterface';
import { GroupCallInterface } from './GroupCallInterface';
import type { CallRecord,ConnectCommunity,ConnectContact,ConnectConversation,ConnectMessage,ConnectNotification,ConnectProfile,ConnectUpdate,MarketplaceReference,PrivacySettings } from './types';
import './connect.css';

export type { MarketplaceReference,ConnectConversation as Conversation,ConnectMessage } from './types';
export type Community={id:number;title?:string;description?:string;member_count:number};

const defaultPrivacy:PrivacySettings={presence_visible:true,read_receipts_enabled:true,direct_messages_from:'everyone',updates_visible_from:'everyone',last_seen_visible:true,profile_photo_visible:true,notifications_enabled:true,sound_enabled:true,theme:'light',wallpaper:'shamba-leaf'};

export function ConnectPage({user,initialReference,onReferenceHandled,onExit}:{user:{id:number;name:string;role:string};initialReference?:MarketplaceReference|null;onReferenceHandled?:()=>void;onExit:()=>void}) {
  const [conversations,setConversations]=useState<ConnectConversation[]>([]);
  const [selected,setSelected]=useState<ConnectConversation|null>(null);
  const [messages,setMessages]=useState<ConnectMessage[]>([]);
  const [messagesCursor,setMessagesCursor]=useState<number|null>(null);
  const [hasMoreMessages,setHasMoreMessages]=useState(false);
  const [contacts,setContacts]=useState<ConnectContact[]>([]);
  const [communities,setCommunities]=useState<ConnectCommunity[]>([]);
  const [blocked,setBlocked]=useState<ConnectContact[]>([]);
  const [updates,setUpdates]=useState<ConnectUpdate[]>([]);
  const [calls,setCalls]=useState<CallRecord[]>([]);
  const [notifications,setNotifications]=useState<ConnectNotification[]>([]);
  const [profile,setProfile]=useState<ConnectProfile>();
  const [privacy,setPrivacy]=useState<PrivacySettings>(defaultPrivacy);
  const [socket,setSocket]=useState<Socket|null>(null);
  const [typing,setTyping]=useState<Record<number,string>>({});
  const [presence,setPresence]=useState<Record<number,'online'|'offline'>>({});
  const [mobileChat,setMobileChat]=useState(false);
  const [dialog,setDialog]=useState<'new-chat'|'new-group'|'info'|'settings'|'status'|'notifications'|null>(null);
  const [forwardTarget,setForwardTarget]=useState<ConnectMessage|null>(null);
  const [editTarget,setEditTarget]=useState<ConnectMessage|null>(null);
  const [deleteTarget,setDeleteTarget]=useState<ConnectMessage|null>(null);
  const [call,setCall]=useState<{type:'audio'|'video';incoming?:any;group?:boolean}|null>(null);
  const [notice,setNotice]=useState('');

  async function loadConversations(){
    const result=await api<{conversations:ConnectConversation[]}>('/connect/conversations');
    setConversations(result.conversations);
    setSelected(current=>current?result.conversations.find(conversation=>conversation.id===current.id)||current:result.conversations[0]||null);
    return result.conversations;
  }

  async function loadMessages(conversation:ConnectConversation){
    const result=await api<{messages:ConnectMessage[]}>(`/connect/conversations/${conversation.id}/messages?limit=100`);
    setMessages(result.messages);
    setMessagesCursor(result.messages.length?Number(result.messages[0].id):null);
    setHasMoreMessages(result.messages.length===100);
    await api(`/connect/conversations/${conversation.id}/read`,{method:'POST'});
  }

  async function loadAuxiliary(){
    const [profile,privacy,contacts,blocked,updates,calls,communities,notifications]=await Promise.all([
      api<{profile:ConnectProfile}>('/connect/profile'),
      api<{privacy:PrivacySettings}>('/connect/privacy'),
      api<{contacts:ConnectContact[]}>('/connect/contacts'),
      api<{blocked:ConnectContact[]}>('/connect/blocks'),
      api<{updates:ConnectUpdate[]}>('/connect/updates'),
      api<{calls:CallRecord[]}>('/connect/calls'),
      api<{communities:ConnectCommunity[]}>('/connect/communities'),
      api<{notifications:ConnectNotification[]}>('/notifications')
    ]);
    setProfile(profile.profile);setPrivacy(privacy.privacy);setContacts(contacts.contacts);setBlocked(blocked.blocked);setUpdates(updates.updates);setCalls(calls.calls);setCommunities(communities.communities);setNotifications(notifications.notifications);
    document.documentElement.dataset.theme=privacy.privacy.theme;
  }

  useEffect(()=>{
    void loadConversations();
    void loadAuxiliary().catch(error=>setNotice(error.message));
    const next=io({auth:{token:getToken()}});
    setSocket(next);
    return()=>{next.disconnect()};
  },[]);

  useEffect(()=>{
    if(!selected)return;
    void loadMessages(selected).catch(error=>setNotice(error.message));
  },[selected?.id]);

  useEffect(()=>{
    if(!socket||!selected)return;
    const join=()=>socket.emit('conversation:join',selected.id);
    join();
    const messageNew=(message:ConnectMessage)=>{
      if(message.conversation_id!==selected.id)return;
      setMessages(current=>current.some(item=>item.id===message.id)?current:[...current,message]);
      setConversations(current=>current.map(conversation=>String(conversation.id)===String(message.conversation_id)?{...conversation,last_message:{id:message.id,sender_id:message.sender_id,message_type:message.message_type,body:message.body,attachment_name:message.attachment_name,created_at:message.created_at},updated_at:message.created_at,unread_count:0}:conversation));
    };
    const messageEdited=(message:ConnectMessage)=>{if(message.conversation_id===selected.id)setMessages(current=>current.map(item=>item.id===message.id?message:item));};
    const messageDeleted=(payload:any)=>{if(payload.conversationId===selected.id)setMessages(current=>current.map(item=>item.id===payload.messageId?{...item,deleted_at:new Date().toISOString(),body:null,attachment_url:null}:item));};
    const reaction=(payload:any)=>{
      if(payload.conversationId!==selected.id)return;
      setMessages(current=>current.map(message=>{
        if(message.id!==payload.messageId)return message;
        const reactions=(message.reactions||[]).filter(item=>!(item.user_id===payload.userId&&item.emoji===payload.emoji));
        if(payload.added)reactions.push({user_id:payload.userId,emoji:payload.emoji});
        return {...message,reactions};
      }));
    };
    const read=(payload:any)=>{if(payload.conversationId===selected.id)void loadMessages(selected)};
    const typingStart=(payload:any)=>{if(payload.conversationId===selected.id)setTyping(current=>({...current,[Number(payload.userId)]:String(payload.name||payload.userId)}));};
    const typingStop=(payload:any)=>{if(payload.conversationId===selected.id)setTyping(current=>{const next={...current};delete next[Number(payload.userId)];return next;});};
    const presenceEvent=(payload:any)=>{if(selected.participants.some(participant=>participant.id===Number(payload.userId)))setPresence(current=>({...current,[payload.userId]:payload.status}));};
    const incoming=(payload:any)=>{if(selected&&String(payload.call.conversation_id)===String(selected.id))setCall({type:payload.call.call_type==='video'?'video':'audio',incoming:payload});};
    const groupIncoming=(payload:any)=>{if(selected&&String(payload.call.conversation_id)===String(selected.id))setCall({type:payload.call.call_type==='group_video'?'video':'audio',incoming:payload,group:true});};
    const error=(payload:any)=>setNotice(payload.error||'SHAMBA CONNECT error.');
    socket.on('connect',join);socket.on('message:new',messageNew);socket.on('message:edited',messageEdited);socket.on('message:deleted',messageDeleted);socket.on('message:reaction',reaction);socket.on('message:read',read);socket.on('typing:start',typingStart);socket.on('typing:stop',typingStop);socket.on('presence',presenceEvent);socket.on('call:incoming',incoming);socket.on('call:group-incoming',groupIncoming);socket.on('connect:error',error);
    return()=>{socket.off('connect',join);socket.off('message:new',messageNew);socket.off('message:edited',messageEdited);socket.off('message:deleted',messageDeleted);socket.off('message:reaction',reaction);socket.off('message:read',read);socket.off('typing:start',typingStart);socket.off('typing:stop',typingStop);socket.off('presence',presenceEvent);socket.off('call:incoming',incoming);socket.off('call:group-incoming',groupIncoming);socket.off('connect:error',error);};
  },[socket,selected?.id]);

  useEffect(()=>{
    if(!socket)return;
    const notificationNew=(payload:any)=>setNotifications(current=>[{id:Number(payload.messageId||Date.now()),title:payload.title||'SHAMBA Connect',body:payload.body||'New activity',created_at:payload.created_at||new Date().toISOString()},...current]);
    socket.on('notification:new',notificationNew);
    return()=>{socket.off('notification:new',notificationNew)};
  },[socket]);

  useEffect(()=>{
    if(!initialReference)return;
    void (async()=>{
      const created=await api<{conversation:ConnectConversation}>('/connect/conversations',{method:'POST',body:JSON.stringify({participantIds:[initialReference.participantId||initialReference.sellerId]})});
      await api(`/connect/conversations/${created.conversation.id}/messages`,{method:'POST',body:JSON.stringify({messageType:'marketplace',marketplaceReference:initialReference,clientMessageId:crypto.randomUUID()})});
      const list=await loadConversations();setSelected(list.find(conversation=>String(conversation.id)===String(created.conversation.id))||null);onReferenceHandled?.();
    })().catch(error=>setNotice(error.message));
  },[initialReference]);

  async function send(body:string,replyToId?:number){
    if(!selected)return;
    const result=await api<{message:ConnectMessage}>(`/connect/conversations/${selected.id}/messages`,{method:'POST',body:JSON.stringify({body,messageType:'text',replyToId,clientMessageId:crypto.randomUUID()})});
    setMessages(current=>current.some(message=>message.id===result.message.id)?current:[...current,result.message]);
  }

  async function upload(file:File,onProgress:(percent:number)=>void){
    if(!selected)throw new Error('Select a conversation first.');
    const token=getToken();
    await new Promise<void>((resolve,reject)=>{
      const xhr=new XMLHttpRequest();
      xhr.open('POST',`/api/connect/conversations/${selected.id}/media`);
      if(token)xhr.setRequestHeader('Authorization',`Bearer ${token}`);
      xhr.upload.onprogress=event=>{if(event.lengthComputable)onProgress(Math.round(event.loaded/event.total*100));};
      xhr.onload=()=>{
        let data:any={};
        try{data=JSON.parse(xhr.responseText||'{}');}catch{}
        if(xhr.status>=200&&xhr.status<300){setMessages(current=>current.some(message=>message.id===data.message.id)?current:[...current,data.message]);resolve();}
        else reject(new Error(data.error||'Upload failed.'));
      };
      xhr.onerror=()=>reject(new Error('Upload failed.'));
      const form=new FormData();form.append('file',file);form.append('clientMessageId',crypto.randomUUID());xhr.send(form);
    });
  }

  async function search(query:string){
    if(!selected)return [];
    const result=await api<{messages:ConnectMessage[]}>(`/connect/conversations/${selected.id}/search?q=${encodeURIComponent(query)}`);
    return result.messages;
  }

  async function loadMoreMessages(){
    if(!selected||!messagesCursor)return;
    const result=await api<{messages:ConnectMessage[]}>(`/connect/conversations/${selected.id}/messages?limit=50&cursor=${messagesCursor}`);
    setMessages(current=>[...result.messages,...current]);
    setMessagesCursor(result.messages.length?Number(result.messages[0].id):null);
    setHasMoreMessages(result.messages.length===50);
  }

  async function createChat(userId:number){const result=await api<{conversation:ConnectConversation}>('/connect/conversations',{method:'POST',body:JSON.stringify({participantIds:[Number(userId)]})});setDialog(null);const list=await loadConversations();setSelected(list.find(conversation=>String(conversation.id)===String(result.conversation.id))||null);setMobileChat(true);}
  async function createGroup(title:string,description:string,ids:number[]){const result=await api<{conversation:ConnectConversation}>('/connect/conversations',{method:'POST',body:JSON.stringify({title,description,participantIds:ids.map(Number),group:true})});setDialog(null);const list=await loadConversations();setSelected(list.find(conversation=>String(conversation.id)===String(result.conversation.id))||null);setMobileChat(true);}
  async function joinCommunity(id:number){await api(`/connect/communities/${id}/join`,{method:'POST'});setDialog(null);await loadConversations();}
  async function updateState(state:{archived?:boolean;favourite?:boolean;mutedUntil?:string|null}){if(!selected)return;await api(`/connect/conversations/${selected.id}/state`,{method:'PATCH',body:JSON.stringify(state)});await loadConversations();}
  async function addMember(userId:number){if(!selected)return;await api(`/connect/conversations/${selected.id}/participants`,{method:'POST',body:JSON.stringify({userId})});await loadConversations();}
  async function removeMember(userId:number){if(!selected)return;await api(`/connect/conversations/${selected.id}/participants/${userId}`,{method:'DELETE'});await loadConversations();}
  async function setRole(userId:number,role:'member'|'admin'){if(!selected)return;await api(`/connect/conversations/${selected.id}/participants/${userId}`,{method:'PATCH',body:JSON.stringify({role})});await loadConversations();}
  async function updateGroup(title:string,description:string,announcementsOnly:boolean){if(!selected)return;await api(`/connect/conversations/${selected.id}`,{method:'PATCH',body:JSON.stringify({title,description,announcementsOnly})});await loadConversations();}
  async function uploadGroupImage(file:File){if(!selected)return;const form=new FormData();form.append('file',file);const token=getToken();const response=await fetch(`/api/connect/conversations/${selected.id}/profile-image`,{method:'POST',headers:token?{Authorization:`Bearer ${token}`}:{},body:form});const data=await response.json();if(!response.ok)throw new Error(data.error||'Group image failed.');await loadConversations();}
  async function editMessage(body:string){if(!editTarget)return;const result=await api<{message:ConnectMessage}>(`/connect/messages/${editTarget.id}`,{method:'PATCH',body:JSON.stringify({body})});setMessages(current=>current.map(message=>message.id===editTarget.id?result.message:message));setEditTarget(null);}
  async function deleteMessage(scope:'me'|'everyone'){if(!deleteTarget)return;await api(`/connect/messages/${deleteTarget.id}`,{method:'DELETE',body:JSON.stringify({scope})});if(scope==='me')setMessages(current=>current.filter(message=>message.id!==deleteTarget.id));else setMessages(current=>current.map(message=>message.id===deleteTarget.id?{...message,deleted_at:new Date().toISOString(),body:null,attachment_url:null}:message));setDeleteTarget(null);}
  async function forwardMessage(conversationId:number){if(!forwardTarget)return;await api(`/connect/messages/${forwardTarget.id}/forward`,{method:'POST',body:JSON.stringify({conversationId})});setForwardTarget(null);setNotice('Message forwarded.');}
  async function react(message:ConnectMessage,emoji:string){const result=await api<{added:boolean}>(`/connect/messages/${message.id}/reactions`,{method:'POST',body:JSON.stringify({emoji})});setMessages(current=>current.map(item=>item.id===message.id?{...item,reactions:(item.reactions||[]).filter(reaction=>!(reaction.user_id===user.id&&reaction.emoji===emoji)).concat(result.added?[{user_id:user.id,emoji}]:[])}:item));}
  async function toggleState(message:ConnectMessage,state:'pin'|'star'){const result=await api<{active:boolean}>(`/connect/messages/${message.id}/${state}`,{method:'POST'});setMessages(current=>current.map(item=>item.id===message.id?{...item,[state==='pin'?'pinned_at':'starred_at']:result.active?new Date().toISOString():null}:item));}
  async function copy(message:ConnectMessage){if(message.body)await navigator.clipboard.writeText(message.body);setNotice('Message copied.');}
  async function saveProfile(value:{displayName:string;about:string}){await api('/connect/profile',{method:'PATCH',body:JSON.stringify({displayName:value.displayName,about:value.about})});setProfile(current=>current?{...current,display_name:value.displayName,about:value.about}:current);}
  async function uploadProfilePhoto(file:File){const form=new FormData();form.append('file',file);const token=getToken();const response=await fetch('/api/connect/profile/photo',{method:'POST',headers:token?{Authorization:`Bearer ${token}`}:{},body:form});const data=await response.json();if(!response.ok)throw new Error(data.error||'Profile photo failed.');setProfile(current=>current?{...current,photo_url:data.photoUrl}:current);}
  async function savePrivacy(value:PrivacySettings){await api('/connect/privacy',{method:'PATCH',body:JSON.stringify({presenceVisible:value.presence_visible,readReceiptsEnabled:value.read_receipts_enabled,directMessagesFrom:value.direct_messages_from,updatesVisibleFrom:value.updates_visible_from,lastSeenVisible:value.last_seen_visible,profilePhotoVisible:value.profile_photo_visible,notificationsEnabled:value.notifications_enabled,soundEnabled:value.sound_enabled,theme:value.theme,wallpaper:value.wallpaper})});setPrivacy(value);document.documentElement.dataset.theme=value.theme;}
  async function block(){if(!selected)return;const participant=selected.participants.find(item=>item.id!==user.id);if(!participant)return;await api(`/connect/blocks/${participant.id}`,{method:'POST'});setBlocked(current=>[...current,{id:participant.id,name:participant.name,role:'',status:'active'}]);}
  async function report(){if(!selected)return;const participant=selected.participants.find(item=>item.id!==user.id);if(!participant)return;const reason=window.prompt(`Reason for reporting ${participant.name}`);if(!reason)return;await api('/connect/reports',{method:'POST',body:JSON.stringify({reportedUserId:participant.id,reason,conversationId:selected.id})});setNotice('Report submitted.');}
  async function unblock(id:number){await api(`/connect/blocks/${id}`,{method:'DELETE'});setBlocked(current=>current.filter(item=>item.id!==id));}
  async function readNotification(id:number){await api(`/notifications/${id}/read`,{method:'PATCH'});setNotifications(current=>current.map(notification=>notification.id===id?{...notification,read_at:new Date().toISOString()}:notification));}
  async function readAllNotifications(){await api('/notifications/read-all',{method:'PATCH'});setNotifications(current=>current.map(notification=>({...notification,read_at:notification.read_at||new Date().toISOString()})));}
  async function createUpdate(content:string,file?:File){const form=new FormData();form.append('content',content);if(file)form.append('file',file);const token=getToken();const response=await fetch('/api/connect/updates',{method:'POST',headers:token?{Authorization:`Bearer ${token}`}:{},body:form});const data=await response.json();if(!response.ok)throw new Error(data.error||'Update failed.');setUpdates(current=>[data.update,...current]);}
  async function viewUpdate(id:number){await api(`/connect/updates/${id}/view`,{method:'POST'});setUpdates(current=>current.map(update=>update.id===id?{...update,viewed_at:new Date().toISOString()}:update));}
  async function replyUpdate(id:number,body:string){await api(`/connect/updates/${id}/replies`,{method:'POST',body:JSON.stringify({body})});}
  async function updateViews(id:number){const result=await api<{views:Array<{viewer_id:number;name:string;viewed_at:string}>}>(`/connect/updates/${id}/views`);return result.views;}

  const typingNames=Object.values(typing);
  return <div className={`sc-app sc-theme-${privacy.theme} sc-wallpaper-${privacy.wallpaper} ${mobileChat?'mobile-chat-open':''}`}>
    <ConnectSidebar user={user} profile={profile} conversations={conversations} selectedId={selected?.id||null} unreadNotifications={notifications.filter(notification=>!notification.read_at).length} onSelect={conversation=>{setSelected(conversation);setMobileChat(true);}} onNewChat={()=>setDialog('new-chat')} onNewGroup={()=>setDialog('new-group')} onOpenStatus={()=>setDialog('status')} onOpenSettings={()=>setDialog('settings')} onOpenNotifications={()=>setDialog('notifications')} onExit={onExit}/>
    <ConnectChat conversation={selected} messages={messages} userId={user.id} typing={typingNames} presence={presence} hasMoreMessages={hasMoreMessages} onLoadMore={loadMoreMessages} onBack={onExit} onCall={type=>selected&&setCall({type,group:selected.conversation_type==='group'})} onOpenInfo={()=>setDialog('info')} onSearch={search} onSend={send} onUpload={upload} onTyping={active=>selected&&socket?.emit(active?'typing:start':'typing:stop',{conversationId:selected.id})} onReply={()=>{}} onForward={setForwardTarget} onEdit={setEditTarget} onDelete={(message,scope)=>scope==='me'?setDeleteTarget(message):setDeleteTarget(message)} onReact={react} onPin={message=>void toggleState(message,'pin')} onStar={message=>void toggleState(message,'star')} onCopy={copy}/>
    {dialog==='new-chat'&&<NewChatDialog contacts={contacts} onClose={()=>setDialog(null)} onCreate={createChat}/>}
    {dialog==='new-group'&&<NewGroupDialog contacts={contacts} communities={communities} onClose={()=>setDialog(null)} onCreate={createGroup} onJoinCommunity={joinCommunity}/>}
    {dialog==='info'&&selected&&<ConversationInfo conversation={selected} userId={user.id} blocked={blocked} calls={calls} onClose={()=>setDialog(null)} onState={updateState} onAddMember={addMember} onRemoveMember={removeMember} onSetRole={setRole} onBlock={block} onReport={report} onUpdateGroup={updateGroup} onUploadImage={uploadGroupImage}/>}
    {dialog==='settings'&&profile&&<SettingsDialog profile={profile} privacy={privacy} blocked={blocked} onClose={()=>setDialog(null)} onSaveProfile={saveProfile} onUploadPhoto={uploadProfilePhoto} onSavePrivacy={savePrivacy} onUnblock={unblock}/>}
    {dialog==='notifications'&&<NotificationDialog notifications={notifications} onClose={()=>setDialog(null)} onRead={readNotification} onReadAll={readAllNotifications}/>}
    {dialog==='status'&&<ConnectStatus updates={updates} userId={user.id} onClose={()=>setDialog(null)} onCreate={createUpdate} onView={viewUpdate} onReply={replyUpdate} onViews={updateViews}/>}
    {forwardTarget&&<ForwardDialog message={forwardTarget} conversations={conversations} onClose={()=>setForwardTarget(null)} onForward={forwardMessage}/>}
    {editTarget&&<EditDialog message={editTarget} onClose={()=>setEditTarget(null)} onSave={editMessage}/>}
    {deleteTarget&&<DeleteDialog onClose={()=>setDeleteTarget(null)} onDelete={deleteMessage}/>}
    {call&&selected&&(!call.group?<CallInterface socket={socket} conversation={selected as any} userId={user.id} callType={call.type} incomingCall={call.incoming} onEnd={()=>setCall(null)}/>:<GroupCallInterface socket={socket} conversation={selected as any} userId={user.id} callType={call.type} incomingCall={call.incoming} onEnd={()=>setCall(null)}/>)}
    {notice&&<button className="sc-notice" onClick={()=>setNotice('')}>{notice}</button>}
  </div>;
}
