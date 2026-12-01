# Сверка двух независимых цифровых версий текста Корана по буквам и разбиению на слова.
# Запуск: python3 -I tools/crosscheck_text.py <quran-json/dist/quran.json> <qurandb из npm-пакета quran>
# Результат на 01.12.2026: буквы совпадают во всех 6236 аятах, кроме оформления
# (12:39, 12:41 — мелкая йа); разбиение слов отличается в 9 аятах (بعدما / بعد ما и т.п.).
import json, sqlite3, sys, re, collections
qj, db = sys.argv[1], sys.argv[2]
d = json.load(open(qj))
c = sqlite3.connect(f'file:{db}?mode=ro', uri=True)
tz = {(a,b):t for a,b,t in c.execute('select chapter,verse,ar from ar')}
LET = re.compile('[ء-غف-يٱ]')
MAP = str.maketrans({'ٱ':'ا','أ':'ا','إ':'ا','آ':'ا','ى':'ي','ؤ':'و','ئ':'ي','ة':'ه','ء':None})
def skel(w): return ''.join(ch for ch in w if LET.match(ch)).translate(MAP)
wc=[]; mism=[]
for s in d:
    for v in s['verses']:
        a = v['text'].split(); b = tz[(s['id'], v['id'])].split()
        if v['id']==1 and s['id'] not in (1,9) and skel(b[0])=='بسم': b=b[4:]
        a2=[skel(t) for t in a]; b2=[skel(t) for t in b]
        if len(a2)!=len(b2): wc.append((s['id'],v['id']))
        if ''.join(a2)!=''.join(b2): mism.append((s['id'],v['id'],' '.join(a2),' '.join(b2)))
print('word-count diffs:', wc)
for k in wc: print(k, '\n  QE:', [x for x in d[k[0]-1]['verses'][k[1]-1]['text'].split()], '\n  TZ:', tz[k].split())
print('letter-skeleton diffs (ignoring spaces):', len(mism))
for m in mism[:20]: print(m)
