import os
import time
import random
import datetime
import httpx
import asyncio
import hashlib
import threading
import json
from passlib.context import CryptContext

from fastapi import FastAPI, Query, Depends, HTTPException, UploadFile, File, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import create_engine, text, Column, Integer, String, DateTime, Text, ForeignKey, Float, func
import spacy
from sqlalchemy.orm import declarative_base, sessionmaker, Session
from pydantic import BaseModel
from apscheduler.schedulers.background import BackgroundScheduler
import re
import xml.etree.ElementTree as ET

app = FastAPI(title="Tactical OSINT Backend")

# Enable CORS for Next.js frontend
_ALLOWED_ORIGINS = os.getenv(
    "CORS_ORIGINS",
    "http://localhost:3000,http://127.0.0.1:3000"
).split(",")

# Protect from dev machine CORS blocks by always allowing standard local origins
_DEV_ORIGINS = ["http://localhost:3000", "http://127.0.0.1:3000", "http://localhost", "http://127.0.0.1"]
for origin in _DEV_ORIGINS:
    if origin not in _ALLOWED_ORIGINS:
        _ALLOWED_ORIGINS.append(origin)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in _ALLOWED_ORIGINS],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Fetch database connection string
DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://postgres:postgres@db:5432/postgres")

# Create database engine with connection pooling and check pre-ping
engine = create_engine(DATABASE_URL, pool_pre_ping=True)

# Configure SQLAlchemy Session
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

# Password hashing context (bcrypt)
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# Load lightweight multilingual spaCy model for entity extraction (avoids heavy transformers)
# The model 'xx_ent_wiki_sm' is small and supports PERSON, ORG, GPE, LOC entities.
# If unavailable, spaCy will raise an error at startup; ensure it's added to requirements.
spacy_nlp = spacy.load('xx_ent_wiki_sm')

# Database Models
class Watchlist(Base):
    __tablename__ = 'watchlists'
    id = Column(Integer, primary_key=True, index=True)
    keyword = Column(String(255), unique=True, nullable=False, index=True)
    created_at = Column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc))

class Tweet(Base):
    __tablename__ = 'tweets'
    id = Column(Integer, primary_key=True, index=True)
    watchlist_id = Column(Integer, ForeignKey('watchlists.id', ondelete='CASCADE'), nullable=False)
    username = Column(String(255), nullable=False)
    display_name = Column(String(255), nullable=False)
    tweet_text = Column(Text, nullable=False)
    created_at = Column(DateTime, nullable=False)
    tweet_url = Column(String(500), unique=True, nullable=False)
    city = Column(String(100), nullable=True)
    region = Column(String(100), nullable=True)
    district = Column(String(100), nullable=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    threat_score = Column(Integer, default=50)

# ---------------------------------------------------------------------------
# Entity Tracking Models
# ---------------------------------------------------------------------------
class Entity(Base):
    __tablename__ = 'entities'
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), unique=True, index=True, nullable=False)
    type = Column(String(50), nullable=False)  # PERSON, ORG, LOCATION
    frequency = Column(Integer, default=0)

class TweetEntity(Base):
    __tablename__ = 'tweet_entities'
    tweet_id = Column(Integer, ForeignKey('tweets.id', ondelete='CASCADE'), primary_key=True)
    entity_id = Column(Integer, ForeignKey('entities.id', ondelete='CASCADE'), primary_key=True)

# ---------------------------------------------------------------------------
# Event Correlation Models
# ---------------------------------------------------------------------------
class Event(Base):
    __tablename__ = 'events'
    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(255), nullable=False)
    keyword = Column(String(100), nullable=False)
    location = Column(String(100), nullable=True)
    start_time = Column(DateTime, nullable=False)
    end_time = Column(DateTime, nullable=False)
    magnitude = Column(Integer, default=1)

class EventTweet(Base):
    __tablename__ = 'event_tweets'
    event_id = Column(Integer, ForeignKey('events.id', ondelete='CASCADE'), primary_key=True)
    tweet_id = Column(Integer, ForeignKey('tweets.id', ondelete='CASCADE'), primary_key=True)

class Alert(Base):
    __tablename__ = 'alerts'
    id = Column(Integer, primary_key=True, index=True)
    rule_type = Column(String(50), nullable=False) # threat_score, location_surge, keyword_combo
    severity = Column(String(20), nullable=False) # critical, high, medium, low
    title = Column(String(255), nullable=False)
    message = Column(Text, nullable=False)
    location = Column(String(100), nullable=True)
    tweet_id = Column(Integer, ForeignKey('tweets.id', ondelete='CASCADE'), nullable=True)
    status = Column(String(20), default='active', nullable=False) # active, resolved
    created_at = Column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc))
    resolved_at = Column(DateTime, nullable=True)



class TwitterAccount(Base):
    __tablename__ = 'twitter_accounts'
    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(255), unique=True, nullable=False, index=True)
    created_at = Column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc))

class TwitterCredential(Base):
    __tablename__ = 'twitter_credentials'
    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(255), nullable=False)
    password = Column(String(255), nullable=False)
    email = Column(String(255), nullable=True)
    
    alt1_username = Column(String(255), nullable=True)
    alt1_password = Column(String(255), nullable=True)
    alt1_email = Column(String(255), nullable=True)
    
    alt2_username = Column(String(255), nullable=True)
    alt2_password = Column(String(255), nullable=True)
    alt2_email = Column(String(255), nullable=True)
    
    alt3_username = Column(String(255), nullable=True)
    alt3_password = Column(String(255), nullable=True)
    alt3_email = Column(String(255), nullable=True)
    
    created_at = Column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc))

# SourceWebsite Model Definition
class SourceWebsite(Base):
    __tablename__ = 'source_websites'
    id = Column(Integer, primary_key=True, index=True)
    url = Column(String(500), unique=True, nullable=False, index=True)
    name = Column(String(255), nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc))

class RedditSubreddit(Base):
    __tablename__ = 'reddit_subreddits'
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), unique=True, nullable=False, index=True)
    created_at = Column(DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc))

# Pydantic Schemas
class WatchlistCreate(BaseModel):
    keyword: str


class WatchlistBulkCreate(BaseModel):
    keywords: list[str]

class TwitterAccountCreate(BaseModel):
    username: str

class RedditSubredditCreate(BaseModel):
    name: str


class TwitterCredentialCreate(BaseModel):
    username: str
    password: str
    email: str = None
    alt1_username: str = None
    alt1_password: str = None
    alt1_email: str = None
    alt2_username: str = None
    alt2_password: str = None
    alt2_email: str = None
    alt3_username: str = None
    alt3_password: str = None
    alt3_email: str = None

class SourceWebsiteCreate(BaseModel):
    url: str
    name: str = None

# Dependency to get db session
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

START_TIME = time.time()

@app.get("/api/health")
def health():
    return {"status": "online"}

@app.get("/api/status")
def status():
    # 1. Check Database Status
    db_status = "offline"
    try:
        # Connect to DB and run a simple SELECT query to verify connection
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
            db_status = "online"
    except Exception as e:
        print(f"Database connection error: {e}")
        db_status = "offline"

    # 2. Get Mock System Metrics (gives the dashboard a living, dynamic feel)
    uptime_seconds = int(time.time() - START_TIME)
    hours, remainder = divmod(uptime_seconds, 3600)
    minutes, seconds = divmod(remainder, 60)
    uptime_str = f"{hours:02d}:{minutes:02d}:{seconds:02d}"

    # System Metrics
    uptime_seconds = int(time.time() - START_TIME)
    hours, remainder = divmod(uptime_seconds, 3600)
    minutes, seconds = divmod(remainder, 60)
    uptime_str = f"{hours:02d}:{minutes:02d}:{seconds:02d}"

    try:
        import psutil
        cpu_usage = round(psutil.cpu_percent(interval=0.1), 1)
        mem = psutil.virtual_memory()
        memory_usage = round(mem.percent, 1)
        disk = psutil.disk_usage('/')
        storage_usage = round(disk.percent, 1)
        metrics_source = "real"
    except ImportError:
        cpu_usage = round(14.2 + random.uniform(-1.5, 2.5), 1)
        memory_usage = round(48.5 + random.uniform(-0.3, 0.4), 1)
        storage_usage = 38.4
        metrics_source = "simulated"

    return {
        "backend": "online",
        "database": db_status,
        "system": {
            "uptime": uptime_str,
            "cpu_usage": cpu_usage,
            "memory_usage": memory_usage,
            "storage_usage": storage_usage,
            "metrics_source": metrics_source,
        }
    }

# Turkish Geo coordinates database mapping
TURKISH_GEO_DB = {
    "ankara": {
        "coords": (39.9334, 32.8597),
        "regions": {
            "kızılay": (39.9208, 32.8541),
            "çankaya": (39.8978, 32.8611),
            "ulus": (39.9422, 32.8553),
            "mamak": (39.9077, 32.9004),
            "keçiören": (39.9806, 32.8686),
            "batıkent": (39.9704, 32.7303),
            "eryaman": (39.9839, 32.6508),
            "yenimahalle": (39.9678, 32.7936)
        }
    },
    "istanbul": {
        "coords": (41.0082, 28.9784),
        "regions": {
            "taksim": (41.0370, 28.9850),
            "kadıköy": (40.9901, 29.0270),
            "beşiktaş": (41.0422, 29.0074),
            "fatih": (41.0122, 28.9374),
            "üsküdar": (41.0267, 29.0152),
            "esenyurt": (41.0343, 28.6801),
            "beyoğlu": (41.0384, 28.9784),
            "şişli": (41.0600, 28.9870)
        }
    },
    "izmir": {
        "coords": (38.4237, 27.1428),
        "regions": {
            "alsancak": (38.4375, 27.1412),
            "bornova": (38.4633, 27.2167),
            "karşıyaka": (38.4578, 27.1147),
            "konak": (38.4190, 27.1287),
            "buca": (38.3840, 27.1644),
            "çiğli": (38.4984, 27.0628)
        }
    },
    "diyarbakır": {
        "coords": (37.9158, 40.2189),
        "regions": {
            "sur": (37.9119, 40.2372),
            "bağlar": (37.9044, 40.1878),
            "kayapınar": (37.9403, 40.1584),
            "yenişehir": (37.9272, 40.2178)
        }
    },
    "hatay": {
        "coords": (36.4018, 36.3498),
        "regions": {
            "antakya": (36.2023, 36.1613),
            "iskenderun": (36.5816, 36.1738),
            "defne": (36.1264, 36.1368),
            "samandağ": (36.0825, 35.9847)
        }
    },
    "bursa": {
        "coords": (40.1826, 29.0660),
        "regions": {
            "nilüfer": (40.2015, 28.9500),
            "osmangazi": (40.1900, 29.0600),
            "yıldırım": (40.1800, 29.1000),
            "mudanya": (40.3752, 28.8824),
            "gemlik": (40.4312, 29.1554)
        }
    },
    "antalya": {
        "coords": (36.8841, 30.7056),
        "regions": {
            "muratpaşa": (36.8870, 30.7130),
            "kepez": (36.9200, 30.6900),
            "konyaaltı": (36.8600, 30.6300),
            "alanya": (36.5438, 31.9998),
            "manavgat": (36.7875, 31.4422),
            "kaş": (36.2009, 29.6358),
            "kemer": (36.6015, 30.5598)
        }
    },
    "adana": {
        "coords": (36.9914, 35.3308),
        "regions": {
            "seyhan": (36.9850, 35.3150),
            "çukurova": (37.0500, 35.2900),
            "yüreğir": (36.9900, 35.3500),
            "sarıçam": (37.0600, 35.4300),
            "kozan": (37.4552, 35.8155)
        }
    },
    "gaziantep": {
        "coords": (37.0662, 37.3833),
        "regions": {
            "şahinbey": (37.0300, 37.3700),
            "şehitkamil": (37.0900, 37.3900),
            "nizip": (37.0106, 37.7925)
        }
    },
    "konya": {
        "coords": (37.8714, 32.4847),
        "regions": {
            "selçuklu": (37.9300, 32.4900),
            "meram": (37.8500, 32.4300),
            "karatay": (37.8700, 32.5300),
            "ereğli": (37.5134, 34.0622)
        }
    },
    "trabzon": {
        "coords": (41.0027, 39.7168),
        "regions": {
            "ortahisar": (41.0000, 39.7100),
            "akçaabat": (41.0208, 39.5694),
            "yomra": (40.9575, 39.8436),
            "of": (40.9419, 40.2611)
        }
    }
}

def turkish_lower(text: str) -> str:
    replacements = {
        "I": "ı", "İ": "i", "Ş": "ş", "Ğ": "ğ", "Ç": "ç", "Ö": "ö", "Ü": "ü"
    }
    res = text
    for k, v in replacements.items():
        res = res.replace(k, v)
    return res.lower()

def strict_keyword_match(text: str, keyword: str) -> bool:
    t_lower = turkish_lower(text)
    k_lower = turkish_lower(keyword)
    if not k_lower:
        return False
    
    # Standard Turkish suffix list (grammatical case, possessive, plural inflections)
    VALID_SUFFIXES = {
        # Vowel harmony suffixes & plural endings
        "a", "e", "ı", "i", "u", "ü",
        "ya", "ye", "yı", "yi", "yu", "yü",
        "da", "de", "ta", "te",
        "dan", "den", "tan", "ten",
        "ın", "in", "un", "ün",
        "nın", "nin", "nun", "nün",
        "na", "ne", "nda", "nde", "ndan", "nden",
        "lar", "ler", "lara", "lere", "ları", "leri", "larda", "lerde", "lardan", "lerden", "ların", "lerin",
        "ıer", "iler", # common typos
    }

    start = 0
    while True:
        pos = t_lower.find(k_lower, start)
        if pos == -1:
            break
        
        # 1. Check character BEFORE the match: must be a word boundary (non-alphanumeric)
        if pos > 0:
            char_before = t_lower[pos - 1]
            if char_before.isalnum():
                start = pos + 1
                continue
        
        # 2. Check character AFTER the match: must either be a boundary (e.g. space, apostrophe) or a valid Turkish suffix
        end_pos = pos + len(k_lower)
        if end_pos < len(t_lower):
            # Extract the suffix (alphanumeric characters directly connected to the keyword root)
            suffix = ""
            for idx in range(end_pos, len(t_lower)):
                char = t_lower[idx]
                if char.isalnum():
                    suffix += char
                else:
                    break
            
            if suffix != "":
                # Suffix must be one of the permitted Turkish grammatical suffixes
                if suffix not in VALID_SUFFIXES:
                    start = pos + 1
                    continue
        
        return True
        
    return False

def format_datetime_iso(dt: datetime.datetime) -> str:
    if dt is None:
        return None
    if dt.tzinfo is not None:
        dt = dt.astimezone(datetime.timezone.utc).replace(tzinfo=None)
    return dt.strftime('%Y-%m-%dT%H:%M:%SZ')


# ---------------------------------------------------------------------------
# Entity Extraction Utility (spaCy based)
# ---------------------------------------------------------------------------
def extract_entities(text: str):
    """Return a list of (entity_name, entity_type) tuples extracted from text.
    Types are normalized to PERSON, ORG, LOCATION.
    """
    doc = spacy_nlp(text)
    ents = []
    for ent in doc.ents:
        if ent.label_ in ('PERSON', 'ORG'):
            ents.append((ent.text.strip(), ent.label_))
        elif ent.label_ in ('GPE', 'LOC'):
            ents.append((ent.text.strip(), 'LOCATION'))
    return ents

GLOBAL_GEO_DB = {
    "çin": (35.8617, 104.1954),
    "pakistan": (30.3753, 69.3451),
    "abd": (37.0902, -95.7129),
    "amerika": (37.0902, -95.7129),
    "rusya": (61.5240, 105.3188),
    "suriye": (34.8021, 38.9968),
    "ırak": (33.2232, 43.6793),
    "irak": (33.2232, 43.6793),
    "iran": (32.4279, 53.6880),
    "ukrayna": (48.3794, 31.1656),
    "israil": (31.0461, 34.8516),
    "filistin": (31.9522, 35.2332),
    "yunanistan": (39.0742, 21.8243),
    "almanya": (51.1657, 10.4515),
    "fransa": (46.2276, 2.2137),
    "ingiltere": (55.3781, -3.4360),
    "azerbaycan": (40.1431, 47.5769),
    "ermenistan": (40.0691, 45.0382),
}

