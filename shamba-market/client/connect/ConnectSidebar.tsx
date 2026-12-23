import { useMemo,useState } from 'react';
import { Archive, Bell, BellOff, ChevronLeft, MessageSquarePlus, Search, Settings, Star, Users, UsersRound } from 'lucide-react';
import type { ConnectConversation,ConnectProfile,ConnectUser } from './types';
import { AuthenticatedImage } from './AuthenticatedImage';

type Filter='all'|'unread'|'groups'|'favourites'|'archived';

function initials(name:string){return name.trim().split(/\s+/).slice(0,2).map(part=>part[0]?.toUpperCase()).join('')||'?'}

function title(conversation:ConnectConversation,userId:number){
  if(conversation.title)return conversation.title;
  return conversation.participants.filter(participant=>participant.id!==userId).map(participant=>participant.name).join(', ')||'Conversation';
}

function preview(conversation:ConnectConversation){
  const message=conversation.last_message;
  if(!message)return 'Start a conversation';
  if(message.message_type==='image')return 'Photo';
  if(message.message_type==='video')return 'Video';
  if(message.message_type==='audio')return 'Voice message';
  if(message.message_type==='document')return message.attachment_name||'Document';
  if(message.message_type==='marketplace')return 'Marketplace item';
  return message.body||'Message';
}

function time(value?:string){
  if(!value)return '';
  const date=new Date(value);
  const today=new Date();
  if(date.toDateString()===today.toDateString())return date.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
  return date.toLocaleDateString([], {month:'short',day:'numeric'});
}

export function ConnectSidebar({user,profile,conversations,selectedId,unreadNotifications,onSelect,onNewChat,onNewGroup,onOpenStatus,onOpenSettings,onOpenNotifications,onExit}:{user:ConnectUser;profile?:ConnectProfile;conversations:ConnectConversation[];selectedId:number|null;unreadNotifications:number;onSelect:(conversation:ConnectConversation)=>void;onNewChat:()=>void;onNewGroup:()=>void;onOpenStatus:()=>void;onOpenSettings:()=>void;onOpenNotifications:()=>void;onExit:()=>void}){
  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState<Filter>('all');
  const visible=useMemo(()=>{
    const normalized=query.trim().toLowerCase();
    return conversations.filter(conversation=>{
      if(filter==='unread'&&!(conversation.unread_count&&conversation.unread_count>0))return false;
      if(filter==='groups'&&conversation.conversation_type!=='group')return false;
      if(filter==='favourites'&&!conversation.favourite_at)return false;
      if(filter==='archived'&&!conversation.archived_at)return false;
      if(conversation.archived_at&&filter==='all')return false;
      if(!normalized)return true;
      return `${title(conversation,user.id)} ${preview(conversation)} ${conversation.participants.map(p=>p.name).join(' ')}`.toLowerCase().includes(normalized);
    });
  },[conversations,filter,query,user.id]);

  return <aside className="sc-sidebar">
    <header className="sc-sidebar-header">
      <button className="sc-icon-button sc-mobile-back" aria-label="Back to marketplace" onClick={onExit}><ChevronLeft/></button>
      <button className="sc-profile-button" onClick={onOpenSettings}>
        <span className="sc-avatar sc-avatar-profile">{profile?.photo_url?<AuthenticatedImage src={`/api/connect/profile/photo/${profile.photo_url}`} alt="Profile"/>:initials(profile?.display_name||profile?.name||user.name)}</span>
        <span><b>{profile?.display_name||profile?.name||user.name}</b><small>{profile?.about||'Available'}</small></span>
      </button>
      <div className="sc-header-actions">
        <button className="sc-icon-button" aria-label="Open status" onClick={onOpenStatus}><Archive/></button>
        <button className="sc-icon-button sc-notification-button" aria-label="Open marketplace notifications" onClick={onOpenNotifications}><Bell/>{unreadNotifications>0&&<em>{unreadNotifications}</em>}</button>
        <button className="sc-icon-button" aria-label="Open settings" onClick={onOpenSettings}><Settings/></button>
      </div>
    </header>
    <div className="sc-new-actions">
      <button onClick={onNewChat}><MessageSquarePlus/><span>New chat</span></button>
      <button onClick={onNewGroup}><UsersRound/><span>New group</span></button>
    </div>
    <label className="sc-search"><Search/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search conversations"/></label>
    <nav className="sc-filters" aria-label="Conversation filters">
      {([
        ['all','All'],
        ['unread','Unread'],
        ['groups','Groups'],
        ['favourites','Favourites'],
        ['archived','Archived']
      ] as const).map(([id,label])=><button key={id} className={filter===id?'active':''} onClick={()=>setFilter(id)}>{id==='favourites'&&<Star/>}{label}</button>)}
    </nav>
    <div className="sc-conversation-list">
      {visible.map(conversation=>{
        const name=title(conversation,user.id);
        const isMuted=Boolean(conversation.muted_until&&new Date(conversation.muted_until)>new Date());
        return <button key={conversation.id} className={`sc-conversation ${selectedId===conversation.id?'active':''}`} onClick={()=>onSelect(conversation)}>
          <span className="sc-avatar">{conversation.profile_image_url?<AuthenticatedImage src={`/api/connect/conversations/${conversation.id}/profile-image/${conversation.profile_image_url}`} alt={name}/>:initials(name)}</span>
          <span className="sc-conversation-main">
            <span className="sc-conversation-line"><b>{name}</b><small>{time(conversation.last_message?.created_at||conversation.updated_at)}</small></span>
            <span className="sc-conversation-line sc-preview"><span>{preview(conversation)}</span><span className="sc-conversation-badges">{conversation.favourite_at&&<Star/>}{isMuted&&<BellOff/>}{conversation.unread_count&&conversation.unread_count>0&&<em>{conversation.unread_count}</em>}</span></span>
          </span>
        </button>;
      })}
      {!visible.length&&<div className="sc-empty-list"><Users/><b>No conversations</b><small>Start a new chat or change your filters.</small></div>}
    </div>
  </aside>;
}
