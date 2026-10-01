#!/usr/bin/env python3
"""Lightweight dependency-free SEO validator for MyJournal+."""
from html.parser import HTMLParser
from pathlib import Path
import re, sys

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = {"index.html": "/", "about.html": "/about", "updates.html": "/updates",
          "privacy.html": "/privacy", "terms.html": "/terms"}

class Parser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.title = ""; self.in_title = False; self.h1 = 0
        self.meta = []; self.links = []; self.images = []
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "title": self.in_title = True
        if tag == "h1": self.h1 += 1
        if tag == "meta": self.meta.append(a)
        if tag == "link" and a.get("rel") == "canonical": self.links.append(a.get("href",""))
        if tag == "img": self.images.append(a)
    def handle_endtag(self, tag):
        if tag == "title": self.in_title = False
    def handle_data(self, data):
        if self.in_title: self.title += data

def meta(p, name, value=None):
    for m in p.meta:
        if m.get("name","").lower() == name.lower():
            return m.get("content","")
    return None

errors = []
seen_titles, seen_canon = {}, {}
for f, url in PUBLIC.items():
    pth = ROOT / f
    p = Parser(); p.feed(pth.read_text(encoding="utf-8"))
    title = " ".join(p.title.split())
    desc = meta(p, "description")
    canon = p.links[0] if p.links else None
    if not title: errors.append(f"{f}: missing title")
    if not desc: errors.append(f"{f}: missing description")
    if not canon: errors.append(f"{f}: missing canonical")
    elif canon != "https://myjournalplus.com" + url: errors.append(f"{f}: canonical mismatch: {canon}")
    if p.h1 != 1: errors.append(f"{f}: expected exactly one H1, found {p.h1}")
    for img in p.images:
        if "alt" not in img: errors.append(f"{f}: image missing alt: {img.get('src','')}")
    if title: seen_titles.setdefault(title, []).append(f)
    if canon: seen_canon.setdefault(canon, []).append(f)

for k,v in seen_titles.items():
    if len(v)>1: errors.append(f"duplicate title: {v}")
for k,v in seen_canon.items():
    if len(v)>1: errors.append(f"duplicate canonical: {v}")

robots = (ROOT/"robots.txt").read_text()
sitemap = (ROOT/"sitemap.xml").read_text()
for url in re.findall(r"<loc>(.*?)</loc>", sitemap):
    path = url.replace("https://myjournalplus.com","") or "/"
    if path in {"/login","/signup","/home","/dashboard","/settings","/edit","/preview","/mood","/ai-insights","/payment","/confirm"}:
        errors.append(f"sitemap contains private URL: {url}")

if errors:
    print("SEO validation FAILED")
    print("\n".join("- " + e for e in errors))
    sys.exit(1)
print("SEO validation passed.")
