import datetime
import time
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
# Import models and helpers
from main import Tweet, Alert, Watchlist, check_and_generate_alerts, engine

SessionLocal = sessionmaker(bind=engine)
db = SessionLocal()

print("--- ALERT ENGINE TEST SUITE ---")

# Ensure we have at least one watchlist
wl = db.query(Watchlist).first()
if not wl:
    wl = Watchlist(keyword="test_kw")
    db.add(wl)
    db.commit()
    db.refresh(wl)

# Clear existing test alerts to start clean
db.query(Alert).delete()
db.commit()
print("Cleared old alerts.")

# 1. Test Rule 1: threat_score > 15
print("\nTesting Rule 1: threat_score > 15")
t1 = Tweet(
    watchlist_id=wl.id,
    username="test_user_1",
    display_name="Test Operator 1",
    tweet_text="Kritik durum: Tehdit içeren şüpheli aktivite!",
    created_at=datetime.datetime.now(datetime.timezone.utc),
    tweet_url="https://twitter.com/test_user_1/status/1000000001",
    city="Istanbul",
    region="Kadikoy",
    latitude=40.9901,
    longitude=29.0270,
    threat_score=85 # Should trigger critical alert
)
db.add(t1)
db.flush()

check_and_generate_alerts(db, t1, wl.keyword)
db.commit()

# Verify Alert
alert1 = db.query(Alert).filter(Alert.tweet_id == t1.id).first()
if alert1:
    print(f"SUCCESS: Alert generated! ID: {alert1.id}, Title: {alert1.title}, Severity: {alert1.severity}, Msg: {alert1.message}")
else:
    print("FAILED: No alert generated for threat_score > 15")

# 2. Test Rule 3: specific keyword combination
print("\nTesting Rule 3: Keyword combination 'bomba' and 'şüpheli'")
t3 = Tweet(
    watchlist_id=wl.id,
    username="test_user_3",
    display_name="Test Operator 3",
    tweet_text="Son dakika: Bomba imha ekipleri şüpheli pakete müdahale ediyor!",
    created_at=datetime.datetime.now(datetime.timezone.utc),
    tweet_url="https://twitter.com/test_user_3/status/1000000003",
    city="Ankara",
    region="Kizilay",
    latitude=39.9208,
    longitude=32.8541,
    threat_score=95
)
db.add(t3)
db.flush()

check_and_generate_alerts(db, t3, wl.keyword)
db.commit()

# Verify Alert
alert3 = db.query(Alert).filter(Alert.tweet_id == t3.id, Alert.rule_type == "keyword_combo").first()
if alert3:
    print(f"SUCCESS: Keyword combo alert generated! ID: {alert3.id}, Title: {alert3.title}, Msg: {alert3.message}")
else:
    print("FAILED: No alert generated for keyword combination")

# 3. Test Rule 2: same location 20 tweets in 10 minutes (Surge)
print("\nTesting Rule 2: Same location 20 tweets in 10 minutes")
print("Inserting 19 tweets in 'Izmir'...")
for i in range(19):
    tw = Tweet(
        watchlist_id=wl.id,
        username=f"surge_user_{i}",
        display_name=f"Surge User {i}",
        tweet_text=f"Izmir'de günlük normal hareketlilik bildirimi #{i}",
        created_at=datetime.datetime.now(datetime.timezone.utc),
        tweet_url=f"https://twitter.com/surge_user_{i}/status/200000000{i}",
        city="Izmir",
        region="Alsancak",
        latitude=38.4375,
        longitude=27.1412,
        threat_score=10 # low score, won't trigger Rule 1 as threat_score alert
    )
    db.add(tw)
    db.flush()
    check_and_generate_alerts(db, tw, wl.keyword)

db.commit()

print("Inserting the 20th tweet in 'Izmir' to trigger surge alert...")
t20 = Tweet(
    watchlist_id=wl.id,
    username="surge_user_20",
    display_name="Surge User 20",
    tweet_text="Izmir'de yoğun kalabalık ve eylem hazırlığı gözleniyor!",
    created_at=datetime.datetime.now(datetime.timezone.utc),
    tweet_url="https://twitter.com/surge_user_20/status/2000000020",
    city="Izmir",
    region="Alsancak",
    latitude=38.4375,
    longitude=27.1412,
    threat_score=12
)
db.add(t20)
db.flush()
check_and_generate_alerts(db, t20, wl.keyword)
db.commit()

# Verify surge alert
alert2 = db.query(Alert).filter(Alert.rule_type == "location_surge", Alert.location == "Izmir").first()
if alert2:
    print(f"SUCCESS: Surge alert generated! ID: {alert2.id}, Title: {alert2.title}, Severity: {alert2.severity}, Msg: {alert2.message}")
else:
    print("FAILED: No surge alert generated for Izmir location")

db.close()
print("\n--- TEST SUITE COMPLETE ---")
