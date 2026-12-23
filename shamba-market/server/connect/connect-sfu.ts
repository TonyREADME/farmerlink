import { createWorker, types } from 'mediasoup';

type Direction='send'|'recv';
type ProducerRecord={producer:types.Producer;userId:number};
type SfuRoom={router:types.Router;transports:Map<string,types.WebRtcTransport>;producers:Map<string,ProducerRecord>;consumers:Map<string,types.Consumer>};

export class ConnectSfu {
  private workerPromise:Promise<types.Worker>|null=null;
  private readonly rooms=new Map<number,SfuRoom>();

  private async worker(){
    if(!this.workerPromise){
      this.workerPromise=createWorker({rtcMinPort:Number(process.env.MEDIASOUP_MIN_PORT||40000),rtcMaxPort:Number(process.env.MEDIASOUP_MAX_PORT||49999)});
    }
    return this.workerPromise;
  }

  async getCapabilities(callId:number){
    const room=await this.getRoom(callId);
    return room.router.rtpCapabilities;
  }

  async createTransport(callId:number,userId:number,direction:Direction){
    const room=await this.getRoom(callId);
    const key=`${userId}:${direction}`;
    let transport=room.transports.get(key);
    if(!transport){
      const announcedAddress=process.env.MEDIASOUP_ANNOUNCED_IP?.trim();
      transport=await room.router.createWebRtcTransport({
        listenInfos:[{protocol:'udp',ip:'0.0.0.0',announcedAddress,exposeInternalIp:false}],
        enableUdp:true,enableTcp:true,preferUdp:true,
        initialAvailableOutgoingBitrate:1_000_000,
        appData:{userId,direction}
      });
      room.transports.set(key,transport);
      transport.on('routerclose',()=>room.transports.delete(key));
    }
    return {id:transport.id,iceParameters:transport.iceParameters,iceCandidates:transport.iceCandidates,dtlsParameters:transport.dtlsParameters,sctpParameters:transport.sctpParameters};
  }

  async connectTransport(callId:number,userId:number,direction:Direction,dtlsParameters:types.DtlsParameters){
    const transport=await this.getTransport(callId,userId,direction);
    await transport.connect({dtlsParameters});
  }

  async produce(callId:number,userId:number,kind:types.MediaKind,rtpParameters:types.RtpParameters){
    const transport=await this.getTransport(callId,userId,'send');
    const producer=await transport.produce({kind,rtpParameters});
    const room=await this.getRoom(callId);
    room.producers.set(producer.id,{producer,userId});
    producer.on('transportclose',()=>room.producers.delete(producer.id));
    return {producerId:producer.id,userId,kind};
  }

  async consume(callId:number,userId:number,producerId:string,rtpCapabilities:types.RtpCapabilities){
    const room=await this.getRoom(callId);
    const record=room.producers.get(producerId);
    if(!record||!room.router.canConsume({producerId,rtpCapabilities}))throw new Error('Producer cannot be consumed.');
    const transport=await this.getTransport(callId,userId,'recv');
    const consumer=await transport.consume({producerId,rtpCapabilities});
    await consumer.resume();
    room.consumers.set(consumer.id,consumer);
    consumer.on('transportclose',()=>room.consumers.delete(consumer.id));
    consumer.on('producerclose',()=>room.consumers.delete(consumer.id));
    return {id:consumer.id,producerId,kind:consumer.kind,rtpParameters:consumer.rtpParameters,userId:record.userId};
  }

  async getProducers(callId:number){
    const room=await this.getRoom(callId);
    return [...room.producers.entries()].map(([producerId,record])=>({producerId,userId:record.userId,kind:record.producer.kind}));
  }

  async close(callId:number){
    const room=this.rooms.get(callId);
    if(!room)return;
    room.router.close();
    this.rooms.delete(callId);
  }

  async closeAll(){
    for(const callId of this.rooms.keys())await this.close(callId);
    const worker=await this.workerPromise;
    worker?.close();
    this.workerPromise=null;
  }

  private async getTransport(callId:number,userId:number,direction:Direction){
    const room=await this.getRoom(callId);
    const transport=room.transports.get(`${userId}:${direction}`);
    if(!transport)throw new Error('Media transport not created.');
    return transport;
  }

  private async getRoom(callId:number){
    const existing=this.rooms.get(callId);
    if(existing)return existing;
    const worker=await this.worker();
    const router=await worker.createRouter({mediaCodecs:[
      {kind:'audio',mimeType:'audio/opus',clockRate:48000,channels:2},
      {kind:'video',mimeType:'video/VP8',clockRate:90000},
      {kind:'video',mimeType:'video/H264',clockRate:90000,parameters:{'packetization-mode':1,'profile-level-id':'42e01f','level-asymmetry-allowed':1}}
    ]});
    const room:SfuRoom={router,transports:new Map(),producers:new Map(),consumers:new Map()};
    this.rooms.set(callId,room);
    return room;
  }
}