def extract_location_and_threat(text: str, keyword: str):
    txt = turkish_lower(text)
    matched_city = None
    matched_region = None
    latitude = None
    longitude = None
    
    # 1. First, check Global Geo DB to prioritize global locations (e.g. Çin, Pakistan, Suriye, Irak, vb.)
    for glob_name, coords in GLOBAL_GEO_DB.items():
        if strict_keyword_match(text, glob_name):
            matched_city = glob_name.capitalize()
            matched_region = "Genel"
            latitude = coords[0]
            longitude = coords[1]
            break
            
    # 2. If not a global location, check Turkish cities & their regions/districts
    if not matched_city:
        for city_name, data in TURKISH_GEO_DB.items():
            if strict_keyword_match(text, city_name):
                matched_city = city_name
                # Check regions/districts of this city
                for reg_name, coords in data["regions"].items():
                    if reg_name == "of":
                        # Avoid matching English lowercase 'of' preposition
                        has_capitalized_of = False
                        for match in re.finditer(r'\bof\b', text, re.IGNORECASE):
                            if match.group(0) in ("Of", "OF"):
                                has_capitalized_of = True
                                break
                        if not has_capitalized_of:
                            continue
                    if strict_keyword_match(text, reg_name):
                        matched_region = reg_name
                        latitude = coords[0]
                        longitude = coords[1]
                        break
                if not matched_region:
                    matched_region = "Merkez"
                    latitude = data["coords"][0]
                    longitude = data["coords"][1]
                break
                
    # 3. If city still not found, check Turkish regions/districts independently (in case city name is omitted)
    if not matched_city:
        for city_name, data in TURKISH_GEO_DB.items():
            for reg_name, coords in data["regions"].items():
                if reg_name == "of":
                    # Avoid matching English lowercase 'of' preposition
                    has_capitalized_of = False
                    for match in re.finditer(r'\bof\b', text, re.IGNORECASE):
                        if match.group(0) in ("Of", "OF"):
                            has_capitalized_of = True
                            break
                    if not has_capitalized_of:
                        continue
                if strict_keyword_match(text, reg_name):
                    matched_city = city_name
                    matched_region = reg_name
                    latitude = coords[0]
                    longitude = coords[1]
                    break
            if matched_city:
                break
                
    # 4. If no location was found in the text, try matching the watchlist keyword itself
    if not matched_city and keyword:
        kw_lower = turkish_lower(keyword)
        # Check if keyword matches a global location
        for glob_name, coords in GLOBAL_GEO_DB.items():
            if glob_name in kw_lower or kw_lower in glob_name:
                matched_city = glob_name.capitalize()
                matched_region = "Genel"
                latitude = coords[0]
                longitude = coords[1]
                break
        
        # Check if keyword matches a Turkish city
        if not matched_city:
            for city_name, data in TURKISH_GEO_DB.items():
                if city_name in kw_lower or kw_lower in city_name:
                    matched_city = city_name.capitalize()
                    matched_region = "Merkez"
                    latitude = data["coords"][0]
                    longitude = data["coords"][1]
                    break

    # 5. Fallback to Anatolia random coordinates if no specific location is found
    if not matched_city:
        matched_city = "Bilinmeyen"
        matched_region = "Genel"
        random.seed(len(text) + sum(ord(c) for c in keyword))
        latitude = round(38.5 + random.uniform(-1.5, 1.5), 4)
        longitude = round(35.0 + random.uniform(-4.0, 4.0), 4)
        
    threat_score = 50
    if "patlama" in txt or "saldırı" in txt or "bomba" in txt or "patladı" in txt or "attack" in txt or "explosion" in txt:
        threat_score = random.randint(85, 100)
    elif "yangın" in txt or "deprem" in txt or "sarsıntı" in txt or "acil" in txt or "yangin" in txt:
        threat_score = random.randint(65, 84)
    elif "protesto" in txt or "eylem" in txt or "gösteri" in txt or "miting" in txt or "yürüyüş" in txt:
        threat_score = random.randint(40, 64)
    else:
        kw = keyword.lower()
        if kw in ["patlama", "saldırı"]:
            threat_score = 88
        elif kw in ["yangın", "deprem"]:
            threat_score = 75
        elif kw in ["protesto"]:
            threat_score = 52
        else:
            threat_score = random.randint(20, 39)
            
    return matched_city.capitalize(), matched_region.capitalize(), latitude, longitude, threat_score


def generate_event_title(keyword: str, location: str) -> str:
    kw = keyword.lower().strip()
    loc = location.title().strip() if location and location.lower() != "unknown" and location.lower() != "bilinmeyen" else "Genel"
    
    # 1. Terrorist/Security threats
    if any(k in kw for k in ["apo", "öcalan", "pkk", "daeş", "isid", "terör", "saldırı", "patlama", "bomba", "çatışma"]):
        if "apo" in kw or "öcalan" in kw:
            return f"Güvenlik İstihbaratı: Bölücü Terör Propagandası ({loc})"
        if "pkk" in kw or "daeş" in kw or "isid" in kw:
            return f"Terör İzleme: {kw.upper()} Faaliyet Akışı ({loc})"
        if "patlama" in kw or "bomba" in kw:
            return f"Patlama/Bomba İhbarı: {loc}"
        if "saldırı" in kw or "çatışma" in kw:
            return f"Kritik Güvenlik Tehdidi: Silahlı Çatışma / Saldırı ({loc})"
        return f"Güvenlik Alarmı: {kw.title()} ({loc})"
        
    # 2. Natural Disasters / Incidents
    if "deprem" in kw or "sarsıntı" in kw:
        return f"Sismik Aktivite: Deprem İzleme ({loc})"
    if "yangın" in kw or "yangin" in kw:
        return f"Aktif Yangın Müdahale İzleme ({loc})"
    if "sel" in kw or "su baskını" in kw:
        return f"Doğal Afet: Sel ve Taşkın Analizi ({loc})"
        
    # 3. Public/Political Figures or Organizations
    if any(k in kw for k in ["chp", "hüdapar", "hudapar", "demirtaş", "siyaset", "parti"]):
        return f"Siyasi İstihbarat & Medya Akışı ({loc} - {kw.upper()})"
        
    # 4. Social movements
    if any(k in kw for k in ["protesto", "eylem", "miting", "gösteri", "yürüyüş"]):
        return f"Toplumsal Hareketlilik: Protesto/Gösteri İzleme ({loc})"
        
    return f"Taktiksel Olay İzleme: {kw.title()} ({loc})"


def generate_event_title_from_content(keyword: str, location: str, content: str) -> str:
    """Generate a context-aware tactical title based on the actual tweet/news text content.
    Uses Ollama if online, falling back to a smart text heuristic if offline.
    """
    loc = location.title().strip() if location and location.lower() not in ("unknown", "bilinmeyen") else "Genel"
    kw = keyword.lower().strip()
    
    ollama_host = os.getenv("OLLAMA_HOST", "http://host.docker.internal:11434")
    ollama_model = os.getenv("OLLAMA_MODEL", "gemma3:12b-it-q4_K_M")
    
    prompt = (
        f"Sen siber ve askeri istihbarat alanında uzman bir Taktiksel Operasyon Merkezi (TOC) yapay zeka analiz asistanısın. "
        f"Aşağıdaki taktiksel tehdit/olay haberinin içeriğini analiz et ve bu içeriğe göre "
        f"1 cümleyi geçmeyen, son derece profesyonel, ciddi ve askeri/siber istihbarat formatında Türkçe bir olay başlığı üret.\n"
        f"Başlık mutlaka konuyu tam olarak özetlemelidir (Örn: 'Kızılay Meydanında Şüpheli Paket Alarmı', 'Marmara Denizinde Deprem Aktivitesi', 'Bölücü Propaganda Yürüyüşü').\n"
        f"Giriş, açıklama, tırnak işareti, markdown kodu veya ünlem ekleme. Sadece doğrudan başlığı yaz.\n"
        f"Eğer içerikte bir konum geçiyorsa başlığa yansıt. Konum: {loc}\n"
        f"Haber İçeriği: {content}"
    )
    
    try:
        with httpx.Client(timeout=4.0) as client:
            resp = client.post(
                f"{ollama_host}/api/generate",
                json={
                    "model": ollama_model,
                    "prompt": prompt,
                    "stream": False,
                    "options": {
                        "temperature": 0.3,
                        "num_predict": 60
                    }
                }
            )
            if resp.status_code == 200:
                title = resp.json().get("response", "").strip()
                title = title.replace('"', '').replace("'", '').replace("`", "").strip()
                if len(title) > 10 and len(title) < 150:
                    return f"{title} ({loc})" if loc not in title else title
    except Exception as e:
        print(f"Ollama failed to generate contextual event title, falling back to heuristic: {e}")

    # Fallback smart text heuristics based on keyword and content analysis
    txt = content.lower()
    
    # Heuristics based on keyword type
    if "deprem" in kw or "sarsıntı" in kw:
        mag_match = re.search(r'(\d+[\.,]\d+)\s*(büyüklüğünde|mag|mw)', txt)
        if mag_match:
            return f"Sismik Aktivite: {mag_match.group(1)} Büyüklüğünde Deprem İzleme ({loc})"
        return f"Doğal Afet: Sismik Sarsıntı Aktivitesi ({loc})"
        
    if "yangın" in kw or "yangin" in kw:
        if "orman" in txt:
            return f"Acil Durum: Aktif Orman Yangını Müdahalesi ({loc})"
        if "fabrika" in txt or "iş yeri" in txt:
            return f"Sanayi Bölgesi Yangın Müdahale İzleme ({loc})"
        return f"Acil Durum: Yangın Müdahale ve Arama-Kurtarma ({loc})"
        
    if "saldırı" in kw or "çatışma" in kw or "bomba" in kw or "patlama" in kw:
        if "silah" in txt or "çatışma" in txt:
            return f"Taktik Tehdit: Silahlı Çatışma ve Sıcak Temas ({loc})"
        if "bomba" in txt or "patlama" in txt or "patladı" in txt:
            return f"Güvenlik İhbarı: Patlayıcı Düzenek İnfilak Olayı ({loc})"
        return f"Güvenlik Tehdidi: Silahlı/Bombalı Terör Saldırısı İzleme ({loc})"
        
    if "protesto" in kw or "eylem" in kw or "miting" in kw:
        if "polis" in txt or "müdahale" in txt:
            return f"Toplumsal Olay: Emniyet Müdahaleli Protesto Gösterisi ({loc})"
        return f"Toplumsal Hareketlilik: Organize Protesto/Yürüyüş Faaliyeti ({loc})"
        
    if any(k in kw for k in ["apo", "öcalan", "pkk", "daeş", "isid"]):
        if "propaganda" in txt or "eylem" in txt:
            return f"Terör İzleme: Bölücü Terör Örgütü Faaliyeti ({loc})"
        return f"İstihbarat İzleme: BTÖ Terör Tehdit Akışı ({loc})"

    # Generic smart fallback: pull first 5 words of content to make it contextual
    words = [w.strip() for w in content.split() if len(w.strip()) > 1]
    if len(words) >= 4:
        summary_title = " ".join(words[:5]) + "..."
        return f"Taktik İzleme: {summary_title} ({loc})"
        
    return generate_event_title(keyword, location)



# Default Turkish news RSS feeds used when no custom sources are registered
DEFAULT_RSS_FEEDS = [
    ("https://www.haberturk.com/rss/rss_anasayfa.xml", "HaberTürk"),
    ("https://www.hurriyet.com.tr/rss/anasayfa", "Hürriyet"),
    ("https://www.sabah.com.tr/rss/anasayfa.xml", "Sabah"),
    ("https://www.milliyet.com.tr/rss/rssnew/anasayfaRss.xml", "Milliyet"),
    ("https://www.sozcu.com.tr/feed/", "Sözcü"),
    ("https://www.cumhuriyet.com.tr/rss/son_dakika.xml", "Cumhuriyet"),
    ("https://www.trthaber.com/sondakika.rss", "TRT Haber"),
    ("https://www.aa.com.tr/tr/rss/default?cat=guncel", "Anadolu Ajansı"),
    ("https://www.bbc.com/turkce/index.xml", "BBC Türkçe"),
]

def clean_html_text(text: str) -> str:
    if not text:
        return ""
    import re
    # Remove HTML/XML tags
    cleaned = re.sub(r'<[^>]+>', ' ', text)
    # Replace multiple spaces/newlines with a single space
    cleaned = re.sub(r'\s+', ' ', cleaned)
    return cleaned.strip()


def _scrape_rss(url: str, source_name: str, q, limit: int) -> list:
    results = []
    if isinstance(q, (set, list)):
        search_keywords = list(q)
    else:
        search_keywords = [q]
        
    headers = {
        "User-Agent": "Mozilla/5.0 (compatible; TacticalOSINT/1.0)",
        "Accept": "application/rss+xml, application/xml, text/xml, */*",
    }
    try:
        from bs4 import BeautifulSoup
        with httpx.Client(timeout=5.0, follow_redirects=True, headers=headers) as client:
            resp = client.get(url)
            if resp.status_code != 200:
                return results
            soup = BeautifulSoup(resp.text, "xml")
            items = soup.find_all("item")
            for item in items:
                if len(results) >= limit:
                    break
                title = item.find("title")
                desc  = item.find("description")
                link  = item.find("link")
                pub   = item.find("pubDate")

                title_text = title.get_text(strip=True) if title else ""
                desc_text  = desc.get_text(strip=True)  if desc  else ""
                combined   = f"{title_text} {desc_text}".strip()
                combined   = clean_html_text(combined)

                if not combined or (search_keywords and not any(strict_keyword_match(combined, kw) for kw in search_keywords)):
                    continue

                pub_str = pub.get_text(strip=True) if pub else ""
                try:
                    from email.utils import parsedate_to_datetime
                    dt_obj = parsedate_to_datetime(pub_str)
                    dt = format_datetime_iso(dt_obj)
                except Exception:
                    dt_obj = datetime.datetime.now(datetime.timezone.utc)
                    dt = format_datetime_iso(dt_obj)

                # Filter by last 3 days
                three_days_ago = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=3)
                if dt_obj.tzinfo is None:
                    three_days_ago_naive = three_days_ago.replace(tzinfo=None)
                    if dt_obj < three_days_ago_naive:
                        continue
                else:
                    if dt_obj < three_days_ago:
                        continue

                article_url = link.get_text(strip=True) if link else url
                username = source_name.lower().replace(" ", "_").replace("ü", "u").replace("ö", "o").replace("ş", "s").replace("ı", "i").replace("ğ", "g").replace("ç", "c")

                results.append({
                    "username": username.split("/")[0],
                    "display_name": f"📰 {source_name}",
                    "tweet_text": combined[:400],
                    "created_at": dt,
                    "tweet_url": article_url,
                })
    except Exception as e:
        print(f"RSS scrape failed for {url}: {e}")
    return results


def _scrape_website(site_url: str, site_name: str, search_keywords: list, limit: int) -> list:
    is_rss = any(ext in site_url.lower() for ext in [".rss", ".xml", "/rss", "/feed"])
    if is_rss:
        return _scrape_rss(site_url, site_name, search_keywords, limit)
        
    results = []
    headers = {
        "User-Agent": "Mozilla/5.0 (compatible; TacticalOSINT/1.0)",
    }
    try:
        from bs4 import BeautifulSoup
        with httpx.Client(timeout=4.0, follow_redirects=True, headers=headers) as client:
            resp = client.get(site_url)
            if resp.status_code != 200:
                return results
            soup = BeautifulSoup(resp.text, "html.parser")
            for element in soup(["script", "style", "nav", "footer", "header", "aside"]):
                element.decompose()
            
            from urllib.parse import urljoin
            seen_urls = set()
            for a in soup.find_all("a", href=True):
                href = a["href"].strip()
                text = a.get_text(strip=True)
                if len(text) > 15:
                    if not search_keywords or any(strict_keyword_match(text, kw) for kw in search_keywords):
                        abs_url = urljoin(site_url, href)
                        if abs_url not in seen_urls:
                            seen_urls.add(abs_url)
                            username = site_name.lower().replace(" ", "_").replace("ü", "u").replace("ö", "o").replace("ş", "s").replace("ı", "i").replace("ğ", "g").replace("ç", "c")
                            results.append({
                                "username": username.split("/")[0],
                                "display_name": f"📰 {site_name}",
                                "tweet_text": clean_html_text(text)[:400],
                                "created_at": format_datetime_iso(datetime.datetime.now(datetime.timezone.utc)),
                                "tweet_url": abs_url,
                            })
                            if len(results) >= limit:
                                break
    except Exception as e:
        print(f"HTML scrape failed for {site_url}: {e}")
    return results


