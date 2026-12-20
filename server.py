#!/usr/bin/env python3
"""Small same-origin dashboard server using only the Python standard library."""
from __future__ import annotations
import hashlib
import hmac
import http.cookies
import json
import os
from pathlib import Path
import secrets
import sqlite3
import threading
import time
import uuid
import webbrowser
from contextlib import contextmanager
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / 'data'
DB = DATA_DIR / 'onlineberi-dashboard.sqlite3'
HOST = os.environ.get('ONLINEBERRY_HOST', '127.0.0.1')
PORT = int(os.environ.get('ONLINEBERRY_PORT', '8765'))
SESSIONS: dict[str, float] = {}
SESSIONS_LOCK = threading.Lock()
SESSION_SECONDS = 8 * 60 * 60
PBKDF2_ROUNDS = 310_000

def connect():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(DB, timeout=15)
    c.row_factory = sqlite3.Row
    c.execute('PRAGMA journal_mode=WAL')
    c.execute('''CREATE TABLE IF NOT EXISTS leads(
      flow_id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '',
      platform TEXT NOT NULL DEFAULT '', platform_label TEXT NOT NULL DEFAULT '',
      topic TEXT NOT NULL DEFAULT '', topic_label TEXT NOT NULL DEFAULT '',
      current_step TEXT NOT NULL DEFAULT 'welcome', social_youtube INTEGER NOT NULL DEFAULT 0,
      social_instagram INTEGER NOT NULL DEFAULT 0, social_whatsapp INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL)''')
    c.execute('''CREATE TABLE IF NOT EXISTS admin(
      id INTEGER PRIMARY KEY CHECK(id=1), salt BLOB NOT NULL, password_hash BLOB NOT NULL)''')
    c.commit()
    return c

@contextmanager
def database():
    c = connect()
    try:
        yield c
        c.commit()
    except Exception:
        c.rollback()
        raise
    finally:
        c.close()

def utc_now():
    return time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())

