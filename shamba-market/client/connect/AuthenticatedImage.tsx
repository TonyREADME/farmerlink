import { useEffect,useState } from 'react';
import { getToken } from '../api';

export function AuthenticatedImage({src,alt,className}:{src:string;alt:string;className?:string}) {
  const [url,setUrl]=useState('');
  useEffect(()=>{
    let active=true;
    let objectUrl='';
    const token=getToken();
    fetch(src,{headers:token?{Authorization:`Bearer ${token}`}:{}})
      .then(async response=>{if(!response.ok)throw new Error('Image unavailable');return response.blob()})
      .then(blob=>{objectUrl=URL.createObjectURL(blob);if(active)setUrl(objectUrl)})
      .catch(()=>{if(active)setUrl('')});
    return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl)};
  },[src]);
  return url?<img className={className} src={url} alt={alt}/>:<span aria-label={alt}/>;
}
