import os
import asyncio
import json
import logging
import hashlib
import datetime
from sqlalchemy.orm import Session
from main import SessionLocal, strict_keyword_match, extract_location_and_threat, Watchlist
from telegram.models import (
    TelegramMessage, TelegramMessageHistory, TelegramDeletedMessageLog, 
    TelegramChannelStats, TelegramChannel
)

# Logger setup
logger = logging.getLogger("telegram_consumer")
logger.setLevel(logging.INFO)
handler = logging.StreamHandler()
handler.setFormatter(logging.Formatter('[TELEGRAM-CONSUMER] %(asctime)s - %(levelname)s - %(message)s'))
logger.addHandler(handler)

# Global set of active websocket connections
active_websockets = set()

class TelegramConsumer:
    def __init__(self):
        self._stop_event = asyncio.Event()
        self.redis_client = None

    def get_redis(self):
        if not self.redis_client:
            import redis
            redis_url = os.getenv("REDIS_URL", "redis://redis:6379/0")
            self.redis_client = redis.from_url(redis_url)
        return self.redis_client

    async def start(self):
        asyncio.create_task(self.consume_loop())

    async def consume_loop(self):
        logger.info("Initializing Telegram Redis Queue Consumer...")
        r = self.get_redis()
        
        while not self._stop_event.is_set():
            try:
                # 100% Non-blocking pop using Redis lpop to completely prevent thread starvation
                raw_data = r.lpop("telegram_ingest_queue")
                if not raw_data:
                    await asyncio.sleep(0.1) # Be polite to the CPU and yield control to the loop
                    continue

                # Parse popped JSON
                event = json.loads(raw_data)
                
                event_type = event.get("type")
                payload = event.get("payload")
                
                if event_type == "new_message":
                    await self.handle_new_message(payload)
                elif event_type == "edit_message":
                    await self.handle_edit_message(payload)
                elif event_type == "delete_message":
                    await self.handle_delete_message(payload)
                elif event_type == "channel_stats":
                    await self.handle_channel_stats(payload)

            except Exception as e:
                logger.error(f"Error in consumer loop: {e}")
                await asyncio.sleep(1)

    async def handle_new_message(self, payload):
        db = SessionLocal()
        try:
            # 1. Deduplication Check via SHA256 hash of text/date/channel
            text = payload.get("text") or ""
            date_str = payload.get("date")
            channel_id = payload.get("channel_id")
            message_id = payload.get("message_id")
            
            raw_hash_string = f"{channel_id}_{message_id}_{date_str}_{text[:200]}"
            msg_hash = hashlib.sha256(raw_hash_string.encode('utf-8')).hexdigest()
            
            exists = db.query(TelegramMessage).filter(TelegramMessage.hash == msg_hash).first()
            if exists:
                logger.info(f"Duplicate Telegram message detected. Hash: {msg_hash}. Skipping.")
                return

            # Parse timestamp
            try:
                msg_date = datetime.datetime.fromisoformat(date_str.replace("Z", "+00:00"))
            except Exception:
                msg_date = datetime.datetime.now(datetime.timezone.utc)

            # 2. Extract links and mentions
            import re
            links = re.findall(r'(https?://[^\s]+)', text)
            mentions = re.findall(r'(@[A-Za-z0-9_]+)', text)

            # 3. Locationsurge, Threat Score & Keyword Matching
            # Retrieve active keywords in database watchlists
            watchlists = db.query(Watchlist).all()
            db_keywords = [w.keyword.upper() for w in watchlists]
            
            matched_kw = None
            for kw in db_keywords:
                if strict_keyword_match(text, kw):
                    matched_kw = kw.lower()
                    break

            # Process geocoding and threat score via standard helper
            city, region, lat, lng, threat_score = extract_location_and_threat(text, matched_kw or "")
            
            # Save normalized model
            new_msg = TelegramMessage(
                channel_id=channel_id,
                channel_title=payload.get("channel_title"),
                channel_username=payload.get("channel_username"),
                message_id=message_id,
                date=msg_date,
                text=text,
                hash=msg_hash,
                media_path=payload.get("media_path"),
                media_type=payload.get("media_type"),
                is_forward=payload.get("is_forward", False),
                forward_from_chat_id=payload.get("forward_from_chat_id"),
                forward_from_chat_title=payload.get("forward_from_chat_title"),
                forward_from_msg_id=payload.get("forward_from_msg_id"),
                is_reply=payload.get("is_reply", False),
                reply_to_msg_id=payload.get("reply_to_msg_id"),
                links=links,
                mentions=mentions,
                matched_keyword=matched_kw,
                city=city,
                region=region,
                district=region if region not in ["Merkez", "Genel"] else None,
                latitude=lat,
                longitude=lng,
                threat_score=threat_score
            )
            
            db.add(new_msg)
            db.commit()
            db.refresh(new_msg)
            logger.info(f"Ingested and saved new Telegram message {message_id} from {payload.get('channel_title')}. Risk score: {threat_score}%")

            # 3.5. AbuseIPDB Automatic IP reputation check
            try:
                from main import check_text_for_ips_and_generate_alerts
                check_text_for_ips_and_generate_alerts(
                    db, 
                    text, 
                    source_type="Telegram", 
                    source_id=payload.get("channel_title") or str(channel_id), 
                    location=city
                )
            except Exception as ip_err:
                logger.error(f"AbuseIPDB automatic check failed for Telegram: {ip_err}")

            # 3.6. VirusTotal Automatic URL/Domain/Hash threat check
            try:
                from main import check_text_for_vt_threats_and_generate_alerts
                check_text_for_vt_threats_and_generate_alerts(
                    db,
                    text,
                    source_type="Telegram",
                    source_id=payload.get("channel_title") or str(channel_id),
                    location=city
                )
            except Exception as vt_err:
                logger.error(f"VirusTotal automatic check failed for Telegram: {vt_err}")

            # 4. Real-time broadcast to WebSockets
            ws_payload = {
                "event": "new_message",
                "data": {
                    "id": new_msg.id,
                    "channel_id": new_msg.channel_id,
                    "channel_title": new_msg.channel_title,
                    "channel_username": new_msg.channel_username,
                    "message_id": new_msg.message_id,
                    "date": new_msg.date.isoformat(),
                    "text": new_msg.text,
                    "media_path": new_msg.media_path,
                    "media_type": new_msg.media_type,
                    "is_forward": new_msg.is_forward,
                    "forward_from_chat_id": new_msg.forward_from_chat_id,
                    "forward_from_chat_title": new_msg.forward_from_chat_title,
                    "forward_from_msg_id": new_msg.forward_from_msg_id,
                    "is_reply": new_msg.is_reply,
                    "reply_to_msg_id": new_msg.reply_to_msg_id,
                    "matched_keyword": new_msg.matched_keyword,
                    "city": new_msg.city,
                    "region": new_msg.region,
                    "latitude": new_msg.latitude,
                    "longitude": new_msg.longitude,
                    "threat_score": new_msg.threat_score
                }
            }
            await self.broadcast(ws_payload)

        except Exception as e:
            logger.error(f"Failed to handle new message: {e}")
            db.rollback()
        finally:
            db.close()

    async def handle_edit_message(self, payload):
        db = SessionLocal()
        try:
            channel_id = payload.get("channel_id")
            message_id = payload.get("message_id")
            new_text = payload.get("text")
            
            msg = db.query(TelegramMessage).filter(
                TelegramMessage.channel_id == channel_id,
                TelegramMessage.message_id == message_id
            ).first()
            
            if msg:
                # Record in history log
                history = TelegramMessageHistory(
                    telegram_message_id=msg.id,
                    old_text=msg.text
                )
                db.add(history)
                
                # Update current text
                msg.text = new_text
                
                # Re-run threat assessment on the new edited text!
                watchlists = db.query(Watchlist).all()
                db_keywords = [w.keyword.upper() for w in watchlists]
                matched_kw = None
                for kw in db_keywords:
                    if strict_keyword_match(new_text, kw):
                        matched_kw = kw.lower()
                        break
                        
                city, region, lat, lng, threat_score = extract_location_and_threat(new_text, matched_kw or "")
                msg.matched_keyword = matched_kw
                msg.city = city
                msg.region = region
                msg.latitude = lat
                msg.longitude = lng
                msg.threat_score = threat_score
                
                db.commit()
                logger.info(f"Recorded edit and updated message {message_id} in channel {channel_id}.")

                # Broadcast update
                ws_payload = {
                    "event": "edit_message",
                    "data": {
                        "channel_id": channel_id,
                        "message_id": message_id,
                        "text": new_text,
                        "matched_keyword": matched_kw,
                        "threat_score": threat_score,
                        "old_text": history.old_text
                    }
                }
                await self.broadcast(ws_payload)
        except Exception as e:
            logger.error(f"Failed to handle edited message: {e}")
            db.rollback()
        finally:
            db.close()

    async def handle_delete_message(self, payload):
        db = SessionLocal()
        try:
            channel_id = payload.get("channel_id")
            message_id = payload.get("message_id")
            
            # Save log
            log = TelegramDeletedMessageLog(
                channel_id=channel_id,
                message_id=message_id
            )
            db.add(log)
            db.commit()
            logger.info(f"Logged deleted Telegram message ID {message_id} from channel ID {channel_id}.")
            
            # Broadcast deletion
            ws_payload = {
                "event": "delete_message",
                "data": {
                    "channel_id": channel_id,
                    "message_id": message_id
                }
            }
            await self.broadcast(ws_payload)
        except Exception as e:
            logger.error(f"Failed to handle deleted message: {e}")
            db.rollback()
        finally:
            db.close()

    async def handle_channel_stats(self, payload):
        db = SessionLocal()
        try:
            channel_id = payload.get("channel_id")
            member_count = payload.get("member_count")
            
            stat = TelegramChannelStats(
                channel_id=channel_id,
                member_count=member_count
            )
            db.add(stat)
            db.commit()
            logger.info(f"Stored growth statistics for channel {channel_id}: {member_count} members.")
        except Exception as e:
            logger.error(f"Failed to handle channel stats: {e}")
            db.rollback()
        finally:
            db.close()

    async def broadcast(self, payload):
        if not active_websockets:
            return
            
        logger.info(f"Broadcasting event '{payload.get('event')}' to {len(active_websockets)} active WebSocket nodes...")
        data_str = json.dumps(payload)
        
        # Safe iteration and removal of closed sockets
        disconnected = []
        for ws in active_websockets:
            try:
                await ws.send_text(data_str)
            except Exception:
                disconnected.append(ws)
                
        for ws in disconnected:
            try:
                active_websockets.remove(ws)
            except:
                pass

    async def stop(self):
        self._stop_event.set()
        logger.info("Telegram Queue Consumer stopped.")

# Singleton Consumer Instantiation
consumer = TelegramConsumer()
