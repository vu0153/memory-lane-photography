#!/usr/bin/env python3
"""Build styles.html (public style guide) from content/style-library.json, reusing aboutus.html's header and footer.
Run after editing the style library:  python3 tools/build-styles-page.py
"""
import json
import re
from html import escape
from pathlib import Path

root = Path(__file__).resolve().parent.parent
lib = json.loads((root / "content/style-library.json").read_text())
about = (root / "aboutus.html").read_text()

head_end = about.index("</head>")
main_start = about.index("<main")
main_end = about.index("</main>") + len("</main>")
head = about[:head_end]
head = re.sub(r"<title>.*?</title>", "<title>Photo Styles and What to Wear | Memory Lane Photo Studio Adelaide</title>", head, flags=re.S)
head = re.sub(r'<meta name="description"[^>]*>', '<meta name="description" content="Five photo styles from Memory Lane Photo Studio Adelaide, with colour palettes and what to wear for each.">', head)
head = head.replace("aboutus.html", "styles.html")
head = re.sub(r'<script type="application/ld\+json">.*?</script>\s*', "", head, flags=re.S)
head = re.sub(r"(og:title\" content=\")[^\"]*", r"\1Photo Styles and What to Wear | Memory Lane Photo Studio", head)
head = re.sub(r"(twitter:title\" content=\")[^\"]*", r"\1Photo Styles and What to Wear | Memory Lane Photo Studio", head)
head += '  <link rel="stylesheet" href="css/styles-page.css?v=1">\n'
top = about[head_end:main_start].replace(' aria-current="page"', "")
bottom = about[main_end:]


def esc(t):
    return escape(str(t), quote=True)


cards = []
for s in lib["styles"]:
    slug = s["key"].replace("_", "-")
    grad = ",".join(c["hex"] for c in s["palette"])
    swatches = "".join(
        f'<li><span class="sp-dot" style="background:{esc(c["hex"])}"></span><b>{esc(c["name"])}</b><code>{esc(c["hex"])}</code></li>'
        for c in s["palette"])
    wear = "".join(f"<li>{esc(t)}</li>" for t in s["dress_code"]["wear"])
    avoid = "".join(f"<li>{esc(t)}</li>" for t in s["dress_code"]["avoid"])
    cards.append(f'''
      <article class="sp-card" id="{slug}">
        <div class="sp-mood" style="background:linear-gradient(120deg,{esc(grad)})">
          <h2>{esc(s["name"])}</h2><p>{esc(s["light"])}</p>
        </div>
        <div class="sp-body">
          <p class="sp-line">{esc(s["one_line"])}</p>
          <p class="sp-best"><b>Best for:</b> {esc(s["best_for"])}</p>
          <h3>Colour palette</h3><ul class="sp-palette">{swatches}</ul>
          <div class="sp-tips"><div><h3>What to wear</h3><ul>{wear}</ul></div>
          <div><h3>Best to avoid</h3><ul>{avoid}</ul></div></div>
        </div>
      </article>''')

nav = "".join(f'<a href="#{s["key"].replace("_", "-")}">{esc(s["name"])}</a>' for s in lib["styles"])
main = f'''<main class="sp-main">
    <section class="section sp-hero">
      <p class="eyebrow">Style guide</p>
      <h1>Find your photo style</h1>
      <p>Each style has its own light, colours and wardrobe. Pick the one that feels like you, or ask us in the chat and we will help you choose.</p>
      <nav class="sp-jump" aria-label="Styles">{nav}</nav>
    </section>
    <section class="section sp-grid">{"".join(cards)}
    </section>
    <section class="section section-alt sp-cta">
      <h2>Not sure which one suits you?</h2>
      <p>Tell us who is in the photos and where you would like to shoot. We will suggest a style and send a full plan with your quote.</p>
      <a class="primary-button" href="index.html#contact">Send an Enquiry</a>
    </section>
  </main>'''

out = head + "</head>" + top[len("</head>"):] + main + bottom
(root / "styles.html").write_text(out)
print("wrote styles.html")
