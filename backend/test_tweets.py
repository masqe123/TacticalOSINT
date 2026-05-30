import sys
from main import perform_scrape, SessionLocal, Watchlist, Tweet

def diagnose():
    print("--- DIAGNOSING TWITTER FEED PERSISTENCE ---")
    db = SessionLocal()
    try:
        # 1. Check watchlist keywords count
        wls = db.query(Watchlist).all()
        print(f"Watchlist keywords count: {len(wls)}")
        if wls:
            print(f"Sample keywords: {[w.keyword for w in wls[:5]]}")
            
        # 2. Check total tweets currently in DB
        tweet_count = db.query(Tweet).count()
        print(f"Tweets count in DB: {tweet_count}")
        
        # 3. Let's run perform_scrape for one account or globally and print returned tweets
        print("\nRunning perform_scrape in main thread...")
        scraped = perform_scrape("GENEL", limit=15, db=db, limit_total=10)
        print(f"Scraped items returned: {len(scraped)}")
        
        if scraped:
            print("Sample scraped item:")
            item = scraped[0]
            print(f"  Username: {item.get('username')}")
            print(f"  Text: {item.get('tweet_text')}")
            print(f"  Created: {item.get('created_at')}")
            print(f"  City: {item.get('city')}, Lat: {item.get('latitude')}, Lng: {item.get('longitude')}")
            
            # Check matching watchlist keywords
            matches = []
            for wl in wls:
                from main import strict_keyword_match
                if strict_keyword_match(item["tweet_text"], wl.keyword):
                    matches.append(wl.keyword)
            print(f"  Matched keywords: {matches}")
            
    except Exception as e:
        print(f"Error during diagnosis: {e}")
        import traceback
        traceback.print_exc()
    finally:
        db.close()

if __name__ == "__main__":
    diagnose()
