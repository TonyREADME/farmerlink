import { Router } from 'express';
import type { Request,Response,NextFunction } from 'express';
import type { Pool } from 'pg';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import type { Server as SocketServer } from 'socket.io';
import { ConnectService } from './connect-service.js';

type AuthenticatedRequest=Request & { user?:{id:number;role:string} };

const uploadDir=path.resolve(process.cwd(),'private_uploads','connect');
fs.mkdirSync(uploadDir,{recursive:true});
const allowedMime=new Set([
  'image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime',
  'audio/mpeg','audio/mp4','audio/wav','audio/webm','audio/ogg','application/pdf',
  'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip','text/plain'
]);
const upload=multer({storage:multer.diskStorage({destination:uploadDir,filename(_req,file,callback){const safe=path.basename(file.originalname).replace(/[^a-zA-Z0-9_.-]/g,'_');callback(null,`${Date.now()}-${Math.random().toString(36).slice(2)}-${safe}`);}}),limits:{fileSize:25*1024*1024},fileFilter(_req,file,callback){callback(null,allowedMime.has(file.mimetype));}});

function hasValidSignature(filePath:string,mimeType:string){
  const data=fs.readFileSync(filePath);
  const starts=(...values:number[])=>values.every((value,index)=>data[index]===value);
  const text=()=>data.subarray(0,Math.min(data.length,256)).toString('latin1');
  if(mimeType==='image/jpeg')return starts(0xff,0xd8,0xff);
  if(mimeType==='image/png')return starts(0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a);
  if(mimeType==='image/gif')return text().startsWith('GIF87a')||text().startsWith('GIF89a');
  if(mimeType==='image/webp')return text().startsWith('RIFF')&&text().slice(8,12)==='WEBP';
  if(mimeType==='video/mp4'||mimeType==='video/quicktime')return data.length>=12&&text().slice(4,8)==='ftyp';
  if(mimeType==='video/webm')return starts(0x1a,0x45,0xdf,0xa3);
  if(mimeType==='audio/mpeg')return text().startsWith('ID3')||starts(0xff,0xfb)||starts(0xff,0xf3)||starts(0xff,0xf2);
  if(mimeType==='audio/mp4')return data.length>=12&&text().slice(4,8)==='ftyp';
  if(mimeType==='audio/wav')return text().startsWith('RIFF')&&text().slice(8,12)==='WAVE';
  if(mimeType==='audio/webm')return starts(0x1a,0x45,0xdf,0xa3);
  if(mimeType==='audio/ogg')return text().startsWith('OggS');
  if(mimeType==='application/pdf')return text().startsWith('%PDF');
  if(mimeType==='application/zip'||mimeType==='application/vnd.openxmlformats-officedocument.wordprocessingml.document'||mimeType==='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')return starts(0x50,0x4b,0x03,0x04);
  if(mimeType==='application/msword'||mimeType==='application/vnd.ms-excel')return starts(0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1);
  if(mimeType==='text/plain'){
    const control=data.subarray(0,Math.min(data.length,1024)).filter(v=>v<32&&v!==9&&v!==10&&v!==13).length;
    return control/data.length<0.05;
  }
  return false;
}

