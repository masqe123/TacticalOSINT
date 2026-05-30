import datetime
from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session
from sqlalchemy import func
from pydantic import BaseModel
from main import get_db, Watchlist
from telegram.models import (
    TelegramSetting, TelegramChannel, TelegramMessage,
    TelegramMessageHistory, TelegramDeletedMessageLog, TelegramChannelStats
)
from telegram.consumer import active_websockets
import logging

logger = logging.getLogger("telegram_router")

router = APIRouter(prefix="/api/telegram", tags=["Telegram Intelligence"])

# Pydantic Schemas
class TelegramConfigIn(BaseModel):
    api_id: str
    api_hash: str
    phone: str

class TelegramVerifyIn(BaseModel):
    code: str
    password: str | None = None # 2FA password if set

class TelegramChannelCreate(BaseModel):
    username_or_id: str

@router.get("/status")
def get_telegram_status(db: Session = Depends(get_db)):
    setting = db.query(TelegramSetting).order_by(TelegramSetting.created_at.desc()).first()
    config_exists = setting is not None
    is_authorized = setting.is_authorized if setting else False
    
    total_messages = db.query(TelegramMessage).count()
    total_channels = db.query(TelegramChannel).count()
    active_channels = db.query(TelegramChannel).filter(TelegramChannel.is_active == True).count()
    
    from telegram.worker import client
    connection_status = "connected" if (client and client.is_connected()) else "disconnected"
    
    return {
        "configured": config_exists,
        "authorized": is_authorized,
        "phone": setting.phone if setting else None,
        "connection_status": connection_status,
        "metrics": {
            "total_messages": total_messages,
            "total_channels": total_channels,
            "active_channels": active_channels
        }
    }

@router.post("/config")
async def configure_telegram(payload: TelegramConfigIn, db: Session = Depends(get_db)):
    try:
        api_id_clean = payload.api_id.strip()
        api_hash_clean = payload.api_hash.strip()
        phone_clean = payload.phone.strip()
        
        # Save credentials to Database
        setting = db.query(TelegramSetting).order_by(TelegramSetting.created_at.desc()).first()
        if not setting:
            setting = TelegramSetting()
            db.add(setting)
            
        setting.api_id = api_id_clean
        setting.api_hash = api_hash_clean
        setting.phone = phone_clean
        setting.is_authorized = False
        db.commit()
        db.refresh(setting)
        
        # Trigger OTP Code request via Telethon client
        import os
        from telethon import TelegramClient
        SESSION_DIR = "/app/data/sessions"
        os.makedirs(SESSION_DIR, exist_ok=True)
        session_path = os.path.join(SESSION_DIR, f"session_{phone_clean}")
        
        # Create client locally to request OTP
        temp_client = TelegramClient(session_path, int(api_id_clean), api_hash_clean)
        await temp_client.connect()
        
        logger.info(f"Sending OTP request code to {phone_clean}...")
        # Request code
        send_code_req = await temp_client.send_code_request(phone_clean)
        phone_code_hash = send_code_req.phone_code_hash
        
        # Disconnect for now
        await temp_client.disconnect()
        
        # Temporarily store code hash in process memory/cache to use in verify phase
        # In a multi-worker setup, Redis is perfect for caching this! Let's store in Redis!
        import redis
        redis_url = os.getenv("REDIS_URL", "redis://redis:6379/0")
        r = redis.from_url(redis_url)
        r.set(f"tg_hash_{phone_clean}", phone_code_hash, ex=300) # Expire in 5 mins
        
        return {
            "status": "otp_sent",
            "phone": phone_clean,
            "message": "Doğrulama kodu Telegram uygulamanıza gönderildi. Kodu girin."
        }
    except Exception as e:
        logger.error(f"Failed to configure Telegram credentials: {e}")
        raise HTTPException(status_code=500, detail=f"Kimlik bilgileri yapılandırılamadı: {str(e)}")

