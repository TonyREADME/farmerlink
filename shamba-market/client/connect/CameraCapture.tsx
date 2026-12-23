import { useEffect,useRef,useState } from 'react';

export function CameraCapture({onCapture,onClose}:{onCapture:(file:File)=>Promise<void>;onClose:()=>void}) {
  const videoRef=useRef<HTMLVideoElement>(null);
  const streamRef=useRef<MediaStream|null>(null);
  const recorderRef=useRef<MediaRecorder|null>(null);
  const chunksRef=useRef<Blob[]>([]);
  const [recording,setRecording]=useState(false);
  const [error,setError]=useState('');

  useEffect(()=>{
    let active=true;
    navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'},audio:true})
      .then(stream=>{
        if(!active){stream.getTracks().forEach(track=>track.stop());return;}
        streamRef.current=stream;
        if(videoRef.current)videoRef.current.srcObject=stream;
      })
      .catch(()=>{if(active)setError('Camera or microphone permission was denied.')});
    return()=>{active=false;streamRef.current?.getTracks().forEach(track=>track.stop())};
  },[]);

  async function capturePhoto(){
    const video=videoRef.current;
    if(!video||!video.videoWidth) return setError('Camera is not ready.');
    const canvas=document.createElement('canvas');
    canvas.width=video.videoWidth;canvas.height=video.videoHeight;
    canvas.getContext('2d')?.drawImage(video,0,0);
    const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',0.92));
    if(!blob)return setError('Could not capture photograph.');
    await onCapture(new File([blob],`camera-${Date.now()}.jpg`,{type:'image/jpeg'}));
    onClose();
  }

  function startVideo(){
    const stream=streamRef.current;
    if(!stream)return setError('Camera is not ready.');
    const mime=MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')?'video/webm;codecs=vp8,opus':'video/webm';
    const recorder=new MediaRecorder(stream,{mimeType:mime});
    recorderRef.current=recorder;chunksRef.current=[];
    recorder.ondataavailable=e=>{if(e.data.size)chunksRef.current.push(e.data)};
    recorder.onstop=async()=>{
      const blob=new Blob(chunksRef.current,{type:recorder.mimeType||'video/webm'});
      await onCapture(new File([blob],`camera-${Date.now()}.webm`,{type:blob.type}));
      onClose();
    };
    recorder.start();setRecording(true);
  }

  function stopVideo(){recorderRef.current?.stop();setRecording(false)}

  return <section className="connect-camera"><header><b>Camera capture</b><button type="button" onClick={onClose}>Close</button></header><video ref={videoRef} autoPlay muted playsInline/><p>{error||'Use the camera controls below.'}</p><div><button type="button" onClick={()=>void capturePhoto()} disabled={recording}>Take photo</button><button type="button" onClick={recording?stopVideo:startVideo}>{recording?'Stop video':'Record video'}</button></div></section>;
}