def scrape_reddit_keyword(keyword: str) -> list[dict]:
    import httpx
    import datetime
    import json
    from urllib.parse import quote
    from bs4 import BeautifulSoup
    
    keyword_clean = keyword.strip()
    if not keyword_clean:
        return []
        
    reddit_url = f"https://www.reddit.com/search/?q={quote(keyword_clean)}&sort=new"
    collector_url = f"http://collector:8080/api/scrape?url={quote(reddit_url)}"
    print(f"[REDDIT] Scraping via Playwright proxy: {reddit_url}")
    
    results = []
    try:
        # Playwright scraping might take some time, set 45.0s timeout
        with httpx.Client(timeout=45.0) as client:
            resp = client.get(collector_url)
            if resp.status_code == 200:
                payload = resp.json()
                if payload.get("status") == "success":
                    html = payload.get("content", "")
                    soup = BeautifulSoup(html, "html.parser")
                    trackers = soup.find_all("search-telemetry-tracker")
                    
                    seen_urls = set()
                    for t in trackers:
                        ctx_str = t.get("data-faceplate-tracking-context")
                        if not ctx_str:
                            continue
                        try:
                            ctx = json.loads(ctx_str)
                            post_info = ctx.get("post")
                            sub_info = ctx.get("subreddit")
                            if not post_info or not sub_info:
                                continue
                                
                            title = post_info.get("title", "")
                            subreddit = sub_info.get("name", "unknown")
                            
                            # Find the permalink inside this tracker
                            a_tag = t.find("a", href=True)
                            permalink = a_tag["href"] if a_tag else ""
                            
                            # Filter: permalink must be a post comment thread
                            if not permalink or "/comments/" not in permalink:
                                continue
                                
                            if permalink in seen_urls:
                                continue
                            seen_urls.add(permalink)
                            
                            if not permalink.startswith("http"):
                                permalink = f"https://www.reddit.com{permalink}"
                                
                            # Retrieve timestamp from timeago element recursively
                            timeago = None
                            curr = t
                            for _ in range(4):
                                if curr:
                                    timeago = curr.find("faceplate-timeago")
                                    if timeago:
                                        break
                                    curr = curr.parent
                                    
                            ts = timeago.get("ts") if timeago else None
                            if ts:
                                # Standardize ISO format
                                try:
                                    ts_clean = ts.replace("+0000", "+00:00")
                                    dt = datetime.datetime.fromisoformat(ts_clean)
                                    dt_str = dt.isoformat()
                                except Exception:
                                    dt_str = datetime.datetime.now(datetime.timezone.utc).isoformat()
                            else:
                                dt_str = datetime.datetime.now(datetime.timezone.utc).isoformat()
                                
                            results.append({
                                "username": f"r/{subreddit}",
                                "display_name": f"Reddit: {title[:80]}...",
                                "tweet_text": title,
                                "created_at": dt_str,
                                "tweet_url": permalink
                            })
                        except Exception as e:
                            pass
                    print(f"[REDDIT] Successfully scraped {len(results)} posts for keyword '{keyword_clean}'")
                else:
                    print(f"[REDDIT] Scraper API error for '{keyword_clean}': {payload.get('message')}")
            else:
                print(f"[REDDIT] Scraper HTTP {resp.status_code} for '{keyword_clean}': {resp.text[:200]}")
    except Exception as e:
        print(f"[REDDIT] Error scraping search results for '{keyword_clean}': {e}")
    return results


def scrape_reddit_subreddit(subreddit: str) -> list[dict]:
    import httpx
    import datetime
    from bs4 import BeautifulSoup
    from urllib.parse import quote
    
    sub_clean = subreddit.strip().replace("r/", "").replace("R/", "")
    if not sub_clean:
        return []
        
    reddit_url = f"https://www.reddit.com/r/{sub_clean}/new/"
    print(f"[REDDIT-SUB] Scraping subreddit feed via Playwright proxy: {reddit_url}")
    
    results = []
    try:
        # Try collector first, then fallback to localhost
        collector_hosts = ["http://collector:8080", "http://localhost:8080"]
        resp = None
        for host in collector_hosts:
            collector_url = f"{host}/api/scrape?url={quote(reddit_url)}"
            try:
                with httpx.Client(timeout=45.0) as client:
                    resp = client.get(collector_url)
                    if resp.status_code == 200:
                        break
            except Exception as conn_err:
                print(f"[REDDIT-SUB] Playwright proxy {host} connection failed: {conn_err}")
                
        if resp and resp.status_code == 200:
            payload = resp.json()
            if payload.get("status") == "success":
                html = payload.get("content", "")
                soup = BeautifulSoup(html, "html.parser")
                posts = soup.find_all("shreddit-post")
                seen_urls = set()
                
                # 3 days ago filter
                three_days_ago = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=3)
                
                for post in posts:
                    permalink = post.get("permalink", "")
                    title = post.get("post-title", "")
                    author = post.get("author", "unknown")
                    created_timestamp = post.get("created-timestamp", "")
                    
                    if not permalink or not title:
                        continue
                        
                    if permalink in seen_urls:
                        continue
                    seen_urls.add(permalink)
                    
                    if not permalink.startswith("http"):
                        permalink = f"https://www.reddit.com{permalink}"
                        
                    dt = None
                    if created_timestamp:
                        try:
                            ts_clean = created_timestamp.replace("+0000", "+00:00")
                            dt = datetime.datetime.fromisoformat(ts_clean)
                        except Exception:
                            pass
                            
                    if not dt:
                        dt = datetime.datetime.now(datetime.timezone.utc)
                        
                    if dt < three_days_ago:
                        continue
                        
                    dt_str = dt.isoformat()
                    
                    results.append({
                        "username": f"r/{sub_clean}",
                        "display_name": f"Reddit: {title[:80]}...",
                        "tweet_text": f"[{author}]: {title}",
                        "created_at": dt_str,
                        "tweet_url": permalink
                    })
                print(f"[REDDIT-SUB] Successfully scraped {len(results)} posts from r/{sub_clean} via Playwright")
            else:
                print(f"[REDDIT-SUB] Playwright proxy returned error: {payload.get('message')}")
        else:
            status_code = resp.status_code if resp else "No Response"
            print(f"[REDDIT-SUB] Scraper HTTP {status_code} for r/{sub_clean}")
    except Exception as e:
        print(f"[REDDIT-SUB] Error scraping subreddit r/{sub_clean} via Playwright: {e}")
    return results


def perform_scrape(q: str, limit: int = 15, db: Session = None, keywords: list = None, limit_total: int = None):
    tweets = []
    
    # Fetch active database watchlists once in the main thread (fully thread-safe!)
    db_wl_keywords = []
    active_watchlists = []
    if db:
        try:
            watchlists = db.query(Watchlist).all()
            db_wl_keywords = [w.keyword for w in watchlists]
            active_watchlists = [{"id": w.id, "keyword": w.keyword} for w in watchlists]
        except Exception as e:
            print(f"Failed to query active watchlists in main thread: {e}")
            
    search_terms = set()
    if keywords:
        for kw in keywords:
            search_terms.add(kw.strip().upper())
    elif q:
        search_terms.add(q.strip().upper())
        
    q_upper = q.strip().upper() if q else ""
    
    if "GENEL" in search_terms or q_upper == "GENEL":
        search_keywords_list = []
    else:
        search_keywords_list = list(search_terms)

    from concurrent.futures import ThreadPoolExecutor, as_completed
    tasks = []
    
    # A. Twitter Scrapers via Playwright Collector Service
    if db:
        try:
            twitter_accounts = db.query(TwitterAccount).all()
            
            def make_twitter_scraper(acc):
                def run():
                    user_lower = acc.username.lower()
                    try:
                        # Call Playwright Node.js Collector microservice inside Docker network
                        collector_url = f"http://collector:8080/api/twitter/{user_lower}"
                        print(f"[TWITTER] Calling Playwright collector service: {collector_url}")
                        
                        # Retrieve credentials dynamically from DB to pass to the collector
                        headers = {}
                        if db:
                            try:
                                creds = db.query(TwitterCredential).order_by(TwitterCredential.created_at.desc()).first()
                                if creds:
                                    headers["X-Twitter-Username"] = creds.username
                                    headers["X-Twitter-Password"] = creds.password
                                    headers["X-Twitter-Email"] = getattr(creds, "email", creds.username) or creds.username
                                    
                                    # Add alternative accounts if present
                                    if getattr(creds, "alt1_username", None) and getattr(creds, "alt1_password", None):
                                        headers["X-Twitter-Alt1-Username"] = creds.alt1_username
                                        headers["X-Twitter-Alt1-Password"] = creds.alt1_password
                                        headers["X-Twitter-Alt1-Email"] = getattr(creds, "alt1_email", creds.alt1_username) or creds.alt1_username
                                        
                                    if getattr(creds, "alt2_username", None) and getattr(creds, "alt2_password", None):
                                        headers["X-Twitter-Alt2-Username"] = creds.alt2_username
                                        headers["X-Twitter-Alt2-Password"] = creds.alt2_password
                                        headers["X-Twitter-Alt2-Email"] = getattr(creds, "alt2_email", creds.alt2_username) or creds.alt2_username
                                        
                                    if getattr(creds, "alt3_username", None) and getattr(creds, "alt3_password", None):
                                        headers["X-Twitter-Alt3-Username"] = creds.alt3_username
                                        headers["X-Twitter-Alt3-Password"] = creds.alt3_password
                                        headers["X-Twitter-Alt3-Email"] = getattr(creds, "alt3_email", creds.alt3_username) or creds.alt3_username
                            except Exception as db_exc:
                                print(f"[TWITTER] Failed to retrieve dynamic credentials: {db_exc}")

                        # Use 300 seconds (5 minutes) timeout to accommodate queued requests in the collector
                        with httpx.Client(timeout=300.0) as client:
                            resp = client.get(collector_url, headers=headers)
                            if resp.status_code == 200:
                                data = resp.json()
                                if data.get("status") == "success":
                                    collector_tweets = data.get("tweets", [])
                                    local_tweets = []
                                    for item in collector_tweets:
                                        combined = item.get("tweetText", "")
                                        matched_term = "GENEL"
                                        if search_keywords_list:
                                            matched_term = None
                                            for term in search_keywords_list:
                                                if strict_keyword_match(combined, term):
                                                    matched_term = term.lower()
                                                    break
                                        
                                        if matched_term:
                                            local_tweets.append({
                                                "username": user_lower,
                                                "display_name": f"🐦 {item.get('displayName', acc.username)}",
                                                "tweet_text": combined[:400],
                                                "created_at": item.get("createdAt"),
                                                "tweet_url": item.get("tweetUrl")
                                            })
                                    
                                    if local_tweets:
                                        print(f"[TWITTER] Playwright success with matching threats for @{acc.username}")
                                        return local_tweets
                                    else:
                                        print(f"[TWITTER] Playwright success for @{acc.username} but 0 threat keywords matched in {len(collector_tweets)} tweets.")
                                        return []
                            
                            print(f"[TWITTER] Collector service responded with error for @{acc.username}: Status {resp.status_code}, Body: {resp.text}")
                    except Exception as exc:
                        print(f"[TWITTER] Playwright collector failed for @{acc.username}: {exc}")
                    # Fallback sweeps are disabled by user request. Only return real data or empty list.
                    print(f"[TWITTER] Playwright collector failed. Fallback disabled, returning empty results.")
                    return []
                return run
                
            for acc in twitter_accounts:
                tasks.append(("twitter", acc.username, make_twitter_scraper(acc)))
        except Exception as tw_err:
            print(f"[TWITTER] Error listing accounts: {tw_err}")

    # B. Website Scrapers
    web_sources = []
    if db:
        try:
            web_sources = db.query(SourceWebsite).all()
        except Exception as web_err:
            print(f"[WEBSITE] Error querying db: {web_err}")
            
    if not web_sources:
        for url, name in DEFAULT_RSS_FEEDS:
            def make_rss_scraper(u, n):
                return lambda: _scrape_website(u, n, search_keywords_list, limit)
            tasks.append(("website", url, make_rss_scraper(url, name)))
    else:
        for site in web_sources:
            def make_custom_scraper(s):
                return lambda: _scrape_website(s.url, s.name or s.url, search_keywords_list, limit)
            tasks.append(("website", site.url, make_custom_scraper(site)))

    # C. Reddit Keyword Scrapers (Removed globally. Only searching inside subreddits now)

    # D. Reddit Subreddit Scrapers
    reddit_subs = []
    if db:
        try:
            reddit_subs = db.query(RedditSubreddit).all()
        except Exception as sub_err:
            print(f"[REDDIT-SUB] Error querying db: {sub_err}")
            
    if reddit_subs:
        for sub in reddit_subs:
            def make_sub_scraper(sname):
                def run_sub():
                    try:
                        results = scrape_reddit_subreddit(sname)
                        local_filtered = []
                        # Filter by search term if active, otherwise use all DB watchlist keywords
                        active_filter_terms = search_keywords_list if search_keywords_list else db_wl_keywords
                        if not active_filter_terms:
                            # If no tracking tags at all, skip
                            return []
                            
                        for item in results:
                            combined = item.get("tweet_text", "")
                            matched_term = None
                            for term in active_filter_terms:
                                if strict_keyword_match(combined, term):
                                    matched_term = term.lower()
                                    break
                            if matched_term:
                                local_filtered.append(item)
                        return local_filtered
                    except Exception as sub_exc:
                        print(f"[REDDIT-SUB] Scraper failed for r/{sname}: {sub_exc}")
                        return []
                return run_sub
            tasks.append(("reddit_sub", sub.name, make_sub_scraper(sub.name)))

    # Shuffle tasks to prevent slow Twitter tasks from starving fast Reddit/Website tasks
    import random
    random.shuffle(tasks)

    if tasks:
        max_workers = min(30, len(tasks))
        with ThreadPoolExecutor(max_workers=max_workers) as executor:
            futures = {executor.submit(task[2]): task for task in tasks}
            for future in as_completed(futures):
                task_type, identifier, _ = futures[future]
                try:
                    res = future.result()
                    if res:
                        # 1. Post-process location and threat for the current batch
                        for t in res:
                            matched_kw = ""
                            if db_wl_keywords:
                                for term in db_wl_keywords:
                                    if strict_keyword_match(t["tweet_text"], term):
                                        matched_kw = term.lower()
                                        break
                            city, region, lat, lng, score = extract_location_and_threat(t["tweet_text"], matched_kw)
                            t["city"] = city
                            t["region"] = region
                            t["district"] = region if region not in ["Merkez", "Genel"] else None
                            t["latitude"] = lat
                            t["longitude"] = lng
                            t["threat_score"] = score

                        tweets.extend(res)

                        # 2. Match and save to DB incrementally for real-time display!
                        if db and active_watchlists and q_upper == "GENEL":
                            new_saved_count = 0
                            for item in res:
                                matching_wls = []
                                for wl in active_watchlists:
                                    if strict_keyword_match(item["tweet_text"], wl["keyword"]):
                                        matching_wls.append(wl)
                                
                                if not matching_wls:
                                    continue
                                    
                                # Check if already in DB
                                exists = db.query(Tweet).filter(Tweet.tweet_url == item["tweet_url"]).first()
                                if not exists:
                                    try:
                                        dt = datetime.datetime.fromisoformat(item["created_at"].replace("Z", "+00:00"))
                                    except Exception:
                                        dt = datetime.datetime.now(datetime.timezone.utc)
                                        
                                    if dt.tzinfo is not None:
                                        dt = dt.astimezone(datetime.timezone.utc).replace(tzinfo=None)
                                        
                                    primary_wl = matching_wls[0]
                                    
                                    try:
                                        with db.begin_nested():
                                            new_tweet = Tweet(
                                                watchlist_id=primary_wl["id"],
                                                username=item["username"],
                                                display_name=item["display_name"],
                                                tweet_text=item["tweet_text"][:400],
                                                created_at=dt,
                                                tweet_url=item["tweet_url"],
                                                city=item["city"],
                                                region=item["region"],
                                                district=item["district"],
                                                latitude=item["latitude"],
                                                longitude=item["longitude"],
                                                threat_score=item.get("threat_score", 50)
                                            )
                                            db.add(new_tweet)
                                            db.flush()
                                            
                                            # ALSO generate alerts in real-time!
                                            check_and_generate_alerts(db, new_tweet, primary_wl["keyword"])
                                            
                                            # Trigger event grouping in real-time
                                            location_key = new_tweet.city or new_tweet.region or "Bilinmeyen"
                                            existing_event = db.query(Event).filter(
                                                Event.keyword == primary_wl["keyword"],
                                                Event.location == location_key
                                            ).first()
                                            
                                            if existing_event:
                                                existing_event.title = generate_event_title_from_content(primary_wl["keyword"], location_key, new_tweet.tweet_text)
                                                existing_event.end_time = dt
                                                existing_event.magnitude += 1
                                                evt_tweet = EventTweet(event_id=existing_event.id, tweet_id=new_tweet.id)
                                                db.add(evt_tweet)
                                            else:
                                                title = generate_event_title_from_content(primary_wl["keyword"], location_key, new_tweet.tweet_text)
                                                new_event = Event(
                                                    title=title,
                                                    keyword=primary_wl["keyword"],
                                                    location=location_key,
                                                    start_time=dt,
                                                    end_time=dt,
                                                    magnitude=1
                                                )
                                                db.add(new_event)
                                                db.flush()
                                                evt_tweet = EventTweet(event_id=new_event.id, tweet_id=new_tweet.id)
                                                db.add(evt_tweet)
                                                
                                        db.commit()
                                        new_saved_count += 1
                                    except Exception as db_err:
                                        print(f"[DB-REALTIME] Error saving incremental tweet: {db_err}")
                            if new_saved_count > 0:
                                print(f"[DB-REALTIME] Committed {new_saved_count} matched threat tweets from @{identifier} instantly!")
                except Exception as e:
                    print(f"[{task_type.upper()}] Parallel worker error for {identifier}: {e}")

    seen_urls = set()
    unique = []
    for t in tweets:
        if t["tweet_url"] not in seen_urls:
            seen_urls.add(t["tweet_url"])
            unique.append(t)
            
    if limit_total is not None:
        tweets = unique[:limit_total]
    else:
        tweets = unique[:limit]

    default_q = list(search_terms)[0] if search_terms else ""
    for t in tweets:
        if "city" in t:
            continue  # Already post-processed in real-time loop!
        matched_kw = default_q
        for term in search_terms:
            if strict_keyword_match(t["tweet_text"], term):
                matched_kw = term.lower()
                break
        city, region, lat, lng, score = extract_location_and_threat(t["tweet_text"], matched_kw)
        t["city"] = city
        t["region"] = region
        t["district"] = region if region not in ["Merkez", "Genel"] else None
        t["latitude"] = lat
        t["longitude"] = lng
        t["threat_score"] = score

    return tweets