@router.post("/verify")
async def verify_telegram_otp(payload: TelegramVerifyIn, db: Session = Depends(get_db)):
    try:
        setting = db.query(TelegramSetting).order_by(TelegramSetting.created_at.desc()).first()
        if not setting:
            raise HTTPException(status_code=400, detail="Telegram henüz yapılandırılmamış.")
            
        phone = setting.phone
        api_id = int(setting.api_id)
        api_hash = setting.api_hash
        code = payload.code.strip()
        
        # Retrieve code hash from Redis
        import os
        import redis
        redis_url = os.getenv("REDIS_URL", "redis://redis:6379/0")
        r = redis.from_url(redis_url)
        phone_code_hash = r.get(f"tg_hash_{phone}")
        if phone_code_hash:
            phone_code_hash = phone_code_hash.decode("utf-8")
        else:
            raise HTTPException(status_code=400, detail="Doğrulama kodunun süresi dolmuş. Lütfen tekrar deneyin.")

        from telethon import TelegramClient
        SESSION_DIR = "/app/data/sessions"
        session_path = os.path.join(SESSION_DIR, f"session_{phone}")
        
        temp_client = TelegramClient(session_path, api_id, api_hash)
        await temp_client.connect()
        
        try:
            logger.info(f"Submitting OTP code {code} for phone {phone}...")
            await temp_client.sign_in(phone, code, phone_code_hash=phone_code_hash)
        except errors.SessionPasswordNeededError:
            # 2FA Password is required!
            if not payload.password:
                await temp_client.disconnect()
                return {
                    "status": "2fa_required",
                    "message": "İki aşamalı doğrulama şifresi gerekli."
                }
            logger.info("Submitting 2FA password...")
            await temp_client.sign_in(password=payload.password.strip())
            
        # Success!
        setting.is_authorized = True
        db.commit()
        await temp_client.disconnect()
        
        # Now restart our main worker daemon asynchronously to hook listeners
        from telegram.worker import worker
        await worker.stop()
        await worker.start()
        
        return {
            "status": "authorized",
            "message": "Telegram operatör yetkilendirmesi başarıyla tamamlandı!"
        }
    except Exception as e:
        logger.error(f"OTP verification failed: {e}")
        raise HTTPException(status_code=400, detail=f"Doğrulama başarısız: {str(e)}")

# Dynamic Channels Endpoints
@router.get("/channels")
def list_telegram_channels(db: Session = Depends(get_db)):
    return db.query(TelegramChannel).order_by(TelegramChannel.created_at.desc()).all()

@router.post("/channels")
async def create_telegram_channel(payload: TelegramChannelCreate, db: Session = Depends(get_db)):
    raw_name = payload.username_or_id.strip()
    if not raw_name:
        raise HTTPException(status_code=400, detail="Kanal adı boş olamaz")
        
    username = raw_name.replace("https://t.me/", "").replace("t.me/", "")
    if not username.startswith("@") and not username.isdigit() and "-" not in username:
        username = f"@{username}"
        
    # Check if already added
    exists = db.query(TelegramChannel).filter(TelegramChannel.username_or_id == username).first()
    if exists:
        return exists

    # Dynamically resolve channel info via Telethon client if connected
    title = username
    channel_id = None
    
    from telegram.worker import client
    if client and client.is_connected():
        try:
            entity = await client.get_entity(username)
            title = getattr(entity, "title", username)
            channel_id = entity.id
            
            # Automatically join the channel to ensure we receive real-time updates
            from telethon.tl.functions.channels import JoinChannelRequest
            try:
                await client(JoinChannelRequest(channel=entity))
                logger.info(f"Dynamically joined channel on creation: {username}")
            except Exception as join_err:
                logger.warn(f"Failed to join channel {username} on creation: {join_err}")
        except Exception as e:
            logger.warn(f"Failed to fetch entity details for {username} dynamically: {e}")
            
    new_chan = TelegramChannel(
        username_or_id=username,
        title=title,
        channel_id=channel_id
    )
    db.add(new_chan)
    db.commit()
    db.refresh(new_chan)
    return new_chan

