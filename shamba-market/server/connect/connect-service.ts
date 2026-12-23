import type { Pool } from 'pg';

export class ConnectService {
  constructor(private readonly db: Pool) {}

  async isParticipant(conversationId: number, userId: number): Promise<boolean> {
    const result = await this.db.query('SELECT 1 FROM connect_participants WHERE conversation_id=$1 AND user_id=$2', [conversationId,userId]);
    return (result.rowCount ?? 0) > 0;
  }

  async isBlocked(senderId: number, recipientId: number): Promise<boolean> {
    const result = await this.db.query('SELECT 1 FROM connect_blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)', [senderId,recipientId]);
    return (result.rowCount ?? 0) > 0;
  }

  async createConversation(creatorId: number, participantIds: number[], title?: string, forceGroup=false) {
    const ids=[...new Set([creatorId,...participantIds])].filter(id=>Number.isSafeInteger(id)&&id>0);
    if(ids.length<2) throw new Error('A conversation requires at least two participants.');
    const users=await this.db.query('SELECT id FROM users WHERE id=ANY($1::bigint[]) AND status<>\'suspended\'',[ids]);
    if(users.rowCount!==ids.length) throw new Error('One or more participants are unavailable.');
    const direct=ids.length===2&&!forceGroup;
    if(direct){
      const otherId=ids.find(id=>id!==creatorId)!;
      if(await this.isBlocked(creatorId,otherId)) throw new Error('Direct messaging is not available for this conversation.');
      const privacy=await this.db.query("SELECT direct_messages_from FROM connect_privacy WHERE user_id=$1",[otherId]);
      if(privacy.rowCount && privacy.rows[0].direct_messages_from==='none') throw new Error('This user does not accept direct messages.');
      const existing=await this.db.query(`SELECT c.id FROM connect_conversations c WHERE c.conversation_type='direct' AND EXISTS (SELECT 1 FROM connect_participants p WHERE p.conversation_id=c.id AND p.user_id=$1) AND EXISTS (SELECT 1 FROM connect_participants p WHERE p.conversation_id=c.id AND p.user_id=$2) AND (SELECT count(*) FROM connect_participants p WHERE p.conversation_id=c.id)=2 LIMIT 1`,[ids[0],ids[1]]);
      if(existing.rowCount){
        if(privacy.rowCount && privacy.rows[0].direct_messages_from==='contacts') return existing.rows[0];
        if(privacy.rowCount && privacy.rows[0].direct_messages_from==='none') throw new Error('This user does not accept direct messages.');
        return existing.rows[0];
      }
      if(privacy.rowCount && privacy.rows[0].direct_messages_from==='contacts') throw new Error('This user only accepts messages from existing contacts.');
    }
    const client=await this.db.connect();
    try{
      await client.query('BEGIN');
      const conversation=await client.query(`INSERT INTO connect_conversations(conversation_type,title,created_by) VALUES($1,$2,$3) RETURNING *`,[direct?'direct':'group',title?.trim()||null,creatorId]);
      const id=conversation.rows[0].id;
      for(const userId of ids) await client.query(`INSERT INTO connect_participants(conversation_id,user_id,role) VALUES($1,$2,$3)`,[id,userId,userId===creatorId?'admin':'member']);
      await client.query('COMMIT');
      return conversation.rows[0];
    }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  }