def check_text_for_ips_and_generate_alerts(db: Session, text: str, source_type: str, source_id: str | int, location: str | None = None):
    import re
    import os
    import httpx
    
    # regex to extract IPv4 addresses
    ip_pattern = r'\b(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\b'
    ips = re.findall(ip_pattern, text)
    if not ips:
        return
        
    api_key = os.getenv("ABUSEIPDB_API_KEY")
    if not api_key:
        return
        
    unique_ips = list(set(ips))
    for ip in unique_ips:
        # Skip local/private IPs
        if ip.startswith("127.") or ip.startswith("10.") or ip.startswith("192.168.") or ip.startswith("169.254."):
            continue
        if ip.startswith("172."):
            try:
                parts = [int(p) for p in ip.split(".")]
                if len(parts) == 4 and 16 <= parts[1] <= 31:
                    continue
            except Exception:
                pass
                
        # Query AbuseIPDB
        url = "https://api.abuseipdb.com/api/v2/check"
        headers = {
            "Key": api_key,
            "Accept": "application/json"
        }
        params = {
            "ipAddress": ip,
            "maxAgeInDays": "90",
            "verbose": ""
        }
        
        try:
            with httpx.Client(timeout=5.0) as client:
                response = client.get(url, headers=headers, params=params)
                if response.status_code == 200:
                    res_data = response.json().get("data", {})
                    score = res_data.get("abuseConfidenceScore", 0)
                    country = res_data.get("countryCode", "Bilinmiyor")
                    isp = res_data.get("isp", "Bilinmeyen ISP")
                    total_reports = res_data.get("totalReports", 0)
                    
                    if score >= 25:
                        severity = "medium"
                        if score >= 75:
                            severity = "critical"
                        elif score >= 50:
                            severity = "high"
                            
                        # Avoid duplicates
                        existing = db.query(Alert).filter(
                            Alert.rule_type == "suspicious_ip",
                            Alert.title.like(f"%{ip}%")
                        ).first()
                        
                        if not existing:
                            msg_source = f"@{source_id}" if source_type == "Twitter" else f"Telegram Kanalı: {source_id}"
                            alert = Alert(
                                rule_type="suspicious_ip",
                                severity=severity,
                                title=f"Şüpheli IP Tespit Edildi: {ip} (%{score})",
                                message=f"Tehdit akışında şüpheli IP adresi tespit edildi!\nIP: {ip}\nISP: {isp}\nÜlke: {country}\nAbuse Confidence Puanı: %{score}\nToplam Bildirim: {total_reports}\nKaynak: {source_type} ({msg_source})\nMetin: {text[:120]}...",
                                location=location or country,
                                tweet_id=source_id if source_type == "Twitter" and isinstance(source_id, int) else None,
                                status="active"
                            )
                            db.add(alert)
                            db.commit()
                            print(f"[ABUSEIPDB-ALERT] Created suspicious IP alert for {ip} (score: {score}%)")
        except Exception as e:
            print(f"[ABUSEIPDB-ALERT] Error querying AbuseIPDB for {ip}: {e}")


def check_text_for_vt_threats_and_generate_alerts(db: Session, text: str, source_type: str, source_id: str | int, location: str | None = None):
    import re
    import os
    import base64
    import httpx
    
    api_key = os.getenv("VIRUSTOTAL_API_KEY")
    if not api_key:
        return
        
    # 1. Scan for file hashes (MD5, SHA1, SHA256)
    hash_pattern = r'\b([a-fA-F0-9]{64}|[a-fA-F0-9]{40}|[a-fA-F0-9]{32})\b'
    hashes = re.findall(hash_pattern, text)
    if hashes:
        unique_hashes = list(set([h.lower() for h in hashes]))
        for file_hash in unique_hashes:
            url = f"https://www.virustotal.com/api/v3/files/{file_hash}"
            headers = {"x-apikey": api_key}
            try:
                with httpx.Client(timeout=5.0) as client:
                    response = client.get(url, headers=headers)
                    if response.status_code == 200:
                        res_data = response.json().get("data", {})
                        attrs = res_data.get("attributes", {})
                        stats = attrs.get("last_analysis_stats", {})
                        malicious = stats.get("malicious", 0)
                        file_type = attrs.get("type_description", "Bilinmeyen Dosya")
                        name = attrs.get("meaningful_name", "İsimsiz")
                        size = attrs.get("size", 0)
                        
                        if malicious >= 3:
                            severity = "high"
                            if malicious >= 10:
                                severity = "critical"
                                
                            existing = db.query(Alert).filter(
                                Alert.rule_type == "zararli_hash",
                                Alert.title.like(f"%{file_hash}%")
                            ).first()
                            
                            if not existing:
                                msg_source = f"@{source_id}" if source_type == "Twitter" else f"Telegram Kanalı: {source_id}"
                                alert = Alert(
                                    rule_type="zararli_hash",
                                    severity=severity,
                                    title=f"Zararlı Dosya Hash Tespit Edildi: {file_hash[:8]}...",
                                    message=f"Tehdit akışında kötü amaçlı yazılım dosya hash'i tespit edildi!\nHash: {file_hash}\nDosya Adı: {name}\nTür: {file_type}\nBoyut: {size} byte\nVT Tespit Oranı: {malicious} motor zararlı buldu\nKaynak: {source_type} ({msg_source})\nMetin: {text[:120]}...",
                                    location=location or "Siber Uzay",
                                    tweet_id=source_id if source_type == "Twitter" and isinstance(source_id, int) else None,
                                    status="active"
                                )
                                db.add(alert)
                                db.commit()
                                print(f"[VIRUSTOTAL-ALERT] Created malicious hash alert for {file_hash} (malicious: {malicious})")
            except Exception as e:
                print(f"[VIRUSTOTAL-ERROR] Hash lookup failed for {file_hash}: {str(e)}")

    # 2. Scan for URLs / Links
    url_pattern = r'https?://(?:[-\w.]|(?:%[\da-fA-F]{2}))+[^\s]*'
    urls = re.findall(url_pattern, text)
    if urls:
        unique_urls = list(set([u.strip() for u in urls]))
        for link in unique_urls:
            try:
                # Filter out obvious safe links or local routes to save quota
                if "localhost" in link or "127.0.0.1" in link or "twitter.com" in link or "t.me" in link:
                    continue
                url_id = base64.urlsafe_b64encode(link.encode()).decode().strip("=")
                url = f"https://www.virustotal.com/api/v3/urls/{url_id}"
                headers = {"x-apikey": api_key}
                
                with httpx.Client(timeout=5.0) as client:
                    response = client.get(url, headers=headers)
                    if response.status_code == 200:
                        res_data = response.json().get("data", {})
                        attrs = res_data.get("attributes", {})
                        stats = attrs.get("last_analysis_stats", {})
                        malicious = stats.get("malicious", 0)
                        
                        if malicious >= 3:
                            severity = "high"
                            if malicious >= 10:
                                severity = "critical"
                                
                            existing = db.query(Alert).filter(
                                Alert.rule_type == "zararli_link",
                                Alert.title.like(f"%{link[:30]}%")
                            ).first()
                            
                            if not existing:
                                msg_source = f"@{source_id}" if source_type == "Twitter" else f"Telegram Kanalı: {source_id}"
                                alert = Alert(
                                    rule_type="zararli_link",
                                    severity=severity,
                                    title=f"Zararlı Bağlantı Tespit Edildi: {link[:40]}...",
                                    message=f"Tehdit akışında kötü amaçlı/oltalama (phishing) bağlantısı tespit edildi!\nURL: {link}\nVT Tespit Oranı: {malicious} motor zararlı buldu\nKaynak: {source_type} ({msg_source})\nMetin: {text[:120]}...",
                                    location=location or "Siber Uzay",
                                    tweet_id=source_id if source_type == "Twitter" and isinstance(source_id, int) else None,
                                    status="active"
                                )
                                db.add(alert)
                                db.commit()
                                print(f"[VIRUSTOTAL-ALERT] Created malicious URL alert for {link} (malicious: {malicious})")
            except Exception as e:
                print(f"[VIRUSTOTAL-ERROR] URL lookup failed for {link}: {str(e)}")


def check_and_generate_alerts(db: Session, new_tweet: Tweet, keyword: str):
    # Rule 1: threat_score > 15
    if new_tweet.threat_score and new_tweet.threat_score > 15:
        severity = "low"
        if new_tweet.threat_score >= 80:
            severity = "critical"
        elif new_tweet.threat_score >= 50:
            severity = "high"
        elif new_tweet.threat_score >= 30:
            severity = "medium"
        
        # Avoid creating identical alerts for the same tweet
        existing = db.query(Alert).filter(Alert.tweet_id == new_tweet.id, Alert.rule_type == 'threat_score').first()
        if not existing:
            alert = Alert(
                rule_type="threat_score",
                severity=severity,
                title=f"Tehdit Skoru İhlali (%{new_tweet.threat_score})",
                message=f"@{new_tweet.username} kullanıcısından yüksek tehdit skorlu tweet tespit edildi: {new_tweet.tweet_text[:100]}...",
                location=new_tweet.city,
                tweet_id=new_tweet.id,
                status="active"
            )
            db.add(alert)
            db.flush()

    # Rule 1.5: Automatic IP reputation check
    try:
        check_text_for_ips_and_generate_alerts(db, new_tweet.tweet_text, source_type="Twitter", source_id=new_tweet.username, location=new_tweet.city)
    except Exception as ip_err:
        print(f"[ABUSEIPDB-TWEET] Scan error: {ip_err}")

    # Rule 1.6: Automatic VirusTotal domain/URL/hash threat check
    try:
        check_text_for_vt_threats_and_generate_alerts(db, new_tweet.tweet_text, source_type="Twitter", source_id=new_tweet.username, location=new_tweet.city)
    except Exception as vt_err:
        print(f"[VIRUSTOTAL-TWEET] Scan error: {vt_err}")

    # Rule 2: same location 20 tweets in 10 minutes
    if new_tweet.city and new_tweet.city != "Bilinmeyen":
        ten_minutes_ago = new_tweet.created_at - datetime.timedelta(minutes=10)
        tweet_count = db.query(Tweet).filter(
            Tweet.city == new_tweet.city,
            Tweet.created_at >= ten_minutes_ago
        ).count()
        
        if tweet_count >= 20:
            # Let's see if we already have an active surge alert for this city in the last 10 minutes to avoid spamming
            active_surge = db.query(Alert).filter(
                Alert.rule_type == "location_surge",
                Alert.location == new_tweet.city,
                Alert.status == "active",
                Alert.created_at >= ten_minutes_ago
            ).first()
            
            if not active_surge:
                alert = Alert(
                    rule_type="location_surge",
                    severity="critical",
                    title=f"Yoğunluk Alarmı: {new_tweet.city}",
                    message=f"{new_tweet.city} lokasyonunda son 10 dakikada {tweet_count} adet hareketlilik (tweet) tespit edildi.",
                    location=new_tweet.city,
                    tweet_id=new_tweet.id,
                    status="active"
                )
                db.add(alert)
                db.flush()

    # Rule 3: specific keyword combinations
    txt = turkish_lower(new_tweet.tweet_text)
    combos = [
        (["saldırı", "patlama"], "Saldırı & Patlama Kombinasyonu"),
        (["bomba", "şüpheli"], "Bomba & Şüpheli Paket Kombinasyonu"),
        (["yangın", "acil"], "Yangın & Acil Durum Kombinasyonu"),
        (["deprem", "enkaz"], "Deprem & Enkaz Bildirimi"),
        (["protesto", "çatışma"], "Protesto & Çatışma Kombinasyonu")
    ]
    for words, title in combos:
        if all(word in txt for word in words):
            existing = db.query(Alert).filter(Alert.tweet_id == new_tweet.id, Alert.rule_type == "keyword_combo").first()
            if not existing:
                alert = Alert(
                    rule_type="keyword_combo",
                    severity="critical",
                    title=f"Anahtar Kelime Alarmı: {title}",
                    message=f"Tweet içerisinde kritik anahtar kelime kombinasyonu tespit edildi: {', '.join(words)}",
                    location=new_tweet.city,
                    tweet_id=new_tweet.id,
                    status="active"
                )
                db.add(alert)
                db.flush()
                break


scan_lock = threading.Lock()

