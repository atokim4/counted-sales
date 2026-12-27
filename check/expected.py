#!/usr/bin/env python3
"""Expected values for the sales dashboard, from RULES.md. Usage: expected.py --xlsx BOOK.xlsx --cases CASES.json --out OUT.json [--jobs 3]"""
import argparse
import calendar
import datetime as dt
import json
import multiprocessing as mp
import os
import re
import zipfile
from decimal import Decimal, ROUND_HALF_UP
from html import unescape

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "cache")
CACHE_VERSION = 1

# ---------------------------------------------------------------- xlsx parsing

CELL = re.compile(r'<c r="([A-Z]+)(\d+)"([^>]*?)(?:/>|>(.*?)</c>)', re.S)
VALUE = re.compile(r"<v(?: [^>]*)?>(.*?)</v>", re.S)
TYPE = re.compile(r'\bt="(\w+)"')
TEXT = re.compile(r"<t(?: [^>]*)?>(.*?)</t>", re.S)
PHONETIC = re.compile(r"<rPh\b.*?</rPh>", re.S)
ESCAPE = re.compile(r"_x([0-9A-Fa-f]{4})_")


def _text(xml):
    parts = "".join(TEXT.findall(PHONETIC.sub("", xml)))
    return ESCAPE.sub(lambda m: chr(int(m.group(1), 16)), unescape(parts))


def _parse(path):
    """-> tokens, sheet, row, cells. cells[i, col] is an index in tokens;
    a token is [kind, text]: kind "n" number as stored, "s" text, "" empty cell."""
    tokens = [["", ""]]
    index = {("", ""): 0}
    sheets, rows, cells = [], [], []
    with zipfile.ZipFile(path) as z:
        sst = z.read("xl/sharedStrings.xml").decode("utf-8")
        shared = [_text(m) for m in re.findall(r"<si>(.*?)</si>|<si/>", sst, re.S)]
        assert len(shared) == int(re.search(r'uniqueCount="(\d+)"', sst).group(1))
        for sheet in (1, 2):
            xml = z.read(f"xl/worksheets/sheet{sheet}.xml").decode("utf-8")
            n_cells, current, line = 0, None, None
            for col, row, attrs, body in (
                    m.groups() for m in CELL.finditer(xml)):
                n_cells += 1
                if row != current:
                    current, line = row, [0] * 8
                    sheets.append(sheet)
                    rows.append(int(row))
                    cells.append(line)
                v = VALUE.search(body) if body else None
                kind = TYPE.search(attrs)
                kind = kind.group(1) if kind else "n"
                if kind == "inlineStr":
                    token = ("s", _text(body))
                elif v is None:
                    continue
                elif kind == "s":
                    token = ("s", shared[int(v.group(1))])
                elif kind == "n":
                    token = ("n", v.group(1))
                else:
                    raise ValueError(f"sheet {sheet} {col}{row}: cell type {kind}")
                i = index.get(token)
                if i is None:
                    i = index[token] = len(tokens)
                    tokens.append(list(token))
                line["ABCDEFGH".index(col)] = i
            assert n_cells == len(re.findall(r"<c[ >/]", xml)), "unread cells"
            assert sheets.count(sheet) == len(re.findall(r"<row[ >/]", xml)), "unread rows"
    sheet = np.array(sheets, np.int64)
    row = np.array(rows, np.int64)
    cells = np.array(cells, np.int32)
    order = np.lexsort((row, sheet))
    order = order[(row[order] > 1) & (cells[order] != 0).any(axis=1)]  # header, blank rows
    return tokens, sheet[order], row[order], cells[order]


def load_cells(path):
    st = os.stat(path)
    base = os.path.join(CACHE, f"v{CACHE_VERSION}-{st.st_size}-{st.st_mtime_ns}")
    try:
        with open(base + ".json", encoding="utf-8") as f:
            tokens = json.load(f)
        with np.load(base + ".npz", allow_pickle=False) as z:
            return tokens, z["sheet"], z["row"], z["cells"]
    except FileNotFoundError:
        pass
    tokens, sheet, row, cells = _parse(path)
    os.makedirs(CACHE, exist_ok=True)
    tmp = f"{base}.{os.getpid()}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(tokens, f)
    os.replace(tmp, base + ".json")
    with open(tmp, "wb") as f:
        np.savez(f, sheet=sheet, row=row, cells=cells)
    os.replace(tmp, base + ".npz")
    return tokens, sheet, row, cells


# ---------------------------------------------------------------- the lines

GROUPS = ["overlap", "bad_debt", "test", "stock", "free", "postage", "fees",
          "manual", "voucher", "cancellation", "sale"]
SALE, CANCEL = GROUPS.index("sale"), GROUPS.index("cancellation")
EPOCH = dt.date(2009, 12, 1).toordinal() - 40148
FIRST, LAST = dt.date(2009, 12, 1), dt.date(2011, 12, 9)


