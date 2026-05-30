"""Direct scan test - shows exactly what happens during watchlist scan."""
import sys
sys.path.insert(0, '/app')

from main import perform_scrape, SessionLocal, Watchlist, Tweet

db = SessionLocal()
try:
    watchlists = db.query(Watchlist).all()
    print(f"Watchlist sayisi: {len(watchlists)}")
    
    for wl in watchlists[:3]:  # İlk 3 keyword test et
        print(f"\n--- Keyword: '{wl.keyword}' taranıyor ---")
        results = perform_scrape(wl.keyword, limit=3, db=db)
        print(f"  Bulunan: {len(results)} sonuc")
        for r in results:
            print(f"  [{r['display_name']}] {r['tweet_text'][:80]}")
            print(f"   url: {r['tweet_url']}")
finally:
    db.close()