def scan_watchlists_job():
    if not scan_lock.acquire(blocking=False):
        print("Another threat intelligence sweep is already in progress. Skipping this execution.")
        return
    print(f"[{datetime.datetime.now().isoformat()}] APScheduler executing optimized threat intelligence sweep...")
    db = SessionLocal()
    try:
        watchlists = db.query(Watchlist).all()
        if not watchlists:
            print("No active watchlists found in database. Skipping sweep.")
            return

        # Map to naive dictionaries to avoid ObjectDeletedError during the sweep
        active_watchlists = [{"id": w.id, "keyword": w.keyword} for w in watchlists]
        all_wl_keywords = [w["keyword"] for w in active_watchlists]
        
        # 1. Execute a single global scrape sweep across all followed websites and Twitter accounts
        print(f"Executing parallel global scrape sweep for {len(all_wl_keywords)} active tags...")
        scraped_items = perform_scrape("GENEL", limit=15, db=db, limit_total=9999)
        
        new_tweets_count = 0
        # 2. Filter and match all collected items in-memory against active tags
        for item in scraped_items:
            matching_wls = []
            for wl in active_watchlists:
                if strict_keyword_match(item["tweet_text"], wl["keyword"]):
                    matching_wls.append(wl)
            
            # Skip if the article / tweet does not match any watch tag
            if not matching_wls:
                continue

            # Since tweet_url has a UNIQUE constraint in the DB, only save the first keyword match
            exists = db.query(Tweet).filter(Tweet.tweet_url == item["tweet_url"]).first()
            if not exists:
                # Parse timestamp
                try:
                    dt = datetime.datetime.fromisoformat(item["created_at"].replace("Z", "+00:00"))
                except Exception:
                    dt = datetime.datetime.now(datetime.timezone.utc)

                if dt.tzinfo is not None:
                    dt = dt.astimezone(datetime.timezone.utc).replace(tzinfo=None)

                primary_wl = matching_wls[0]

                try:
                    with db.begin_nested():
                        new_tweet = Tweet(
                            watchlist_id=primary_wl["id"],
                            username=item["username"],
                            display_name=item["display_name"],
                            tweet_text=item["tweet_text"],
                            created_at=dt,
                            tweet_url=item["tweet_url"],
                            city=item.get("city"),
                            region=item.get("region"),
                            district=item.get("district"),
                            latitude=item.get("latitude"),
                            longitude=item.get("longitude"),
                            threat_score=item.get("threat_score", 50)
                        )
                        db.add(new_tweet)
                        db.flush()  # Obtain ID for links

                        # ---------- Entity Extraction ----------
                        ents = extract_entities(new_tweet.tweet_text)
                        seen_links = set()
                        for name, ent_type in ents:
                            norm_name = name.lower()
                            entity = db.query(Entity).filter(Entity.name == norm_name).first()
                            if not entity:
                                entity = Entity(name=norm_name, type=ent_type, frequency=1)
                                db.add(entity)
                                db.flush()
                            else:
                                entity.frequency += 1
                            link_key = (new_tweet.id, entity.id)
                            if link_key not in seen_links:
                                seen_links.add(link_key)
                                db.add(TweetEntity(tweet_id=new_tweet.id, entity_id=entity.id))

                        # ---------- Event Correlation ----------
                        location_key = new_tweet.city or new_tweet.region or "unknown"
                        hour_bucket = new_tweet.created_at.replace(minute=0, second=0, microsecond=0)
                        existing_event = db.query(Event).filter(
                            Event.keyword == primary_wl["keyword"],
                            Event.location == location_key,
                            Event.end_time >= hour_bucket
                        ).order_by(Event.end_time.desc()).first()
                        if existing_event:
                            existing_event.end_time = new_tweet.created_at
                            existing_event.magnitude += 1
                            existing_event.title = generate_event_title_from_content(primary_wl["keyword"], location_key, new_tweet.tweet_text)
                            db.add(EventTweet(event_id=existing_event.id, tweet_id=new_tweet.id))
                        else:
                            title = generate_event_title_from_content(primary_wl["keyword"], location_key, new_tweet.tweet_text)
                            start = new_tweet.created_at
                            new_event = Event(
                                title=title,
                                keyword=primary_wl["keyword"],
                                location=location_key,
                                start_time=start,
                                end_time=start,
                                magnitude=1,
                            )
                            db.add(new_event)
                            db.flush()
                            db.add(EventTweet(event_id=new_event.id, tweet_id=new_tweet.id))

                        # Evaluate alerts for the new tweet
                        check_and_generate_alerts(db, new_tweet, primary_wl["keyword"])
                        new_tweets_count += 1
                except Exception as item_err:
                    print(f"Skipping threat entry insertion due to savepoint rollback: {item_err}")
            
        try:
            db.commit()
            print("Committed all new threats successfully.")
        except Exception as commit_err:
            print(f"Failed to commit threats: {commit_err}")
            db.rollback()
            
        print(f"Threat sweep completed successfully. Committed {new_tweets_count} new entries to database.")
    except Exception as e:
        print(f"Error in scan_watchlists_job execution: {e}")
        db.rollback()
    finally:
        db.close()
        scan_lock.release()


def init_default_watchlists():
    db = SessionLocal()
    try:
        count = db.query(Watchlist).count()
        if count == 0:
            defaults = ["DEPREM", "YANGIN", "SALDIRI", "PROTESTO", "TERÖR"]
            for kw in defaults:
                db.add(Watchlist(keyword=kw))
            db.commit()
            print(f"Database initialized. Seeded default watch tags: {defaults}")
    except Exception as e:
        print(f"Error seeding default watchlists: {e}")
        db.rollback()
    finally:
        db.close()


def init_default_subreddits():
    db = SessionLocal()
    try:
        count = db.query(RedditSubreddit).count()
        if count == 0:
            defaults = ["Turkey", "Turkiye", "haberler", "SiberGuvenlik"]
            for sub in defaults:
                db.add(RedditSubreddit(name=sub))
            db.commit()
            print(f"Database initialized. Seeded default subreddits: {defaults}")
    except Exception as e:
        print(f"Error seeding default subreddits: {e}")
        db.rollback()
    finally:
        db.close()



# Scheduler instance and dynamic scan configuration
CURRENT_SCAN_INTERVAL = 5
scheduler = BackgroundScheduler()

@app.on_event("startup")
async def startup_event():
    # 1. Create DB tables
    try:
        # Create standard system models
        Base.metadata.create_all(bind=engine)
        
        # Create Telegram specific models cleanly
        from telegram.models import Base as TelegramBase
        TelegramBase.metadata.create_all(bind=engine)
        
        print("SQLAlchemy Base created all tables successfully.")
    except Exception as e:
        print(f"Error creating database tables: {e}")
        
    # Proactively check and add missing columns for geo-intelligence features
    try:
        with engine.connect() as conn:
            for col, col_type in [
                ("city", "VARCHAR(100)"),
                ("region", "VARCHAR(100)"),
                ("district", "VARCHAR(100)"),
                ("latitude", "DOUBLE PRECISION"),
                ("longitude", "DOUBLE PRECISION"),
                ("threat_score", "INTEGER")
            ]:
                try:
                    # Use IF NOT EXISTS in PostgreSQL to avoid failing transactions when columns exist
                    conn.execute(text(f"ALTER TABLE tweets ADD COLUMN IF NOT EXISTS {col} {col_type}"))
                    conn.commit()
                    print(f"Migration: Checked/Added column {col} to tweets table.")
                except Exception as ex:
                    print(f"Migration error for {col}: {ex}")
                    # Proactively roll back failed transaction block to ensure subsequent commands succeed
                    try:
                        conn.rollback()
                    except Exception:
                        pass

            try:
                conn.execute(text("ALTER TABLE twitter_credentials ADD COLUMN IF NOT EXISTS email VARCHAR(255)"))
                conn.commit()
                print("Migration: Checked/Added column email to twitter_credentials table.")
            except Exception as ex:
                print(f"Migration error for email in twitter_credentials: {ex}")
                try:
                    conn.rollback()
                except Exception:
                    pass

            alt_cols = [
                "alt1_username", "alt1_password", "alt1_email",
                "alt2_username", "alt2_password", "alt2_email",
                "alt3_username", "alt3_password", "alt3_email"
            ]
            for col in alt_cols:
                try:
                    conn.execute(text(f"ALTER TABLE twitter_credentials ADD COLUMN IF NOT EXISTS {col} VARCHAR(255)"))
                    conn.commit()
                    print(f"Migration: Checked/Added column {col} to twitter_credentials table.")
                except Exception as ex:
                    print(f"Migration error for {col} in twitter_credentials: {ex}")
                    try:
                        conn.rollback()
                    except Exception:
                        pass
    except Exception as e:
        print(f"Error executing database migrations: {e}")
        
    # 1b. Purge legacy mock data for a clean slate
    try:
        db = SessionLocal()
        db.execute(text("TRUNCATE TABLE event_tweets, events, tweet_entities, entities, alerts, tweets CASCADE;"))
        db.commit()
        print("Database startup purge executed: cleaned all legacy threat, event, alert, and entity data.")
    except Exception as e:
        print(f"Error executing database startup purge: {e}")
        if 'db' in locals():
            db.rollback()
    finally:
        if 'db' in locals():
            db.close()

    # 2. Seed default watchlists
    init_default_watchlists()

    # 2a. Seed default Reddit subreddits
    init_default_subreddits()

    # 2b. Seed Twitter credentials from .env
    try:
        twitter_email = os.getenv("TWITTER_EMAIL")
        twitter_username = os.getenv("TWITTER_USERNAME")
        twitter_password = os.getenv("TWITTER_PASSWORD")
        
        is_placeholder = (
            not twitter_email or not twitter_username or not twitter_password or
            "example.com" in twitter_email or
            "your_email" in twitter_email or
            "your-twitter" in twitter_email or
            "your_username" in twitter_username or
            "your_password" in twitter_password
        )
        
        if not is_placeholder:
            db_session = SessionLocal()
            try:
                existing = db_session.query(TwitterCredential).first()
                if not existing:
                    print(f"Auto-seeding Twitter credentials for: {twitter_username}")
                    db_session.execute(text("TRUNCATE TABLE twitter_credentials CASCADE;"))
                    db_session.commit()
                    
                    new_creds = TwitterCredential(
                        username=twitter_username,
                        password=twitter_password,
                        email=twitter_email
                    )
                    db_session.add(new_creds)
                    db_session.commit()
                    print("Successfully seeded Twitter credentials from environment.")
                else:
                    # Update credentials if they differ from .env to keep them synced
                    if (existing.username != twitter_username or 
                        existing.password != twitter_password or 
                        (hasattr(existing, 'email') and existing.email != twitter_email)):
                        print("Updating Twitter credentials from environment sync...")
                        existing.username = twitter_username
                        existing.password = twitter_password
                        existing.email = twitter_email
                        db_session.commit()
                        print("Successfully updated Twitter credentials from environment.")
            except Exception as e:
                print(f"Error seeding Twitter credentials to database: {e}")
                db_session.rollback()
            finally:
                db_session.close()
        else:
            print("Twitter credentials in environment are placeholders or not set. Skipping auto-seeding.")
    except Exception as e:
        print(f"Error checking Twitter credentials environment: {e}")
    
    # 2b. Retroactively migrate existing event titles in the database to be professional
    try:
        db = SessionLocal()
        events = db.query(Event).all()
        migrated_count = 0
        for ev in events:
            new_title = generate_event_title(ev.keyword, ev.location)
            if ev.title != new_title:
                ev.title = new_title
                migrated_count += 1
        if migrated_count > 0:
            db.commit()
            print(f"Database Migration: Professionalized {migrated_count} existing event titles.")
    except Exception as e:
        print(f"Error migrating event titles: {e}")
    finally:
        db.close()
    
    # 3. Add scheduler job and start it (runs every 5 minutes by default)
    scheduler.add_job(scan_watchlists_job, 'interval', minutes=CURRENT_SCAN_INTERVAL, id='watchlist_scanner', max_instances=5)
    scheduler.start()
    print(f"Background Threat Scanning Scheduler started successfully (Interval: {CURRENT_SCAN_INTERVAL}m).")
    
    # Proactively run initial scan at startup to immediately populate database threat tweets
    scheduler.add_job(scan_watchlists_job, 'date', run_date=datetime.datetime.now())

    # 4. Start Telegram Real-time Workers
    try:
        await telegram_consumer.start()
        await telegram_worker.start()
        print("Telegram Worker and Consumer processes started successfully.")
    except Exception as tg_ex:
        print(f"Failed to start Telegram background components: {tg_ex}")

@app.on_event("shutdown")
async def shutdown_event():
    scheduler.shutdown()
    print("Background Threat Scanning Scheduler stopped successfully.")
    try:
        await telegram_worker.stop()
        await telegram_consumer.stop()
        print("Telegram background processes stopped successfully.")
    except Exception as tg_ex:
        print(f"Failed to cleanly shutdown Telegram components: {tg_ex}")


@app.get("/api/search")
async def search(q: str = Query(None, description="Query keyword to search"), db: Session = Depends(get_db)):
    from concurrent.futures import ThreadPoolExecutor
    loop = asyncio.get_event_loop()
    with ThreadPoolExecutor(max_workers=1) as pool:
        try:
            # If q is not specified or special, fetch all watchlist keywords
            keywords = None
            if not q or q.strip() == "" or q.strip() == "_watchlist":
                watchlists = db.query(Watchlist).all()
                if not watchlists:
                    return {
                        "status": "success",
                        "count": 0,
                        "results": []
                    }
                keywords = [w.keyword for w in watchlists]
                q = "_watchlist"

            # Execute scraping in a separate thread to avoid blocking the FastAPI event loop,
            # and enforce a 15-second timeout using asyncio.wait_for.
            results = await asyncio.wait_for(
                loop.run_in_executor(pool, lambda: perform_scrape(q, limit=15, db=db, keywords=keywords)),
                timeout=15.0
            )
            return {
                "status": "success",
                "count": len(results),
                "results": results
            }
        except asyncio.TimeoutError:
            return {
                "status": "timeout",
                "count": 0,
                "results": []
            }
        except Exception as e:
            return {
                "status": "error",
                "count": 0,
                "results": [],
                "detail": str(e)
            }

# ---------------------------------------------------------------------------
# Additional API Endpoints for Entity & Event Views
# ---------------------------------------------------------------------------

@app.get("/api/tweet/{tweet_id}")
def get_tweet_detail(tweet_id: int, db: Session = Depends(get_db)):
    tweet = db.query(Tweet).filter(Tweet.id == tweet_id).first()
    if not tweet:
        raise HTTPException(status_code=404, detail="Tweet not found")
    # Fetch linked entities
    entity_links = db.query(TweetEntity).filter(TweetEntity.tweet_id == tweet.id).all()
    entities = []
    for link in entity_links:
        ent = db.query(Entity).filter(Entity.id == link.entity_id).first()
        if ent:
            entities.append({"name": ent.name, "type": ent.type, "frequency": ent.frequency})
    return {
        "tweet": {
            "id": tweet.id,
            "username": tweet.username,
            "display_name": tweet.display_name,
            "tweet_text": tweet.tweet_text,
            "created_at": format_datetime_iso(tweet.created_at),
            "tweet_url": tweet.tweet_url,
            "city": tweet.city,
            "region": tweet.region,
            "district": tweet.district,
            "latitude": tweet.latitude,
            "longitude": tweet.longitude,
            "threat_score": tweet.threat_score,
        },
        "entities": entities,
    }

@app.get("/api/events")
def list_events(limit: int = 50, db: Session = Depends(get_db)):
    events = db.query(Event).order_by(Event.end_time.desc()).limit(limit).all()
    result = []
    for ev in events:
        tweet_count = db.query(EventTweet).filter(EventTweet.event_id == ev.id).count()
        result.append({
            "id": ev.id,
            "title": ev.title,
            "keyword": ev.keyword,
            "location": ev.location,
            "start_time": format_datetime_iso(ev.start_time),
            "end_time": format_datetime_iso(ev.end_time),
            "magnitude": ev.magnitude,
            "tweet_count": tweet_count,
        })
    return result

@app.get("/api/event/{event_id}")
def get_event_detail(event_id: int, db: Session = Depends(get_db)):
    ev = db.query(Event).filter(Event.id == event_id).first()
    if not ev:
        raise HTTPException(status_code=404, detail="Event not found")
    tweet_links = db.query(EventTweet).filter(EventTweet.event_id == ev.id).all()
    tweets = []
    for link in tweet_links:
        tw = db.query(Tweet).filter(Tweet.id == link.tweet_id).first()
        if tw:
            tweets.append({
                "id": tw.id,
                "username": tw.username,
                "display_name": tw.display_name,
                "tweet_text": tw.tweet_text,
                "created_at": format_datetime_iso(tw.created_at),
                "tweet_url": tw.tweet_url,
                "city": tw.city,
                "region": tw.region,
                "district": tw.district,
                "latitude": tw.latitude,
                "longitude": tw.longitude,
                "threat_score": tw.threat_score,
            })
    return {
        "event": {
            "id": ev.id,
            "title": ev.title,
            "keyword": ev.keyword,
            "location": ev.location,
            "start_time": format_datetime_iso(ev.start_time),
            "end_time": format_datetime_iso(ev.end_time),
            "magnitude": ev.magnitude,
        },
        "tweets": tweets,
    }
