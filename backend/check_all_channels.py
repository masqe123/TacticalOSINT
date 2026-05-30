import os
import asyncio
from telethon import TelegramClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy import Column, Integer, String, Boolean

DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://postgres:postgres@db:5432/postgres")
engine = create_engine(DATABASE_URL)
SessionLocal = sessionmaker(bind=engine)
Base = declarative_base()

class TelegramSetting(Base):
    __tablename__ = 'telegram_settings'
    id = Column(Integer, primary_key=True)
    api_id = Column(String)
    api_hash = Column(String)
    phone = Column(String)
    is_authorized = Column(Boolean)

class TelegramChannel(Base):
    __tablename__ = 'telegram_channels'
    id = Column(Integer, primary_key=True)
    channel_id = Column(Integer)
    username_or_id = Column(String)
    title = Column(String)
    is_active = Column(Boolean)

async def check():
    db = SessionLocal()
    s = db.query(TelegramSetting).order_by(TelegramSetting.id.desc()).first()
    channels = db.query(TelegramChannel).filter(TelegramChannel.is_active == True).all()
    db.close()
    
    if not s:
        print("No Telegram settings found!")
        return

    print(f"Using settings: Phone={s.phone}")
    print(f"Active channels: {[c.username_or_id for c in channels]}")
    
    session_path = f"/app/data/sessions/session_{s.phone}"
    client = TelegramClient(session_path, int(s.api_id), s.api_hash)
    await client.connect()
    
    if not await client.is_user_authorized():
        print("Client is not authorized!")
        await client.disconnect()
        return

    print("Client authorized successfully!")
    
    for c in channels:
        try:
            entity = await client.get_entity(c.username_or_id)
            messages = await client.get_messages(entity, limit=1)
            if messages:
                m = messages[0]
                print(f"Channel: {c.username_or_id} | Title: {entity.title}")
                print(f"  Last Msg ID: {m.id}, Date: {m.date}")
                if m.text:
                    print(f"  Text: {m.text[:100]}")
            else:
                print(f"Channel: {c.username_or_id} has no messages.")
        except Exception as e:
            print(f"Error fetching channel {c.username_or_id}: {e}")
            
    await client.disconnect()

if __name__ == '__main__':
    asyncio.run(check())
