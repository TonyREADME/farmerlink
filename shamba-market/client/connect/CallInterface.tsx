import { useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type { Conversation } from './ConnectPage';

export function CallInterface({socket,conversation,userId,callType,incomingCall,onEnd}:{socket:Socket|null;conversation:Conversation;userId:number;callType:'audio'|'video';incomingCall?:any;onEnd:()=>void}){
  const [status,setStatus]=useState(incomingCall?'Incoming call':'Calling');
  const [muted,setMuted]=useState(false);const [cameraOff,setCameraOff]=useState(false);
  const [cameraFacing,setCameraFacing]=useState<'user'|'environment'>('environment');
  const [duration,setDuration]=useState(0);
  const localRef=useRef<HTMLVideoElement>(null);const remoteRef=useRef<HTMLVideoElement>(null);
  const pcRef=useRef<RTCPeerConnection|null>(null);const streamRef=useRef<MediaStream|null>(null);
  const callIdRef=useRef<number>(incomingCall?.call?.id||incomingCall?.id||0);
  const startedRef=useRef<number|null>(null);

  useEffect(()=>{
    let active=true;
    async function start(){
      const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:callType==='video'});if(!active)return;streamRef.current=stream;if(localRef.current)localRef.current.srcObject=stream;
      const iceServers:RTCIceServer[]=[{urls:import.meta.env.VITE_STUN_URLS?.split(',').filter(Boolean)||['stun:stun.l.google.com:19302']}];
      if(import.meta.env.VITE_TURN_URLS)iceServers.push({urls:import.meta.env.VITE_TURN_URLS.split(',').filter(Boolean),username:import.meta.env.VITE_TURN_USERNAME,credential:import.meta.env.VITE_TURN_CREDENTIAL});
      const pc=new RTCPeerConnection({iceServers});pcRef.current=pc;stream.getTracks().forEach(track=>pc.addTrack(track,stream));
      pc.onicecandidate=e=>{if(e.candidate){const target=incomingCall?.caller?.id;const participant=conversation.participants?.find(p=>p.id!==userId);const targetUserId=target||participant?.id;if(targetUserId&&callIdRef.current)socket?.emit('call:signal',{conversationId:conversation.id,callId:callIdRef.current,targetUserId,signal:{type:'ice',candidate:e.candidate}})}};
      pc.ontrack=e=>{if(remoteRef.current)remoteRef.current.srcObject=e.streams[0]};
      pc.onconnectionstatechange=()=>{if(pc.connectionState==='connected'){startedRef.current=Date.now();setStatus('Connected')}else if(pc.connectionState==='disconnected')setStatus('Reconnecting');else if(pc.connectionState==='failed')setStatus('Connection failed');};
      if(incomingCall){setStatus('Incoming call');}
      else{const participant=conversation.participants?.find(p=>p.id!==userId);if(participant){const result=await new Promise<any>(resolve=>socket?.emit('call:initiate',{conversationId:conversation.id,callType},resolve));if(result?.error)throw new Error(result.error);callIdRef.current=Number(result.call.id);const offer=await pc.createOffer();await pc.setLocalDescription(offer);socket?.emit('call:signal',{conversationId:conversation.id,callId:callIdRef.current,targetUserId:participant.id,signal:{type:'offer',description:pc.localDescription}});}}
    }
    start().catch(()=>setStatus('Unable to access microphone/camera'));
    const signal=(payload:any)=>{const pc=pcRef.current;if(!pc||payload.fromUserId===userId||Number(payload.callId)!==callIdRef.current)return;const signal=payload.signal;if(signal.type==='offer')void pc.setRemoteDescription(new RTCSessionDescription(signal.description)).then(()=>pc.createAnswer()).then(answer=>pc.setLocalDescription(answer)).then(()=>socket?.emit('call:signal',{conversationId:conversation.id,callId:callIdRef.current,targetUserId:payload.fromUserId,signal:{type:'answer',description:pc.localDescription}}));if(signal.type==='answer')void pc.setRemoteDescription(new RTCSessionDescription(signal.description));if(signal.type==='ice'&&signal.candidate)void pc.addIceCandidate(new RTCIceCandidate(signal.candidate));};
    socket?.on('call:signal',signal);
    socket?.on('call:accepted',()=>{startedRef.current=Date.now();setStatus('Connected')});
    socket?.on('call:rejected',()=>setStatus('Call rejected'));
    socket?.on('call:ended',()=>setStatus('Call ended'));
    socket?.on('call:missed',()=>setStatus('Call missed'));
    return()=>{active=false;socket?.off('call:signal',signal);streamRef.current?.getTracks().forEach(t=>t.stop());pcRef.current?.close();};
  },[socket,conversation.id,callType,incomingCall,userId]);

  useEffect(()=>{
    if(!startedRef.current)return;
    const timer=setInterval(()=>setDuration(Math.floor((Date.now()-startedRef.current!)/1000)),1000);
    return()=>clearInterval(timer);
  },[status]);

  function toggleMute(){streamRef.current?.getAudioTracks().forEach(t=>t.enabled=muted);setMuted(!muted)}
  function toggleCamera(){streamRef.current?.getVideoTracks().forEach(t=>t.enabled=cameraOff);setCameraOff(!cameraOff)}
  async function switchCamera(){
    if(callType!=='video')return;
    const facing=cameraFacing==='environment'?'user':'environment';
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{exact:facing}},audio:false});
    const next=stream.getVideoTracks()[0];if(!next)return;
    const old=streamRef.current?.getVideoTracks()[0];
    if(old){streamRef.current?.removeTrack(old);old.stop()}
    streamRef.current?.addTrack(next);
    await pcRef.current?.getSenders().find(sender=>sender.track?.kind==='video')?.replaceTrack(next);
    if(localRef.current)localRef.current.srcObject=streamRef.current;
    setCameraFacing(facing);
  }
  function accept(){if(incomingCall){socket?.emit('call:accept',{callId:incomingCall.call?.id||incomingCall.id});setStatus('Connecting')}}
  function reject(){if(incomingCall){socket?.emit('call:reject',{callId:incomingCall.call?.id||incomingCall.id});onEnd()}}
  function end(){if(callIdRef.current)socket?.emit('call:end',{callId:callIdRef.current});onEnd()}
  const durationText=`${Math.floor(duration/60).toString().padStart(2,'0')}:${(duration%60).toString().padStart(2,'0')}`;
  return <section className="connect-call"><div className="call-status"><b>{status}</b><small>{conversation.title||'Conversation'} · {startedRef.current?durationText:'00:00'}</small></div><div className="call-videos"><video ref={remoteRef} autoPlay playsInline/><video ref={localRef} autoPlay muted playsInline/></div><div className="call-controls"><button onClick={toggleMute}>{muted?'Unmute':'Mute'}</button>{callType==='video'&&<button onClick={toggleCamera}>{cameraOff?'Camera on':'Camera off'}</button>}{callType==='video'&&<button onClick={()=>void switchCamera()}>Switch camera</button>}<button className="danger-btn" onClick={end}>End</button>{incomingCall&&status==='Incoming call'&&<><button onClick={accept}>Accept</button><button onClick={reject}>Reject</button></>}</div></section>;
}
