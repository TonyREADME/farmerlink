import { useState } from 'react';
import { CheckCheck, Copy, Forward, MoreHorizontal, Pencil, Pin, Reply, SmilePlus, Star, Trash2 } from 'lucide-react';
import type { ConnectMessage } from './types';
import { AuthenticatedMedia } from './AuthenticatedMedia';

function time(value:string){return new Date(value).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}

function MarketplaceCard({reference}:{reference:unknown}) {
  const value=reference as {type?:string;id?:number;name?:string;imageUrl?:string;priceKes?:number|string;unit?:string;link?:string;status?:string};
  if(!value?.type)return null;
  return <div className="sc-marketplace-reference">{value.imageUrl&&<img src={value.imageUrl} alt={value.name||value.type}/>}<b>{value.name||`${value.type[0].toUpperCase()+value.type.slice(1)} reference`}</b><span>{value.priceKes!==undefined?`KSh ${value.priceKes}${value.unit?` / ${value.unit}`:''}`:`#${value.id}`}{value.status&&` · ${value.status}`}</span>{value.link&&<a href={value.link}>Open marketplace item</a>}</div>;
}

export function ConnectMessageBubble({message,userId,replyTarget,onReply,onForward,onEdit,onDelete,onReact,onPin,onStar,onCopy}:{message:ConnectMessage;userId:number;replyTarget?:ConnectMessage;onReply:(message:ConnectMessage)=>void;onForward:(message:ConnectMessage)=>void;onEdit:(message:ConnectMessage)=>void;onDelete:(message:ConnectMessage,scope:'me'|'everyone')=>void;onReact:(message:ConnectMessage,emoji:string)=>void;onPin:(message:ConnectMessage)=>void;onStar:(message:ConnectMessage)=>void;onCopy:(message:ConnectMessage)=>void}) {
  const [menu,setMenu]=useState(false);
  const own=message.sender_id===userId;
  const read=Boolean(message.receipts?.some(receipt=>receipt.read_at));
  const reactions=(message.reactions||[]).reduce<Record<string,number>>((result,reaction)=>{result[reaction.emoji]=(result[reaction.emoji]||0)+1;return result},{});
  return <article className={`sc-message-row ${own?'own':''}`}>
    <div className={`sc-message-bubble ${own?'outgoing':'incoming'} ${message.deleted_at?'deleted':''}`}>
      {!own&&<b className="sc-message-sender">{message.sender_name||'Member'}</b>}
      {replyTarget&&<div className="sc-message-reply"><span>{replyTarget.sender_name||'Member'}</span><p>{replyTarget.body||replyTarget.attachment_name||'Attachment'}</p></div>}
      {message.forwarded_from_id&&<small className="sc-forwarded">Forwarded</small>}
      {message.deleted_at?<p>Message deleted</p>:<>
        {message.body&&<p>{message.body}</p>}
        {message.attachment_url&&<AuthenticatedMedia src={`/api/connect/media/${message.id}`} kind={message.attachment_mime_type?.startsWith('image/')?'image':message.attachment_mime_type?.startsWith('video/')?'video':message.attachment_mime_type?.startsWith('audio/')?'audio':'document'} name={message.attachment_name||undefined}/>}
        {message.marketplace_reference!==undefined&&<MarketplaceCard reference={message.marketplace_reference}/>}
      </>}
      {Object.keys(reactions).length>0&&<div className="sc-reactions">{Object.entries(reactions).map(([emoji,count])=><span key={emoji}>{emoji} {count>1&&count}</span>)}</div>}
      {(message.pinned_at||message.starred_at)&&<div className="sc-message-flags">{message.pinned_at&&<span><Pin/>Pinned</span>}{message.starred_at&&<span><Star/>Starred</span>}</div>}
      <div className="sc-message-meta"><small>{message.edited_at&&!message.deleted_at&&'edited · '}{time(message.created_at)}</small>{own&&<CheckCheck className={read?'read':''}/>}</div>
      <button className="sc-message-menu-button" aria-label="Message actions" onClick={()=>setMenu(!menu)}><MoreHorizontal/></button>
      {menu&&<div className="sc-message-menu">
        <button onClick={()=>{onReply(message);setMenu(false)}}><Reply/>Reply</button>
        <span className="sc-reaction-picker"><SmilePlus/>{['👍','❤️','😂','😮','🙏'].map(emoji=><button key={emoji} onClick={()=>{onReact(message,emoji);setMenu(false)}}>{emoji}</button>)}</span>
        <button onClick={()=>{onForward(message);setMenu(false)}}><Forward/>Forward</button>
        <button onClick={()=>{onCopy(message);setMenu(false)}}><Copy/>Copy</button>
        <button onClick={()=>{onPin(message);setMenu(false)}}><Pin/>Pin</button>
        <button onClick={()=>{onStar(message);setMenu(false)}}><Star/>Star</button>
        {own&&!message.deleted_at&&<button onClick={()=>{onEdit(message);setMenu(false)}}><Pencil/>Edit</button>}
        {!message.deleted_at&&<button className="danger" onClick={()=>{onDelete(message,'me');setMenu(false)}}><Trash2/>Delete for me</button>}
        {own&&!message.deleted_at&&<button className="danger" onClick={()=>{onDelete(message,'everyone');setMenu(false)}}><Trash2/>Delete for everyone</button>}
      </div>}
    </div>
  </article>;
}