  async listConversations(userId: number) {
    const result=await this.db.query(`SELECT c.id,c.conversation_type,c.title,c.description,c.profile_image_url,c.is_community,c.announcements_only,c.updated_at,
      p.archived_at,p.favourite_at,p.muted_until,p.notifications_enabled,p.sound_enabled,
      (SELECT COALESCE(json_agg(json_build_object('id',u.id,'name',u.name,'role',cp.role,'last_seen_at',
        CASE WHEN COALESCE(pr.last_seen_visible,true) THEN ps.last_seen_at ELSE NULL END)) FILTER (WHERE u.id IS NOT NULL),'[]'::json)
       FROM connect_participants cp JOIN users u ON u.id=cp.user_id
       LEFT JOIN connect_presence ps ON ps.user_id=cp.user_id
       LEFT JOIN connect_privacy pr ON pr.user_id=cp.user_id
       WHERE cp.conversation_id=c.id) AS participants,
      (SELECT json_build_object('id',m.id,'sender_id',m.sender_id,'message_type',m.message_type,'body',m.body,
        'attachment_name',m.attachment_name,'created_at',m.created_at)
       FROM connect_messages m
       WHERE m.conversation_id=c.id AND m.deleted_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM connect_message_user_state mus WHERE mus.message_id=m.id AND mus.user_id=$1 AND mus.deleted_at IS NOT NULL)
       ORDER BY m.created_at DESC,m.id DESC LIMIT 1) AS last_message,
      (SELECT count(*)::int FROM connect_messages m WHERE m.conversation_id=c.id AND m.deleted_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM connect_message_user_state mus WHERE mus.message_id=m.id AND mus.user_id=$1 AND mus.deleted_at IS NOT NULL)
       AND m.created_at>COALESCE((SELECT last_read_at FROM connect_participants WHERE conversation_id=c.id AND user_id=$1),TIMESTAMP 'epoch')) AS unread_count
      FROM connect_conversations c JOIN connect_participants p ON p.conversation_id=c.id
      WHERE p.user_id=$1 ORDER BY c.updated_at DESC LIMIT 100`,[userId]);
    return result.rows;
  }

  async sendMessage(input:{senderId:number;conversationId:number;body?:string;messageType:string;attachmentUrl?:string;attachmentName?:string;attachmentMimeType?:string;attachmentSize?:number;marketplaceReference?:unknown;replyToId?:number;forwardedFromId?:number;clientMessageId?:string}) {
    if(!(await this.isParticipant(input.conversationId,input.senderId))) throw new Error('You are not a member of this conversation.');
    const groupPermission=await this.db.query(`SELECT c.conversation_type,c.announcements_only,p.role FROM connect_conversations c JOIN connect_participants p ON p.conversation_id=c.id
      WHERE c.id=$1 AND p.user_id=$2`,[input.conversationId,input.senderId]);
    if(groupPermission.rowCount&&groupPermission.rows[0].conversation_type==='group'&&groupPermission.rows[0].announcements_only&&groupPermission.rows[0].role!=='admin')throw new Error('Only group administrators can send announcements.');
    const directRecipient=await this.db.query(`SELECT user_id FROM connect_participants WHERE conversation_id=$1 AND user_id<>$2 LIMIT 1`,[input.conversationId,input.senderId]);
    if(directRecipient.rowCount && await this.isBlocked(input.senderId,Number(directRecipient.rows[0].user_id))) throw new Error('You cannot send messages to this conversation.');
    if(!input.body?.trim()&&!input.attachmentUrl&&!input.marketplaceReference) throw new Error('Message cannot be empty.');
    if(input.replyToId){const reply=await this.db.query('SELECT 1 FROM connect_messages WHERE id=$1 AND conversation_id=$2 AND deleted_at IS NULL',[input.replyToId,input.conversationId]);if(!reply.rowCount)throw new Error('Reply target not found.');}
    if(input.clientMessageId){
      const existing=await this.db.query(`SELECT * FROM connect_messages WHERE conversation_id=$1 AND client_message_id=$2 AND sender_id=$3`,[input.conversationId,input.clientMessageId,input.senderId]);
      if(existing.rowCount) return existing.rows[0];
      const conflicting=await this.db.query(`SELECT 1 FROM connect_messages WHERE conversation_id=$1 AND client_message_id=$2 AND sender_id<>$3`,[input.conversationId,input.clientMessageId,input.senderId]);
      if(conflicting.rowCount) throw new Error('Client message ID is already in use.');
    }

    const client=await this.db.connect();
    try{
      await client.query('BEGIN');
      const result=await client.query(`INSERT INTO connect_messages(conversation_id,sender_id,message_type,body,attachment_url,attachment_name,attachment_mime_type,attachment_size,marketplace_reference,reply_to_id,forwarded_from_id,client_message_id)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
        ON CONFLICT(conversation_id,client_message_id) WHERE client_message_id IS NOT NULL DO NOTHING
        RETURNING *`,[input.conversationId,input.senderId,input.messageType,input.body?.trim()||null,input.attachmentUrl||null,input.attachmentName||null,input.attachmentMimeType||null,input.attachmentSize||null,input.marketplaceReference?JSON.stringify(input.marketplaceReference):null,input.replyToId||null,input.forwardedFromId||null,input.clientMessageId||null]);
      if(!result.rowCount){
        const existing=await client.query(`SELECT * FROM connect_messages WHERE conversation_id=$1 AND client_message_id=$2 AND sender_id=$3`,[input.conversationId,input.clientMessageId,input.senderId]);
        await client.query('COMMIT');
        return existing.rows[0];
      }
      await client.query('UPDATE connect_conversations SET updated_at=NOW() WHERE id=$1',[input.conversationId]);
      await client.query(`INSERT INTO connect_message_receipts(message_id,user_id,delivered_at) SELECT $1,user_id,NOW() FROM connect_participants WHERE conversation_id=$2 AND user_id<>$3 ON CONFLICT(message_id,user_id) DO NOTHING`,[result.rows[0].id,input.conversationId,input.senderId]);
      await client.query(`INSERT INTO notifications(user_id,title,body,event_key)
        SELECT p.user_id,'New SHAMBA Connect message',$3,$4 FROM connect_participants p
        WHERE p.conversation_id=$1 AND p.user_id<>$2
        ON CONFLICT(user_id,event_key) WHERE event_key IS NOT NULL DO NOTHING`,
        [input.conversationId,input.senderId,input.body?.trim()||'New attachment',`connect-message:${result.rows[0].id}:recipient`]);
      await client.query('COMMIT');
      return result.rows[0];
    }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  }