# ---------------------------------------------------------------------------
# Watchlist (Watch Tags) Management API Endpoints
# ---------------------------------------------------------------------------

@app.get("/api/watchlist")
def get_watchlist(db: Session = Depends(get_db)):
    return db.query(Watchlist).order_by(Watchlist.created_at.asc()).all()

@app.post("/api/watchlist")
def create_watchlist(item: WatchlistCreate, db: Session = Depends(get_db)):
    kw = item.keyword.strip().upper()
    if not kw:
        raise HTTPException(status_code=400, detail="Etiket boş olamaz")
    
    exists = db.query(Watchlist).filter(Watchlist.keyword == kw).first()
    if exists:
        return exists
        
    new_wl = Watchlist(keyword=kw)
    db.add(new_wl)
    db.commit()
    db.refresh(new_wl)
    
    scheduler.add_job(scan_watchlists_job, 'date', run_date=datetime.datetime.now())
    return new_wl

@app.post("/api/watchlist/bulk")
def create_watchlist_bulk(item: WatchlistBulkCreate, db: Session = Depends(get_db)):
    added_keywords = []
    for raw_kw in item.keywords:
        kw = raw_kw.strip().upper()
        if not kw:
            continue
        exists = db.query(Watchlist).filter(Watchlist.keyword == kw).first()
        if not exists:
            new_wl = Watchlist(keyword=kw)
            db.add(new_wl)
            added_keywords.append(kw)
            
    if added_keywords:
        db.commit()
        scheduler.add_job(scan_watchlists_job, 'date', run_date=datetime.datetime.now())
        
    return {"status": "bulk tags processed", "added": added_keywords}

@app.delete("/api/watchlist/{id}")
def delete_watchlist(id: int, db: Session = Depends(get_db)):
    wl = db.query(Watchlist).filter(Watchlist.id == id).first()
    if not wl:
        raise HTTPException(status_code=404, detail="Etiket bulunamadı")
    db.delete(wl)
    db.commit()
    return {"status": "deleted", "id": id}


# ---------------------------------------------------------------------------
# Custom Website Management API Endpoints
# ---------------------------------------------------------------------------

@app.get("/api/websites")
def get_websites(db: Session = Depends(get_db)):
    return db.query(SourceWebsite).order_by(SourceWebsite.created_at.asc()).all()

@app.post("/api/websites")
def create_website(item: SourceWebsiteCreate, db: Session = Depends(get_db)):
    url = item.url.strip()
    name = item.name.strip() if item.name else ""
    if not url:
        raise HTTPException(status_code=400, detail="Web site adresi boş olamaz")
        
    exists = db.query(SourceWebsite).filter(SourceWebsite.url == url).first()
    if exists:
        if name:
            exists.name = name
            db.commit()
            db.refresh(exists)
        return exists
        
    new_site = SourceWebsite(url=url, name=name or url)
    db.add(new_site)
    db.commit()
    db.refresh(new_site)
    return new_site

@app.delete("/api/websites/{id}")
def delete_website(id: int, db: Session = Depends(get_db)):
    site = db.query(SourceWebsite).filter(SourceWebsite.id == id).first()
    if not site:
        raise HTTPException(status_code=404, detail="Web sitesi bulunamadı")
    db.delete(site)
    db.commit()
    return {"status": "deleted", "id": id}

@app.post("/api/websites/opml")
def upload_opml(file: UploadFile = File(...), db: Session = Depends(get_db)):
    # Limit file size to 5MB
    MAX_FILE_SIZE = 5 * 1024 * 1024
    try:
        file_content = file.file.read()
        if len(file_content) > MAX_FILE_SIZE:
            raise HTTPException(status_code=400, detail="Dosya boyutu 5MB'dan büyük olamaz.")
        
        # Parse XML
        root = ET.fromstring(file_content)
        
        added_sites = []
        for outline in root.iter('outline'):
            xml_url = outline.get('xmlUrl')
            if xml_url:
                url = xml_url.strip()
                name = outline.get('title') or outline.get('text') or url
                name = name.strip()
                
                # Check duplicate
                exists = db.query(SourceWebsite).filter(SourceWebsite.url == url).first()
                if not exists:
                    new_site = SourceWebsite(url=url, name=name)
                    db.add(new_site)
                    added_sites.append({"name": name, "url": url})
        
        if added_sites:
            db.commit()
            
        return {
            "status": "success",
            "message": f"{len(added_sites)} adet RSS adresi OPML dosyasından başarıyla içe aktarıldı.",
            "added": added_sites
        }
    except HTTPException as he:
        raise he
    except ET.ParseError:
        raise HTTPException(status_code=400, detail="Geçersiz OPML/XML dosya formatı.")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"OPML içe aktarma hatası: {str(e)}")


# ---------------------------------------------------------------------------
# Reddit Subreddit Management API Endpoints
# ---------------------------------------------------------------------------

@app.get("/api/reddit/subreddits")
def get_reddit_subreddits(db: Session = Depends(get_db)):
    return db.query(RedditSubreddit).order_by(RedditSubreddit.created_at.asc()).all()

@app.post("/api/reddit/subreddits")
def create_reddit_subreddit(item: RedditSubredditCreate, db: Session = Depends(get_db)):
    name = item.name.strip().replace("r/", "").replace("R/", "")
    if not name:
        raise HTTPException(status_code=400, detail="Subreddit adı boş olamaz")
    
    exists = db.query(RedditSubreddit).filter(RedditSubreddit.name == name).first()
    if exists:
        return exists
        
    new_sub = RedditSubreddit(name=name)
    db.add(new_sub)
    db.commit()
    db.refresh(new_sub)
    return new_sub

@app.delete("/api/reddit/subreddits/{id}")
def delete_reddit_subreddit(id: int, db: Session = Depends(get_db)):
    sub = db.query(RedditSubreddit).filter(RedditSubreddit.id == id).first()
    if not sub:
        raise HTTPException(status_code=404, detail="Subreddit bulunamadı")
    db.delete(sub)
    db.commit()
    return {"status": "deleted", "id": id}


@app.get("/api/reddit/feed")
def get_reddit_feed(force: bool = False, db: Session = Depends(get_db)):
    """
    Fetches fresh posts from all registered subreddits via Playwright proxy.
    - In-memory cache with 10-minute TTL to avoid unnecessary browser launches
    - Parallel requests with ThreadPoolExecutor to drastically speed up feed updates
    - Robust fallback for development and Docker environments
    - Support for `force=True` to completely bypass cache and perform a live refresh
    """
    import httpx
    import datetime
    import time
    from bs4 import BeautifulSoup
    from urllib.parse import quote
    import concurrent.futures

    # ── In-memory cache (module-level) ───────────────────────────────────
    cache = getattr(get_reddit_feed, "_cache", None)
    cache_time = getattr(get_reddit_feed, "_cache_time", 0)
    CACHE_TTL = 10 * 60  # 10 minutes

    now_ts = time.time()
    if not force and cache is not None and (now_ts - cache_time) < CACHE_TTL:
        print(f"[REDDIT-FEED] Serving {len(cache)} cached posts (age: {int(now_ts - cache_time)}s)")
        return cache

    subreddits = db.query(RedditSubreddit).all()
    if not subreddits:
        return []

    three_days_ago = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=3)

    def fetch_sub(sub_name: str) -> list:
        sub_clean = sub_name.strip().replace("r/", "").replace("R/", "")
        reddit_url = f"https://www.reddit.com/r/{sub_clean}/new/"
        posts = []
        try:
            # Try collector first, then fallback to localhost
            collector_hosts = ["http://collector:8080", "http://localhost:8080"]
            resp = None
            for host in collector_hosts:
                collector_url = f"{host}/api/scrape?url={quote(reddit_url)}"
                try:
                    with httpx.Client(timeout=45.0) as client:
                        resp = client.get(collector_url)
                        if resp.status_code == 200:
                            break
                except Exception as conn_err:
                    print(f"[REDDIT-FEED] Playwright proxy {host} connection failed for r/{sub_clean}: {conn_err}")

            if resp and resp.status_code == 200:
                payload = resp.json()
                if payload.get("status") == "success":
                    html = payload.get("content", "")
                    soup = BeautifulSoup(html, "html.parser")
                    shreddit_posts = soup.find_all("shreddit-post")
                    seen = set()

                    for post in shreddit_posts:
                        permalink = post.get("permalink", "")
                        title = post.get("post-title", "")
                        author = post.get("author", "unknown")
                        created_timestamp = post.get("created-timestamp", "")

                        if not title or not permalink or permalink in seen:
                            continue
                        seen.add(permalink)

                        if not permalink.startswith("http"):
                            permalink = f"https://www.reddit.com{permalink}"

                        dt = None
                        if created_timestamp:
                            try:
                                ts_clean = created_timestamp.replace("+0000", "+00:00")
                                dt = datetime.datetime.fromisoformat(ts_clean)
                            except Exception:
                                pass
                        if not dt:
                            dt = datetime.datetime.now(datetime.timezone.utc)

                        if dt < three_days_ago:
                            continue

                        # Extract media elements (görsel linklerini çek)
                        media_list = []
                        content_href = post.get("content-href", "")
                        post_type = post.get("post-type", "")

                        is_image_url = False
                        if content_href:
                            lower_url = content_href.lower()
                            if any(lower_url.endswith(ext) for ext in [".jpg", ".jpeg", ".png", ".gif", ".webp"]):
                                is_image_url = True

                        if post_type == "image" or is_image_url:
                            if content_href and content_href not in [m["path"] for m in media_list]:
                                media_list.append({"type": "photo", "path": content_href})

                        for img in post.find_all("img", src=True):
                            src = img["src"]
                            if "avatar" in src or "icon" in src or "emoji" in src:
                                continue
                            if src.startswith("http") and src not in [m["path"] for m in media_list]:
                                media_list.append({"type": "photo", "path": src})

                        # Limit to max 4 images to match Telegram album scale
                        media_list = media_list[:4]

                        posts.append({
                            "username": f"r/{sub_clean}",
                            "display_name": f"Reddit • r/{sub_clean}",
                            "tweet_text": f"[{author}] {title}",
                            "title": title,
                            "author": author,
                            "created_at": dt.isoformat(),
                            "tweet_url": permalink,
                            "subreddit": sub_clean,
                            "threat_score": 30,
                            "city": "Bilinmeyen",
                            "region": "Genel",
                            "latitude": None,
                            "longitude": None,
                            "is_telegram": False,
                            "media_list": media_list,
                        })
                    print(f"[REDDIT-FEED] r/{sub_clean}: {len(posts)} posts fetched via Playwright")
                else:
                    print(f"[REDDIT-FEED] Playwright proxy returned error for r/{sub_clean}: {payload.get('message')}")
            else:
                status_code = resp.status_code if resp else "No Response"
                print(f"[REDDIT-FEED] Scraper HTTP {status_code} for r/{sub_clean}")
        except Exception as e:
            print(f"[REDDIT-FEED] Error fetching r/{sub_clean} via Playwright: {e}")
        return posts

    # Parallel requests with 4 workers to respect the collector semaphore
    all_posts = []
    def fetch_sub_wrapper(sub_name: str):
        try:
            return fetch_sub(sub_name)
        except Exception as e:
            print(f"[REDDIT-FEED] Parallel fetch failed for r/{sub_name}: {e}")
            return []

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
        futures = {executor.submit(fetch_sub_wrapper, sub.name): sub.name for sub in subreddits}
        for future in concurrent.futures.as_completed(futures):
            sub_name = futures[future]
            try:
                res = future.result()
                all_posts.extend(res)
            except Exception as e:
                print(f"[REDDIT-FEED] Future execution error for r/{sub_name}: {e}")

    # Sort newest-first and cache the result
    all_posts.sort(key=lambda x: x.get("created_at", ""), reverse=True)
    result = all_posts[:200]

    # Store in function-level cache
    get_reddit_feed._cache = result
    get_reddit_feed._cache_time = time.time()

    print(f"[REDDIT-FEED] Cache updated: {len(result)} total posts from {len(subreddits)} subreddits")
    return result


# -------------------------------------------------------------------------------------------
# Twitter Accounts & Credentials Management API Endpoints
# ---------------------------------------------------------------------------


@app.get("/api/twitter/accounts")
def get_twitter_accounts(db: Session = Depends(get_db)):
    return db.query(TwitterAccount).order_by(TwitterAccount.created_at.asc()).all()

@app.post("/api/twitter/accounts")
def create_twitter_account(item: TwitterAccountCreate, db: Session = Depends(get_db)):
    username = item.username.strip().replace("@", "")
    if not username:
        raise HTTPException(status_code=400, detail="Kullanıcı adı boş olamaz")
    
    exists = db.query(TwitterAccount).filter(TwitterAccount.username == username).first()
    if exists:
        return exists
        
    new_acc = TwitterAccount(username=username)
    db.add(new_acc)
    db.commit()
    db.refresh(new_acc)
    return new_acc

@app.delete("/api/twitter/accounts/{id}")
def delete_twitter_account(id: int, db: Session = Depends(get_db)):
    acc = db.query(TwitterAccount).filter(TwitterAccount.id == id).first()
    if not acc:
        raise HTTPException(status_code=404, detail="Kullanıcı adı bulunamadı")
    db.delete(acc)
    db.commit()
    return {"status": "deleted", "id": id}

@app.get("/api/twitter/credentials")
def get_twitter_credentials(db: Session = Depends(get_db)):
    creds = db.query(TwitterCredential).order_by(TwitterCredential.created_at.desc()).first()
    if not creds:
        return {"configured": False}
        
    throttle_status = {}
    try:
        # Check collector's memory status to retrieve real-time account throttle state
        with httpx.Client(timeout=2.0) as client:
            resp = client.get("http://collector:8080/api/twitter/status")
            if resp.status_code == 200:
                throttle_status = resp.json()
    except Exception as e:
        print(f"[TWITTER] Failed to retrieve throttle status from collector: {e}")

    def get_account_status(username: str) -> dict:
        if not username:
            return {"throttled": False}
        u_lower = username.lower().strip()
        info = throttle_status.get(u_lower)
        if info and info.get("throttled"):
            return {
                "throttled": True,
                "message": info.get("message", "Twitter kısıtlaması aktif.")
            }
        return {"throttled": False}

    status_main = get_account_status(creds.username)
    status_alt1 = get_account_status(creds.alt1_username)
    status_alt2 = get_account_status(creds.alt2_username)
    status_alt3 = get_account_status(creds.alt3_username)

    return {
        "configured": True,
        "username": creds.username,
        "email": getattr(creds, "email", "") or "",
        "password": "*" * len(creds.password) if creds.password else "",
        "throttled": status_main.get("throttled", False),
        "throttle_message": status_main.get("message", ""),
        
        "alt1_username": getattr(creds, "alt1_username", "") or "",
        "alt1_email": getattr(creds, "alt1_email", "") or "",
        "alt1_password": "*" * len(creds.alt1_password) if getattr(creds, "alt1_password", None) else "",
        "alt1_throttled": status_alt1.get("throttled", False),
        "alt1_throttle_message": status_alt1.get("message", ""),
        
        "alt2_username": getattr(creds, "alt2_username", "") or "",
        "alt2_email": getattr(creds, "alt2_email", "") or "",
        "alt2_password": "*" * len(creds.alt2_password) if getattr(creds, "alt2_password", None) else "",
        "alt2_throttled": status_alt2.get("throttled", False),
        "alt2_throttle_message": status_alt2.get("message", ""),
        
        "alt3_username": getattr(creds, "alt3_username", "") or "",
        "alt3_email": getattr(creds, "alt3_email", "") or "",
        "alt3_password": "*" * len(creds.alt3_password) if getattr(creds, "alt3_password", None) else "",
        "alt3_throttled": status_alt3.get("throttled", False),
        "alt3_throttle_message": status_alt3.get("message", "")
    }

