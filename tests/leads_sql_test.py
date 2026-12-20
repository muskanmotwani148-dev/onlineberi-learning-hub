from pathlib import Path
import re
import sqlite3
root=Path(__file__).resolve().parents[1]
src=(root/'cloudflare/src/index.js').read_text(encoding='utf-8')
sql=re.search(r'`(INSERT INTO leads\(.*?updated_at=excluded.updated_at)`',src,re.S).group(1)
migration=next((root/'cloudflare/migrations').glob('*.sql')).read_text(encoding='utf-8')
table=re.search(r'CREATE TABLE IF NOT EXISTS leads \(.*?\);',migration,re.S).group(0)
db=sqlite3.connect(':memory:')
db.execute(table)
values=['test-flow','Asha Test','Pune','amazon','Amazon','guide','Guide','platform',0,0,0,'2026-12-20','2026-12-20']
db.execute(sql,values)
assert db.execute('SELECT name,city,current_step FROM leads').fetchone()==('Asha Test','Pune','platform')
values[7]='done'
db.execute(sql,values)
assert db.execute('SELECT COUNT(*),current_step FROM leads').fetchone()==(1,'done')
print('PASS: lead insert, name/city persistence, and progress update')
