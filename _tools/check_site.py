#!/usr/bin/env python3
"""Check the site's search and AI-discovery setup. Standard library only.

Run from anywhere:  python3 _tools/check_site.py
GitHub Pages does not publish folders that start with an underscore.
"""
import json
import pathlib
import re
import sys
import xml.etree.ElementTree as ET
from html.parser import HTMLParser

ROOT = pathlib.Path(__file__).resolve().parent.parent
BASE = "https://aequumlabs.com/"
problems = []


def check(ok, message):
    if not ok:
        problems.append(message)


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids, self.metas, self.links, self.ld, self.text = [], {}, [], [], []
        self.canonical, self.h1, self.kind = [], 0, None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if a.get("id"):
            self.ids.append(a["id"])
        if tag == "meta":
            self.metas.setdefault(a.get("name") or a.get("property"), []).append(a.get("content"))
        if tag == "link" and a.get("rel") == "canonical":
            self.canonical.append(a.get("href"))
        if tag == "h1":
            self.h1 += 1
        for key in ("href", "src"):
            if a.get(key):
                self.links.append(a[key])
        if tag in ("script", "style"):
            self.kind = a.get("type") or tag

    def handle_endtag(self, tag):
        if tag in ("script", "style"):
            self.kind = None

    def handle_data(self, data):
        if self.kind == "application/ld+json":
            self.ld.append(data)
        elif self.kind is None:
            self.text.append(data)


html = (ROOT / "index.html").read_text()
page = Page()
page.feed(html)
text = re.sub(r"\s+", " ", " ".join(page.text))

# Page metadata
check(page.canonical == [BASE], f"canonical should be {BASE}: {page.canonical}")
check(page.h1 == 1, f"expected one h1, found {page.h1}")
check(page.metas.get("og:url") == [BASE], "og:url should match the canonical address")
check(page.metas.get("description") == page.metas.get("og:description"), "description and og:description differ")
check(not any("noindex" in (c or "") for c in page.metas.get("robots", [])), "page is marked noindex")
check(len(page.ids) == len(set(page.ids)), "duplicate id attributes")

# Links and assets
for link in page.links:
    if link.startswith("#"):
        check(link[1:] in page.ids, f"broken anchor {link}")
    elif not re.match(r"[a-z]+:", link):
        check((ROOT / link.split("?")[0]).is_file(), f"missing file {link}")

# Structured data
check(len(page.ld) == 1, f"expected one JSON-LD block, found {len(page.ld)}")
nodes = [n for block in page.ld for n in json.loads(block)["@graph"]]
by_id = {n["@id"]: n for n in nodes}
check(len(by_id) == len(nodes), "duplicate @id in the graph")


def walk(value):
    if isinstance(value, dict):
        if set(value) == {"@id"}:
            check(value["@id"] in by_id, f"reference to unknown entity {value['@id']}")
        for item in value.values():
            walk(item)
    elif isinstance(value, list):
        for item in value:
            walk(item)
    elif isinstance(value, str) and value.startswith(BASE):
        path, _, anchor = value[len(BASE):].partition("#")
        if path:
            check((ROOT / path).is_file(), f"structured data points to missing file {path}")


walk(nodes)
for node in nodes:
    url = node.get("url", "")
    if url.startswith(BASE + "#"):
        check(url.split("#")[1] in page.ids, f"no section on the page for {url}")
    # A name in the structured data must also be visible on the page.
    if node["@type"] in ("Organization", "Person", "Service", "CreativeWork"):
        name = node["name"].replace(" (pilot)", "")
        check(name in text, f"'{name}' is not visible on the page")

services = [n for n in nodes if n["@type"] == "Service"]
check(len(services) == html.count('<article id="service-'), "services in the data and on the page differ")

# Discovery files
robots = (ROOT / "robots.txt").read_text()
check(f"Sitemap: {BASE}sitemap.xml" in robots, "robots.txt does not name the sitemap")
check(not re.search(r"(?m)^Disallow:\s*\S", robots), "robots.txt blocks something; is that intended?")
urls = [e.text for e in ET.parse(ROOT / "sitemap.xml").iter() if e.tag.endswith("loc")]
check(urls == [BASE], f"unexpected sitemap contents: {urls}")

if problems:
    print("\n".join("FAIL  " + p for p in problems))
    sys.exit(1)
print(f"OK  {len(nodes)} entities, {len(services)} services, {len(urls)} sitemap URL, all checks passed")