def password_hash(password: str, salt: bytes) -> bytes:
    return hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'), salt, PBKDF2_ROUNDS)

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, fmt, *args):
        # Avoid writing submitted names or other personal data into routine server logs.
        if self.path.startswith('/api/'):
            return
        super().log_message(fmt, *args)

    def translate_path(self, path):
        requested = Path(super().translate_path(path)).resolve()
        try:
            requested.relative_to(DATA_DIR.resolve())
            return str(ROOT / '__not_public__')
        except ValueError:
            pass
        if requested in {ROOT / 'server.py', ROOT / 'start_dashboard.bat', ROOT / 'DASHBOARD_README.txt'}:
            return str(ROOT / '__not_public__')
        return str(requested)

    def reply(self, status: int, data: dict, headers: dict | None = None):
        raw = json.dumps(data, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(raw)))
        self.send_header('Cache-Control', 'no-store')
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(raw)

    def body(self):
        length = int(self.headers.get('Content-Length', '0') or 0)
        if length > 24_000:
            raise ValueError('Request is too large.')
        if length <= 0:
            return {}
        return json.loads(self.rfile.read(length).decode('utf-8'))

    def token(self):
        jar = http.cookies.SimpleCookie()
        try:
            jar.load(self.headers.get('Cookie', ''))
            return jar['ob_admin'].value if 'ob_admin' in jar else ''
        except Exception:
            return ''

    def authenticated(self):
        token = self.token()
        with SESSIONS_LOCK:
            expiry = SESSIONS.get(token, 0)
            if expiry < time.time():
                SESSIONS.pop(token, None)
                return False
            SESSIONS[token] = time.time() + SESSION_SECONDS
            return True

    def do_GET(self):
        if self.path == '/api/status':
            with database() as c:
                configured = c.execute('SELECT 1 FROM admin WHERE id=1').fetchone() is not None
            return self.reply(200, {'admin_configured': configured, 'authenticated': self.authenticated()})
        if self.path == '/api/admin/leads':
            if not self.authenticated():
                return self.reply(401, {'error': 'Please sign in again.'})
            with database() as c:
                rows = c.execute('SELECT * FROM leads ORDER BY updated_at DESC LIMIT 5000').fetchall()
            return self.reply(200, {'leads': [dict(r) for r in rows]})
        if self.path.startswith('/api/'):
            return self.reply(404, {'error': 'Not found.'})
        if self.path == '/':
            self.path = '/index.html'
        return super().do_GET()

    def do_POST(self):
        try:
            payload = self.body()
        except (ValueError, json.JSONDecodeError, UnicodeDecodeError):
            return self.reply(400, {'error': 'Invalid request.'})

        if self.path == '/api/setup':
            password = str(payload.get('password', ''))
            if len(password) < 10 or len(password) > 256:
                return self.reply(400, {'error': 'Use a password between 10 and 256 characters.'})
            salt = secrets.token_bytes(16)
            with database() as c:
                if c.execute('SELECT 1 FROM admin WHERE id=1').fetchone():
                    return self.reply(409, {'error': 'Admin access is already set up. Sign in instead.'})
                c.execute('INSERT INTO admin(id,salt,password_hash) VALUES(1,?,?)', (salt, password_hash(password, salt)))
            return self.new_session()

        if self.path == '/api/login':
            password = str(payload.get('password', ''))
            with database() as c:
                row = c.execute('SELECT salt,password_hash FROM admin WHERE id=1').fetchone()
            if not row or not hmac.compare_digest(password_hash(password, row['salt']), row['password_hash']):
                return self.reply(401, {'error': 'That password did not match.'})
            return self.new_session()

        if self.path == '/api/logout':
            with SESSIONS_LOCK:
                SESSIONS.pop(self.token(), None)
            return self.reply(200, {'ok': True}, {'Set-Cookie': 'ob_admin=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax'})

        if self.path == '/api/track':
            flow_id = str(payload.get('flow_id', ''))[:80]
            if not flow_id:
                return self.reply(400, {'error': 'Missing flow id.'})
            now = utc_now()
            fields = {
                'name': str(payload.get('name', ''))[:120], 'city': str(payload.get('city', ''))[:120],
                'platform': str(payload.get('platform', ''))[:40], 'platform_label': str(payload.get('platform_label', ''))[:80],
                'topic': str(payload.get('topic', ''))[:60], 'topic_label': str(payload.get('topic_label', ''))[:120],
                'current_step': str(payload.get('current_step', 'welcome'))[:30],
                'social_youtube': int(bool(payload.get('social_youtube'))),
                'social_instagram': int(bool(payload.get('social_instagram'))),
                'social_whatsapp': int(bool(payload.get('social_whatsapp'))),
            }
            with database() as c:
                c.execute('''INSERT INTO leads(flow_id,name,city,platform,platform_label,topic,topic_label,current_step,social_youtube,social_instagram,social_whatsapp,created_at,updated_at)
                    VALUES(:flow_id,:name,:city,:platform,:platform_label,:topic,:topic_label,:current_step,:social_youtube,:social_instagram,:social_whatsapp,:now,:now)
                    ON CONFLICT(flow_id) DO UPDATE SET name=excluded.name,city=excluded.city,platform=excluded.platform,platform_label=excluded.platform_label,topic=excluded.topic,topic_label=excluded.topic_label,current_step=excluded.current_step,social_youtube=excluded.social_youtube,social_instagram=excluded.social_instagram,social_whatsapp=excluded.social_whatsapp,updated_at=excluded.updated_at''', {'flow_id':flow_id,**fields,'now':now})
            return self.reply(200, {'ok': True})

        return self.reply(404, {'error': 'Not found.'})

    def new_session(self):
        token = secrets.token_urlsafe(36)
        with SESSIONS_LOCK:
            SESSIONS[token] = time.time() + SESSION_SECONDS
        secure = '; Secure' if self.headers.get('X-Forwarded-Proto', '').lower() == 'https' else ''
        header = f'ob_admin={token}; Max-Age={SESSION_SECONDS}; Path=/; HttpOnly; SameSite=Lax{secure}'
        return self.reply(200, {'ok': True}, {'Set-Cookie': header})

def main():
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    url = f'http://{HOST}:{PORT}/dashboard.html'
    print(f'OnlineBeri dashboard server: {url}')
    print('Admin records are stored in data/onlineberi-dashboard.sqlite3')
    threading.Timer(0.8, webbrowser.open, args=(url,)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\nDashboard server stopped.')
    finally:
        server.server_close()

if __name__ == '__main__':
    main()
