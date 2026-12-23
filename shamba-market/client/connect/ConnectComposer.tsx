import { useRef,useState } from 'react';
import { Camera, FileText, Image, Mic, Paperclip, Send, StopCircle, Video, X } from 'lucide-react';
import type { ConnectMessage } from './types';
import { CameraCapture } from './CameraCapture';

export function ConnectComposer({replyTo,onCancelReply,onSend,onUpload,onTyping}:{replyTo?:ConnectMessage|null;onCancelReply:()=>void;onSend:(body:string)=>Promise<void>;onUpload:(file:File,onProgress:(percent:number)=>void)=>Promise<void>;onTyping:(active:boolean)=>void}) {
  const [body,setBody]=useState('');
  const [attachmentOpen,setAttachmentOpen]=useState(false);
  const [cameraOpen,setCameraOpen]=useState(false);
  const [recording,setRecording]=useState(false);
  const [progress,setProgress]=useState<number|null>(null);
  const [error,setError]=useState('');
  const [lastFile,setLastFile]=useState<File|null>(null);
  const imageRef=useRef<HTMLInputElement>(null);
  const videoRef=useRef<HTMLInputElement>(null);
  const documentRef=useRef<HTMLInputElement>(null);
  const audioRef=useRef<HTMLInputElement>(null);
  const recorderRef=useRef<MediaRecorder|null>(null);
  const chunksRef=useRef<Blob[]>([]);

  async function submit(event:React.FormEvent){
    event.preventDefault();
    const text=body.trim();
    if(!text)return;
    try{await onSend(text);setBody('');onTyping(false);onCancelReply();}
    catch(error:any){setError(error.message||'Message failed.')}
  }

  async function upload(file:File){
    setError('');setProgress(0);setLastFile(file);
    try{await onUpload(file,percent=>setProgress(percent));setProgress(null);}
    catch(error:any){setError(error.message||'Upload failed.');setProgress(null);}
  }

  async function uploadMany(files:FileList|null){
    if(!files)return;
    for(const file of Array.from(files))await upload(file);
  }

  async function startVoice(){
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true});
      const recorder=new MediaRecorder(stream);
      recorderRef.current=recorder;chunksRef.current=[];
      recorder.ondataavailable=event=>{if(event.data.size)chunksRef.current.push(event.data)};
      recorder.onstop=async()=>{
        stream.getTracks().forEach(track=>track.stop());
        const blob=new Blob(chunksRef.current,{type:recorder.mimeType||'audio/webm'});
        await upload(new File([blob],`voice-note-${Date.now()}.webm`,{type:blob.type}));
      };
      recorder.start();setRecording(true);
    }catch{setError('Microphone permission was denied.');setRecording(false)}
  }

  function stopVoice(){recorderRef.current?.stop();setRecording(false)}

  return <>
    <form className="sc-composer" onSubmit={submit}>
      {replyTo&&<div className="sc-reply-preview"><span>Replying to {replyTo.body||replyTo.attachment_name||'message'}</span><button type="button" onClick={onCancelReply}><X/></button></div>}
      {error&&<div className="sc-composer-error"><span>{error}</span>{lastFile&&<button type="button" onClick={()=>void upload(lastFile)}>Retry</button>}</div>}
      {progress!==null&&<div className="sc-upload-progress"><span style={{width:`${progress}%`}}/></div>}
      <div className="sc-composer-row">
        <button type="button" className="sc-icon-button" aria-label="Attachment menu" onClick={()=>setAttachmentOpen(!attachmentOpen)}><Paperclip/></button>
        <textarea rows={1} value={body} onChange={event=>{setBody(event.target.value);onTyping(Boolean(event.target.value))}} onBlur={()=>onTyping(false)} placeholder="Message"/>
        <button type="button" className={`sc-icon-button ${recording?'recording':''}`} aria-label={recording?'Stop voice note':'Record voice note'} onClick={recording?stopVoice:startVoice}>{recording?<StopCircle/>:<Mic/>}</button>
        <button type="submit" className="sc-send-button" aria-label="Send message" disabled={!body.trim()}><Send/></button>
      </div>
      {attachmentOpen&&<div className="sc-attachment-menu">
        <button type="button" onClick={()=>imageRef.current?.click()}><Image/><span>Photos</span></button>
        <button type="button" onClick={()=>videoRef.current?.click()}><Video/><span>Videos</span></button>
        <button type="button" onClick={()=>documentRef.current?.click()}><FileText/><span>Document</span></button>
        <button type="button" onClick={()=>audioRef.current?.click()}><Mic/><span>Audio</span></button>
        <button type="button" onClick={()=>{setCameraOpen(true);setAttachmentOpen(false)}}><Camera/><span>Camera</span></button>
      </div>}
      <input ref={imageRef} hidden type="file" accept="image/*" multiple onChange={event=>void uploadMany(event.target.files)}/>
      <input ref={videoRef} hidden type="file" accept="video/*" onChange={event=>{const file=event.target.files?.[0];if(file)void upload(file)}}/>
      <input ref={documentRef} hidden type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.zip" onChange={event=>{const file=event.target.files?.[0];if(file)void upload(file)}}/>
      <input ref={audioRef} hidden type="file" accept="audio/*" onChange={event=>{const file=event.target.files?.[0];if(file)void upload(file)}}/>
    </form>
    {cameraOpen&&<CameraCapture onCapture={async file=>{await upload(file);setCameraOpen(false)}} onClose={()=>setCameraOpen(false)}/>}
  </>;
}