export function createConnectRouter(db:Pool,requireAuth:(req:Request,res:Response,next:NextFunction)=>void,io?:SocketServer){
  const router=Router();
  const service=new ConnectService(db);
  router.use(requireAuth);
  const uid=(req:AuthenticatedRequest)=>{const id=req.user?.id;if(!id)throw new Error('Authenticated user unavailable.');return id};

  router.get('/conversations',async(req,res,next)=>{try{res.json({conversations:await service.listConversations(uid(req as AuthenticatedRequest))});}catch(e){next(e)}});
  router.get('/contacts',async(req,res,next)=>{try{const query=String(req.query.q||'').trim();res.json({contacts:await service.listContacts(uid(req as AuthenticatedRequest),query)});}catch(e){next(e)}});
  router.post('/conversations',async(req,res,next)=>{try{
    const parsed=z.object({participantIds:z.array(z.number().int().positive()).min(1).max(100),title:z.string().trim().max(120).optional(),community:z.boolean().optional(),group:z.boolean().optional()}).safeParse(req.body);if(!parsed.success)return res.status(400).json({error:parsed.error.issues[0].message});
    const conversation=await service.createConversation(uid(req as AuthenticatedRequest),parsed.data.participantIds,parsed.data.title,Boolean(parsed.data.group||parsed.data.community));
    if(parsed.data.community)await db.query('UPDATE connect_conversations SET is_community=true,description=$1 WHERE id=$2',[typeof req.body.description==='string'?req.body.description.slice(0,2000):null,conversation.id]);
    res.status(201).json({conversation});
  }catch(e:any){res.status(400).json({error:e.message||'Could not create conversation.'})}});

  router.get('/conversations/:id/messages',async(req,res,next)=>{try{
    const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<=0)return res.status(400).json({error:'Invalid conversation ID.'});
    const limit=Number(req.query.limit)||50;const cursor=req.query.cursor?Number(req.query.cursor):undefined;
    res.json({messages:await service.getMessages(uid(req as AuthenticatedRequest),id,limit,cursor)});
  }catch(e:any){res.status(400).json({error:e.message||'Could not load messages.'})}});
  router.get('/conversations/:id/search',async(req,res,next)=>{try{
    const id=Number(req.params.id);const query=String(req.query.q||'').trim();if(!Number.isSafeInteger(id)||id<=0)return res.status(400).json({error:'Invalid conversation ID.'});
    res.json({messages:await service.searchMessages(uid(req as AuthenticatedRequest),id,query)});
  }catch(e:any){res.status(400).json({error:e.message||'Could not search messages.'})}});
  router.post('/conversations/:id/messages',async(req,res,next)=>{try{
    const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<=0)return res.status(400).json({error:'Invalid conversation ID.'});
    const parsed=z.object({body:z.string().trim().max(10000).optional(),messageType:z.enum(['text','marketplace']).optional(),replyToId:z.number().int().positive().optional(),clientMessageId:z.string().trim().min(1).max(100).optional(),marketplaceReference:z.record(z.string(),z.any()).optional()}).safeParse(req.body);if(!parsed.success)return res.status(400).json({error:parsed.error.issues[0].message});
    if(parsed.data.marketplaceReference){const ref=parsed.data.marketplaceReference;const kind=String(ref.type||'');const refId=Number(ref.id);const sellerId=ref.sellerId===undefined?undefined:Number(ref.sellerId);if(!['product','order','delivery','seller'].includes(kind)||!Number.isSafeInteger(refId)||refId<=0||sellerId!==undefined&&(!Number.isSafeInteger(sellerId)||sellerId<=0))return res.status(400).json({error:'Invalid marketplace reference.'});await service.validateMarketplaceReference(uid(req as AuthenticatedRequest),{type:kind,id:refId,sellerId});}
    const message=await service.sendMessage({senderId:uid(req as AuthenticatedRequest),conversationId:id,body:parsed.data.body,messageType:parsed.data.messageType||'text',marketplaceReference:parsed.data.marketplaceReference,replyToId:parsed.data.replyToId,clientMessageId:parsed.data.clientMessageId});
    io?.to(`conversation:${id}`).emit('message:new',{...message,sender_name:(req as AuthenticatedRequest).user?.name||'Member'});
    const recipients=await db.query(`SELECT user_id FROM connect_participants WHERE conversation_id=$1 AND user_id<>$2`,[id,uid(req as AuthenticatedRequest)]);
    for(const recipient of recipients.rows)io?.to(`user:${recipient.user_id}`).emit('notification:new',{type:'message',conversationId:id,messageId:Number(message.id),title:'New SHAMBA Connect message',body:parsed.data.body||'New attachment',created_at:new Date().toISOString()});
    res.status(201).json({message:{...message,sender_name:(req as AuthenticatedRequest).user?.name||'Member'}});
  }catch(e:any){res.status(400).json({error:e.message||'Could not send message.'})}});
  router.patch('/messages/:id',async(req,res,next)=>{try{const id=Number(req.params.id);const body=typeof req.body.body==='string'?req.body.body:'';const message=await service.editMessage(uid(req as AuthenticatedRequest),id,body);io?.to(`conversation:${message.conversation_id}`).emit('message:edited',message);res.json({message});}catch(e:any){res.status(400).json({error:e.message||'Could not edit message.'})}});
  router.delete('/messages/:id',async(req,res,next)=>{try{
    const id=Number(req.params.id);const scope=req.body?.scope==='me'?'me':'everyone';
    if(scope==='me'){await service.deleteForMe(uid(req as AuthenticatedRequest),id);return res.json({success:true,scope});}
    const message=await service.deleteMessage(uid(req as AuthenticatedRequest),id);io?.to(`conversation:${message.conversation_id}`).emit('message:deleted',{messageId:id,conversationId:message.conversation_id});res.json({message,scope});
  }catch(e:any){res.status(400).json({error:e.message||'Could not delete message.'})}});
  router.post('/messages/:id/pin',async(req,res,next)=>{try{const result=await service.toggleMessageState(uid(req as AuthenticatedRequest),Number(req.params.id),'pin');res.json(result);}catch(e:any){res.status(400).json({error:e.message})}});
  router.post('/messages/:id/star',async(req,res,next)=>{try{const result=await service.toggleMessageState(uid(req as AuthenticatedRequest),Number(req.params.id),'star');res.json(result);}catch(e:any){res.status(400).json({error:e.message})}});
  router.post('/messages/:id/forward',async(req,res,next)=>{try{const id=Number(req.params.id);const conversationId=Number(req.body.conversationId);if(!Number.isSafeInteger(conversationId)||conversationId<=0)return res.status(400).json({error:'Invalid conversation ID.'});const message=await service.forwardMessage(uid(req as AuthenticatedRequest),id,conversationId);io?.to(`conversation:${conversationId}`).emit('message:new',{...message,sender_name:(req as AuthenticatedRequest).user?.name||'Member'});res.status(201).json({message});}catch(e:any){res.status(400).json({error:e.message||'Could not forward message.'})}});
  router.post('/messages/:id/reactions',async(req,res,next)=>{try{const id=Number(req.params.id);const emoji=typeof req.body.emoji==='string'?req.body.emoji:'';const result=await service.react(uid(req as AuthenticatedRequest),id,emoji);const conversation=await db.query('SELECT conversation_id FROM connect_messages WHERE id=$1',[id]);if(conversation.rowCount)io?.to(`conversation:${conversation.rows[0].conversation_id}`).emit('message:reaction',{...result,userId:uid(req as AuthenticatedRequest),conversationId:Number(conversation.rows[0].conversation_id)});res.json(result);}catch(e:any){res.status(400).json({error:e.message||'Could not react to message.'})}});
  router.post('/conversations/:id/read',async(req,res,next)=>{try{const id=Number(req.params.id);await service.markRead(uid(req as AuthenticatedRequest),id);res.json({success:true});}catch(e:any){res.status(400).json({error:e.message||'Could not mark conversation read.'})}});
  router.patch('/conversations/:id/state',async(req,res,next)=>{try{
    const id=Number(req.params.id);
    const parsed=z.object({archived:z.boolean().optional(),favourite:z.boolean().optional(),mutedUntil:z.string().datetime().nullable().optional(),notificationsEnabled:z.boolean().optional(),soundEnabled:z.boolean().optional()}).safeParse(req.body);
    if(!parsed.success)return res.status(400).json({error:parsed.error.issues[0].message});
    await service.updateConversationState(uid(req as AuthenticatedRequest),id,parsed.data);res.json({success:true});
  }catch(e:any){res.status(400).json({error:e.message||'Could not update conversation.'})}});

  router.post('/conversations/:id/media',upload.single('file'),async(req,res,next)=>{try{
    const id=Number(req.params.id);const file=req.file;if(!file)return res.status(400).json({error:'A valid media file is required.'});if(!allowedMime.has(file.mimetype)||file.size>25*1024*1024||!hasValidSignature(file.path,file.mimetype)){fs.unlinkSync(file.path);return res.status(400).json({error:'Unsupported file type, invalid file contents or file too large.'});}
    const type=file.mimetype.startsWith('image/')?'image':file.mimetype.startsWith('video/')?'video':file.mimetype.startsWith('audio/')?'audio':'document';
    const clientMessageId=typeof req.body.clientMessageId==='string'?req.body.clientMessageId.trim().slice(0,100):undefined;
    const message=await service.sendMessage({senderId:uid(req as AuthenticatedRequest),conversationId:id,messageType:type as 'image'|'video'|'audio'|'document',attachmentUrl:path.basename(file.path),attachmentName:file.originalname,attachmentMimeType:file.mimetype,attachmentSize:file.size,body:typeof req.body.body==='string'?req.body.body.slice(0,10000):undefined,clientMessageId});
    if(message.attachment_url!==path.basename(file.path))fs.unlinkSync(file.path);
    io?.to(`conversation:${id}`).emit('message:new',{...message,sender_name:(req as AuthenticatedRequest).user?.name||'Member'});
    const recipients=await db.query(`SELECT user_id FROM connect_participants WHERE conversation_id=$1 AND user_id<>$2`,[id,uid(req as AuthenticatedRequest)]);
    for(const recipient of recipients.rows)io?.to(`user:${recipient.user_id}`).emit('notification:new',{type:'message',conversationId:id,messageId:Number(message.id),title:'New SHAMBA Connect message',body:file.originalname,created_at:new Date().toISOString()});
    res.status(201).json({message});
  }catch(e:any){if(req.file&&fs.existsSync(req.file.path))fs.unlinkSync(req.file.path);res.status(400).json({error:e.message||'Could not upload media.'})}});
  router.get('/media/:messageId',async(req,res,next)=>{try{
    const id=Number(req.params.messageId);const r=await db.query(`SELECT m.*,p.user_id FROM connect_messages m JOIN connect_participants p ON p.conversation_id=m.conversation_id WHERE m.id=$1 AND p.user_id=$2 AND m.attachment_url IS NOT NULL`,[id,uid(req as AuthenticatedRequest)]);if(!r.rowCount)return res.status(404).json({error:'Attachment not found.'});
    const name=path.basename(r.rows[0].attachment_url);const file=path.join(uploadDir,name);if(!fs.existsSync(file))return res.status(404).json({error:'Attachment unavailable.'});
    const inline=r.rows[0].attachment_mime_type?.startsWith('image/')||r.rows[0].attachment_mime_type?.startsWith('video/')||r.rows[0].attachment_mime_type?.startsWith('audio/');
    res.setHeader('Content-Disposition',`${inline?'inline':'attachment'}; filename="${String(r.rows[0].attachment_name||name).replace(/["\\]/g,'_')}"`);
    res.setHeader('Cache-Control','private, no-store');
    res.sendFile(file);
  }catch(e:any){res.status(400).json({error:e.message||'Could not load attachment.'})}});
  router.get('/profile/photo/:filename',async(req,res,next)=>{try{
    const name=path.basename(req.params.filename);const file=path.join(uploadDir,name);if(!fs.existsSync(file))return res.status(404).json({error:'Profile photo unavailable.'});
    const profile=await db.query(`SELECT cp.user_id,COALESCE(p.profile_photo_visible,true) AS visible FROM connect_profiles cp
      LEFT JOIN connect_privacy p ON p.user_id=cp.user_id WHERE cp.photo_url=$1`,[name]);
    if(!profile.rowCount||(!profile.rows[0].visible&&Number(profile.rows[0].user_id)!==uid(req as AuthenticatedRequest)))return res.status(404).json({error:'Profile photo not found.'});
    res.setHeader('Cache-Control','private, no-store');res.sendFile(file);
  }catch(e:any){res.status(400).json({error:e.message||'Could not load profile photo.'})}});
  router.get('/conversations/:id/profile-image/:filename',async(req,res,next)=>{try{
    const id=Number(req.params.id);if(!(await service.isParticipant(id,uid(req as AuthenticatedRequest))))return res.status(404).json({error:'Conversation access denied.'});
    const name=path.basename(req.params.filename);const file=path.join(uploadDir,name);if(!fs.existsSync(file))return res.status(404).json({error:'Group image unavailable.'});
    const image=await db.query('SELECT 1 FROM connect_conversations WHERE id=$1 AND profile_image_url=$2',[id,name]);if(!image.rowCount)return res.status(404).json({error:'Group image not found.'});
    res.setHeader('Cache-Control','private, no-store');res.sendFile(file);
  }catch(e:any){res.status(400).json({error:e.message||'Could not load group image.'})}});

  router.post('/conversations/:id/participants',async(req,res,next)=>{try{const id=Number(req.params.id);const participantId=Number(req.body.userId);if(!Number.isSafeInteger(participantId)||participantId<=0)return res.status(400).json({error:'Invalid participant.'});const admin=await db.query(`SELECT 1 FROM connect_participants WHERE conversation_id=$1 AND user_id=$2 AND role='admin'`,[id,uid(req as AuthenticatedRequest)]);if(!admin.rowCount)return res.status(403).json({error:'Group administrator permission required.'});await db.query('INSERT INTO connect_participants(conversation_id,user_id,role) VALUES($1,$2,\'member\') ON CONFLICT DO NOTHING',[id,participantId]);res.json({success:true});}catch(e:any){res.status(400).json({error:e.message||'Could not add participant.'})}});
  router.patch('/conversations/:id',async(req,res,next)=>{try{
    const id=Number(req.params.id);    const parsed=z.object({title:z.string().trim().min(1).max(120).optional(),description:z.string().trim().max(2000).optional(),announcementsOnly:z.boolean().optional()}).safeParse(req.body);
    if(!parsed.success)return res.status(400).json({error:parsed.error.issues[0].message});
    const admin=await db.query(`SELECT 1 FROM connect_participants p JOIN connect_conversations c ON c.id=p.conversation_id WHERE p.conversation_id=$1 AND p.user_id=$2 AND p.role='admin' AND c.conversation_type='group'`,[id,uid(req as AuthenticatedRequest)]);
    if(!admin.rowCount)return res.status(403).json({error:'Group administrator permission required.'});
    await db.query(`UPDATE connect_conversations SET title=COALESCE($1,title),description=COALESCE($2,description),announcements_only=COALESCE($3,announcements_only),updated_at=NOW() WHERE id=$4`,[parsed.data.title||null,parsed.data.description||null,parsed.data.announcementsOnly,id]);
    res.json({success:true});
  }catch(e:any){res.status(400).json({error:e.message||'Could not update group.'})}});
  router.post('/conversations/:id/profile-image',upload.single('file'),async(req,res,next)=>{try{
    const id=Number(req.params.id);const file=req.file;
    if(!file||!file.mimetype.startsWith('image/')||!hasValidSignature(file.path,file.mimetype))throw new Error('A valid profile image is required.');
    const admin=await db.query(`SELECT 1 FROM connect_participants p JOIN connect_conversations c ON c.id=p.conversation_id WHERE p.conversation_id=$1 AND p.user_id=$2 AND p.role='admin' AND c.conversation_type='group'`,[id,uid(req as AuthenticatedRequest)]);
    if(!admin.rowCount)throw new Error('Group administrator permission required.');
    await db.query('UPDATE connect_conversations SET profile_image_url=$1,updated_at=NOW() WHERE id=$2',[path.basename(file.path),id]);
    res.json({success:true,photoUrl:path.basename(file.path)});
  }catch(e:any){if(req.file&&fs.existsSync(req.file.path))fs.unlinkSync(req.file.path);res.status(400).json({error:e.message||'Could not update group image.'})}});
  router.patch('/conversations/:id/participants/:userId',async(req,res,next)=>{try{
    const id=Number(req.params.id);const participantId=Number(req.params.userId);const role=String(req.body.role||'');
    if(!Number.isSafeInteger(id)||id<=0||!Number.isSafeInteger(participantId)||participantId<=0||!['member','admin'].includes(role))return res.status(400).json({error:'Invalid participant role.'});
    const admin=await db.query(`SELECT 1 FROM connect_participants p JOIN connect_conversations c ON c.id=p.conversation_id WHERE p.conversation_id=$1 AND p.user_id=$2 AND p.role='admin' AND c.conversation_type='group'`,[id,uid(req as AuthenticatedRequest)]);
    if(!admin.rowCount)return res.status(403).json({error:'Group administrator permission required.'});
    const target=await db.query(`SELECT role FROM connect_participants WHERE conversation_id=$1 AND user_id=$2`,[id,participantId]);if(!target.rowCount)return res.status(404).json({error:'Participant not found.'});
    if(role==='member'&&target.rows[0].role==='admin'){const adminCount=await db.query(`SELECT count(*)::int AS count FROM connect_participants WHERE conversation_id=$1 AND role='admin'`,[id]);if(Number(adminCount.rows[0].count)<=1)return res.status(400).json({error:'A group requires at least one administrator.'});}
    const updated=await db.query(`UPDATE connect_participants SET role=$1 WHERE conversation_id=$2 AND user_id=$3 RETURNING role`,[role,id,participantId]);if(!updated.rowCount)return res.status(404).json({error:'Participant not found.'});res.json({success:true,role});
  }catch(e:any){res.status(400).json({error:e.message||'Could not update participant.'})}});
  router.delete('/conversations/:id/participants/:userId',async(req,res,next)=>{try{
    const id=Number(req.params.id);const participantId=Number(req.params.userId);
    const admin=await db.query(`SELECT 1 FROM connect_participants p JOIN connect_conversations c ON c.id=p.conversation_id WHERE p.conversation_id=$1 AND p.user_id=$2 AND p.role='admin' AND c.conversation_type='group'`,[id,uid(req as AuthenticatedRequest)]);
    if(!admin.rowCount)return res.status(403).json({error:'Group administrator permission required.'});
    const target=await db.query(`SELECT role FROM connect_participants WHERE conversation_id=$1 AND user_id=$2`,[id,participantId]);if(!target.rowCount)return res.status(404).json({error:'Participant not found.'});
    if(target.rows[0].role==='admin'){const adminCount=await db.query(`SELECT count(*)::int AS count FROM connect_participants WHERE conversation_id=$1 AND role='admin'`,[id]);if(Number(adminCount.rows[0].count)<=1)return res.status(400).json({error:'A group requires at least one administrator.'});}
    await db.query('DELETE FROM connect_participants WHERE conversation_id=$1 AND user_id=$2',[id,participantId]);res.json({success:true});
  }catch(e:any){res.status(400).json({error:e.message||'Could not remove participant.'})}});

  router.get('/communities',async(req,res)=>{const r=await db.query("SELECT c.*,COALESCE((SELECT count(*)::int FROM connect_participants p WHERE p.conversation_id=c.id),0) AS member_count FROM connect_conversations c WHERE c.is_community=true AND c.is_locked=false ORDER BY c.updated_at DESC LIMIT 100");res.json({communities:r.rows});});
  router.post('/communities/:id/join',async(req,res,next)=>{try{const id=Number(req.params.id);await db.query('INSERT INTO connect_participants(conversation_id,user_id,role) SELECT id,$1,\'member\' FROM connect_conversations WHERE id=$2 AND is_community=true AND is_locked=false ON CONFLICT DO NOTHING',[uid(req as AuthenticatedRequest),id]);res.json({success:true});}catch(e){next(e)}});

  router.get('/updates',async(req,res,next)=>{try{res.json({updates:await service.listUpdates(uid(req as AuthenticatedRequest))});}catch(e:any){res.status(400).json({error:e.message})}});
  router.post('/updates',upload.single('file'),async(req,res,next)=>{try{const mediaType=req.file?.mimetype.startsWith('image/')?'image':req.file?.mimetype.startsWith('video/')?'video':'text';const mediaUrl=req.file?path.basename(req.file.path):undefined;if(req.file&&(!allowedMime.has(req.file.mimetype)||!req.file.mimetype.startsWith('image/')&&!req.file.mimetype.startsWith('video/')||!hasValidSignature(req.file.path,req.file.mimetype))){fs.unlinkSync(req.file.path);return res.status(400).json({error:'SHAMBA Updates only support photograph or video media.'});}const update=await service.createUpdate(uid(req as AuthenticatedRequest),typeof req.body.content==='string'?req.body.content:'',mediaUrl,mediaType);res.status(201).json({update});}catch(e:any){if(req.file&&fs.existsSync(req.file.path))fs.unlinkSync(req.file.path);res.status(400).json({error:e.message||'Could not create update.'})}});
  router.get('/updates/media/:filename',async(req,res,next)=>{try{const name=path.basename(req.params.filename);const file=path.join(uploadDir,name);if(!fs.existsSync(file))return res.status(404).json({error:'Update media unavailable.'});const r=await db.query('SELECT id FROM connect_updates WHERE media_url=$1 AND expires_at>NOW()',[name]);if(!r.rowCount||!(await service.canViewUpdate(uid(req as AuthenticatedRequest),Number(r.rows[0].id))))return res.status(404).json({error:'Update media not found.'});res.setHeader('Cache-Control','private, no-store');res.sendFile(file);}catch(e:any){res.status(400).json({error:e.message})}});
  router.post('/updates/:id/view',async(req,res,next)=>{try{await service.viewUpdate(uid(req as AuthenticatedRequest),Number(req.params.id));res.json({success:true});}catch(e:any){res.status(400).json({error:e.message})}});
  router.post('/updates/:id/replies',async(req,res,next)=>{try{const parsed=z.object({body:z.string().trim().min(1).max(1000)}).safeParse(req.body);if(!parsed.success)return res.status(400).json({error:parsed.error.issues[0].message});const reply=await service.replyToUpdate(uid(req as AuthenticatedRequest),Number(req.params.id),parsed.data.body);res.status(201).json({reply});}catch(e:any){res.status(400).json({error:e.message})}});
  router.get('/updates/:id/views',async(req,res,next)=>{try{res.json({views:await service.listUpdateViews(uid(req as AuthenticatedRequest),Number(req.params.id))});}catch(e:any){res.status(400).json({error:e.message})}});

  router.get('/privacy',async(req,res)=>{const r=await db.query('SELECT * FROM connect_privacy WHERE user_id=$1',[uid(req as AuthenticatedRequest)]);res.json({privacy:r.rows[0]||{presence_visible:true,read_receipts_enabled:true,direct_messages_from:'everyone',updates_visible_from:'everyone'}});});
  router.patch('/privacy',async(req,res,next)=>{try{await service.updatePrivacy(uid(req as AuthenticatedRequest),{presenceVisible:typeof req.body.presenceVisible==='boolean'?req.body.presenceVisible:undefined,readReceiptsEnabled:typeof req.body.readReceiptsEnabled==='boolean'?req.body.readReceiptsEnabled:undefined,directMessagesFrom:typeof req.body.directMessagesFrom==='string'?req.body.directMessagesFrom:undefined,updatesVisibleFrom:typeof req.body.updatesVisibleFrom==='string'?req.body.updatesVisibleFrom:undefined,lastSeenVisible:typeof req.body.lastSeenVisible==='boolean'?req.body.lastSeenVisible:undefined,profilePhotoVisible:typeof req.body.profilePhotoVisible==='boolean'?req.body.profilePhotoVisible:undefined,notificationsEnabled:typeof req.body.notificationsEnabled==='boolean'?req.body.notificationsEnabled:undefined,soundEnabled:typeof req.body.soundEnabled==='boolean'?req.body.soundEnabled:undefined,theme:typeof req.body.theme==='string'?req.body.theme:undefined,wallpaper:typeof req.body.wallpaper==='string'?req.body.wallpaper:undefined});res.json({success:true});}catch(e:any){res.status(400).json({error:e.message})}});
  router.get('/profile',async(req,res,next)=>{try{res.json({profile:await service.getProfile(uid(req as AuthenticatedRequest))});}catch(e){next(e)}});
  router.patch('/profile',async(req,res,next)=>{try{const parsed=z.object({displayName:z.string().trim().max(120).optional(),about:z.string().trim().max(500).optional()}).safeParse(req.body);if(!parsed.success)return res.status(400).json({error:parsed.error.issues[0].message});await service.updateProfile(uid(req as AuthenticatedRequest),parsed.data);res.json({success:true});}catch(e:any){res.status(400).json({error:e.message})}});
  router.post('/profile/photo',upload.single('file'),async(req,res,next)=>{try{const file=req.file;if(!file||!file.mimetype.startsWith('image/')||!hasValidSignature(file.path,file.mimetype))throw new Error('A valid profile photo is required.');await service.updateProfile(uid(req as AuthenticatedRequest),{photoUrl:path.basename(file.path)});res.json({success:true,photoUrl:path.basename(file.path)});}catch(e:any){if(req.file&&fs.existsSync(req.file.path))fs.unlinkSync(req.file.path);res.status(400).json({error:e.message||'Could not update profile photo.'})}});
  router.get('/blocks',async(req,res,next)=>{try{const r=await db.query(`SELECT u.id,u.name,u.role FROM connect_blocks b JOIN users u ON u.id=b.blocked_id WHERE b.blocker_id=$1 ORDER BY u.name`,[uid(req as AuthenticatedRequest)]);res.json({blocked:r.rows});}catch(e){next(e)}});
  router.post('/blocks/:userId',async(req,res,next)=>{try{await service.block(uid(req as AuthenticatedRequest),Number(req.params.userId));res.json({success:true});}catch(e:any){res.status(400).json({error:e.message})}});
  router.delete('/blocks/:userId',async(req,res,next)=>{try{await service.unblock(uid(req as AuthenticatedRequest),Number(req.params.userId));res.json({success:true});}catch(e:any){res.status(400).json({error:e.message})}});
  router.post('/reports',async(req,res,next)=>{try{const parsed=z.object({reportedUserId:z.number().int().positive(),reason:z.string().trim().min(3).max(2000),conversationId:z.number().int().positive().optional()}).safeParse(req.body);if(!parsed.success)return res.status(400).json({error:parsed.error.issues[0].message});await service.report(uid(req as AuthenticatedRequest),parsed.data.reportedUserId,parsed.data.reason,parsed.data.conversationId);res.status(201).json({success:true});}catch(e:any){res.status(400).json({error:e.message})}});

  router.post('/calls',async(req,res,next)=>{try{const parsed=z.object({conversationId:z.number().int().positive(),callType:z.enum(['audio','video'])}).safeParse(req.body);if(!parsed.success)return res.status(400).json({error:parsed.error.issues[0].message});const call=await service.createCall(parsed.data.conversationId,uid(req as AuthenticatedRequest),parsed.data.callType);res.status(201).json({call});}catch(e:any){res.status(400).json({error:e.message})}});
  router.get('/calls',async(req,res,next)=>{try{res.json({calls:await service.listCalls(uid(req as AuthenticatedRequest))});}catch(e:any){res.status(400).json({error:e.message})}});
  router.patch('/calls/:id',async(req,res,next)=>{try{const id=Number(req.params.id);const parsed=z.object({status:z.enum(['accepted','rejected','ended','missed'])}).safeParse(req.body);if(!parsed.success)return res.status(400).json({error:parsed.error.issues[0].message});const call=await service.updateCall(id,uid(req as AuthenticatedRequest),parsed.data.status);res.json({call});}catch(e:any){res.status(400).json({error:e.message})}});

  router.use((_req,res)=>res.status(404).json({error:'SHAMBA CONNECT endpoint not found.'}));
  return router;
}
