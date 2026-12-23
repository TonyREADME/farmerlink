import { useState } from 'react';
import { Camera, Plus, Send, X } from 'lucide-react';
import type { ConnectUpdate } from './types';
import { AuthenticatedMedia } from './AuthenticatedMedia';

type Viewer={viewer_id:number;name:string;viewed_at:string};

export function ConnectStatus({updates,userId,onClose,onCreate,onView,onReply,onViews}:{updates:ConnectUpdate[];userId:number;onClose:()=>void;onCreate:(content:string,file?:File)=>Promise<void>;onView:(id:number)=>Promise<void>;onReply:(id:number,body:string)=>Promise<void>;onViews:(id:number)=>Promise<Viewer[]>}) {
  const [publishing,setPublishing]=useState(false);
  const [content,setContent]=useState('');
  const [file,setFile]=useState<File>();
  const [active,setActive]=useState<ConnectUpdate|null>(null);
  const [reply,setReply]=useState('');
  const [viewers,setViewers]=useState<Viewer[]>([]);

  async function open(update:ConnectUpdate){
    setActive(update);await onView(update.id);
    if(update.user_id===userId)setViewers(await onViews(update.id));
  }

  return <div className="sc-status-overlay"><header><div><b>SHAMBA Updates</b><small>Share the moment for 24 hours</small></div><button onClick={onClose}><X/></button></header><div className="sc-status-list">{updates.map(update=><button key={update.id} onClick={()=>void open(update)}><span className={`sc-status-ring ${update.viewed_at?'viewed':''}`}>{update.media_url?<AuthenticatedMedia src={`/api/connect/updates/media/${update.media_url}`} kind={update.media_type==='video'?'video':'image'} name="Status"/>:<span>{update.user_name?.slice(0,1)||'S'}</span>}</span><span><b>{update.user_id===userId?'My update':update.user_name||'SHAMBA Update'}</b><small>{new Date(update.created_at).toLocaleString()}</small></span></button>)}</div><button className="sc-status-create" onClick={()=>setPublishing(true)}><Plus/><span>New update</span></button>{publishing&&<section className="sc-status-publish"><header><b>Create update</b><button onClick={()=>setPublishing(false)}><X/></button></header><textarea value={content} onChange={event=>setContent(event.target.value)} placeholder="Share a text update"/><label><Camera/>Photo or video<input type="file" accept="image/*,video/*" onChange={event=>setFile(event.target.files?.[0])}/></label><button className="sc-primary" disabled={!content.trim()&&!file} onClick={async()=>{await onCreate(content,file);setPublishing(false);setContent('');setFile(undefined)}}>Publish update</button></section>}{active&&<section className="sc-status-viewer"><header><button onClick={()=>setActive(null)}><X/></button><span>{active.user_name||'SHAMBA Update'}</span></header><div>{active.media_url&&<AuthenticatedMedia src={`/api/connect/updates/media/${active.media_url}`} kind={active.media_type==='video'?'video':'image'} name="Status"/>}<p>{active.content}</p></div>{active.user_id!==userId&&<form onSubmit={async event=>{event.preventDefault();await onReply(active.id,reply);setReply('')}}><input value={reply} onChange={event=>setReply(event.target.value)} placeholder="Reply to this update"/><button><Send/></button></form>}<div className="sc-status-viewers">{viewers.map(viewer=><span key={viewer.viewer_id}><span>{viewer.name} · {new Date(viewer.viewed_at).toLocaleString()}</span></span>)}</div></section>}</div>;
}