@router.delete("/channels/{id}")
def delete_telegram_channel(id: int, db: Session = Depends(get_db)):
    chan = db.query(TelegramChannel).filter(TelegramChannel.id == id).first()
    if not chan:
        raise HTTPException(status_code=404, detail="Kanal bulunamadı")
    db.delete(chan)
    db.commit()
    return {"status": "deleted", "id": id}

@router.get("/messages")
def get_telegram_messages(
    q: str = None, 
    channel_id: int = None, 
    only_alerts: bool = False,
    limit: int = 100, 
    db: Session = Depends(get_db)
):
    query = db.query(TelegramMessage)
    
    # Enforce 3 days ago filter
    three_days_ago = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=3)
    three_days_ago_naive = three_days_ago.replace(tzinfo=None)
    query = query.filter(TelegramMessage.date >= three_days_ago_naive)
    
    if channel_id:
        query = query.filter(TelegramMessage.channel_id == channel_id)
        
    if q:
        query = query.filter(
            TelegramMessage.text.ilike(f"%{q}%") | 
            TelegramMessage.channel_title.ilike(f"%{q}%")
        )
        
    if only_alerts:
        query = query.filter(TelegramMessage.matched_keyword != None)
        
    messages = query.order_by(TelegramMessage.date.desc()).limit(limit).all()
    
    # Enrich with edits if present
    results = []
    for m in messages:
        # Check if edits exist
        edits = db.query(TelegramMessageHistory).filter(TelegramMessageHistory.telegram_message_id == m.id).all()
        results.append({
            "id": m.id,
            "channel_id": m.channel_id,
            "channel_title": m.channel_title,
            "channel_username": m.channel_username,
            "message_id": m.message_id,
            "date": m.date.isoformat(),
            "text": m.text,
            "media_path": m.media_path.replace("/app/data", "/media") if m.media_path else None,
            "media_type": m.media_type,
            "is_forward": m.is_forward,
            "forward_from_chat_id": m.forward_from_chat_id,
            "forward_from_chat_title": m.forward_from_chat_title,
            "forward_from_msg_id": m.forward_from_msg_id,
            "is_reply": m.is_reply,
            "reply_to_msg_id": m.reply_to_msg_id,
            "links": m.links,
            "mentions": m.mentions,
            "matched_keyword": m.matched_keyword,
            "city": m.city,
            "region": m.region,
            "threat_score": m.threat_score,
            "edit_history": [{"old_text": e.old_text, "edited_at": e.edited_at.isoformat()} for e in edits]
        })
    return results

