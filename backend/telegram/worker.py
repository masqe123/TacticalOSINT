import os
import asyncio
import threading
import json
import logging
import traceback
from telethon import TelegramClient, events, errors
from telethon.tl.types import PeerChannel, Channel
from sqlalchemy.orm import Session
from main import SessionLocal
from telegram.models import TelegramSetting, TelegramChannel

# Setup logger
logger = logging.getLogger("telegram_worker")
logger.setLevel(logging.INFO)
handler = logging.StreamHandler()
handler.setFormatter(logging.Formatter('[TELEGRAM-WORKER] %(asctime)s - %(levelname)s - %(message)s'))
logger.addHandler(handler)

# Global Telethon Client Reference
client = None
worker_task = None
# Set session storage in persistent app data dir
SESSION_DIR = "/app/data/sessions"
MEDIA_DIR = "/app/data/media"

os.makedirs(SESSION_DIR, exist_ok=True)
os.makedirs(MEDIA_DIR, exist_ok=True)

class TelegramWorker:
    def __init__(self):
        self.loop = None
        self.thread = None
        self.redis_client = None
        self._stop_event = asyncio.Event()

    def get_redis(self):
        if not self.redis_client:
            import redis
            redis_url = os.getenv("REDIS_URL", "redis://redis:6379/0")
            self.redis_client = redis.from_url(redis_url)
        return self.redis_client

    async def push_to_queue(self, event_type, payload):
        try:
            r = self.get_redis()
            data = {
                "type": event_type,
                "payload": payload
            }
            r.rpush("telegram_ingest_queue", json.dumps(data))
        except Exception as e:
            logger.error(f"Failed to push to Redis queue: {e}")

    async def start(self):
        self._stop_event.clear()
        
        # Start the daemon in a dedicated background thread with its own event loop
        def run():
            loop = asyncio.new_event_loop()
            asyncio.set_event_loop(loop)
            try:
                loop.run_until_complete(self.run_daemon())
            except Exception as thread_err:
                logger.error(f"Error in Telethon worker thread: {thread_err}")
            finally:
                loop.close()
                
        self.thread = threading.Thread(target=run, daemon=True)
        self.thread.start()
        logger.info("Telethon worker thread launched successfully in its own isolated event loop!")

    async def run_daemon(self):
        global client
        logger.info("Initializing Telegram Telethon Worker daemon...")
        
        while not self._stop_event.is_set():
            try:
                # 1. Fetch credentials
                db = SessionLocal()
                settings = db.query(TelegramSetting).order_by(TelegramSetting.created_at.desc()).first()
                
                if not settings or not settings.api_id or not settings.api_hash:
                    db.close()
                    logger.info("Telegram API credentials not configured yet. Retrying in 10s...")
                    await asyncio.sleep(10)
                    continue

                api_id = int(settings.api_id)
                api_hash = settings.api_hash
                phone = settings.phone
                is_auth = settings.is_authorized
                db.close()

                if not is_auth:
                    logger.info("Telegram settings exist but client is not authorized yet. Waiting for OTP authentication...")
                    await asyncio.sleep(10)
                    continue

                # Initialize Client with catch_up=True
                session_path = os.path.join(SESSION_DIR, f"session_{phone}")
                client = TelegramClient(session_path, api_id, api_hash, catch_up=True)
                
                logger.info(f"Connecting to Telegram for account: {phone}...")
                await client.connect()
                
                if not await client.is_user_authorized():
                    logger.warn("Session file found but user is not authorized anymore.")
                    db = SessionLocal()
                    s = db.query(TelegramSetting).filter(TelegramSetting.id == settings.id).first()
                    if s:
                        s.is_authorized = False
                        db.commit()
                    db.close()
                    await client.disconnect()
                    client = None
                    await asyncio.sleep(5)
                    continue

                logger.info("Telethon Client authorized and running successfully! Resolving channel IDs and joining channels...")
                
                # Fetch tracked channels list, resolve IDs and auto-join
                db = SessionLocal()
                active_chans = db.query(TelegramChannel).filter(TelegramChannel.is_active == True).all()
                for c in active_chans:
                    try:
                        entity = await client.get_entity(c.username_or_id)
                        if c.channel_id is None:
                            c.channel_id = entity.id
                            c.title = getattr(entity, "title", c.username_or_id)
                            logger.info(f"Resolved channel ID for {c.username_or_id} -> {entity.id}")
                        
                        # Automatically join the channel to ensure we receive real-time updates
                        from telethon.tl.functions.channels import JoinChannelRequest
                        try:
                            await client(JoinChannelRequest(channel=entity))
                            logger.info(f"Successfully joined/subscribed to channel: {c.username_or_id}")
                        except Exception as join_err:
                            logger.warn(f"Could not join channel {c.username_or_id}: {join_err}")
                    except Exception as res_err:
                        logger.warn(f"Could not resolve channel {c.username_or_id}: {res_err}")
                
                # Capture usernames safely before committing and closing session
                active_usernames = [c.username_or_id for c in active_chans]
                channels_to_sync = [
                    {"username_or_id": c.username_or_id, "title": c.title, "channel_id": c.channel_id}
                    for c in active_chans
                ]
                db.commit()
                db.close()
                
                # Proactively sync history in background to prevent blocking startup
                try:
                    asyncio.create_task(self.sync_channel_history(client, channels_to_sync))
                except Exception as sync_err:
                    logger.error(f"Failed to queue startup history sync task: {sync_err}")
                
                # Register listeners
                await self.register_handlers(client)
                
                # Ensure background updates loop and dispatcher are booted
                logger.info("Starting Telethon updates dispatcher loop (catch_up)...")
                await client.catch_up()
                
                logger.info(f"Listening to events in background. Active channels: {active_usernames}")
                
                # Update growth/stats once on startup in background task
                asyncio.create_task(self.update_channel_stats(client))

                # Wait until client is disconnected or worker is stopped
                await client.run_until_disconnected()
                
            except errors.FloodWaitError as fwe:
                logger.warn(f"Telegram FloodWait triggered! Must sleep for {fwe.seconds} seconds.")
                await asyncio.sleep(fwe.seconds)
            except Exception as e:
                logger.error(f"Error in Telethon worker loop: {e}\n{traceback.format_exc()}")
                await asyncio.sleep(10) # Safe backoff before auto-reconnect

    async def register_handlers(self, client):
        # 1. New Messages Event
        @client.on(events.NewMessage)
        async def handler_new_message(event):
            try:
                # 100% synchronous and instantaneous check using numerical chat_id
                raw_id = event.chat_id
                chat_id = abs(raw_id)
                # Handle the -100 prefix for channels/supergroups
                if str(raw_id).startswith("-100"):
                    try:
                        chat_id = int(str(raw_id)[4:])
                    except:
                        pass
                elif str(raw_id).startswith("-100") or chat_id > 1000000000000:
                    try:
                        chat_id = int(str(chat_id)[3:])
                    except:
                        pass

                logger.info(f"Incoming Telegram Message Event: ID {event.message.id} in Chat ID {chat_id}")

                # Check if this channel is in our DB active list
                db = SessionLocal()
                exists = db.query(TelegramChannel).filter(
                    (TelegramChannel.channel_id == chat_id) & 
                    (TelegramChannel.is_active == True)
                ).first()
                
                if not exists:
                    db.close()
                    return

                channel_title = exists.title or exists.username_or_id
                channel_username = exists.username_or_id
                db.close()

                # Download media safely with size limit to prevent blocking
                media_path = None
                media_type = None
                if event.message.media:
                    # Size check: Max 20MB
                    size_bytes = 0
                    try:
                        # Extract size if available
                        if hasattr(event.message.media, 'document'):
                            size_bytes = event.message.media.document.size
                        elif hasattr(event.message.media, 'photo'):
                            size_bytes = max(getattr(sz, 'size', 0) for sz in event.message.media.photo.sizes) if hasattr(event.message.media.photo, 'sizes') else 0
                    except:
                        pass
                        
                    if size_bytes > 20 * 1024 * 1024:
                        logger.info(f"Skipping large media download ({size_bytes} bytes) for message ID {event.message.id}")
                        media_type = "skipped_large_file"
                    else:
                        # Classify media
                        if hasattr(event.message.media, 'photo'):
                            media_type = "photo"
                        elif hasattr(event.message.media, 'document'):
                            doc = event.message.media.document
                            if doc and hasattr(doc, 'mime_type') and doc.mime_type and doc.mime_type.startswith('video/'):
                                media_type = "video"
                            else:
                                media_type = "document"
                        elif hasattr(event.message.media, 'video'):
                            media_type = "video"
                        else:
                            media_type = "other"
                            
                        # Download asynchronously
                        try:
                            ext = ".jpg" if media_type == "photo" else ".mp4" if media_type == "video" else ""
                            filename = f"media_{chat_id}_{event.message.id}{ext}"
                            out_path = os.path.join(MEDIA_DIR, filename)
                            await event.message.download_media(file=out_path)
                            media_path = out_path
                            logger.info(f"Successfully downloaded media for message ID {event.message.id} to {out_path}")
                        except Exception as dm_err:
                            logger.error(f"Failed to download media: {dm_err}")
                
                # Normalize reply and forward info
                is_forward = False
                fwd_chat_id = None
                fwd_chat_title = None
                fwd_msg_id = None
                if event.message.fwd_from:
                    is_forward = True
                    try:
                        fwd_chat_id = event.message.fwd_from.from_id.channel_id if hasattr(event.message.fwd_from.from_id, 'channel_id') else None
                        fwd_msg_id = event.message.fwd_from.channel_post
                    except:
                        pass
                
                is_reply = event.message.is_reply
                reply_msg_id = event.message.reply_to_msg_id if is_reply else None

                # Ingest normalized payload to Redis queue
                payload = {
                    "channel_id": chat_id,
                    "channel_title": channel_title,
                    "channel_username": channel_username,
                    "message_id": event.message.id,
                    "date": event.message.date.isoformat(),
                    "text": event.message.text,
                    "media_path": media_path,
                    "media_type": media_type,
                    "is_forward": is_forward,
                    "forward_from_chat_id": fwd_chat_id,
                    "forward_from_chat_title": fwd_chat_title,
                    "forward_from_msg_id": fwd_msg_id,
                    "is_reply": is_reply,
                    "reply_to_msg_id": reply_msg_id,
                }
                
                await self.push_to_queue("new_message", payload)
                logger.info(f"Pushed message {event.message.id} from {channel_title} to Redis queue.")

            except Exception as e:
                logger.error(f"Error handling new message: {e}\n{traceback.format_exc()}")

        # 2. Message Edits Event
        @client.on(events.MessageEdited)
        async def handler_edited_message(event):
            try:
                raw_id = event.chat_id
                chat_id = abs(raw_id)
                if str(raw_id).startswith("-100"):
                    try:
                        chat_id = int(str(raw_id)[4:])
                    except:
                        pass
                elif str(raw_id).startswith("-100") or chat_id > 1000000000000:
                    try:
                        chat_id = int(str(chat_id)[3:])
                    except:
                        pass
                
                # Check active
                db = SessionLocal()
                exists = db.query(TelegramChannel).filter(
                    (TelegramChannel.channel_id == chat_id) & 
                    (TelegramChannel.is_active == True)
                ).first()
                db.close()
                
                if not exists:
                    return
                    
                payload = {
                    "channel_id": chat_id,
                    "message_id": event.message.id,
                    "text": event.message.text,
                    "edited_at": event.message.edit_date.isoformat() if event.message.edit_date else None
                }
                await self.push_to_queue("edit_message", payload)
                logger.info(f"Pushed edited message {event.message.id} from channel ID {chat_id} to Redis queue.")
            except Exception as e:
                logger.error(f"Error handling edited message: {e}")

        # 3. Message Deleted Event
        @client.on(events.MessageDeleted)
        async def handler_deleted_message(event):
            try:
                chat_id = None
                try:
                    if hasattr(event, 'original_update') and hasattr(event.original_update, 'channel_id'):
                        chat_id = event.original_update.channel_id
                except:
                    pass
                
                if not chat_id:
                    raw_id = event.chat_id
                    if raw_id:
                        chat_id = abs(raw_id)
                        if str(raw_id).startswith("-100"):
                            chat_id = int(str(raw_id)[4:])
                        elif str(raw_id).startswith("-100") or chat_id > 1000000000000:
                            try:
                                chat_id = int(str(chat_id)[3:])
                            except:
                                pass
                
                if not chat_id:
                    return
                
                # Check active
                db = SessionLocal()
                exists = db.query(TelegramChannel).filter(
                    (TelegramChannel.channel_id == chat_id) & 
                    (TelegramChannel.is_active == True)
                ).first()
                db.close()
                
                if not exists:
                    return
                
                for msg_id in event.deleted_ids:
                    payload = {
                        "channel_id": chat_id,
                        "message_id": msg_id
                    }
                    await self.push_to_queue("delete_message", payload)
                logger.info(f"Pushed deleted message IDs {event.deleted_ids} from channel ID {chat_id} to Redis queue.")
            except Exception as e:
                logger.error(f"Error handling deleted message: {e}")

    async def sync_channel_history(self, client, channels_to_sync):
        logger.info("Syncing message history for active channels on startup...")
        for c in channels_to_sync:
            try:
                username = c["username_or_id"]
                title = c["title"]
                entity = await client.get_entity(username)
                
                # Fetch last 50 messages to catch up on any missed updates while offline
                messages = await client.get_messages(entity, limit=50)
                logger.info(f"Syncing {len(messages)} historical messages for {username}...")
                
                for msg in reversed(messages): # Process oldest first
                    if not msg.text and not msg.media:
                        continue
                        
                    raw_id = entity.id
                    chat_id = abs(raw_id)
                    
                    media_path = None
                    media_type = None
                    if msg.media:
                        if hasattr(msg.media, 'photo'):
                            media_type = "photo"
                        elif hasattr(msg.media, 'document'):
                            doc = msg.media.document
                            if doc and hasattr(doc, 'mime_type') and doc.mime_type and doc.mime_type.startswith('video/'):
                                media_type = "video"
                            else:
                                media_type = "document"
                        elif hasattr(msg.media, 'video'):
                            media_type = "video"
                        else:
                            media_type = "other"
                            
                        try:
                            ext = ".jpg" if media_type == "photo" else ".mp4" if media_type == "video" else ""
                            filename = f"media_{chat_id}_{msg.id}{ext}"
                            out_path = os.path.join(MEDIA_DIR, filename)
                            media_path = out_path
                            
                            # Start download in a non-blocking background task!
                            async def download_historical_media(m, path):
                                try:
                                    if not os.path.exists(path):
                                        await m.download_media(file=path)
                                except Exception as dl_ex:
                                    logger.warn(f"Failed to download historical media background task: {dl_ex}")
                            
                            asyncio.create_task(download_historical_media(msg, out_path))
                        except Exception as prep_ex:
                            logger.error(f"Error preparing historical media download: {prep_ex}")

                    is_forward = False
                    fwd_chat_id = None
                    fwd_chat_title = None
                    fwd_msg_id = None
                    if msg.fwd_from:
                        is_forward = True
                        try:
                            fwd_chat_id = msg.fwd_from.from_id.channel_id if hasattr(msg.fwd_from.from_id, 'channel_id') else None
                            fwd_msg_id = msg.fwd_from.channel_post
                        except:
                            pass
                    
                    is_reply = msg.is_reply
                    reply_msg_id = msg.reply_to_msg_id if is_reply else None

                    payload = {
                        "channel_id": chat_id,
                        "channel_title": title or username,
                        "channel_username": username,
                        "message_id": msg.id,
                        "date": msg.date.isoformat(),
                        "text": msg.text,
                        "media_path": media_path,
                        "media_type": media_type,
                        "is_forward": is_forward,
                        "forward_from_chat_id": fwd_chat_id,
                        "forward_from_chat_title": fwd_chat_title,
                        "forward_from_msg_id": fwd_msg_id,
                        "is_reply": is_reply,
                        "reply_to_msg_id": reply_msg_id,
                    }
                    await self.push_to_queue("new_message", payload)
            except Exception as sync_err:
                logger.warn(f"Failed to sync history for channel {c['username_or_id']}: {sync_err}")

    async def update_channel_stats(self, client):
        """Periodically records channel member count in background for growth analytics."""
        while not self._stop_event.is_set():
            try:
                db = SessionLocal()
                chans = db.query(TelegramChannel).filter(TelegramChannel.is_active == True).all()
                db.close()
                
                for c in chans:
                    try:
                        from telethon.tl.functions.channels import GetFullChannelRequest
                        entity = await client.get_entity(c.username_or_id)
                        full_entity = await client(GetFullChannelRequest(channel=entity))
                        
                        # Ingest to stats queue
                        payload = {
                            "channel_id": entity.id,
                            "member_count": full_entity.full_chat.participants_count
                        }
                        await self.push_to_queue("channel_stats", payload)
                        logger.info(f"Recorded member count stats for {c.username_or_id}: {full_entity.full_chat.participants_count}")
                    except Exception as e:
                        logger.warn(f"Failed to fetch stats for channel {c.username_or_id}: {e}")
                
                # Check every 2 hours
                await asyncio.sleep(2 * 3600)
            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.error(f"Error in update_channel_stats loop: {e}")
                await asyncio.sleep(300)

    async def stop(self):
        global client
        self._stop_event.set()
        if client:
            await client.disconnect()
            client = None
            logger.info("Telethon Client disconnected successfully.")

# Setup global singleton worker
worker = TelegramWorker()