  async validateMarketplaceReference(userId:number,reference:{type:string;id:number;sellerId?:number}) {
    const role=await this.db.query('SELECT role FROM users WHERE id=$1',[userId]);
    const admin=Boolean(role.rowCount && role.rows[0].role==='admin');
    if(reference.type==='product'){
      const r=await this.db.query('SELECT seller_id FROM products WHERE id=$1 AND status=\'active\'',[reference.id]);
      if(!r.rowCount||reference.sellerId!==Number(r.rows[0].seller_id))throw new Error('Product reference is unavailable.');
      return;
    }
    if(reference.type==='seller'){
      const r=await this.db.query(`SELECT sp.user_id FROM seller_profiles sp JOIN users u ON u.id=sp.user_id WHERE sp.user_id=$1 AND u.status<>'suspended'`,[reference.id]);
      if(!r.rowCount)throw new Error('Seller reference is unavailable.');
      return;
    }
    if(reference.type==='order'){
      const r=await this.db.query(`SELECT 1 FROM orders o JOIN seller_orders so ON so.order_id=o.id
        WHERE o.id=$1 AND so.seller_id=$2 AND ($3 OR o.customer_id=$4 OR so.seller_id=$4)`,[reference.id,reference.sellerId||0,admin,userId]);
      if(!r.rowCount)throw new Error('Order reference is unavailable.');
      return;
    }
    if(reference.type==='delivery'){
      const r=await this.db.query(`SELECT 1 FROM deliveries d JOIN seller_orders so ON so.id=d.seller_order_id JOIN orders o ON o.id=so.order_id
        WHERE d.id=$1 AND so.seller_id=$2 AND ($3 OR o.customer_id=$4 OR so.seller_id=$4 OR d.partner_id=$4)`,[reference.id,reference.sellerId||0,admin,userId]);
      if(!r.rowCount)throw new Error('Delivery reference is unavailable.');
      return;
    }
    throw new Error('Unsupported marketplace reference.');
  }

