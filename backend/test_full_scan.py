"""Run full scan_watchlists_job and report results."""
import sys
sys.path.insert(0, '/app')
from main import scan_watchlists_job, SessionLocal, Tweet

print("=== SCAN BASLIYOR ===")
scan_watchlists_job()

db = SessionLocal()
try:
    count = db.query(Tweet).count()
    print(f"\n=== SCAN TAMAMLANDI ===")
    print(f"Veritabanındaki toplam tweet: {count}")
    tweets = db.query(Tweet).order_by(Tweet.id.desc()).limit(10).all()
    for t in tweets:
        print(f"  [{t.id}] {t.display_name} | {t.tweet_text[:70]}")
finally:
    db.close()
