import os
import asyncio
from telethon import TelegramClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://postgres:postgres@db:5432/postgres")
engine = create_engine(DATABASE_URL)
SessionLocal = sessionmaker(bind=engine)

async def check():
    # Fetch settings from DB
    from sqlalchemy.ext.declarative import declarative_base
    from sqlalchemy import Column, Integer, String, Boolean
    Base = declarative_base()
    
    class TelegramSetting(Base):
        __tablename__ = 'telegram_settings'
        id = Column(Integer, primary_key=True)
        api_id = Column(String)
        api_hash = Column(String)
        phone = Column(String)
        is_authorized = Column(Boolean)

    db = SessionLocal()
    s = db.query(TelegramSetting).order_by(TelegramSetting.id.desc()).first()
    db.close()
    
    if not s:
        print("No Telegram settings found!")
        return

    print(f"Using settings: Phone={s.phone}, API_ID={s.api_id}")
    
    session_path = f"/app/data/sessions/session_{s.phone}"
    client = TelegramClient(session_path, int(s.api_id), s.api_hash)
    await client.connect()
    
    if not await client.is_user_authorized():
        print("Client is not authorized!")
        await client.disconnect()
        return

    print("Client authorized successfully!")
    
    # Get last 5 messages from @bpthaber
    channel = await client.get_entity("@bpthaber")
    print(f"Fetched channel entity: {channel.title} (ID: {channel.id})")
    
    messages = await client.get_messages(channel, limit=5)
    for m in messages:
        print(f"Message ID: {m.id}, Date: {m.date}, HasMedia: {m.media is not None}")
        if m.text:
            print(f"Text: {m.text[:100]}")
        if m.media:
            print(f"Media Type: {type(m.media)}")
            
    await client.disconnect()

if __name__ == '__main__':
    asyncio.run(check())