  async getMessages(userId:number,conversationId:number,limit=50,cursor?:number) {
    if(!(await this.isParticipant(conversationId,userId))) throw new Error('Conversation access denied.');
    const safeLimit=Math.min(Math.max(limit,1),100);
    const values:any[]=[conversationId,userId,safeLimit];
    let cursorSql='';
    if(cursor){values.push(cursor);cursorSql=` AND m.id<$${values.length}`}
    const result=await this.db.query(`SELECT m.id,m.conversation_id,m.sender_id,m.message_type,
      CASE WHEN m.deleted_at IS NULL THEN m.body ELSE NULL END AS body,
      CASE WHEN m.deleted_at IS NULL THEN m.attachment_url ELSE NULL END AS attachment_url,
      CASE WHEN m.deleted_at IS NULL THEN m.attachment_name ELSE NULL END AS attachment_name,
      CASE WHEN m.deleted_at IS NULL THEN m.attachment_mime_type ELSE NULL END AS attachment_mime_type,
      CASE WHEN m.deleted_at IS NULL THEN m.attachment_size ELSE NULL END AS attachment_size,
      m.marketplace_reference,m.reply_to_id,m.forwarded_from_id,m.edited_at,m.deleted_at,m.created_at,u.name AS sender_name,
      mus.pinned_at,mus.starred_at,
      COALESCE((SELECT json_agg(json_build_object('user_id',r.user_id,'delivered_at',r.delivered_at,'read_at',r.read_at)) FROM connect_message_receipts r WHERE r.message_id=m.id),'[]'::json) AS receipts,
      COALESCE((SELECT json_agg(json_build_object('user_id',r.user_id,'emoji',r.emoji)) FROM connect_message_reactions r WHERE r.message_id=m.id),'[]'::json) AS reactions
      FROM connect_messages m JOIN users u ON u.id=m.sender_id
      LEFT JOIN connect_message_user_state mus ON mus.message_id=m.id AND mus.user_id=$2
      WHERE m.conversation_id=$1
      AND NOT EXISTS (SELECT 1 FROM connect_message_user_state deleted WHERE deleted.message_id=m.id AND deleted.user_id=$2 AND deleted.deleted_at IS NOT NULL)
      ${cursorSql} ORDER BY m.created_at DESC,m.id DESC LIMIT $3`,values);
    return result.rows.reverse();
  }

  async searchMessages(userId:number,conversationId:number,query:string) {
    if(!(await this.isParticipant(conversationId,userId))) throw new Error('Conversation access denied.');
    if(!query.trim()) return [];
    const result=await this.db.query(`SELECT m.*,u.name AS sender_name FROM connect_messages m JOIN users u ON u.id=m.sender_id WHERE m.conversation_id=$1 AND m.deleted_at IS NULL AND m.body ILIKE $2 ORDER BY m.created_at DESC LIMIT 100`,[conversationId,`%${query.trim()}%`]);
    return result.rows;
  }

  async editMessage(userId:number,messageId:number,body:string) {
    if(!body.trim()) throw new Error('Message cannot be empty.');
    const r=await this.db.query(`UPDATE connect_messages SET body=$1,edited_at=NOW() WHERE id=$2 AND sender_id=$3 AND deleted_at IS NULL RETURNING *`,[body.trim(),messageId,userId]);
    if(!r.rowCount) throw new Error('Message not found or cannot be edited.');
    return r.rows[0];
  }

  async deleteMessage(userId:number,messageId:number) {
    const r=await this.db.query(`UPDATE connect_messages m SET deleted_at=NOW()
      WHERE m.id=$1 AND m.deleted_at IS NULL
      AND (m.sender_id=$2 OR EXISTS (
        SELECT 1 FROM connect_participants p JOIN connect_conversations c ON c.id=p.conversation_id
        WHERE p.conversation_id=m.conversation_id AND p.user_id=$2 AND p.role='admin' AND c.conversation_type='group'
      )) RETURNING m.*`,[messageId,userId]);
    if(!r.rowCount) throw new Error('Message not found or cannot be deleted.');
    return r.rows[0];
  }

  async deleteForMe(userId:number,messageId:number) {
    const participant=await this.db.query(`SELECT 1 FROM connect_messages m JOIN connect_participants p ON p.conversation_id=m.conversation_id
      WHERE m.id=$1 AND p.user_id=$2`,[messageId,userId]);
    if(!participant.rowCount)throw new Error('Message access denied.');
    await this.db.query(`INSERT INTO connect_message_user_state(message_id,user_id,deleted_at)
      VALUES($1,$2,NOW()) ON CONFLICT(message_id,user_id) DO UPDATE SET deleted_at=NOW()`,[messageId,userId]);
  }

