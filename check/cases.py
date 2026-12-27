"""Seeded filter combinations: cases.py SEED COUNT OUT.json. Fixed edges first, then filters built around a random real line so most find something."""
import sys, json, random, datetime as dt
seed, count, out = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]
R = random.Random(seed)
rows = [l.rstrip('\n').split('\t') for l in open(sys.argv[4])]
rows = [r for r in rows if r[1] != '1']
D0 = dt.date(2009, 12, 1); LAST = dt.date(2011, 12, 9)
day = lambda r: D0 + dt.timedelta(days=int(round(float(r[6]) * 1440) // 1440) - 40148)
code = lambda r: r[3].strip().upper()
GROUPS = 'overlap bad_debt test stock free postage fees manual voucher cancellation sale'.split()
countries = sorted({r[9] for r in rows}); buyers = sorted({r[8] for r in rows if r[8]})
pick = lambda: R.choice(rows)
def case(a=D0, b=LAST, **k):
    return dict(dict(countries=[], customers=[], products=[], groups=[], q=''), **{'from': str(a), 'to': str(b)}, **k)
def span(around, longest):
    n = R.randint(0, longest); a = around - dt.timedelta(days=R.randint(0, n)); return a, a + dt.timedelta(days=n)
r = pick(); d = day(r); canc = R.choice([x for x in rows if x[2][0] == 'C'])
cases = [
    case(), case(LAST, LAST), case(D0, D0), case(d, d), case(dt.date(2010,12,1), dt.date(2011,11,30)), case(dt.date(2010,12,1), dt.date(2010,12,9)),
    case(dt.date(2010,12,1), dt.date(2010,12,1)), case(dt.date(2010,12,9), dt.date(2010,12,31)), case(dt.date(2011,12,1), LAST),
    case(dt.date(2011,12,1), dt.date(2011,12,31)), case(dt.date(2012,1,1), dt.date(2012,1,31)), case(dt.date(2009,1,1), dt.date(2009,11,30)),
    case(dt.date(2009,11,1), dt.date(2012,3,1)), case(dt.date(2011,5,2), dt.date(2011,5,1)), case(dt.date(2011,2,1), dt.date(2011,2,28)),
    case(groups=['cancellation']), case(groups=['overlap']), case(groups=['sale']), case(groups=['stock','free']), case(day(canc), day(canc), groups=['cancellation']),
    case(groups=['postage','fees','manual','voucher','test','bad_debt']), case(customers=['none']), case(customers=[R.choice(buyers)]), case(customers=[R.choice(buyers), 'none']),
    case(customers=['99999']), case(products=['POST']), case(products=['M','D']), case(products=[code(pick())]), case(countries=[R.choice(countries)]), case(countries=['Unspecified','EIRE']),
    case(q='  Heart '), case(q='£20'), case(q='.*'), case(q="%"), case(q="c49"), case(q='zzzz'), case(q="KID'S"), case(q='85123A'),
]
words = lambda t: [w for w in t.split() if len(w) > 2]
while len(cases) < count:
    r = pick(); k = {}
    a, b = span(day(r), R.choice([0, 6, 30, 30, 90, 200, 400, 738]))
    if R.random() < .35: k['countries'] = sorted({r[9], *R.sample(countries, R.choice([0, 0, 1, 3]))})
    if R.random() < .25: k['customers'] = sorted({r[8] or 'none', *R.sample(buyers, R.choice([0, 0, 2, 10]))})
    if R.random() < .25: k['products'] = sorted({code(r), *(code(pick()) for _ in range(R.choice([0, 0, 2, 8])))})
    if R.random() < .3: k['groups'] = R.sample(GROUPS, R.randint(1, 5))
    if R.random() < .3 and words(r[4]): w = R.choice(words(r[4])); k['q'] = R.choice([w, w.lower(), w[:3], r[2][:4], code(r)[:3]])
    cases.append(case(a, b, **k))
for i, c in enumerate(cases): c['id'] = f'c{i+1:03}'
json.dump(cases[:count], open(out, 'w'), indent=0)