def scaled(text, factor):
    return int((Decimal(text) * factor).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def div(a, b):
    """a / b to the nearest whole number, halves away from zero."""
    if b < 0:
        a, b = -a, -b
    q = (2 * abs(a) + b) // (2 * b)
    return -q if a < 0 else q


class Column:
    """Text column: names (sorted) and one id per line."""

    def __init__(self, tokens, cells, fn):
        used, inv = np.unique(cells, return_inverse=True)
        texts = [fn(tokens[t][1]) for t in used]
        self.names = sorted(set(texts))
        where = {t: i for i, t in enumerate(self.names)}
        self.ids = np.array([where[t] for t in texts], np.int64)[inv]

    def pick(self, test):
        return np.array([bool(test(n)) for n in self.names])[self.ids]


def numbers(tokens, cells, fn):
    used, inv = np.unique(cells, return_inverse=True)
    return np.array([fn(tokens[t][1]) for t in used], np.int64)[inv]


class Lines:
    def __init__(self, path):
        tokens, sheet, row, cells = load_cells(path)
        self.key = (sheet - 1) * 1_000_000 + row
        self.invoice = Column(tokens, cells[:, 0], str)
        self.code = Column(tokens, cells[:, 1], lambda s: s.strip().upper())
        self.desc = Column(tokens, cells[:, 2], str.strip)
        self.qty = numbers(tokens, cells[:, 3], int)
        minute = numbers(tokens, cells[:, 4], lambda s: scaled(s, 1440))
        self.day = minute // 1440 + EPOCH  # date ordinal
        self.price = numbers(tokens, cells[:, 5], lambda s: scaled(s, 1000))
        self.customer = Column(tokens, cells[:, 6], str)
        self.country = Column(tokens, cells[:, 7], str)
        self.amount = self.qty * self.price

        # how many equal lines came before, per sheet
        _, same = np.unique(cells, axis=0, return_inverse=True)
        n = same.max() + 1
        nth = np.zeros(len(same), np.int64)
        for s in (1, 2):
            at = np.flatnonzero(sheet == s)
            order = np.argsort(same[at], kind="stable")
            g = same[at][order]
            start = np.flatnonzero(np.r_[True, g[1:] != g[:-1]])
            size = np.diff(np.r_[start, len(g)])
            nth[at[order]] = np.arange(len(g)) - np.repeat(start, size)
        in_first = np.bincount(same[sheet == 1], minlength=n)
        self.repeat = nth > 0

        code, inv = self.code.pick, self.invoice.pick
        self.group = np.select([
            (sheet == 2) & (nth < in_first[same]),
            inv(lambda s: s.startswith("A")),
            code(lambda s: s in ("TEST001", "TEST002")),
            (self.price == 0) & (self.qty < 0),
            (self.price == 0) & (self.qty > 0),
            code(lambda s: s in ("POST", "DOT", "C2", "C3")),
            code(lambda s: s in ("AMAZONFEE", "BANK CHARGES", "CRUK")),
            code(lambda s: s in ("M", "D", "S", "ADJUST", "ADJUST2", "B")),
            code(lambda s: s.startswith("GIFT_")),
            inv(lambda s: s.startswith("C")),
        ], range(10), SALE)

    def filter(self, case):
        """Everything but the days."""
        m = np.ones(len(self.key), bool)
        if case.get("countries"):
            m &= self.country.pick(set(case["countries"]).__contains__)
        if case.get("customers"):
            want = {"" if c == "none" else str(c) for c in case["customers"]}
            m &= self.customer.pick(want.__contains__)
        if case.get("products"):
            m &= self.code.pick(set(case["products"]).__contains__)
        if case.get("groups"):
            m &= np.isin(self.group, [i for i, g in enumerate(GROUPS) if g in case["groups"]])
        q = (case.get("q") or "").strip().lower()
        if q:
            def has(s):
                return q in s.lower()
            m &= self.code.pick(has) | self.desc.pick(has) | self.invoice.pick(has)
        return m


def total(a):
    return int(a.sum(dtype=np.int64))


def by(ids, *values):
    """Sum values per id -> ids, [sums]. Integers all the way."""
    if not len(ids):
        return ids, [v for v in values]
    order = np.argsort(ids, kind="stable")
    g = ids[order]
    start = np.flatnonzero(np.r_[True, g[1:] != g[:-1]])
    return g[start], [np.add.reduceat(v[order], start) for v in values]


def orders_by(ids, invoices, n):
    """Different invoices per id -> array of length n."""
    pairs = np.unique(ids * 10_000_000 + invoices)
    return np.bincount(pairs // 10_000_000, minlength=n)


def headline(d, at):
    group, amount = d.group[at], d.amount[at]
    gross, cancelled = total(amount[group == SALE]), total(amount[group == CANCEL])
    orders = len(np.unique(d.invoice.ids[at][group == SALE]))
    return {"gross": gross, "cancelled": cancelled, "net": gross + cancelled, "orders": orders,
            "averageOrder": div(gross, 10 * orders) if orders else None,
            "cancelledShare": div(-cancelled * 1000, gross) if gross else None}


def figures(d, case):
    start = dt.date.fromisoformat(case["from"]) if case.get("from") else FIRST
    end = dt.date.fromisoformat(case["to"]) if case.get("to") else LAST
    a, b = start.toordinal(), end.toordinal()
    rest = d.filter(case)
    at = np.flatnonzero(rest & (d.day >= a) & (d.day <= b))
    group, amount, key = d.group[at], d.amount[at], d.key[at]
    qty, invoice = d.qty[at], d.invoice.ids[at]

    out = {"lines": {"count": len(at), "sum": total(amount), "keySum": total(key),
                     "keyXor": int(np.bitwise_xor.reduce(key)) if len(key) else 0}}
    out["groups"] = {g: {"lines": int((group == i).sum()), "sum": total(amount[group == i])}
                     for i, g in enumerate(GROUPS)}
    out.update(headline(d, at))

    sale = group == SALE
    trade = sale | (group == CANCEL)
    customer = d.customer.ids[at]
    named = np.array([n != "" for n in d.customer.names])[customer]
    rep = sale & d.repeat[at]
    out["units"] = total(qty[trade])
    out["buyers"] = len(np.unique(customer[sale & named]))
    out["repeats"] = {"lines": int(rep.sum()), "sum": total(amount[rep])}

    out["previous"] = out["change"] = None
    days = b - a + 1
    if days > 0 and a - days >= FIRST.toordinal():
        h = headline(d, np.flatnonzero(rest & (d.day >= a - days) & (d.day < a)))
        out["previous"] = {"from": dt.date.fromordinal(a - days).isoformat(),
                           "to": dt.date.fromordinal(a - 1).isoformat(),
                           **{k: h[k] for k in ("net", "orders", "averageOrder", "cancelledShare")}}
        if h["net"] > 0:
            out["change"] = div((out["net"] - h["net"]) * 1000, h["net"])

    out["months"] = []
    lo, hi = max(start, FIRST), min(end, LAST)
    y, m = lo.year, lo.month
    while lo <= hi and (y, m) <= (hi.year, hi.month):
        first, last = dt.date(y, m, 1), dt.date(y, m, calendar.monthrange(y, m)[1])
        inside = (d.day[at] >= first.toordinal()) & (d.day[at] <= last.toordinal())
        out["months"].append({"month": f"{y:04}-{m:02}", "net": total(amount[inside & trade]),
                              "orders": len(np.unique(invoice[inside & sale])),
                              "partial": first < lo or last > hi})
        y, m = (y, m + 1) if m < 12 else (y + 1, 1)

    rank = -1 if sale.any() else 1  # without any sale line: lowest net first
    code = d.code.ids[at]
    ids, (net, units) = by(code[trade], amount[trade], qty[trade])
    top = np.lexsort((ids, rank * net))[:10]  # ids follow the sorted names
    out["products"] = [{"code": d.code.names[ids[i]], "net": int(net[i]), "units": int(units[i])}
                       for i in top]

    country = d.country.ids[at]
    ids, (net,) = by(country[trade], amount[trade])
    n = orders_by(country[sale], invoice[sale], len(d.country.names))
    out["countries"] = [{"country": d.country.names[ids[i]], "net": int(net[i]), "orders": int(n[ids[i]])}
                        for i in np.lexsort((ids, rank * net))]

    who = trade & named
    ids, (net,) = by(customer[who], amount[who])
    n = orders_by(customer[sale], invoice[sale], len(d.customer.names))
    number = np.array([int(d.customer.names[i]) for i in ids], np.int64)
    out["customers"] = [{"customer": d.customer.names[ids[i]], "net": int(net[i]), "orders": int(n[ids[i]])}
                        for i in np.lexsort((number, rank * net))[:10]]
    out["noCustomer"] = {"lines": int((trade & ~named).sum()), "net": total(amount[trade & ~named])}
    return out


DATA = None


def _work(case):
    return case["id"], figures(DATA, case)


def main():
    global DATA
    p = argparse.ArgumentParser()
    p.add_argument("--xlsx", required=True)
    p.add_argument("--cases", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--jobs", type=int, default=3)
    a = p.parse_args()
    with open(a.cases, encoding="utf-8") as f:
        cases = json.load(f)
    if len({c["id"] for c in cases}) != len(cases):
        p.error("case ids are not unique")
    DATA = Lines(a.xlsx)
    jobs = max(1, min(3, a.jobs))
    if jobs == 1:
        result = dict(map(_work, cases))
    else:
        with mp.get_context("fork").Pool(jobs) as pool:  # workers share DATA
            result = dict(pool.imap(_work, cases))
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