  async toggleMessageState(userId:number,messageId:number,state:'pin'|'star') {
    const participant=await this.db.query(`SELECT 1 FROM connect_messages m JOIN connect_participants p ON p.conversation_id=m.conversation_id
      WHERE m.id=$1 AND p.user_id=$2`,[messageId,userId]);
    if(!participant.rowCount)throw new Error('Message access denied.');
    const column=state==='pin'?'pinned_at':'starred_at';
    const result=await this.db.query(`INSERT INTO connect_message_user_state(message_id,user_id,${column})
      VALUES($1,$2,NOW()) ON CONFLICT(message_id,user_id) DO UPDATE SET ${column}=CASE WHEN connect_message_user_state.${column} IS NULL THEN NOW() ELSE NULL END
      RETURNING ${column}`,[messageId,userId]);
    return {state,active:result.rows[0][column]!==null};
  }

  async updateConversationState(userId:number,conversationId:number,state:{archived?:boolean;favourite?:boolean;mutedUntil?:string|null;notificationsEnabled?:boolean;soundEnabled?:boolean}) {
    if(!(await this.isParticipant(conversationId,userId)))throw new Error('Conversation access denied.');
    const muted=state.mutedUntil===undefined?undefined:state.mutedUntil?new Date(state.mutedUntil):null;
    if(muted!==undefined&&muted!==null&&Number.isNaN(muted.getTime()))throw new Error('Invalid mute date.');
    await this.db.query(`UPDATE connect_participants SET
      archived_at=CASE WHEN $3 THEN NOW() ELSE CASE WHEN $3 IS FALSE THEN NULL ELSE archived_at END END,
      favourite_at=CASE WHEN $4 THEN NOW() ELSE CASE WHEN $4 IS FALSE THEN NULL ELSE favourite_at END END,
      muted_until=CASE WHEN $5 IS NOT NULL THEN $5::timestamptz ELSE CASE WHEN $6 THEN NULL ELSE muted_until END END,
      notifications_enabled=COALESCE($7,notifications_enabled),
      sound_enabled=COALESCE($8,sound_enabled)
      WHERE conversation_id=$1 AND user_id=$2`,
      [conversationId,userId,state.archived,state.favourite,muted,state.mutedUntil===null,state.notificationsEnabled,state.soundEnabled]);
  }

  async listContacts(userId:number,query='') {
    const result=await this.db.query(`SELECT u.id,u.name,u.role,u.status,cp.display_name,cp.about,cp.photo_url
      FROM users u LEFT JOIN connect_profiles cp ON cp.user_id=u.id
      WHERE u.id<>$1 AND u.status<>'suspended'
      AND (u.name ILIKE $2 OR u.email ILIKE $2 OR COALESCE(cp.display_name,'') ILIKE $2)
      ORDER BY u.name LIMIT 100`,[userId,`%${query.trim()}%`]);
    return result.rows;
  }

  async getProfile(userId:number) {
    const result=await this.db.query(`SELECT u.id,u.name,u.email,u.role,cp.display_name,cp.about,cp.photo_url,cp.updated_at,
      p.presence_visible,p.read_receipts_enabled,p.direct_messages_from,p.updates_visible_from,p.last_seen_visible,p.profile_photo_visible,
      p.notifications_enabled,p.sound_enabled,p.theme,p.wallpaper
      FROM users u LEFT JOIN connect_profiles cp ON cp.user_id=u.id LEFT JOIN connect_privacy p ON p.user_id=u.id
      WHERE u.id=$1`,[userId]);
    return result.rows[0];
  }

  async updateProfile(userId:number,values:{displayName?:string;about?:string;photoUrl?:string}) {
    await this.db.query(`INSERT INTO connect_profiles(user_id,display_name,about,photo_url)
      VALUES($1,$2,$3,$4)
      ON CONFLICT(user_id) DO UPDATE SET display_name=COALESCE($2,connect_profiles.display_name),
      about=COALESCE($3,connect_profiles.about),photo_url=COALESCE($4,connect_profiles.photo_url),updated_at=NOW()`,
      [userId,values.displayName?.trim()||null,values.about?.trim()||null,values.photoUrl||null]);
  }

