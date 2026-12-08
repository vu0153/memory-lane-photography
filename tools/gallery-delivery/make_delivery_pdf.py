#!/usr/bin/env python3
"""Memory Lane gallery delivery PDF (design of ML-2026-1630, Aman), two A4 pages.

Usage:  python3 make_delivery_pdf.py delivery.json output.pdf
Input JSON (see sample.json):
  reference, client_names ("Aman & Partner"), first_name, location, shoot_date ("22 November 2026"),
  drive_url, photo_count, cover_image (path to JPEG/PNG/WebP), style_key (optional),
  note (optional personal wish), download_by ("31 January 2027", optional), review_url (optional)
Client data stays where you run it: never commit generated PDFs, inputs or cover images.
"""
import json
import sys
from pathlib import Path
from xml.sax.saxutils import escape

from PIL import Image, ImageOps
from reportlab.graphics import renderPDF
from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
for name, file in [("Garamond", "EBGaramond_400Regular"), ("Garamond-Semi", "EBGaramond_600SemiBold"),
                   ("Noto", "NotoSans_400Regular"), ("Noto-Semi", "NotoSans_600SemiBold"),
                   ("Noto-Italic", "NotoSans_400Regular_Italic")]:
    pdfmetrics.registerFont(TTFont(name, str(HERE / "fonts" / f"{file}.ttf")))

W, H = A4
CREAM = HexColor("#F5F0E8")
CARD = HexColor("#FFFFFF")
WARM = HexColor("#ECE5DA")
GOLD = HexColor("#B98A4E")
INK = HexColor("#222222")
MUTED = HexColor("#6E6A64")
LINE = HexColor("#D8CFC2")
BLACK = HexColor("#1E1E1E")
M = 18 * mm  # side margin

STUDIO = {"name": "Ricky Vu", "phone": "0492 830 966", "email": "ngoclong327@gmail.com",
          "web": "memorylaneadelaide.com", "ig": "@memorylanephotostudio"}

body = ParagraphStyle("body", fontName="Noto", fontSize=10.5, leading=15, textColor=INK)
small = ParagraphStyle("small", parent=body, fontSize=9.5, leading=13.5, textColor=MUTED)
eyebrow = ParagraphStyle("eyebrow", fontName="Noto-Semi", fontSize=8, leading=10, textColor=GOLD)


def style_name(key):
    if not key:
        return None
    lib = json.loads((ROOT / "content" / "style-library.json").read_text())
    s = next((s for s in lib["styles"] if s["key"] == key), None)
    return s["name"] if s else None


