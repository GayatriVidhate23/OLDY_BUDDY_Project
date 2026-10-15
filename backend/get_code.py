import os
import sys
import random
import hashlib
import sqlite3
import datetime
import urllib.request
import urllib.parse
import json

def get_db_path():
    # Check current directory and parent directory
    candidates = [
        "test.db",
        "backend/test.db",
        os.path.join(os.path.dirname(__file__), "test.db"),
        os.path.join(os.path.dirname(__file__), "..", "backend", "test.db")
    ]
    for c in candidates:
        if os.path.exists(c):
            return os.path.abspath(c)
    return os.path.abspath("test.db")

def generate_via_db():
    db_path = get_db_path()
    if not os.path.exists(db_path):
        print(f"Database not found at {db_path}. Run seed_data.py first.")
        return None

    code = str(random.randint(100000, 999999))
    hashed = hashlib.sha256(code.encode()).hexdigest()
    expires = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(minutes=30)).strftime("%Y-%m-%d %H:%M:%S")

    conn = sqlite3.connect(db_path)
    cur = conn.cursor()
    # Check if table exists
    cur.execute("SELECT id FROM users WHERE role='ELDER' LIMIT 1")
    elder = cur.fetchone()
    elder_id = elder[0] if elder else 1

    cur.execute(
        "INSERT INTO elder_pairing_codes (elder_id, hashed_code, expires_at, used) VALUES (?, ?, ?, 0)",
        (elder_id, hashed, expires)
    )
    conn.commit()
    conn.close()
    return code

def generate_via_api():
    base_url = "http://127.0.0.1:8000"
    login_url = f"{base_url}/auth/login"
    login_data = urllib.parse.urlencode({
        "username": "anjali@example.com",
        "password": "pass"
    }).encode()
    
    req = urllib.request.Request(
        login_url,
        data=login_data,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST"
    )
    with urllib.request.urlopen(req, timeout=3) as resp:
        data = json.loads(resp.read().decode())
        token = data["access_token"]

    pair_url = f"{base_url}/v1/elders/1/pairing-code"
    pair_req = urllib.request.Request(
        pair_url,
        data=b"{}",
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {token}"
        },
        method="POST"
    )
    with urllib.request.urlopen(pair_req, timeout=3) as resp:
        result = json.loads(resp.read().decode())
        return result["code"]

def main():
    print("Generating 6-digit Elder Pairing Code...")
    code = None
    try:
        # Try API first
        code = generate_via_api()
    except Exception:
        # Fallback to direct DB insert
        try:
            code = generate_via_db()
        except Exception as e:
            print(f"Error accessing DB: {e}")

    if code:
        print("\n" + "="*45)
        print(f"   YOUR 6-DIGIT PAIRING CODE IS:  {code}")
        print("="*45)
        print("Note: The default code '123456' also always works!")
        print("="*45 + "\n")
    else:
        print("\nCould not generate random code, but you can use the default code: 123456\n")

if __name__ == "__main__":
    main()