  async updatePresence(userId:number) {
    await this.db.query(`INSERT INTO connect_presence(user_id,last_seen_at,updated_at) VALUES($1,NOW(),NOW())
      ON CONFLICT(user_id) DO UPDATE SET last_seen_at=NOW(),updated_at=NOW()`,[userId]);
  }

  async forwardMessage(userId:number,messageId:number,conversationId:number) {
    if(!(await this.isParticipant(conversationId,userId))) throw new Error('Conversation access denied.');
    const source=await this.db.query(`SELECT m.* FROM connect_messages m JOIN connect_participants p ON p.conversation_id=m.conversation_id
      WHERE m.id=$1 AND p.user_id=$2 AND m.deleted_at IS NULL`,[messageId,userId]);
    if(!source.rowCount) throw new Error('Message not found.');
    const m=source.rows[0];
    return this.sendMessage({senderId:userId,conversationId,body:m.body||undefined,messageType:m.message_type,attachmentUrl:m.attachment_url||undefined,attachmentName:m.attachment_name||undefined,attachmentMimeType:m.attachment_mime_type||undefined,attachmentSize:m.attachment_size||undefined,marketplaceReference:m.marketplace_reference||undefined,forwardedFromId:m.id});
  }

  async react(userId:number,messageId:number,emoji:string) {
    if(!emoji.trim()) throw new Error('Reaction cannot be empty.');
    const participant=await this.db.query(`SELECT 1 FROM connect_messages m JOIN connect_participants p ON p.conversation_id=m.conversation_id WHERE m.id=$1 AND p.user_id=$2`,[messageId,userId]);
    if(!participant.rowCount) throw new Error('Message access denied.');
    const existing=await this.db.query('SELECT 1 FROM connect_message_reactions WHERE message_id=$1 AND user_id=$2 AND emoji=$3',[messageId,userId,emoji.trim().slice(0,24)]);
    if(existing.rowCount){
      await this.db.query('DELETE FROM connect_message_reactions WHERE message_id=$1 AND user_id=$2 AND emoji=$3',[messageId,userId,emoji.trim().slice(0,24)]);
      return {added:false,messageId,emoji};
    }
    await this.db.query('INSERT INTO connect_message_reactions(message_id,user_id,emoji) VALUES($1,$2,$3)',[messageId,userId,emoji.trim().slice(0,24)]);
    return {added:true,messageId,emoji};
  }

  async markRead(userId:number,conversationId:number) {
    if(!(await this.isParticipant(conversationId,userId))) throw new Error('Conversation access denied.');
    await this.db.query('UPDATE connect_participants SET last_read_at=NOW() WHERE conversation_id=$1 AND user_id=$2',[conversationId,userId]);
    const privacy=await this.db.query('SELECT read_receipts_enabled FROM connect_privacy WHERE user_id=$1',[userId]);
    if(!privacy.rowCount||privacy.rows[0].read_receipts_enabled){
      await this.db.query(`UPDATE connect_message_receipts r SET read_at=NOW() FROM connect_messages m WHERE r.message_id=m.id AND m.conversation_id=$1 AND r.user_id=$2 AND r.read_at IS NULL`,[conversationId,userId]);
    }
  }

