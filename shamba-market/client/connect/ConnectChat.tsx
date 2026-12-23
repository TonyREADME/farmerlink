import { useMemo,useState } from 'react';
import { ArrowLeft, Info, Phone, Search, Video, X } from 'lucide-react';
import type { ConnectConversation,ConnectMessage } from './types';
import { ConnectMessageBubble } from './ConnectMessageBubble';
import { ConnectComposer } from './ConnectComposer';

function conversationTitle(conversation:ConnectConversation,userId:number){
  if(conversation.title)return conversation.title;
  return conversation.participants.filter(participant=>participant.id!==userId).map(participant=>participant.name).join(', ')||'Conversation';
}

function dateKey(value:string){return new Date(value).toLocaleDateString([], {weekday:'long',year:'numeric',month:'short',day:'numeric'})}

export function ConnectChat({conversation,messages,userId,typing,presence,hasMoreMessages,onLoadMore,onBack,onCall,onOpenInfo,onSearch,onSend,onUpload,onTyping,onReply,onForward,onEdit,onDelete,onReact,onPin,onStar,onCopy}:{conversation?:ConnectConversation|null;messages:ConnectMessage[];userId:number;typing:string[];presence:Record<number,'online'|'offline'>;hasMoreMessages:boolean;onLoadMore:()=>Promise<void>;onBack:()=>void;onCall:(type:'audio'|'video')=>void;onOpenInfo:()=>void;onSearch:(query:string)=>Promise<ConnectMessage[]>;onSend:(body:string,replyToId?:number)=>Promise<void>;onUpload:(file:File,onProgress:(percent:number)=>void)=>Promise<void>;onTyping:(active:boolean)=>void;onReply:(message:ConnectMessage)=>void;onForward:(message:ConnectMessage)=>void;onEdit:(message:ConnectMessage)=>void;onDelete:(message:ConnectMessage,scope:'me'|'everyone')=>void;onReact:(message:ConnectMessage,emoji:string)=>void;onPin:(message:ConnectMessage)=>void;onStar:(message:ConnectMessage)=>void;onCopy:(message:ConnectMessage)=>void}) {
  const [replyTo,setReplyTo]=useState<ConnectMessage|null>(null);
  const [searchOpen,setSearchOpen]=useState(false);
  const [query,setQuery]=useState('');
  const [searchResults,setSearchResults]=useState<ConnectMessage[]>([]);
  const messageMap=useMemo(()=>new Map(messages.map(message=>[message.id,message])),[messages]);
  if(!conversation)return <section className="sc-chat sc-chat-empty"><div><b>SHAMBA CONNECT</b><span>Select a conversation or start a new chat.</span></div></section>;

  const title=conversationTitle(conversation,userId);
  const other=conversation.participants.find(participant=>participant.id!==userId);
  const status=typing.length?'typing...':other&&presence[other.id]==='online'?'online':other?.last_seen_at?`last seen ${new Date(other.last_seen_at).toLocaleString()}`:'offline';
  return <section className="sc-chat">
    <header className="sc-chat-header">
      <button className="sc-icon-button sc-mobile-back" aria-label="Back to marketplace" onClick={onBack}><ArrowLeft/></button>
      <span className="sc-avatar">{initials(title)}</span>
      <div className="sc-chat-title"><b>{title}</b><small>{conversation.conversation_type==='group'?`${conversation.participants.length} members · `:''}{status}</small></div>
      <div className="sc-chat-actions">
        <button className="sc-icon-button" aria-label="Search conversation" onClick={()=>setSearchOpen(!searchOpen)}><Search/></button>
        <button className="sc-icon-button" aria-label="Start voice call" onClick={()=>onCall('audio')}><Phone/></button>
        <button className="sc-icon-button" aria-label="Start video call" onClick={()=>onCall('video')}><Video/></button>
        <button className="sc-icon-button" aria-label="Conversation information" onClick={onOpenInfo}><Info/></button>
      </div>
    </header>
    {searchOpen&&<form className="sc-chat-search" onSubmit={async event=>{event.preventDefault();setSearchResults(query.trim()?await onSearch(query):[])}}><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search in conversation"/><button type="button" onClick={()=>{setSearchOpen(false);setSearchResults([])}}><X/></button>{searchResults.map(message=><button key={message.id} type="button" onClick={()=>setSearchResults([])}>{message.body||message.attachment_name||'Attachment'}</button>)}</form>}
    <div className="sc-message-history">
      {hasMoreMessages&&<button className="sc-load-more" onClick={()=>void onLoadMore()}>Load earlier messages</button>}
      {messages.map((message,index)=>{
        const separator=index===0||dateKey(messages[index-1].created_at)!==dateKey(message.created_at);
        return <div key={message.id}>{separator&&<div className="sc-date-separator"><span>{dateKey(message.created_at)}</span></div>}<ConnectMessageBubble message={message} userId={userId} replyTarget={message.reply_to_id?messageMap.get(message.reply_to_id):undefined} onReply={value=>{setReplyTo(value);onReply(value)}} onForward={onForward} onEdit={onEdit} onDelete={onDelete} onReact={onReact} onPin={onPin} onStar={onStar} onCopy={onCopy}/></div>;
      })}
      {!messages.length&&<div className="sc-chat-empty-history">No messages yet. Say hello.</div>}
    </div>
    <ConnectComposer replyTo={replyTo} onCancelReply={()=>setReplyTo(null)} onSend={body=>onSend(body,replyTo?.id)} onUpload={onUpload} onTyping={onTyping}/>
  </section>;
}

function initials(name:string){return name.trim().split(/\s+/).slice(0,2).map(part=>part[0]?.toUpperCase()).join('')||'?'}
