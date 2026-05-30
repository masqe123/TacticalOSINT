import asyncio
from main import get_intelligence_summary, engine
from sqlalchemy.orm import sessionmaker

SessionLocal = sessionmaker(bind=engine)
db = SessionLocal()

async def test_endpoint():
    print("--- TESTING AI INTELLIGENCE ENDPOINT ---")
    print("Invoking get_intelligence_summary() asynchronously...")
    try:
        res = await get_intelligence_summary(db=db)
        print("\nSUCCESS! RESPONSE RECEIVED:")
        print(f"Status: {res.get('status')}")
        print(f"Model: {res.get('model')}")
        print(f"Event Summary: {res.get('event_summary')}")
        print(f"Risk Explanation: {res.get('risk_explanation')}")
        print(f"Trend Summary: {res.get('trend_summary')}")
        
        # Validate keys
        assert "event_summary" in res
        assert "risk_explanation" in res
        assert "trend_summary" in res
        assert "status" in res
        assert "model" in res
        print("\nALL SANITY ASSERTS PASSED.")
    except Exception as e:
        print(f"TEST FAILED with exception: {e}")
    finally:
        db.close()

if __name__ == "__main__":
    asyncio.run(test_endpoint())
