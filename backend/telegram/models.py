import datetime
from sqlalchemy import Column, Integer, String, Text, DateTime, Boolean, ForeignKey, BigInteger, JSON, Float
from sqlalchemy.orm import relationship, declarative_base
# Create dedicated Base for Telegram models to completely avoid circular import issues
Base = declarative_base()

class TelegramSetting(Base):
    __tablename__ = 'telegram_settings'
    id = Column(Integer, primary_key=True, index=True)
    api_id = Column(String(100), nullable=True)
    api_hash = Column(String(255), nullable=True)
    phone = Column(String(50), nullable=True)
    is_authorized = Column(Boolean, default=False)
    created_at = Column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc))

class TelegramChannel(Base):
    __tablename__ = 'telegram_channels'
    id = Column(Integer, primary_key=True, index=True)
    channel_id = Column(BigInteger, unique=True, index=True, nullable=True) # Telegram Unique Chat ID
    username_or_id = Column(String(255), unique=True, nullable=False, index=True) # @username or private link
    title = Column(String(255), nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc))

class TelegramMessage(Base):
    __tablename__ = 'telegram_messages'
    id = Column(Integer, primary_key=True, index=True)
    channel_id = Column(BigInteger, nullable=False, index=True)
    channel_title = Column(String(255), nullable=True)
    channel_username = Column(String(255), nullable=True)
    message_id = Column(Integer, nullable=False, index=True)
    date = Column(DateTime, nullable=False, index=True)
    text = Column(Text, nullable=True)
    hash = Column(String(64), unique=True, index=True, nullable=False) # SHA256 deduplication
    
    # Media attributes
    media_path = Column(String(500), nullable=True)
    media_type = Column(String(100), nullable=True) # photo, video, document, audio, voice
    
    # Reply/Forward info
    is_forward = Column(Boolean, default=False)
    forward_from_chat_id = Column(BigInteger, nullable=True)
    forward_from_chat_title = Column(String(255), nullable=True)
    forward_from_msg_id = Column(Integer, nullable=True)
    
    is_reply = Column(Boolean, default=False)
    reply_to_msg_id = Column(Integer, nullable=True)
    
    # Parsed content
    links = Column(JSON, default=list) # Extracted links
    mentions = Column(JSON, default=list) # Extracted user/channel mentions
    
    # OSINT Enrichment (similar to Threat tweets!)
    matched_keyword = Column(String(255), nullable=True, index=True)
    city = Column(String(100), nullable=True)
    region = Column(String(100), nullable=True)
    district = Column(String(100), nullable=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    threat_score = Column(Integer, default=30) # Default score
    
    created_at = Column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc))

class TelegramMessageHistory(Base):
    __tablename__ = 'telegram_message_history'
    id = Column(Integer, primary_key=True, index=True)
    telegram_message_id = Column(Integer, ForeignKey('telegram_messages.id', ondelete='CASCADE'), nullable=False)
    old_text = Column(Text, nullable=True)
    edited_at = Column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc))

class TelegramDeletedMessageLog(Base):
    __tablename__ = 'telegram_deleted_message_log'
    id = Column(Integer, primary_key=True, index=True)
    channel_id = Column(BigInteger, nullable=False, index=True)
    message_id = Column(Integer, nullable=False, index=True)
    logged_at = Column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc))

class TelegramChannelStats(Base):
    __tablename__ = 'telegram_channel_stats'
    id = Column(Integer, primary_key=True, index=True)
    channel_id = Column(BigInteger, nullable=False, index=True)
    member_count = Column(Integer, nullable=False)
    timestamp = Column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc), index=True)