@app.post("/api/twitter/credentials")
def store_twitter_credentials(item: TwitterCredentialCreate, db: Session = Depends(get_db)):
    username = item.username.strip()
    email = item.email.strip() if item.email else ""
    
    # Retrieve existing credential to preserve unmodified passwords
    existing = db.query(TwitterCredential).order_by(TwitterCredential.created_at.desc()).first()
    
    def get_effective_password(new_usr: str, new_pass: str, old_pass: str) -> str:
        new_usr = new_usr.strip() if new_usr else ""
        if not new_usr:
            return ""
        new_pass = new_pass.strip() if new_pass else ""
        if not new_pass or all(c == '*' for c in new_pass):
            return old_pass or ""
        return new_pass

    final_password = get_effective_password(username, item.password, existing.password if existing else "")
    
    if not username or not final_password:
        raise HTTPException(status_code=400, detail="Kullanıcı adı veya şifre boş olamaz")
        
    alt1_username = item.alt1_username.strip() if item.alt1_username else ""
    alt1_email = item.alt1_email.strip() if item.alt1_email else ""
    alt1_password = get_effective_password(alt1_username, item.alt1_password, existing.alt1_password if existing else "")
    
    alt2_username = item.alt2_username.strip() if item.alt2_username else ""
    alt2_email = item.alt2_email.strip() if item.alt2_email else ""
    alt2_password = get_effective_password(alt2_username, item.alt2_password, existing.alt2_password if existing else "")
    
    alt3_username = item.alt3_username.strip() if item.alt3_username else ""
    alt3_email = item.alt3_email.strip() if item.alt3_email else ""
    alt3_password = get_effective_password(alt3_username, item.alt3_password, existing.alt3_password if existing else "")
        
    db.execute(text("TRUNCATE TABLE twitter_credentials CASCADE;"))
    db.commit()
    
    new_creds = TwitterCredential(
        username=username, 
        password=final_password, 
        email=email,
        alt1_username=alt1_username,
        alt1_password=alt1_password,
        alt1_email=alt1_email,
        alt2_username=alt2_username,
        alt2_password=alt2_password,
        alt2_email=alt2_email,
        alt3_username=alt3_username,
        alt3_password=alt3_password,
        alt3_email=alt3_email
    )
    db.add(new_creds)
    db.commit()
    db.refresh(new_creds)
    return {"status": "configured", "username": username}

@app.post("/api/twitter/session")
def save_twitter_session(item: dict, db: Session = Depends(get_db)):
    username = item.get("username")
    cookies = item.get("cookies")
    if not username or not cookies:
        raise HTTPException(status_code=400, detail="Username ve cookies zorunludur")
    
    try:
        collector_url = "http://collector:8080/api/twitter/session"
        with httpx.Client(timeout=10.0) as client:
            resp = client.post(collector_url, json={"username": username, "cookies": cookies})
            return resp.json()
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/watchlist/tweets")
def get_watchlist_tweets(db: Session = Depends(get_db), limit: int = 1000):
    # Calculate 3 days ago timestamp
    three_days_ago = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=3)
    three_days_ago_naive = three_days_ago.replace(tzinfo=None)

    # Retrieve latest threat tweets joined with their watchlist keywords within last 3 days
    results = db.query(Tweet, Watchlist.keyword)\
                .join(Watchlist, Tweet.watchlist_id == Watchlist.id)\
                .filter(Tweet.created_at >= three_days_ago_naive)\
                .order_by(Tweet.created_at.desc())\
                .limit(limit)\
                .all()
                
    tweets_list = []
    for tweet, keyword in results:
        tweets_list.append({
            "id": tweet.id,
            "watchlist_id": tweet.watchlist_id,
            "keyword": keyword,
            "username": tweet.username,
            "display_name": tweet.display_name,
            "tweet_text": tweet.tweet_text,
            "created_at": format_datetime_iso(tweet.created_at),
            "tweet_url": tweet.tweet_url,
            "city": tweet.city,
            "region": tweet.region,
            "district": tweet.district,
            "latitude": tweet.latitude,
            "longitude": tweet.longitude,
            "threat_score": tweet.threat_score,
            "is_telegram": False
        })
        
    # Retrieve latest Telegram messages that matched active watchlist keywords within last 3 days
    try:
        from telegram.models import TelegramMessage
        tg_results = db.query(TelegramMessage).filter(
            TelegramMessage.matched_keyword != None,
            TelegramMessage.date >= three_days_ago_naive
        ).order_by(TelegramMessage.date.desc()).limit(limit).all()
        for msg in tg_results:
            tweets_list.append({
                "id": f"tg_{msg.id}", # Prefix to avoid React key collision
                "watchlist_id": None,
                "keyword": msg.matched_keyword,
                "username": msg.channel_username,
                "display_name": f"🤖 [TELEGRAM] // {msg.channel_title}",
                "tweet_text": msg.text,
                "created_at": format_datetime_iso(msg.date),
                "tweet_url": f"https://t.me/{msg.channel_username.replace('@', '')}/{msg.message_id}" if msg.channel_username else (f"https://t.me/c/{str(msg.channel_id).replace('-100', '')}/{msg.message_id}" if msg.channel_id else None),
                "city": msg.city,
                "region": msg.region,
                "district": msg.district,
                "latitude": msg.latitude,
                "longitude": msg.longitude,
                "threat_score": msg.threat_score,
                "is_telegram": True,
                "media_path": msg.media_path.replace("/app/data", "/media") if msg.media_path else None,
                "media_type": msg.media_type
            })
    except Exception as tg_err:
        print(f"Failed to fetch Telegram messages for watchlist: {tg_err}")

    # Sort the unified threats list by created_at descending
    tweets_list.sort(key=lambda x: x["created_at"], reverse=True)
    
    return tweets_list[:limit]


@app.delete("/api/watchlist/tweets/{id}")
def delete_watchlist_tweet(id: int, db: Session = Depends(get_db)):
    tweet = db.query(Tweet).filter(Tweet.id == id).first()
    if not tweet:
        raise HTTPException(status_code=404, detail="Tehdit kaydı bulunamadı.")
    
    try:
        db.query(EventTweet).filter(EventTweet.tweet_id == id).delete()
        db.query(Alert).filter(Alert.tweet_id == id).delete()
        db.query(TweetEntity).filter(TweetEntity.tweet_id == id).delete()
        db.delete(tweet)
        db.commit()
        return {"status": "success", "message": "Tehdit kaydı başarıyla silindi."}
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/watchlist/scan")
def force_scan(background_tasks: BackgroundTasks):
    # Force an immediate threat sweep in the background to prevent blocking
    background_tasks.add_task(scan_watchlists_job)
    return {"status": "scan initiated in background", "timestamp": datetime.datetime.now().isoformat()}


@app.get("/api/watchlist/scan/status")
def get_scan_status():
    return {"running": scan_lock.locked()}


@app.get('/api/dashboard/stats')
def dashboard_stats(db: Session = Depends(get_db)):
    total_threats = db.query(Tweet).count()
    active_watchlists = db.query(TwitterAccount).count() # Returns target Twitter profiles count
    total_events = db.query(Event).count()
    total_entities = db.query(Entity).count()

    # Critical threats (threat_score >= 80)
    critical_threats = db.query(Tweet).filter(Tweet.threat_score >= 80).count()
    # High threats (50-79)
    high_threats = db.query(Tweet).filter(Tweet.threat_score >= 50, Tweet.threat_score < 80).count()
    # Low threats (< 50)
    low_threats = db.query(Tweet).filter(Tweet.threat_score < 50).count()

    # Threat distribution by target Twitter username instead of keyword
    username_dist = db.query(Tweet.username, func.count(Tweet.id)).group_by(Tweet.username).all()

    # Threat heatmap data: group by city with avg threat score and count
    heatmap_data = db.query(
        Tweet.city,
        func.count(Tweet.id).label('count'),
        func.avg(Tweet.threat_score).label('avg_score'),
        func.avg(Tweet.latitude).label('lat'),
        func.avg(Tweet.longitude).label('lng')
    ).filter(Tweet.city != None, Tweet.city != 'Bilinmeyen').group_by(Tweet.city).all()

    return {
        'total_threats': total_threats,
        'active_watchlists': active_watchlists,
        'total_events': total_events,
        'total_entities': total_entities,
        'critical_threats': critical_threats,
        'high_threats': high_threats,
        'low_threats': low_threats,
        'keyword_distribution': [{'keyword': f"@{u}", 'count': c} for u, c in username_dist],
        'heatmap': [{'city': h[0], 'count': h[1], 'avg_score': round(float(h[2]), 1), 'lat': float(h[3]), 'lng': float(h[4])} for h in heatmap_data]
    }


@app.get('/api/entities/top')
def top_entities(limit: int = 20, db: Session = Depends(get_db)):
    results = db.query(Entity, func.count(TweetEntity.tweet_id).label("cnt"))\
                .join(TweetEntity, TweetEntity.entity_id == Entity.id)\
                .join(Tweet, Tweet.id == TweetEntity.tweet_id)\
                .group_by(Entity.id)\
                .order_by(func.count(TweetEntity.tweet_id).desc())\
                .limit(limit)\
                .all()
    return [{'id': e.id, 'name': e.name, 'type': e.type, 'frequency': cnt} for e, cnt in results]


@app.get('/api/alerts')
def list_alerts(status: str = Query(None, description="Filter by active or resolved status"), limit: int = 50, db: Session = Depends(get_db)):
    query = db.query(Alert)
    if status:
        query = query.filter(Alert.status == status)
    alerts = query.order_by(Alert.created_at.desc()).limit(limit).all()
    
    result = []
    for a in alerts:
        result.append({
            "id": a.id,
            "rule_type": a.rule_type,
            "severity": a.severity,
            "title": a.title,
            "message": a.message,
            "location": a.location,
            "tweet_id": a.tweet_id,
            "status": a.status,
            "created_at": format_datetime_iso(a.created_at),
            "resolved_at": format_datetime_iso(a.resolved_at),
        })
    return result


