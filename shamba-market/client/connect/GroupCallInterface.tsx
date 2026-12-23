import { useEffect,useRef,useState } from 'react';
import { Device,types as MediaTypes } from 'mediasoup-client';
import type { Socket } from 'socket.io-client';
import type { Conversation } from './ConnectPage';

type RemoteStream={key:string;userId:number;kind:'audio'|'video';stream:MediaStream};

function RemoteMedia({item}:{item:RemoteStream}) {
  const ref=useRef<HTMLVideoElement|HTMLAudioElement>(null);
  useEffect(()=>{if(ref.current)ref.current.srcObject=item.stream},[item.stream]);
  return item.kind==='video'?<video ref={ref as React.RefObject<HTMLVideoElement>} autoPlay playsInline/>:<audio ref={ref as React.RefObject<HTMLAudioElement>} autoPlay/>;
}

export function GroupCallInterface({socket,conversation,userId,callType,incomingCall,onEnd}:{socket:Socket|null;conversation:Conversation;userId:number;callType:'audio'|'video';incomingCall?:any;onEnd:()=>void}) {
  const [status,setStatus]=useState(incomingCall?'Incoming group call':'Starting group call');
  const [muted,setMuted]=useState(false);const [cameraOff,setCameraOff]=useState(false);
  const [cameraFacing,setCameraFacing]=useState<'user'|'environment'>('environment');
  const [duration,setDuration]=useState(0);
  const [remoteStreams,setRemoteStreams]=useState<RemoteStream[]>([]);
  const localRef=useRef<HTMLVideoElement>(null);const streamRef=useRef<MediaStream|null>(null);
  const callIdRef=useRef<number>(incomingCall?.call?.id||incomingCall?.id||0);
  const deviceRef=useRef<Device|null>(null);const sendRef=useRef<MediaTypes.Transport|null>(null);const recvRef=useRef<MediaTypes.Transport|null>(null);
  const videoProducerRef=useRef<MediaTypes.Producer|null>(null);
  const setupRef=useRef<()=>Promise<void>>(async()=>{});
  const startedRef=useRef<number|null>(null);

  function request<T>(event:string,payload:unknown):Promise<T>{
    return new Promise(resolve=>socket?.emit(event,payload,(response:T)=>resolve(response)));
  }

  async function setupSfu(){
    if(!socket||!callIdRef.current)return;
    const capabilities=await request<{rtpCapabilities?:MediaTypes.RtpCapabilities;error?:string}>('sfu:getCapabilities',{callId:callIdRef.current});
    if(capabilities.error||!capabilities.rtpCapabilities)throw new Error(capabilities.error||'SFU capabilities unavailable.');
    const device=new Device();await device.load({routerRtpCapabilities:capabilities.rtpCapabilities});deviceRef.current=device;

    async function createTransport(direction:'send'|'recv'){
      const data=await request<MediaTypes.TransportOptions&{error?:string}>('sfu:createTransport',{callId:callIdRef.current,direction});
      if(data.error)throw new Error(data.error);
      const iceServers:RTCIceServer[]=[{urls:import.meta.env.VITE_STUN_URLS?.split(',').filter(Boolean)||['stun:stun.l.google.com:19302']}];
      if(import.meta.env.VITE_TURN_URLS)iceServers.push({urls:import.meta.env.VITE_TURN_URLS.split(',').filter(Boolean),username:import.meta.env.VITE_TURN_USERNAME,credential:import.meta.env.VITE_TURN_CREDENTIAL});
      const transport=direction==='send'?device.createSendTransport({...data,iceServers}):device.createRecvTransport({...data,iceServers});
      transport.on('connect',({dtlsParameters},callback,errback)=>{
        void request<{error?:string}>('sfu:connectTransport',{callId:callIdRef.current,direction,dtlsParameters}).then(result=>result.error?errback(new Error(result.error)):callback()).catch(errback);
      });
      if(direction==='send'){
        transport.on('produce',({kind,rtpParameters},callback,errback)=>{
          void request<{producerId?:string;error?:string}>('sfu:produce',{callId:callIdRef.current,kind,rtpParameters}).then(result=>result.error||!result.producerId?errback(new Error(result.error||'Producer unavailable.')):callback({id:result.producerId})).catch(errback);
        });
      }
      return transport;
    }

    const sendTransport=await createTransport('send');sendRef.current=sendTransport;
    const recvTransport=await createTransport('recv');recvRef.current=recvTransport;
    sendTransport.on('connectionstatechange',state=>{if(state==='connected'){startedRef.current=Date.now();setStatus('Connected')}else if(state==='disconnected')setStatus('Reconnecting');else if(state==='failed')setStatus('Connection failed');});
    const stream=streamRef.current;
    if(stream){
      const audio=stream.getAudioTracks()[0];if(audio)await sendTransport.produce({track:audio});
      if(callType==='video'){const video=stream.getVideoTracks()[0];if(video)videoProducerRef.current=await sendTransport.produce({track:video});}
    }

    async function consumeProducer(producerId:string,userId:number,kind:'audio'|'video'){
      if(userId===userIdRef.current)return;
      const response=await request<MediaTypes.ConsumerOptions&{error?:string}>('sfu:consume',{callId:callIdRef.current,producerId,rtpCapabilities:device.rtpCapabilities});
      if(response.error)throw new Error(response.error);
      const consumer=await recvTransport.consume(response);
      const stream=new MediaStream([consumer.track]);
      setRemoteStreams(current=>current.some(item=>item.key===producerId)?current:[...current,{key:producerId,userId,kind,stream}]);
    }

    const producerEvent=(payload:any)=>{
      if(payload.userId!==userIdRef.current)void consumeProducer(String(payload.producerId),Number(payload.userId),payload.kind==='video'?'video':'audio');
    };
    socket.on('sfu:producer',producerEvent);
    const existing=await request<{producers?:Array<{producerId:string;userId:number;kind:'audio'|'video'}>;error?:string}>('sfu:getProducers',{callId:callIdRef.current});
    if(existing.error)throw new Error(existing.error);
    for(const producer of existing.producers||[])await consumeProducer(producer.producerId,producer.userId,producer.kind);
    setStatus('Connected');
  }

  const userIdRef=useRef(userId);
  useEffect(()=>{userIdRef.current=userId},[userId]);

  useEffect(()=>{
    let active=true;
    async function start(){
      const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:callType==='video'});if(!active)return;
      streamRef.current=stream;if(localRef.current)localRef.current.srcObject=stream;
      setupRef.current=setupSfu;
      if(!incomingCall){
        const result=await request<{call?:{id:number};error?:string}>('call:group-initiate',{conversationId:conversation.id,callType});
        if(result.error||!result.call)throw new Error(result.error||'Could not start group call.');
        callIdRef.current=Number(result.call.id);await setupSfu();
      }
    }
    start().catch(error=>setStatus(error.message||'Unable to access media.'));
    const ended=(payload:any)=>{if(Number(payload.callId)===callIdRef.current)setStatus('Call ended')};
    const rejected=(payload:any)=>{if(Number(payload.callId)===callIdRef.current)setStatus('Call rejected')};
    socket?.on('call:group-ended',ended);
    socket?.on('call:group-rejected',rejected);
    return()=>{active=false;socket?.off('call:group-ended',ended);socket?.off('call:group-rejected',rejected);streamRef.current?.getTracks().forEach(track=>track.stop());sendRef.current?.close();recvRef.current?.close();};
  },[socket,conversation.id,callType,incomingCall]);

  useEffect(()=>{
    if(!startedRef.current)return;
    const timer=setInterval(()=>setDuration(Math.floor((Date.now()-startedRef.current!)/1000)),1000);
    return()=>clearInterval(timer);
  },[status]);

  async function accept(){
    const result=await request<{error?:string}>('call:group-join',{callId:callIdRef.current});
    if(result.error)return setStatus(result.error);
    setStatus('Connecting');await setupRef.current();
  }

  function toggleMute(){streamRef.current?.getAudioTracks().forEach(track=>track.enabled=muted);setMuted(!muted)}
  function toggleCamera(){streamRef.current?.getVideoTracks().forEach(track=>track.enabled=cameraOff);setCameraOff(!cameraOff)}
  async function switchCamera(){
    if(callType!=='video')return;
    const facing=cameraFacing==='environment'?'user':'environment';
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{exact:facing}},audio:false});
    const next=stream.getVideoTracks()[0];if(!next)return;
    const old=streamRef.current?.getVideoTracks()[0];
    if(old){streamRef.current?.removeTrack(old);old.stop()}
    streamRef.current?.addTrack(next);
    await videoProducerRef.current?.replaceTrack({track:next});
    if(localRef.current)localRef.current.srcObject=streamRef.current;
    setCameraFacing(facing);
  }
  function reject(){if(callIdRef.current)socket?.emit('call:group-reject',{callId:callIdRef.current});onEnd()}
  function end(){if(callIdRef.current)socket?.emit('call:group-end',{callId:callIdRef.current});onEnd()}

  const durationText=`${Math.floor(duration/60).toString().padStart(2,'0')}:${(duration%60).toString().padStart(2,'0')}`;
  return <section className="connect-call"><div className="call-status"><b>{status}</b><small>{conversation.title||'Group call'} · {startedRef.current?durationText:'00:00'}</small></div><div className="call-videos"><video ref={localRef} autoPlay muted playsInline/>{remoteStreams.map(item=><RemoteMedia key={item.key} item={item}/>)}</div><div className="call-controls"><button onClick={toggleMute}>{muted?'Unmute':'Mute'}</button>{callType==='video'&&<button onClick={toggleCamera}>{cameraOff?'Camera on':'Camera off'}</button>}{callType==='video'&&<button onClick={()=>void switchCamera()}>Switch camera</button>}<button className="danger-btn" onClick={end}>End</button>{incomingCall&&status==='Incoming group call'&&<><button onClick={()=>void accept()}>Accept</button><button onClick={reject}>Reject</button></>}</div></section>;
}