def cover_crop(path, w_pt, h_pt):
    """Centre-crop the cover to the box ratio and keep enough pixels for print."""
    im = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
    target = w_pt / h_pt
    iw, ih = im.size
    if iw / ih > target:
        nw = int(ih * target)
        im = im.crop(((iw - nw) // 2, 0, (iw - nw) // 2 + nw, ih))
    else:
        nh = int(iw / target)
        top = max(0, int((ih - nh) * 0.35))  # keep faces, which usually sit in the upper half
        im = im.crop((0, top, iw, top + nh))
    im.thumbnail((1600, 1600))
    return ImageReader(im)


def para(c, text, style, x, y_top, width):
    """Draw a paragraph with its top at y_top and return the new y below it."""
    p = Paragraph(text, style)
    _, h = p.wrap(width, H)
    p.drawOn(c, x, y_top - h)
    return y_top - h


def rounded_box(c, x, y, w, h, fill, stroke=None, r=5 * mm):
    c.saveState()
    c.setFillColor(fill)
    if stroke:
        c.setStrokeColor(stroke)
        c.setLineWidth(0.6)
    c.roundRect(x, y, w, h, r, stroke=1 if stroke else 0, fill=1)
    c.restoreState()


def page_one(c, d, cover):
    c.setFillColor(CREAM)
    c.rect(0, 0, W, H, stroke=0, fill=1)
    photo_h = H * 0.70
    if cover:
        c.drawImage(cover_crop(cover, W, photo_h), 0, H - photo_h, W, photo_h)
    c.drawImage(ImageReader(str(HERE / "logo.png")), M, H - M - 16 * mm, 16 * mm, 16 * mm, mask="auto")
    y = H - photo_h - 12 * mm
    c.setFillColor(GOLD)
    c.setFont("Noto-Semi", 8.5)
    c.drawString(M, y, "MEMORY LANE PHOTO STUDIO")
    c.setFillColor(INK)
    c.setFont("Garamond-Semi", 34)
    c.drawString(M, y - 14 * mm, "Your Gallery Is Ready")
    c.setFont("Garamond", 21)
    c.drawString(M, y - 24 * mm, d["client_names"])
    c.setFillColor(MUTED)
    c.setFont("Noto", 10)
    c.drawString(M, y - 31 * mm, "  |  ".join(v for v in [d.get("location"), d.get("shoot_date")] if v))
    c.setStrokeColor(GOLD)
    c.setLineWidth(1)
    c.line(M, y - 36 * mm, M + 26 * mm, y - 36 * mm)
    c.setFillColor(MUTED)
    c.setFont("Noto", 10)
    c.drawString(M, y - 43 * mm, d.get("thanks") or "Thank you for trusting us to capture these moments.")
    c.setFont("Noto", 8.5)
    c.drawRightString(W - M, 14 * mm, d["reference"])
    c.showPage()


def page_two(c, d, cover):
    c.setFillColor(CREAM)
    c.rect(0, 0, W, H, stroke=0, fill=1)
    strip = 44 * mm
    if cover:
        c.drawImage(cover_crop(cover, W, strip), 0, H - strip, W, strip)
    else:
        c.setFillColor(WARM)
        c.rect(0, H - strip, W, strip, stroke=0, fill=1)
    bar = 12 * mm
    c.setFillColor(BLACK)
    c.rect(0, H - strip - bar, W, bar, stroke=0, fill=1)
    c.setFillColor(HexColor("#FFFFFF"))
    c.setFont("Noto-Semi", 8.5)
    c.drawString(M, H - strip - bar + 4.4 * mm, "MEMORY LANE PHOTO STUDIO")
    c.drawRightString(W - M, H - strip - bar + 4.4 * mm, d["reference"])

    width = W - 2 * M
    y = H - strip - bar - 12 * mm
    c.setFillColor(INK)
    c.setFont("Garamond-Semi", 28)
    c.drawString(M, y - 8 * mm, "Your photographs are ready")
    y -= 12 * mm
    first = escape(d.get("first_name") or d["client_names"].split(" ")[0])
    intro = d.get("intro") or (f"Thank you, {first}, for choosing Memory Lane Photo Studio. It was a pleasure photographing "
                               f"you at {escape(d.get('location') or 'your session')}, and we hope these images become a "
                               "beautiful reminder of this time in your lives.")
    y = para(c, intro, body, M, y, width) - 6 * mm

    # Gallery card: QR, link and the facts people ask about.
    card_h = 52 * mm
    rounded_box(c, M, y - card_h, width, card_h, CARD, LINE)
    qr = QrCodeWidget(d["drive_url"])
    x1, y1, x2, y2 = qr.getBounds()
    size = 38 * mm
    drawing = Drawing(size, size, transform=[size / (x2 - x1), 0, 0, size / (y2 - y1), 0, 0])
    drawing.add(qr)
    renderPDF.draw(drawing, c, M + 7 * mm, y - card_h + 7 * mm)
    tx = M + 52 * mm
    tw = width - 58 * mm
    c.setFillColor(GOLD)
    c.setFont("Noto-Semi", 8)
    c.drawString(tx, y - 9 * mm, "OPEN YOUR PRIVATE GALLERY")
    c.setFillColor(INK)
    c.setFont("Garamond-Semi", 19)
    c.drawString(tx, y - 17 * mm, "Scan or tap to view")
    facts = [f"{int(d['photo_count'])} edited photographs"]
    if style_name(d.get("style_key")):
        facts.append(f"Style: {style_name(d['style_key'])}")
    c.setFillColor(MUTED)
    c.setFont("Noto", 9.5)
    c.drawString(tx, y - 23.5 * mm, "  ·  ".join(facts))
    c.setFillColor(INK)
    c.setFont("Noto-Semi", 10.5)
    c.drawString(tx, y - 31.5 * mm, "Open Google Drive Gallery")
    c.linkURL(d["drive_url"], (tx, y - 33 * mm, tx + 50 * mm, y - 28 * mm), relative=0)
    c.setStrokeColor(GOLD)
    c.setLineWidth(0.8)
    c.line(tx, y - 33 * mm, tx + c.stringWidth("Open Google Drive Gallery", "Noto-Semi", 10.5), y - 33 * mm)
    url_end = para(c, f'<link href="{escape(d["drive_url"])}">{escape(d["drive_url"])}</link>',
                   ParagraphStyle("url", parent=small, fontSize=8.5, leading=11.5, wordWrap="CJK"), tx, y - 36 * mm, tw)
    y = min(y - card_h, url_end - 3 * mm) - 8 * mm

    c.setFillColor(INK)
    c.setFont("Garamond-Semi", 18)
    c.drawString(M, y - 5 * mm, "A small note from us")
    y = para(c, "Please take your time looking through the gallery. If there is anything you would like us to review, "
                "or a small adjustment to any photograph, just reply to our email. We are happy to help.", body,
             M, y - 8 * mm, width) - 5 * mm

    c.setStrokeColor(LINE)
    c.setLineWidth(0.6)
    c.line(M, y, W - M, y)
    y -= 5 * mm
    y = para(c, "KEEP YOUR MEMORIES SAFE", eyebrow, M, y, width) - 1.5 * mm
    keep = "Please download the full gallery and keep a second copy on your computer, an external drive or cloud storage."
    if d.get("download_by"):
        keep += f" We keep the online gallery available until {escape(d['download_by'])}."
    y = para(c, keep, small, M, y, width) - 4 * mm
    y = para(c, "SHARE THE LOVE", eyebrow, M, y, width) - 1.5 * mm
    share = (f"You are welcome to share your photos online. Tag us at {STUDIO['ig']} so we can see them, and please "
             "don't add filters or crop out our edits.")
    if d.get("review_url"):
        share += (f' If you enjoyed your session, a short <link href="{escape(d["review_url"])}"><u>Google review</u></link>'
                  " means the world to a small studio.")
    y = para(c, share, small, M, y, width) - 6 * mm

    # Wishes box, then the footer strictly below it (the old layout let them overlap).
    wish = escape(d.get("note") or "We hope these photographs bring back the feeling of the day every time you look at them.")
    wp = Paragraph(wish, body)
    _, wh = wp.wrap(width - 14 * mm, H)
    box_h = wh + 20 * mm
    footer_top = 22 * mm
    if y - box_h < footer_top + 4 * mm:
        raise SystemExit("Page 2 content is too long: shorten the intro or the note and re-render.")
    box_y = y - box_h
    rounded_box(c, M, box_y, width, box_h, WARM)
    c.setFillColor(INK)
    c.setFont("Garamond-Semi", 17)
    c.drawString(M + 7 * mm, box_y + box_h - 10 * mm, "With our warmest wishes")
    wp.drawOn(c, M + 7 * mm, box_y + box_h - 13 * mm - wh)

    c.setStrokeColor(LINE)
    c.line(M, footer_top - 2 * mm, W - M, footer_top - 2 * mm)
    c.setFillColor(MUTED)
    c.setFont("Noto", 8.5)
    c.drawString(M, footer_top - 7 * mm, f"{STUDIO['name']}  |  {STUDIO['phone']}  |  {STUDIO['email']}")
    c.drawString(M, footer_top - 11.5 * mm, f"{STUDIO['web']}  |  {STUDIO['ig']}")
    c.drawRightString(W - M, footer_top - 11.5 * mm, "Memory Lane Photo Studio")
    c.showPage()


def build(d, out):
    for k in ("reference", "client_names", "drive_url", "photo_count"):
        if not d.get(k):
            raise SystemExit(f"missing {k}")
    if not str(d["drive_url"]).startswith("https://drive.google.com/"):
        raise SystemExit("drive_url must be a Google Drive link")
    cover = d.get("cover_image")
    if cover and not Path(cover).exists():
        raise SystemExit(f"cover image not found: {cover}")
    c = canvas.Canvas(str(out), pagesize=A4)
    c.setTitle(f"Your Gallery Is Ready {d['reference']}")
    c.setAuthor("Memory Lane Photo Studio")
    page_one(c, d, cover)
    page_two(c, d, cover)
    c.save()


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    build(json.loads(Path(sys.argv[1]).read_text()), Path(sys.argv[2]))
