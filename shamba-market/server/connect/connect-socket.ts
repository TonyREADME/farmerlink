import type { Server as HttpServer } from 'node:http';
import { Server as SocketServer } from 'socket.io';
import type { Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import type { Pool } from 'pg';
import { ConnectService } from './connect-service.js';
import { ConnectSfu } from './connect-sfu.js';

type SocketUser={id:number;name:string;email:string;role:string};

export function initializeConnectSocket(httpServer:HttpServer,db:Pool){
  const io=new SocketServer(httpServer,{cors:{origin:(process.env.CORS_ORIGIN||'http://localhost:5173,http://localhost:8080').split(',').map(v=>v.trim()),methods:['GET','POST'],credentials:true}});
  const service=new ConnectService(db);
  const sfu=new ConnectSfu();

  io.use(async(socket,next)=>{
    try{
      const token=socket.handshake.auth?.token||String(socket.handshake.headers.authorization||'').replace(/^Bearer\s+/i,'');
      if(!token) throw new Error('Authentication required.');
      const payload=jwt.verify(token,process.env.JWT_SECRET!,{algorithms:['HS256'],issuer:'shamba-market'}) as SocketUser;
      const account=await db.query('SELECT id,name,email,role,status FROM users WHERE id=$1',[payload.id]);
      if(!account.rowCount||account.rows[0].status==='suspended'||account.rows[0].role!==payload.role) throw new Error('Invalid authenticated account.');
      (socket.data as any).user={id:Number(account.rows[0].id),name:account.rows[0].name,email:account.rows[0].email,role:account.rows[0].role};
      next();
    }catch(error:any){next(new Error(error.message||'Socket authentication failed.'));}
  });

  io.on('connection',(socket:Socket)=>{
    const user=socket.data.user as SocketUser;
    socket.join(`user:${user.id}`);

    async function broadcastPresence(status:'online'|'offline'){
      await service.updatePresence(user.id);
      const privacy=await db.query('SELECT presence_visible FROM connect_privacy WHERE user_id=$1',[user.id]);
      if(privacy.rowCount && !privacy.rows[0].presence_visible)return;
      const conversations=await db.query('SELECT conversation_id FROM connect_participants WHERE user_id=$1',[user.id]);
      for(const row of conversations.rows)io.to(`conversation:${row.conversation_id}`).emit('presence', {userId:user.id,name:user.name,status});
    }
    void broadcastPresence('online');

    async function isParticipant(conversationId:number){
      const r=await db.query('SELECT 1 FROM connect_participants WHERE conversation_id=$1 AND user_id=$2',[conversationId,user.id]);
      return (r.rowCount??0)>0;
    }

    socket.on('conversation:join',async(conversationId)=>{
      const id=Number(conversationId);if(!Number.isSafeInteger(id)||id<=0)return socket.emit('connect:error',{error:'Invalid conversation ID.'});
      if(!(await isParticipant(id)))return socket.emit('connect:error',{error:'Conversation access denied.'});
      socket.join(`conversation:${id}`);
      const participants=await db.query(`SELECT p.user_id,u.name,p2.presence_visible FROM connect_participants p JOIN users u ON u.id=p.user_id
        LEFT JOIN connect_privacy p2 ON p2.user_id=p.user_id WHERE p.conversation_id=$1`,[id]);
      for(const participant of participants.rows){
        if(participant.user_id===user.id||participant.presence_visible===false)continue;
        const sockets=await io.in(`user:${participant.user_id}`).fetchSockets();
        if(sockets.length)socket.emit('presence',{userId:Number(participant.user_id),name:participant.name,status:'online'});
      }
    });

    socket.on('message:send',async(payload:any)=>{
      try{
        const conversationId=Number(payload?.conversationId);const body=typeof payload?.body==='string'?payload.body.trim():'';const clientMessageId=typeof payload?.clientMessageId==='string'?payload.clientMessageId.slice(0,100):undefined;
        if(!Number.isSafeInteger(conversationId)||conversationId<=0||!body||body.length>10000) throw new Error('Invalid message.');
        const result=await service.sendMessage({senderId:user.id,conversationId,body,messageType:'text',replyToId:Number(payload?.replyToId)||undefined,clientMessageId});
        io.to(`conversation:${conversationId}`).emit('message:new',{...result,sender_name:user.name});
        socket.emit('message:sent',{clientMessageId,message:result});
      }catch(error:any){socket.emit('connect:error',{error:error.message||'Could not send message.'});}
    });

    socket.on('message:read',async(payload:any)=>{
      try{const conversationId=Number(payload?.conversationId);await service.markRead(user.id,conversationId);io.to(`conversation:${conversationId}`).emit('message:read',{conversationId,userId:user.id,readAt:new Date().toISOString()});}catch(error:any){socket.emit('connect:error',{error:error.message||'Could not mark messages read.'});}
    });

    socket.on('typing:start',async(payload:any)=>{const id=Number(payload?.conversationId);if(!Number.isSafeInteger(id)||id<=0||!(await isParticipant(id)))return;socket.to(`conversation:${id}`).emit('typing:start',{conversationId:id,userId:user.id,name:user.name});});
    socket.on('typing:stop',async(payload:any)=>{const id=Number(payload?.conversationId);if(!Number.isSafeInteger(id)||id<=0||!(await isParticipant(id)))return;socket.to(`conversation:${id}`).emit('typing:stop',{conversationId:id,userId:user.id});});

    socket.on('call:initiate',async(payload:any,ack?: (result:any)=>void)=>{
      try{
        const conversationId=Number(payload?.conversationId);const callType=payload?.callType==='video'?'video':'audio';if(!(await isParticipant(conversationId)))throw new Error('Conversation access denied.');
        const conversation=await db.query(`SELECT conversation_type FROM connect_conversations WHERE id=$1`,[conversationId]);if(!conversation.rowCount||conversation.rows[0].conversation_type!=='direct')throw new Error('One-to-one calls require a direct conversation.');
        const call=await db.query(`INSERT INTO connect_calls(conversation_id,caller_id,call_type,status) VALUES($1,$2,$3,'ringing') RETURNING *`,[conversationId,user.id,callType]);
        await db.query(`INSERT INTO connect_call_participants(call_id,user_id,joined_at,role) VALUES($1,$2,NOW(),'caller') ON CONFLICT(call_id,user_id) DO UPDATE SET joined_at=NOW(),role='caller'`,[call.rows[0].id,user.id]);
        socket.to(`conversation:${conversationId}`).emit('call:incoming',{call,caller:{id:user.id,name:user.name}});
        ack?.({call:call.rows[0]});
        const timeout=setTimeout(async()=>{const missed=await db.query(`UPDATE connect_calls SET status='missed',ended_at=NOW() WHERE id=$1 AND status='ringing' RETURNING *`,[call.rows[0].id]);if(missed.rowCount)io.to(`conversation:${conversationId}`).emit('call:missed',{call:missed.rows[0]});},30000);timeout.unref();
      }catch(error:any){ack?.({error:error.message||'Could not initiate call.'});socket.emit('connect:error',{error:error.message||'Could not initiate call.'});}
    });

    socket.on('call:accept',async(payload:any)=>{const callId=Number(payload?.callId);if(!callId)return;const r=await db.query(`UPDATE connect_calls c SET status='accepted' FROM connect_participants p WHERE c.id=$1 AND p.conversation_id=c.conversation_id AND p.user_id=$2 AND c.caller_id<>$2 RETURNING c.*`,[callId,user.id]);if(r.rowCount){await db.query(`INSERT INTO connect_call_participants(call_id,user_id,joined_at,accepted_at,role) VALUES($1,$2,NOW(),NOW(),'member') ON CONFLICT(call_id,user_id) DO UPDATE SET joined_at=NOW(),accepted_at=NOW()`,[callId,user.id]);const event={call:r.rows[0],userId:user.id};io.to(`conversation:${r.rows[0].conversation_id}`).emit('call:accepted',event);io.to(`user:${r.rows[0].caller_id}`).emit('call:accepted',event);}});
    socket.on('call:reject',async(payload:any)=>{const callId=Number(payload?.callId);if(!callId)return;const r=await db.query(`UPDATE connect_calls c SET status='rejected',ended_at=NOW() FROM connect_participants p WHERE c.id=$1 AND p.conversation_id=c.conversation_id AND p.user_id=$2 AND c.caller_id<>$2 RETURNING c.*`,[callId,user.id]);if(r.rowCount){const event={call:r.rows[0],userId:user.id};io.to(`conversation:${r.rows[0].conversation_id}`).emit('call:rejected',event);io.to(`user:${r.rows[0].caller_id}`).emit('call:rejected',event);}});
    socket.on('call:end',async(payload:any)=>{const callId=Number(payload?.callId);if(!callId)return;const r=await db.query(`UPDATE connect_calls c SET status='ended',ended_at=NOW() FROM connect_participants p WHERE c.id=$1 AND p.conversation_id=c.conversation_id AND p.user_id=$2 RETURNING c.*`,[callId,user.id]);if(r.rowCount){await db.query(`UPDATE connect_call_participants SET left_at=NOW() WHERE call_id=$1 AND user_id=$2`,[callId,user.id]);const event={call:r.rows[0],userId:user.id};io.to(`conversation:${r.rows[0].conversation_id}`).emit('call:ended',event);io.to(`user:${r.rows[0].caller_id}`).emit('call:ended',event);}});
    socket.on('call:signal',async(payload:any)=>{const conversationId=Number(payload?.conversationId);const targetId=Number(payload?.targetUserId);const callId=Number(payload?.callId);if(!Number.isSafeInteger(conversationId)||!Number.isSafeInteger(targetId)||!Number.isSafeInteger(callId))return;const call=await db.query(`SELECT c.id FROM connect_calls c JOIN connect_participants p ON p.conversation_id=c.conversation_id WHERE c.id=$1 AND c.conversation_id=$2 AND p.user_id=$3 AND c.status IN ('ringing','accepted')`,[callId,conversationId,user.id]);if(!call.rowCount)return socket.emit('connect:error',{error:'Call access denied.'});const target=await db.query('SELECT 1 FROM connect_participants WHERE conversation_id=$1 AND user_id=$2',[conversationId,targetId]);if(!target.rowCount)return socket.emit('connect:error',{error:'Signal target is not in the conversation.'});io.to(`user:${targetId}`).emit('call:signal',{conversationId,callId,fromUserId:user.id,signal:payload.signal});});

    socket.on('call:group-initiate',async(payload:any,ack?: (result:any)=>void)=>{
      try{
        const conversationId=Number(payload?.conversationId);const callType=payload?.callType==='video'?'group_video':'group_audio';
        const conversation=await db.query(`SELECT conversation_type FROM connect_conversations WHERE id=$1`,[conversationId]);
        if(!conversation.rowCount||conversation.rows[0].conversation_type!=='group'||!(await isParticipant(conversationId)))throw new Error('Group call access denied.');
        const call=await db.query(`INSERT INTO connect_calls(conversation_id,caller_id,call_type,status) VALUES($1,$2,$3,'ringing') RETURNING *`,[conversationId,user.id,callType]);
        const callId=Number(call.rows[0].id);
        await db.query(`UPDATE connect_calls SET sfu_room_id=$1 WHERE id=$2`,[`group-call:${callId}`,callId]);
        await db.query(`INSERT INTO connect_call_participants(call_id,user_id,joined_at,accepted_at,role) VALUES($1,$2,NOW(),NOW(),'caller') ON CONFLICT(call_id,user_id) DO UPDATE SET joined_at=NOW(),accepted_at=NOW(),role='caller'`,[callId,user.id]);
        await sfu.getCapabilities(callId);
        socket.join(`call:${callId}`);
        socket.to(`conversation:${conversationId}`).emit('call:group-incoming',{call:call.rows[0],caller:{id:user.id,name:user.name}});
        ack?.({call:call.rows[0]});
      }catch(error:any){ack?.({error:error.message||'Could not start group call.'})}
    });

    socket.on('call:group-join',async(payload:any,ack?: (result:any)=>void)=>{
      try{
        const callId=Number(payload?.callId);
        const call=await db.query(`SELECT c.* FROM connect_calls c JOIN connect_participants p ON p.conversation_id=c.conversation_id WHERE c.id=$1 AND p.user_id=$2 AND c.call_type IN ('group_audio','group_video') AND c.status IN ('ringing','accepted')`,[callId,user.id]);
        if(!call.rowCount)throw new Error('Group call access denied.');
        await db.query(`UPDATE connect_calls SET status='accepted' WHERE id=$1`,[callId]);
        await db.query(`INSERT INTO connect_call_participants(call_id,user_id,joined_at,accepted_at,role) VALUES($1,$2,NOW(),NOW(),'member') ON CONFLICT(call_id,user_id) DO UPDATE SET joined_at=NOW(),accepted_at=NOW()`,[callId,user.id]);
        socket.join(`call:${callId}`);
        io.to(`call:${callId}`).emit('call:group-joined',{callId,userId:user.id,name:user.name});
        ack?.({call:call.rows[0]});
      }catch(error:any){ack?.({error:error.message||'Could not join group call.'})}
    });

    socket.on('call:group-end',async(payload:any)=>{
      const callId=Number(payload?.callId);
      const call=await db.query(`SELECT c.* FROM connect_calls c JOIN connect_participants p ON p.conversation_id=c.conversation_id WHERE c.id=$1 AND p.user_id=$2 AND c.call_type IN ('group_audio','group_video')`,[callId,user.id]);
      if(!call.rowCount)return;
      await db.query(`UPDATE connect_calls SET status='ended',ended_at=NOW() WHERE id=$1`,[callId]);
      await db.query(`UPDATE connect_call_participants SET left_at=NOW() WHERE call_id=$1 AND user_id=$2`,[callId,user.id]);
      await sfu.close(callId);
      io.to(`call:${callId}`).emit('call:group-ended',{callId,userId:user.id});
    });

    socket.on('call:group-reject',async(payload:any)=>{
      const callId=Number(payload?.callId);
      const call=await db.query(`SELECT c.* FROM connect_calls c JOIN connect_participants p ON p.conversation_id=c.conversation_id WHERE c.id=$1 AND p.user_id=$2 AND c.call_type IN ('group_audio','group_video') AND c.caller_id<>$2`,[callId,user.id]);
      if(!call.rowCount)return;
      await db.query(`UPDATE connect_calls SET status='rejected',ended_at=NOW() WHERE id=$1`,[callId]);
      io.to(`call:${callId}`).emit('call:group-rejected',{callId,userId:user.id});
      io.to(`user:${call.rows[0].caller_id}`).emit('call:group-rejected',{callId,userId:user.id});
    });

    async function accessSfu(callId:number){
      const call=await db.query(`SELECT c.id FROM connect_calls c JOIN connect_participants p ON p.conversation_id=c.conversation_id WHERE c.id=$1 AND p.user_id=$2 AND c.call_type IN ('group_audio','group_video') AND c.status IN ('ringing','accepted')`,[callId,user.id]);
      if(!call.rowCount)throw new Error('Group call access denied.');
    }

    socket.on('sfu:getCapabilities',async(payload:any,ack?: (result:any)=>void)=>{
      try{const callId=Number(payload?.callId);await accessSfu(callId);ack?.({rtpCapabilities:await sfu.getCapabilities(callId)});}catch(error:any){ack?.({error:error.message})}
    });
    socket.on('sfu:createTransport',async(payload:any,ack?: (result:any)=>void)=>{
      try{const callId=Number(payload?.callId);const direction=payload?.direction==='recv'?'recv':'send';await accessSfu(callId);ack?.(await sfu.createTransport(callId,user.id,direction));}catch(error:any){ack?.({error:error.message})}
    });
    socket.on('sfu:connectTransport',async(payload:any,ack?: (result:any)=>void)=>{
      try{const callId=Number(payload?.callId);const direction=payload?.direction==='recv'?'recv':'send';await accessSfu(callId);await sfu.connectTransport(callId,user.id,direction,payload.dtlsParameters);ack?.({success:true});}catch(error:any){ack?.({error:error.message})}
    });
    socket.on('sfu:produce',async(payload:any,ack?: (result:any)=>void)=>{
      try{const callId=Number(payload?.callId);const kind=payload?.kind==='video'?'video':'audio';await accessSfu(callId);const result=await sfu.produce(callId,user.id,kind,payload.rtpParameters);io.to(`call:${callId}`).emit('sfu:producer',result);ack?.(result);}catch(error:any){ack?.({error:error.message})}
    });
    socket.on('sfu:consume',async(payload:any,ack?: (result:any)=>void)=>{
      try{const callId=Number(payload?.callId);await accessSfu(callId);ack?.(await sfu.consume(callId,user.id,String(payload?.producerId||''),payload.rtpCapabilities));}catch(error:any){ack?.({error:error.message})}
    });
    socket.on('sfu:getProducers',async(payload:any,ack?: (result:any)=>void)=>{
      try{const callId=Number(payload?.callId);await accessSfu(callId);ack?.({producers:await sfu.getProducers(callId)});}catch(error:any){ack?.({error:error.message})}
    });

    socket.on('disconnect',()=>{void broadcastPresence('offline');});
  });

  return io;
}
