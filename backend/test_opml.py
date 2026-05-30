import requests
import io
import sys

def test_opml_upload():
    print("--- TESTING OPML RSS IMPORT API ENDPOINT ---")
    
    # 1. Generate a valid small OPML
    valid_opml_content = """<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head>
    <title>My Tactical RSS Feeds</title>
  </head>
  <body>
    <outline text="Military News" title="Military News">
      <outline type="rss" text="Defense Blog" title="Defense Blog" xmlUrl="https://defense-blog.com/feed/" htmlUrl="https://defense-blog.com"/>
      <outline type="rss" text="War Zone" title="War Zone" xmlUrl="https://www.twz.com/feed/" htmlUrl="https://www.twz.com"/>
    </outline>
  </body>
</opml>
"""
    
    # 2. Upload valid OPML
    print("\n1. Uploading valid OPML file...")
    files = {'file': ('feeds.opml', io.BytesIO(valid_opml_content.encode('utf-8')), 'text/xml')}
    try:
        resp = requests.post('http://localhost:8000/api/websites/opml', files=files)
        print(f"   Status Code: {resp.status_code}")
        print(f"   Response: {resp.json()}")
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "success"
        print("   ✅ Valid OPML upload passed!")
    except Exception as e:
        print(f"   ❌ FAILED: {e}")
        sys.exit(1)

    # 3. Test 5MB File Size Limit (Try uploading 6MB dummy content)
    print("\n2. Uploading a file larger than 5MB to test size limits...")
    large_content = b"a" * (5 * 1024 * 1024 + 100) # 5MB + 100 bytes
    files = {'file': ('large.opml', io.BytesIO(large_content), 'text/xml')}
    try:
        resp = requests.post('http://localhost:8000/api/websites/opml', files=files)
        print(f"   Status Code: {resp.status_code}")
        print(f"   Response: {resp.json()}")
        assert resp.status_code == 400
        assert "5MB" in resp.json()["detail"]
        print("   ✅ 5MB file limit enforcement passed!")
    except Exception as e:
        print(f"   ❌ FAILED: {e}")
        sys.exit(1)

    # 4. Check that imported feeds are stored in the database
    print("\n3. Verifying imported feeds are in the websites list...")
    try:
        resp = requests.get('http://localhost:8000/api/websites')
        print(f"   Status Code: {resp.status_code}")
        sites = resp.json()
        print(f"   Active websites: {len(sites)}")
        urls = [s["url"] for s in sites]
        assert "https://defense-blog.com/feed/" in urls
        assert "https://www.twz.com/feed/" in urls
        print("   ✅ Database persistence check passed!")
    except Exception as e:
        print(f"   ❌ FAILED: {e}")
        sys.exit(1)

    print("\n🎉 ALL OPML IMPORT TESTS PASSED SUCCESSFULLY!")

if __name__ == "__main__":
    test_opml_upload()