@router.get("/stats")
def get_telegram_stats(db: Session = Depends(get_db)):
    # Calculate 3 days ago filter
    three_days_ago = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=3)
    three_days_ago_naive = three_days_ago.replace(tzinfo=None)

    # 1. Message counts grouped by channel within last 3 days
    channel_counts = db.query(
        TelegramMessage.channel_title,
        func.count(TelegramMessage.id).label("count")
    ).filter(TelegramMessage.date >= three_days_ago_naive).group_by(TelegramMessage.channel_title).order_by(func.count(TelegramMessage.id).desc()).limit(10).all()
    
    # 2. Hourly/Daily message counts for spike activity analysis
    # Query database for message counts in the last 24 hours (UTC), grouped by hour-of-day
    since_time = datetime.datetime.utcnow() - datetime.timedelta(hours=24)
    results = db.query(
        func.to_char(TelegramMessage.date, 'HH24:00').label("hour_str"),
        func.count(TelegramMessage.id).label("count")
    ).filter(TelegramMessage.date >= since_time).group_by("hour_str").all()
    
    counts_map = {r[0]: r[1] for r in results}
    
    # Generate fixed 24h cycle starting at 06:00
    hourly_trends = []
    for i in range(24):
        h_val = (6 + i) % 24
        h_str = f"{h_val:02d}:00"
        count = counts_map.get(h_str, 0)
        # Store in "Bugün HH:00" format so that splitting by space gets the hour tag
        hourly_trends.append([f"Bugün {h_str}", count])
    
    # 3. Keyword distribution within last 3 days
    kw_dist = db.query(
        TelegramMessage.matched_keyword,
        func.count(TelegramMessage.id).label("count")
    ).filter(TelegramMessage.matched_keyword != None, TelegramMessage.date >= three_days_ago_naive).group_by(TelegramMessage.matched_keyword).all()
    
    # 4. Media count - Pull more to filter duplicates in python and guarantee 50 unique items within last 3 days
    import os
    raw_media = db.query(TelegramMessage).filter(
        TelegramMessage.media_path != None,
        TelegramMessage.date >= three_days_ago_naive
    ).order_by(TelegramMessage.date.desc()).limit(150).all()
    
    media_gallery = []
    seen_names = set()
    seen_sizes = set()
    
    for m in raw_media:
        path_key = m.media_path.strip() if m.media_path else ""
        if not path_key:
            continue
            
        filename = os.path.basename(path_key)
        
        # Disk verification and size-based deduplication
        file_size = 0
        if os.path.exists(path_key):
            try:
                file_size = os.path.getsize(path_key)
            except Exception:
                pass
                
        # Deduplicate by filename OR identical file size (since identical files downloaded from diff messages have diff paths but identical bytes)
        if filename not in seen_names:
            if file_size == 0 or file_size not in seen_sizes:
                seen_names.add(filename)
                if file_size > 0:
                    seen_sizes.add(file_size)
                media_gallery.append(m)
                if len(media_gallery) >= 50:
                    break
    
    # 5. Forward chains analysis within last 3 days
    # Query all forward messages to construct a shared content flow map
    forwards = db.query(TelegramMessage).filter(TelegramMessage.is_forward == True, TelegramMessage.date >= three_days_ago_naive).limit(50).all()
    forward_chains = []
    for f in forwards:
        source_id = f.forward_from_chat_id or "Bilinmeyen"
        source_title = f.forward_from_chat_title or "Bilinmeyen Kaynak"
        forward_chains.append({
            "id": f.id,
            "msg_id": f.message_id,
            "target_channel": f.channel_title,
            "target_channel_username": f.channel_username,
            "target_channel_id": f.channel_id,
            "source_channel_id": source_id,
            "source_channel_title": source_title,
            "text_preview": f.text[:60] if f.text else "Görsel/Medya Paylaşımı"
        })

    # 6. Deleted message count
    deleted_count = db.query(TelegramDeletedMessageLog).count()
    
    # 7. Growth data
    growth_records = db.query(TelegramChannelStats).order_by(TelegramChannelStats.timestamp.desc()).limit(100).all()
    
    return {
        "channel_activity": [{"channel": c[0], "count": c[1]} for c in channel_counts],
        "spike_activity": [{"time": h[0], "count": h[1]} for h in hourly_trends],
        "keyword_distribution": [{"keyword": k[0], "count": k[1]} for k in kw_dist],
        "deleted_count": deleted_count,
        "forward_chains": forward_chains,
        "media_gallery": [{
            "id": m.id,
            "channel_title": m.channel_title,
            "media_path": m.media_path.replace("/app/data", "/media") if m.media_path else None, # Path mapping for static files serving
            "media_type": m.media_type,
            "text": m.text[:50] if m.text else "",
            "date": m.date.isoformat(),
            "message_id": m.message_id,
            "channel_username": m.channel_username,
            "channel_id": m.channel_id
        } for m in media_gallery],
        "channel_growth": [{
            "channel_id": g.channel_id,
            "members": g.member_count,
            "time": g.timestamp.isoformat()
        } for g in growth_records]
    }

# WebSockets Endpoint for realtime streaming
@router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    active_websockets.add(websocket)
    logger.info(f"WebSocket client connected to Telegram Stream nodes. Total active nodes: {len(active_websockets)}")
    try:
        while True:
            # Keep connection alive
            await websocket.receive_text()
    except WebSocketDisconnect:
        active_websockets.remove(websocket)
        logger.info(f"WebSocket client disconnected from Telegram nodes. Active nodes remaining: {len(active_websockets)}")
    except Exception as e:
        logger.error(f"WebSocket connection error: {e}")
        if websocket in active_websockets:
            active_websockets.remove(websocket)
