import requests

r = requests.get("http://localhost:8000/api/search?q=deprem", timeout=30)
data = r.json()
results = data.get("results", [])
print(f"Status: {data.get('status')}")
print(f"Sonuc sayisi: {data.get('count', 0)}")
for t in results[:8]:
    print(f"  [{t['display_name']}] (@{t['username']})")
    print(f"   Metin: {t['tweet_text'][:100]}")
    print(f"   URL:   {t['tweet_url']}")
    print(f"   Tarih: {t['created_at']}")
    print()
