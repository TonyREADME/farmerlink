import { useEffect, useState } from 'react';
import { getToken } from '../api';

export function AuthenticatedMedia({src,kind,name}:{src:string;kind:'image'|'video'|'audio'|'document';name?:string}) {
  const [url,setUrl]=useState('');
  const [error,setError]=useState(false);

  useEffect(()=>{
    let active=true;
    let objectUrl='';
    setError(false);
    const token=getToken();
    fetch(src,{headers:token?{Authorization:`Bearer ${token}`}:{}})
      .then(async response=>{
        if(!response.ok) throw new Error('Media unavailable.');
        const blob=await response.blob();
        objectUrl=URL.createObjectURL(blob);
        if(active)setUrl(objectUrl);
      })
      .catch(()=>{if(active)setError(true)});
    return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl)};
  },[src]);

  if(error)return <small>Media unavailable</small>;
  if(!url)return <small>Loading media...</small>;
  if(kind==='image')return <img src={url} alt={name||'Shared image'}/>;
  if(kind==='video')return <video src={url} controls playsInline />;
  if(kind==='audio')return <audio src={url} controls />;
  return <a href={url} download={name||'shared-document'}>Download {name||'document'}</a>;
}
