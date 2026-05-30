import requests
import json

BASE_URL = "http://localhost:8000"

print("--- TESTING OSINT TAGGING UPGRADE ---")

# 1. Register a custom RSS feed website with semicolon-delimited tags
website_payload = {
    "url": "https://www.trthaber.com/sondakika.rss",
    "name": "PKK; APO; YPG; DAEŞ; PYD; YPJ"
}

print(f"\n1. Registering website {website_payload['url']} with tags: {website_payload['name']}")
r = requests.post(f"{BASE_URL}/api/websites", json=website_payload)
if r.status_code == 200:
    print("Success:", r.json())
else:
    print("Error:", r.status_code, r.text)

# 2. Verify registered websites list
print("\n2. Fetching registered websites list:")
r = requests.get(f"{BASE_URL}/api/websites")
if r.status_code == 200:
    sites = r.json()
    for site in sites:
        print(f"  - Site ID: {site['id']}, URL: {site['url']}, Tags: {site['name']}")
else:
    print("Error:", r.status_code, r.text)

# 3. Search using a tag from the group (e.g. "PKK") to test synonym search expansion
# Clicking "#PKK" should search for all synonyms: PKK, APO, YPG, DAEŞ, PYD, YPJ
print("\n3. Triggering search for keyword 'PKK' (Synonym Search Expansion):")
r = requests.get(f"{BASE_URL}/api/search?q=PKK", timeout=30)
if r.status_code == 200:
    search_data = r.json()
    print(f"Status: {search_data.get('status')}")
    print(f"Count: {search_data.get('count')}")
    results = search_data.get("results", [])
    print("Matches found in feed:")
    for t in results[:5]:
        print(f"  - [{t['display_name']}] (@{t['username']}) - Score: {t.get('threat_score')}%")
        print(f"    Text: {t['tweet_text'][:150]}...")
else:
    print("Error:", r.status_code, r.text)

# 4. Search using a different synonym in the group (e.g. "DAEŞ")
# Even though only "#PKK" is the representative tag chip shown in UI, searching for "DAEŞ" or any other tag in that group
# should expand to the exact same tag group (PKK, APO, YPG, DAEŞ, etc.)
print("\n4. Triggering search for synonym 'DAEŞ':")
r = requests.get(f"{BASE_URL}/api/search?q=DAEŞ", timeout=30)
if r.status_code == 200:
    search_data = r.json()
    print(f"Status: {search_data.get('status')}")
    print(f"Count: {search_data.get('count')}")
    results = search_data.get("results", [])
    print("Matches found in feed:")
    for t in results[:5]:
        print(f"  - [{t['display_name']}] (@{t['username']}) - Score: {t.get('threat_score')}%")
        print(f"    Text: {t['tweet_text'][:150]}...")
else:
    print("Error:", r.status_code, r.text)

# 5. Clean up: Delete the tag "PKK" globally
# This should clear the entire tag string for the website since they are grouped together
print("\n5. Testing global deletion of tag 'PKK':")
r = requests.get(f"{BASE_URL}/api/websites")
if r.status_code == 200:
    sites = r.json()
    # Find tag chip from websites list
    print("Current tags list:")
    for site in sites:
        print(f"  - Site ID: {site['id']}, Tags: {site['name']}")
        
print("\nDeleting tag 'PKK' globally...")
r = requests.delete(f"{BASE_URL}/api/websites/tag/PKK")
if r.status_code == 200:
    print("Success:", r.json())
else:
    print("Error:", r.status_code, r.text)

# 6. Verify websites after deletion
print("\n6. Fetching websites list after tag deletion:")
r = requests.get(f"{BASE_URL}/api/websites")
if r.status_code == 200:
    sites = r.json()
    for site in sites:
        print(f"  - Site ID: {site['id']}, URL: {site['url']}, Tags: {site['name']}")
else:
    print("Error:", r.status_code, r.text)