@app.patch('/api/alerts/{alert_id}/resolve')
def resolve_alert(alert_id: int, db: Session = Depends(get_db)):
    alert = db.query(Alert).filter(Alert.id == alert_id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found")
    alert.status = "resolved"
    alert.resolved_at = datetime.datetime.now(datetime.timezone.utc)
    db.commit()
    db.refresh(alert)
    return {
        "id": alert.id,
        "status": alert.status,
        "resolved_at": format_datetime_iso(alert.resolved_at)
    }


@app.get('/api/settings/scan-interval')
def get_scan_interval():
    global CURRENT_SCAN_INTERVAL
    return {"status": "success", "interval": CURRENT_SCAN_INTERVAL}


@app.post('/api/settings/scan-interval')
def set_scan_interval(minutes: int = Query(..., description="Interval in minutes: 1, 5, 10, 15")):
    global CURRENT_SCAN_INTERVAL
    if minutes not in [1, 5, 10, 15]:
        raise HTTPException(status_code=400, detail="Geçersiz tarama aralığı. Sadece 1, 5, 10 veya 15 dakika seçilebilir.")
    
    CURRENT_SCAN_INTERVAL = minutes
    try:
        scheduler.reschedule_job('watchlist_scanner', trigger='interval', minutes=minutes)
        print(f"[SETTINGS] Background Threat Scanning rescheduled successfully to {CURRENT_SCAN_INTERVAL}m.")
        return {
            "status": "success",
            "message": f"Tarama aralığı {minutes} dakika olarak güncellendi.",
            "current_interval": CURRENT_SCAN_INTERVAL
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Zamanlayıcı güncellenirken hata oluştu: {str(e)}")


# Simple In-Memory Weather Cache to prevent API rate limits
WEATHER_CACHE = {}
WEATHER_CACHE_DURATION = datetime.timedelta(minutes=10)

@app.get("/api/weather/current")
async def get_current_weather(city: str = Query(..., description="Şehir adı")):
    global WEATHER_CACHE
    import httpx
    
    api_key = os.getenv("OPENWEATHER_API_KEY")
    if not api_key:
        raise HTTPException(
            status_code=500, 
            detail="OpenWeather API Key backend sisteminde tanımlanmamış. Lütfen .env dosyasını kontrol edin."
        )
        
    cleaned_city = city.strip()
    if not cleaned_city:
        raise HTTPException(status_code=400, detail="Geçersiz şehir adı.")
        
    # Check cache
    now = datetime.datetime.now()
    cache_key = cleaned_city.lower()
    if cache_key in WEATHER_CACHE:
        cache_entry = WEATHER_CACHE[cache_key]
        if now - cache_entry["timestamp"] < WEATHER_CACHE_DURATION:
            return cache_entry["data"]
            
    # Fetch from OpenWeather
    url = f"https://api.openweathermap.org/data/2.5/weather"
    params = {
        "q": cleaned_city,
        "appid": api_key,
        "units": "metric",
        "lang": "tr"
    }
    
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.get(url, params=params)
            
            if response.status_code == 404:
                raise HTTPException(status_code=404, detail=f"'{cleaned_city}' şehri OpenWeather veritabanında bulunamadı.")
            elif response.status_code != 200:
                detail_msg = f"OpenWeather Hatası: {response.text}"
                try:
                    detail_msg = response.json().get("message", detail_msg)
                except Exception:
                    pass
                raise HTTPException(status_code=response.status_code, detail=detail_msg)
                
            data = response.json()
            
            # Extract relevant info
            weather_desc = data.get("weather", [{}])[0].get("description", "Bilinmiyor").upper()
            weather_icon = data.get("weather", [{}])[0].get("icon", "")
            temp = data.get("main", {}).get("temp", 0)
            feels_like = data.get("main", {}).get("feels_like", 0)
            humidity = data.get("main", {}).get("humidity", 0)
            wind_speed = data.get("wind", {}).get("speed", 0) # m/s
            wind_deg = data.get("wind", {}).get("deg", 0)
            clouds = data.get("clouds", {}).get("all", 0)
            visibility = data.get("visibility", 10000) # meters
            
            # Perform tactical suitability evaluations
            # 1. UAV Flight Suitability (İHA/SİHA Uçuş Durumu)
            # Severe wind (> 15 m/s) or storm or heavy precipitation makes it critical
            is_rain_storm = any(w.get("main", "").lower() in ["thunderstorm", "tornado", "squall"] for w in data.get("weather", []))
            uav_status = "OPTIMAL"
            uav_reason = "Meteorolojik koşullar İHA/SİHA uçuşu için son derece elverişli."
            
            # Convert wind to km/h for reasoning: 1 m/s = 3.6 km/h
            wind_kmh = round(wind_speed * 3.6, 1)
            
            if wind_speed > 15 or is_rain_storm:
                uav_status = "CRITICAL"
                uav_reason = f"Şiddetli rüzgar ({wind_kmh} km/sa) veya fırtına nedeniyle İHA/SİHA uçuşu son derece tehlikelidir (NO-FLY)."
            elif wind_speed > 10 or visibility < 2000 or any(w.get("main", "").lower() in ["rain", "snow", "drizzle", "fog"] for w in data.get("weather", [])):
                uav_status = "CAUTION"
                uav_reason = f"Kısıtlı görüş mesafesi, aktif yağış veya aktif rüzgar ({wind_kmh} km/sa) nedeniyle dikkatli uçuş gerçekleştirilmelidir."
                
            # 2. Wildfire Spread Risk (Orman Yangın Riski)
            # Calculated based on wind speed and relative humidity (critical if humidity < 30% and wind > 5 m/s)
            fire_risk = "LOW"
            fire_reason = "Nem ve aktif rüzgar seviyeleri yangın yayılım riskini düşük tutuyor."
            
            if humidity < 30 and wind_speed > 5:
                fire_risk = "CRITICAL"
                fire_reason = f"Aşırı düşük nem (%{humidity}) ve aktif rüzgar ({wind_kmh} km/sa)! Yangın durumunda yayılım hızı aşırı yüksek olacaktır."
            elif humidity < 40 or wind_speed > 8:
                fire_risk = "MEDIUM"
                fire_reason = f"Düşük nem (%{humidity}) veya aktif rüzgar ({wind_kmh} km/sa) nedeniyle orta düzeyde yangın yayılım riski mevcut."
                
            # 3. Visibility level
            visibility_km = round(visibility / 1000.0, 1)
            visibility_status = "HIGH"
            if visibility_km < 2.0:
                visibility_status = "LOW"
            elif visibility_km < 6.0:
                visibility_status = "MEDIUM"
                
            weather_info = {
                "city": data.get("name", cleaned_city),
                "country": data.get("sys", {}).get("country", ""),
                "coordinates": {
                    "lat": data.get("coord", {}).get("lat", 0),
                    "lon": data.get("coord", {}).get("lon", 0)
                },
                "temp": round(temp, 1),
                "feels_like": round(feels_like, 1),
                "humidity": humidity,
                "wind_speed": wind_speed, # m/s
                "wind_kmh": wind_kmh,     # km/h
                "wind_deg": wind_deg,
                "clouds": clouds,
                "visibility_km": visibility_km,
                "visibility_status": visibility_status,
                "description": weather_desc,
                "icon": weather_icon,
                "tactical_assessment": {
                    "uav_suitability": {
                        "status": uav_status,
                        "reason": uav_reason
                    },
                    "wildfire_risk": {
                        "status": fire_risk,
                        "reason": fire_reason
                    }
                },
                "timestamp": now.isoformat()
            }
            
            # Save cache
            WEATHER_CACHE[cache_key] = {
                "data": weather_info,
                "timestamp": now
            }
            
            return weather_info
            
    except httpx.HTTPError as he:
        raise HTTPException(status_code=502, detail=f"Hava durumu servisiyle bağlantı kurulamadı: {str(he)}")


# Simple In-Memory Cache for AbuseIPDB to respect API limits
IP_REPUTATION_CACHE = {}
IP_CACHE_DURATION = datetime.timedelta(minutes=15)

@app.get("/api/cti/abuseipdb")
async def check_ip_reputation(ip: str = Query(..., description="Sorgulanacak IP Adresi")):
    global IP_REPUTATION_CACHE
    import httpx
    import re
    
    api_key = os.getenv("ABUSEIPDB_API_KEY")
    if not api_key:
        raise HTTPException(
            status_code=500,
            detail="AbuseIPDB API Key backend sisteminde tanımlanmamış. Lütfen .env dosyasını kontrol edin."
        )
        
    cleaned_ip = ip.strip()
    ip_pattern = r'^\b(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\b$'
    if not re.match(ip_pattern, cleaned_ip):
        raise HTTPException(status_code=400, detail="Geçersiz IPv4 adresi.")
        
    # Check cache
    now = datetime.datetime.now()
    cache_key = cleaned_ip
    if cache_key in IP_REPUTATION_CACHE:
        cache_entry = IP_REPUTATION_CACHE[cache_key]
        if now - cache_entry["timestamp"] < IP_CACHE_DURATION:
            return cache_entry["data"]
            
    # Query AbuseIPDB API
    url = "https://api.abuseipdb.com/api/v2/check"
    headers = {
        "Key": api_key,
        "Accept": "application/json"
    }
    params = {
        "ipAddress": cleaned_ip,
        "maxAgeInDays": "90",
        "verbose": ""
    }
    
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.get(url, headers=headers, params=params)
            
            if response.status_code != 200:
                detail_msg = f"AbuseIPDB Hatası: {response.text}"
                try:
                    detail_msg = response.json().get("errors", [{}])[0].get("detail", detail_msg)
                except Exception:
                    pass
                raise HTTPException(status_code=response.status_code, detail=detail_msg)
                
            res_data = response.json().get("data", {})
            
            score = res_data.get("abuseConfidenceScore", 0)
            country = res_data.get("countryCode", "Bilinmiyor")
            isp = res_data.get("isp", "Bilinmeyen ISP")
            total_reports = res_data.get("totalReports", 0)
            domain = res_data.get("domain", "")
            usage_type = res_data.get("usageType", "Bilinmiyor")
            last_reported = res_data.get("lastReportedAt", "")
            
            # Determine CTI threat category
            threat_category = "CLEAN"
            threat_reason = "IP adresi temiz görünüyor, herhangi bir kötüye kullanım kaydı bulunamadı."
            
            if score >= 50:
                threat_category = "MALICIOUS"
                threat_reason = "Yüksek derecede tehlikeli IP! Aktif saldırgan veya kötüye kullanım faaliyeti raporlanmıştır."
            elif score >= 15:
                threat_category = "SUSPICIOUS"
                threat_reason = "Şüpheli IP. Kötü amaçlı tarama, botnet veya spam faaliyetleri ile ilişkili olabilir."
                
            reputation_info = {
                "ip": cleaned_ip,
                "abuse_score": score,
                "country": country,
                "isp": isp,
                "domain": domain,
                "usage_type": usage_type,
                "total_reports": total_reports,
                "last_reported": last_reported,
                "threat_category": threat_category,
                "threat_reason": threat_reason,
                "timestamp": now.isoformat()
            }
            
            # Save cache
            IP_REPUTATION_CACHE[cache_key] = {
                "data": reputation_info,
                "timestamp": now
            }
            
            return reputation_info
            
    except httpx.HTTPError as he:
        raise HTTPException(status_code=502, detail=f"AbuseIPDB servisiyle bağlantı kurulamadı: {str(he)}")


# Simple In-Memory Cache for VirusTotal to respect API limits
VT_REPUTATION_CACHE = {}
VT_CACHE_DURATION = datetime.timedelta(minutes=15)

@app.get("/api/cti/virustotal/domain")
async def check_domain_reputation(domain: str = Query(..., description="Sorgulanacak Domain")):
    global VT_REPUTATION_CACHE
    import httpx
    
    api_key = os.getenv("VIRUSTOTAL_API_KEY")
    if not api_key:
        raise HTTPException(
            status_code=500,
            detail="VirusTotal API Key backend sisteminde tanımlanmamış. Lütfen .env dosyasını kontrol edin."
        )
        
    cleaned_domain = domain.strip().lower()
    
    # Check cache
    now = datetime.datetime.now()
    cache_key = f"domain:{cleaned_domain}"
    if cache_key in VT_REPUTATION_CACHE:
        cache_entry = VT_REPUTATION_CACHE[cache_key]
        if now - cache_entry["timestamp"] < VT_CACHE_DURATION:
            return cache_entry["data"]
            
    # Query VirusTotal API v3
    url = f"https://www.virustotal.com/api/v3/images/{cleaned_domain}"  # Note: Standard endpoints are domains, urls, files
    # Standard URL for domain reputation in VirusTotal API v3 is: https://www.virustotal.com/api/v3/domains/{domain}
    vt_url = f"https://www.virustotal.com/api/v3/domains/{cleaned_domain}"
    headers = {"x-apikey": api_key}
    
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.get(vt_url, headers=headers)
            
            if response.status_code != 200:
                detail_msg = f"VirusTotal Domain Hatası: {response.text}"
                try:
                    detail_msg = response.json().get("error", {}).get("message", detail_msg)
                except Exception:
                    pass
                raise HTTPException(status_code=response.status_code, detail=detail_msg)
                
            res_data = response.json().get("data", {})
            attrs = res_data.get("attributes", {})
            stats = attrs.get("last_analysis_stats", {})
            
            malicious = stats.get("malicious", 0)
            suspicious = stats.get("suspicious", 0)
            harmless = stats.get("harmless", 0)
            undetected = stats.get("undetected", 0)
            reputation = attrs.get("reputation", 0)
            registrar = attrs.get("registrar", "Bilinmiyor")
            creation_date_val = attrs.get("creation_date", None)
            
            creation_date = "Bilinmiyor"
            if creation_date_val:
                try:
                    creation_date = datetime.datetime.fromtimestamp(creation_date_val).strftime("%Y-%m-%d")
                except Exception:
                    pass
                    
            categories_dict = attrs.get("categories", {})
            categories = list(set(categories_dict.values())) if categories_dict else []
            
            threat_category = "CLEAN"
            threat_reason = "Alan adı temiz görünüyor, herhangi bir güvenlik motoru tarafından tehdit tespit edilmedi."
            
            if malicious >= 3:
                threat_category = "MALICIOUS"
                threat_reason = "Kritik zararlı domain! Karaliste kaydı, oltalama (phishing) veya kötü amaçlı yazılım yayılımı ile ilişkili."
            elif malicious >= 1 or suspicious >= 1:
                threat_category = "SUSPICIOUS"
                threat_reason = "Şüpheli domain. Güvenlik motorları veya kullanıcılar tarafından şüpheli olarak raporlanmıştır."
                
            reputation_info = {
                "type": "domain",
                "target": cleaned_domain,
                "malicious": malicious,
                "suspicious": suspicious,
                "harmless": harmless,
                "undetected": undetected,
                "reputation": reputation,
                "registrar": registrar,
                "creation_date": creation_date,
                "categories": categories,
                "threat_category": threat_category,
                "threat_reason": threat_reason,
                "timestamp": now.isoformat()
            }
            
            # Save cache
            VT_REPUTATION_CACHE[cache_key] = {
                "data": reputation_info,
                "timestamp": now
            }
            
            return reputation_info
            
    except httpx.HTTPError as he:
        raise HTTPException(status_code=502, detail=f"VirusTotal servisiyle bağlantı kurulamadı: {str(he)}")


@app.get("/api/cti/virustotal/url")
async def check_url_reputation(url: str = Query(..., description="Sorgulanacak URL")):
    global VT_REPUTATION_CACHE
    import httpx
    import base64
    
    api_key = os.getenv("VIRUSTOTAL_API_KEY")
    if not api_key:
        raise HTTPException(
            status_code=500,
            detail="VirusTotal API Key backend sisteminde tanımlanmamış. Lütfen .env dosyasını kontrol edin."
        )
        
    cleaned_url = url.strip()
    
    # Check cache
    now = datetime.datetime.now()
    cache_key = f"url:{cleaned_url}"
    if cache_key in VT_REPUTATION_CACHE:
        cache_entry = VT_REPUTATION_CACHE[cache_key]
        if now - cache_entry["timestamp"] < VT_CACHE_DURATION:
            return cache_entry["data"]
            
    try:
        # Encode URL safe base64 without padding
        url_id = base64.urlsafe_b64encode(cleaned_url.encode()).decode().strip("=")
        
        # Query VirusTotal API v3
        target_url = f"https://www.virustotal.com/api/v3/urls/{url_id}"
        headers = {"x-apikey": api_key}
        
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.get(target_url, headers=headers)
            
            if response.status_code != 200:
                detail_msg = f"VirusTotal URL Hatası: {response.text}"
                try:
                    detail_msg = response.json().get("error", {}).get("message", detail_msg)
                except Exception:
                    pass
                raise HTTPException(status_code=response.status_code, detail=detail_msg)
                
            res_data = response.json().get("data", {})
            attrs = res_data.get("attributes", {})
            stats = attrs.get("last_analysis_stats", {})
            
            malicious = stats.get("malicious", 0)
            suspicious = stats.get("suspicious", 0)
            harmless = stats.get("harmless", 0)
            undetected = stats.get("undetected", 0)
            reputation = attrs.get("reputation", 0)
            title = attrs.get("title", "Başlıksız")
            
            categories_dict = attrs.get("categories", {})
            categories = list(set(categories_dict.values())) if categories_dict else []
            
            threat_category = "CLEAN"
            threat_reason = "Bağlantı temiz görünüyor, herhangi bir güvenlik motoru tarafından tehdit tespit edilmedi."
            
            if malicious >= 3:
                threat_category = "MALICIOUS"
                threat_reason = "Tehlikeli bağlantı! Oltalama (phishing), exploit yayılımı veya malware içeren zararlı sayfa."
            elif malicious >= 1 or suspicious >= 1:
                threat_category = "SUSPICIOUS"
                threat_reason = "Şüpheli bağlantı. Bazı analizörler tarafından zararlı veya güvensiz olarak raporlanmıştır."
                
            reputation_info = {
                "type": "url",
                "target": cleaned_url,
                "malicious": malicious,
                "suspicious": suspicious,
                "harmless": harmless,
                "undetected": undetected,
                "reputation": reputation,
                "title": title,
                "categories": categories,
                "threat_category": threat_category,
                "threat_reason": threat_reason,
                "timestamp": now.isoformat()
            }
            
            # Save cache
            VT_REPUTATION_CACHE[cache_key] = {
                "data": reputation_info,
                "timestamp": now
            }
            
            return reputation_info
            
    except httpx.HTTPError as he:
        raise HTTPException(status_code=502, detail=f"VirusTotal servisiyle bağlantı kurulamadı: {str(he)}")


@app.get("/api/cti/virustotal/hash")
async def check_hash_reputation(hash: str = Query(..., description="Sorgulanacak Hash (MD5/SHA1/SHA256)")):
    global VT_REPUTATION_CACHE
    import httpx
    import re
    
    api_key = os.getenv("VIRUSTOTAL_API_KEY")
    if not api_key:
        raise HTTPException(
            status_code=500,
            detail="VirusTotal API Key backend sisteminde tanımlanmamış. Lütfen .env dosyasını kontrol edin."
        )
        
    cleaned_hash = hash.strip().lower()
    if not re.match(r'^(?:[a-f0-9]{32}|[a-f0-9]{40}|[a-f0-9]{64})$', cleaned_hash):
        raise HTTPException(status_code=400, detail="Geçersiz dosya hash formatı (MD5/SHA1/SHA256 olmalıdır).")
        
    # Check cache
    now = datetime.datetime.now()
    cache_key = f"hash:{cleaned_hash}"
    if cache_key in VT_REPUTATION_CACHE:
        cache_entry = VT_REPUTATION_CACHE[cache_key]
        if now - cache_entry["timestamp"] < VT_CACHE_DURATION:
            return cache_entry["data"]
            
    # Query VirusTotal API v3
    url = f"https://www.virustotal.com/api/v3/files/{cleaned_hash}"
    headers = {"x-apikey": api_key}
    
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.get(url, headers=headers)
            
            if response.status_code != 200:
                detail_msg = f"VirusTotal Hash Hatası: {response.text}"
                try:
                    detail_msg = response.json().get("error", {}).get("message", detail_msg)
                except Exception:
                    pass
                raise HTTPException(status_code=response.status_code, detail=detail_msg)
                
            res_data = response.json().get("data", {})
            attrs = res_data.get("attributes", {})
            stats = attrs.get("last_analysis_stats", {})
            
            malicious = stats.get("malicious", 0)
            suspicious = stats.get("suspicious", 0)
            harmless = stats.get("harmless", 0)
            undetected = stats.get("undetected", 0)
            reputation = attrs.get("reputation", 0)
            
            size = attrs.get("size", 0)
            type_desc = attrs.get("type_description", "Bilinmeyen Dosya")
            name = attrs.get("meaningful_name", "Bilinmeyen")
            
            threat_category = "CLEAN"
            threat_reason = "Dosya temiz görünüyor, güvenlik motorları tarafından herhangi bir malware kaydı bulunamadı."
            
            if malicious >= 3:
                threat_category = "MALICIOUS"
                threat_reason = "Tehlikeli dosya! Virüs, ransomware, trojan veya spyware olarak tescillenmiştir."
            elif malicious >= 1 or suspicious >= 1:
                threat_category = "SUSPICIOUS"
                threat_reason = "Şüpheli dosya. Az sayıda güvenlik motoru tarafından şüpheli/adware olarak raporlanmıştır."
                
            reputation_info = {
                "type": "hash",
                "target": cleaned_hash,
                "malicious": malicious,
                "suspicious": suspicious,
                "harmless": harmless,
                "undetected": undetected,
                "reputation": reputation,
                "size": size,
                "file_type": type_desc,
                "name": name,
                "threat_category": threat_category,
                "threat_reason": threat_reason,
                "timestamp": now.isoformat()
            }
            
            # Save cache
            VT_REPUTATION_CACHE[cache_key] = {
                "data": reputation_info,
                "timestamp": now
            }
            
            return reputation_info
            
    except httpx.HTTPError as he:
        raise HTTPException(status_code=502, detail=f"VirusTotal servisiyle bağlantı kurulamadı: {str(he)}")


# Import and include Telegram router & models at the bottom to avoid circular dependencies
from telegram.models import TelegramSetting, TelegramChannel, TelegramMessage, TelegramMessageHistory, TelegramDeletedMessageLog, TelegramChannelStats
from telegram.router import router as telegram_router
from telegram.worker import worker as telegram_worker
from telegram.consumer import consumer as telegram_consumer

app.include_router(telegram_router)

# Mount static media directory to serve downloaded Telegram files
from fastapi.staticfiles import StaticFiles
app.mount("/media", StaticFiles(directory="/app/data"), name="media")


