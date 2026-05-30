import sys
from main import extract_location_and_threat, GLOBAL_GEO_DB

def run_tests():
    print("--- RUNNING LOCATION EXTRACTION VERIFICATION TESTS ---")
    
    test_cases = [
        # Global locations (should map 1:1)
        {
            "text": "Son dakika: Çin sınır bölgesinde hareketlilik arttı.",
            "keyword": "çin",
            "expected_city": "Çin",
            "expected_region": "Genel",
            "expected_coords": GLOBAL_GEO_DB["çin"]
        },
        {
            "text": "Pakistan ordusu yeni bir sınır güvenliği operasyonu başlattığını duyurdu.",
            "keyword": "pakistan",
            "expected_city": "Pakistan",
            "expected_region": "Genel",
            "expected_coords": GLOBAL_GEO_DB["pakistan"]
        },
        {
            "text": "Suriye sınırında sıcak saatler yaşanıyor. Güvenlik önlemleri en üst düzeyde.",
            "keyword": "suriye",
            "expected_city": "Suriye",
            "expected_region": "Genel",
            "expected_coords": GLOBAL_GEO_DB["suriye"]
        },
        {
            "text": "ABD Dışişleri Bakanlığı açıklama yaptı.",
            "keyword": "abd",
            "expected_city": "Abd",
            "expected_region": "Genel",
            "expected_coords": GLOBAL_GEO_DB["abd"]
        },
        {
            "text": "Rusya sınırında yeni askeri üsler kuruluyor.",
            "keyword": "rusya",
            "expected_city": "Rusya",
            "expected_region": "Genel",
            "expected_coords": GLOBAL_GEO_DB["rusya"]
        },
        
        # Turkish cities & districts (should map to Turkish cities/districts)
        {
            "text": "Ankara Çankaya bölgesinde şüpheli paket alarmı verildi.",
            "keyword": "çankaya",
            "expected_city": "Ankara",
            "expected_region": "Çankaya",
        },
        {
            "text": "İstanbul Taksim Meydanı'nda protesto gösterileri başladı.",
            "keyword": "taksim",
            "expected_city": "Istanbul",
            "expected_region": "Taksim",
        },
        {
            "text": "Diyarbakır Sur ilçesinde terör propagandası yapıldı.",
            "keyword": "sur",
            "expected_city": "Diyarbakır",
            "expected_region": "Sur",
        },
        
        # Mixed check: "Suriye'de patlama" vs "Sur'da patlama"
        {
            "text": "Suriye'de patlama meydana geldi.",
            "keyword": "suriye",
            "expected_city": "Suriye",
            "expected_region": "Genel",
        },
        {
            "text": "Sur ilçesinde patlama oldu.",
            "keyword": "sur",
            "expected_city": "Diyarbakır",
            "expected_region": "Sur",
        },
        
        # Bug check: "Ministry of Defense" (English 'of' should NOT match Trabzon/Of)
        {
            "text": "The Ministry of Defense issued a statement regarding global security.",
            "keyword": "defense",
            "expected_city": "Bilinmeyen",
            "expected_region": "Genel",
        }
    ]

    failed = 0
    for idx, tc in enumerate(test_cases):
        city, region, lat, lng, score = extract_location_and_threat(tc["text"], tc["keyword"])
        print(f"\nTest #{idx+1}:")
        print(f"  Input Text: '{tc['text']}'")
        print(f"  Keyword   : '{tc['keyword']}'")
        print(f"  Result    : City='{city}', Region='{region}', Coords=({lat}, {lng}), ThreatScore={score}")
        
        # Verify expectations
        errs = []
        if city != tc["expected_city"]:
            errs.append(f"Expected City '{tc['expected_city']}', got '{city}'")
        if region != tc["expected_region"]:
            errs.append(f"Expected Region '{tc['expected_region']}', got '{region}'")
        if "expected_coords" in tc:
            exp_lat, exp_lng = tc["expected_coords"]
            if abs(lat - exp_lat) > 0.001 or abs(lng - exp_lng) > 0.001:
                errs.append(f"Expected Coords {tc['expected_coords']}, got ({lat}, {lng})")
                
        if errs:
            print("  ❌ FAILED:")
            for err in errs:
                print(f"    - {err}")
            failed += 1
        else:
            print("  ✅ PASSED")

    print("\n-------------------------------------------")
    if failed == 0:
        print("🎉 ALL LOCATION EXTRACTION TESTS PASSED SUCCESSFULLY!")
        sys.exit(0)
    else:
        print(f"❌ {failed} TESTS FAILED.")
        sys.exit(1)

if __name__ == "__main__":
    run_tests()