  async block(userId:number,blockedId:number) {await this.db.query('INSERT INTO connect_blocks(blocker_id,blocked_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[userId,blockedId]);}
  async unblock(userId:number,blockedId:number) {await this.db.query('DELETE FROM connect_blocks WHERE blocker_id=$1 AND blocked_id=$2',[userId,blockedId]);}
  async report(reporterId:number,reportedId:number,reason:string,conversationId?:number) {
    if(reporterId===reportedId)throw new Error('You cannot report yourself.');
    if(!reason.trim())throw new Error('Report reason is required.');
    if(conversationId && !(await this.isParticipant(conversationId,reporterId)))throw new Error('Conversation access denied.');
    const user=await this.db.query("SELECT 1 FROM users WHERE id=$1 AND status<>'suspended'",[reportedId]);
    if(!user.rowCount)throw new Error('Reported user is unavailable.');
    await this.db.query('INSERT INTO connect_reports(reporter_id,reported_user_id,conversation_id,reason) VALUES($1,$2,$3,$4)',[reporterId,reportedId,conversationId||null,reason.trim()]);
  }

  async updatePrivacy(userId:number,values:{presenceVisible?:boolean;readReceiptsEnabled?:boolean;directMessagesFrom?:string;updatesVisibleFrom?:string;lastSeenVisible?:boolean;profilePhotoVisible?:boolean;notificationsEnabled?:boolean;soundEnabled?:boolean;theme?:string;wallpaper?:string}) {
    await this.db.query(`INSERT INTO connect_privacy(user_id,presence_visible,read_receipts_enabled,direct_messages_from,updates_visible_from,last_seen_visible,profile_photo_visible,notifications_enabled,sound_enabled,theme,wallpaper)
      VALUES($1,COALESCE($2,true),COALESCE($3,true),COALESCE($4,'everyone'),COALESCE($5,'everyone'),COALESCE($6,true),COALESCE($7,true),COALESCE($8,true),COALESCE($9,true),COALESCE($10,'light'),COALESCE($11,'shamba-leaf'))
      ON CONFLICT(user_id) DO UPDATE SET presence_visible=COALESCE($2,connect_privacy.presence_visible),
      read_receipts_enabled=COALESCE($3,connect_privacy.read_receipts_enabled),
      direct_messages_from=COALESCE($4,connect_privacy.direct_messages_from),
      updates_visible_from=COALESCE($5,connect_privacy.updates_visible_from),
      last_seen_visible=COALESCE($6,connect_privacy.last_seen_visible),
      profile_photo_visible=COALESCE($7,connect_privacy.profile_photo_visible),
      notifications_enabled=COALESCE($8,connect_privacy.notifications_enabled),
      sound_enabled=COALESCE($9,connect_privacy.sound_enabled),
      theme=COALESCE($10,connect_privacy.theme),wallpaper=COALESCE($11,connect_privacy.wallpaper)`,
      [userId,values.presenceVisible,values.readReceiptsEnabled,values.directMessagesFrom,values.updatesVisibleFrom,values.lastSeenVisible,values.profilePhotoVisible,values.notificationsEnabled,values.soundEnabled,values.theme,values.wallpaper]);
  }

  async listUpdates(userId:number) {
    const r=await this.db.query(`SELECT u.*,us.name AS user_name,
      (SELECT viewed_at FROM connect_update_views WHERE update_id=u.id AND viewer_id=$1) AS viewed_at
      FROM connect_updates u JOIN users us ON us.id=u.user_id
      LEFT JOIN connect_privacy p ON p.user_id=u.user_id
      WHERE u.expires_at>NOW()
      AND NOT EXISTS (SELECT 1 FROM connect_blocks b WHERE (b.blocker_id=$1 AND b.blocked_id=u.user_id) OR (b.blocker_id=u.user_id AND b.blocked_id=$1))
      AND (u.user_id=$1 OR p.updates_visible_from IS NULL OR p.updates_visible_from='everyone'
        OR (p.updates_visible_from='contacts' AND EXISTS (
          SELECT 1 FROM connect_conversations c JOIN connect_participants p1 ON p1.conversation_id=c.id
          JOIN connect_participants p2 ON p2.conversation_id=c.id
          WHERE c.conversation_type='direct' AND p1.user_id=$1 AND p2.user_id=u.user_id
        ))
      )
      ORDER BY u.created_at DESC LIMIT 100`,[userId]);
    return r.rows;
  }

  async createUpdate(userId:number,content:string,mediaUrl?:string,mediaType='text') {
    if(!content.trim()&&!mediaUrl) throw new Error('An update requires text or media.');
    const r=await this.db.query('INSERT INTO connect_updates(user_id,content,media_url,media_type) VALUES($1,$2,$3,$4) RETURNING *',[userId,content.trim()||null,mediaUrl||null,mediaType]);
    return r.rows[0];
  }

  async canViewUpdate(userId:number,updateId:number){
    const r=await this.db.query(`SELECT 1 FROM connect_updates u LEFT JOIN connect_privacy p ON p.user_id=u.user_id
      WHERE u.id=$1 AND u.expires_at>NOW()
      AND NOT EXISTS (SELECT 1 FROM connect_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=u.user_id) OR (b.blocker_id=u.user_id AND b.blocked_id=$2))
      AND (u.user_id=$2 OR p.updates_visible_from IS NULL OR p.updates_visible_from='everyone'
        OR (p.updates_visible_from='contacts' AND EXISTS (
          SELECT 1 FROM connect_conversations c JOIN connect_participants p1 ON p1.conversation_id=c.id
          JOIN connect_participants p2 ON p2.conversation_id=c.id
          WHERE c.conversation_type='direct' AND p1.user_id=$2 AND p2.user_id=u.user_id
        ))
      )`,[updateId,userId]);
    return (r.rowCount??0)>0;
  }

  async viewUpdate(userId:number,updateId:number) {
    if(!(await this.canViewUpdate(userId,updateId))) throw new Error('Update access denied.');
    await this.db.query('INSERT INTO connect_update_views(update_id,viewer_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[updateId,userId]);
  }

  async replyToUpdate(userId:number,updateId:number,body:string) {
    if(!body.trim())throw new Error('Status reply cannot be empty.');
    if(!(await this.canViewUpdate(userId,updateId)))throw new Error('Update access denied.');
    const result=await this.db.query(`INSERT INTO connect_update_replies(update_id,replier_id,body) VALUES($1,$2,$3) RETURNING *`,[updateId,userId,body.trim()]);
    return result.rows[0];
  }

  async listUpdateViews(userId:number,updateId:number) {
    const owner=await this.db.query('SELECT 1 FROM connect_updates WHERE id=$1 AND user_id=$2',[updateId,userId]);
    if(!owner.rowCount)throw new Error('Update access denied.');
    const result=await this.db.query(`SELECT v.viewer_id,u.name,v.viewed_at FROM connect_update_views v JOIN users u ON u.id=v.viewer_id
      WHERE v.update_id=$1 ORDER BY v.viewed_at DESC`,[updateId]);
    return result.rows;
  }

  async createCall(conversationId:number,callerId:number,callType:'audio'|'video') {
    const conversation=await this.db.query(`SELECT conversation_type FROM connect_conversations WHERE id=$1`,[conversationId]);
    if(!conversation.rowCount||conversation.rows[0].conversation_type!=='direct') throw new Error('One-to-one calls require a direct conversation.');
    if(!(await this.isParticipant(conversationId,callerId))) throw new Error('Conversation access denied.');
    const r=await this.db.query(`INSERT INTO connect_calls(conversation_id,caller_id,call_type,status) VALUES($1,$2,$3,'ringing') RETURNING *`,[conversationId,callerId,callType]);
    return r.rows[0];
  }

  async updateCall(callId:number,userId:number,status:'accepted'|'rejected'|'ended'|'missed') {
    const call=await this.db.query(`SELECT c.* FROM connect_calls c JOIN connect_participants p ON p.conversation_id=c.conversation_id WHERE c.id=$1 AND (c.caller_id=$2 OR p.user_id=$2) LIMIT 1`,[callId,userId]);
    if(!call.rowCount) throw new Error('Call not found or access denied.');
    const r=await this.db.query(`UPDATE connect_calls SET status=$1,ended_at=CASE WHEN $1 IN ('rejected','ended','missed') THEN NOW() ELSE ended_at END WHERE id=$2 RETURNING *`,[status,callId]);
    return r.rows[0];
  }

  async listCalls(userId:number) {
    const r=await this.db.query(`SELECT c.*,u.name AS caller_name FROM connect_calls c
      JOIN connect_participants p ON p.conversation_id=c.conversation_id
      JOIN users u ON u.id=c.caller_id
      WHERE p.user_id=$1 ORDER BY c.started_at DESC LIMIT 100`,[userId]);
    return r.rows;
  }
}
