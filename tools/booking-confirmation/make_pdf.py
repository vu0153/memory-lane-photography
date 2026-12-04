#!/usr/bin/env python3
"""Memory Lane Photo Studio booking confirmation PDF (design of ML-2026-1629).

Usage:  python3 make_pdf.py booking.json output.pdf
Input:  JSON, see sample.json. Unknown values may be omitted; they print as "To be confirmed".
Output: A4 PDF. Client data stays wherever you run it: never commit generated PDFs or inputs.
"""
import json
import sys
from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (KeepTogether, ListFlowable, ListItem, Paragraph, SimpleDocTemplate,
                                Spacer, Table, TableStyle)
from xml.sax.saxutils import escape

FONTS = Path(__file__).parent / "fonts"
for name in ["Carlito-Regular", "Carlito-Bold", "Carlito-Italic", "Caladea-Regular", "Caladea-Bold", "Caladea-Italic"]:
    pdfmetrics.registerFont(TTFont(name, str(FONTS / f"{name}.ttf")))

NAVY = HexColor("#1F2C3F")
GOLD = HexColor("#C9A45C")
RULE = HexColor("#E2D3B0")
TEXT = HexColor("#2B2B2B")
MUTED = HexColor("#6B6B6B")
TBC = "To be confirmed"

STUDIO = {
    "contacts": [("Ricky Vu", "0492 830 966"), ("Mark Lee", "0428 059 523"), ("Email", "ngoclong327@gmail.com"),
                 ("Website", "memorylaneadelaide.com"), ("Instagram", "@memorylanephotostudio")],
    "tagline": "Capturing moments you'll never want to forget.",
}

body = ParagraphStyle("body", fontName="Carlito-Regular", fontSize=11, leading=14.5, textColor=TEXT)
body_bold = ParagraphStyle("bodyb", parent=body, fontName="Carlito-Bold")
label = ParagraphStyle("label", fontName="Carlito-Bold", fontSize=8.5, leading=11, textColor=NAVY)
value = ParagraphStyle("value", parent=body, fontSize=10.5, leading=13.5)
section = ParagraphStyle("section", fontName="Caladea-Bold", fontSize=11.5, leading=14, textColor=NAVY,
                         spaceBefore=9, spaceAfter=1, charSpace=1.6)
note = ParagraphStyle("note", parent=body, fontName="Carlito-Italic", fontSize=9.5, leading=12.5, textColor=MUTED)
plan_time = ParagraphStyle("pt", parent=label, fontSize=9)
contact_v = ParagraphStyle("cv", parent=value, textColor=MUTED)
sig_name = ParagraphStyle("sig", fontName="Caladea-Bold", fontSize=15, leading=18, textColor=NAVY)
tagline = ParagraphStyle("tag", fontName="Caladea-Italic", fontSize=10, leading=13, textColor=GOLD)


def p(text, style=value):
    return Paragraph(escape(str(text)), style)


def heading(text):
    return [Paragraph(f'<font name="Caladea-Bold">{escape(text.upper())}</font>', section),
            Table([[""]], colWidths=["100%"], rowHeights=[4],
                  style=[("LINEBELOW", (0, 0), (-1, -1), 0.8, GOLD)])]


def header(canvas, doc, reference):
    w, h = A4
    x, top, bw, bh = 12 * mm, h - 10 * mm, w - 24 * mm, 31 * mm
    canvas.saveState()
    canvas.setFillColor(NAVY)
    canvas.rect(x, top - bh, bw, bh, stroke=0, fill=1)
    canvas.setFillColor(GOLD)
    canvas.setFont("Carlito-Bold", 9)
    canvas.drawCentredString(w / 2, top - 8.5 * mm, "MEMORY LANE PHOTO STUDIO", charSpace=2.4)
    canvas.setFillColor(HexColor("#FFFFFF"))
    canvas.setFont("Caladea-Bold", 24)
    canvas.drawCentredString(w / 2, top - 19 * mm, "Booking Confirmation")
    canvas.setFont("Carlito-Regular", 8.5)
    canvas.drawCentredString(w / 2, top - 26 * mm, f"REFERENCE NO. {reference}", charSpace=1.2)
    if doc.page > 1:
        canvas.setFillColor(MUTED)
        canvas.setFont("Carlito-Regular", 8)
        canvas.drawRightString(w - 12 * mm, 8 * mm, f"{reference}  ·  page {doc.page}")
    canvas.restoreState()


def build(data, out):
    ref = data["reference"]
    first = data.get("first_name") or data.get("client_name", "").split(" ")[0] or "there"
    doc = SimpleDocTemplate(str(out), pagesize=A4, leftMargin=12 * mm, rightMargin=12 * mm,
                            topMargin=46 * mm, bottomMargin=12 * mm,
                            title=f"Booking Confirmation {ref}", author="Memory Lane Photo Studio")
    story = [Paragraph(f"Dear {escape(first)},", body_bold), Spacer(1, 2),
             p(data.get("intro") or "Thank you for choosing Memory Lane Photo Studio. We are pleased to confirm your "
               "session and have summarised the arrangements below.", body), Spacer(1, 6)]

    rows = [("Booking reference", ref), ("Client", data.get("client_name")), ("Client email", data.get("client_email")),
            ("Client phone", data.get("client_phone")), ("Session", data.get("session")), ("Date", data.get("date")),
            ("Coverage window", data.get("coverage")), ("Location", data.get("location")),
            ("Meeting point", data.get("meeting_point")), ("Photography focus", data.get("focus")),
            ("Investment", data.get("investment"))]
    rows = [(k, v) for k, v in rows if not (k == "Client phone" and not v)]  # phone is optional
    table = Table([[p(k.upper(), label), p(v or TBC, value)] for k, v in rows], colWidths=[62 * mm, None])
    table.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("LINEBELOW", (0, 0), (-1, -1), 0.6, RULE),
                               ("TOPPADDING", (0, 0), (-1, -1), 2.4), ("BOTTOMPADDING", (0, 0), (-1, -1), 2.4),
                               ("LEFTPADDING", (0, 0), (-1, -1), 0)]))
    story += [table]

    if data.get("included"):
        items = ListFlowable([ListItem(p(t, value), leftIndent=14) for t in data["included"]],
                             bulletType="bullet", start="•", leftIndent=14, bulletFontSize=9, bulletColor=NAVY)
        story += [KeepTogether(heading("What's included") + [Spacer(1, 3), items])]

    if data.get("plan"):
        plan = Table([[p(t, plan_time), p(d, value)] for t, d in data["plan"]], colWidths=[62 * mm, None])
        plan.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0), ("TOPPADDING", (0, 0), (-1, -1), 1.5),
                                  ("BOTTOMPADDING", (0, 0), (-1, -1), 1.5), ("VALIGN", (0, 0), (-1, -1), "MIDDLE")]))
        block = heading("Proposed photography plan") + [Spacer(1, 3), plan]
        if data.get("style_note"):
            block += [Spacer(1, 3), p(data["style_note"], note)]
        story += [KeepTogether(block)]

    if data.get("pending"):
        story += [Spacer(1, 6), p("Still to confirm together: " + "; ".join(data["pending"]) + ".", note)]

    contacts = Table([[p(k, body_bold), p(v, contact_v)] for k, v in STUDIO["contacts"]], colWidths=[66 * mm, None])
    contacts.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0), ("TOPPADDING", (0, 0), (-1, -1), 0.6),
                                  ("BOTTOMPADDING", (0, 0), (-1, -1), 0.6)]))
    closing = [p(data.get("review_line") or "Please review the details above and reply to confirm, or let us know "
                 "if anything needs to be updated.", body), Spacer(1, 3),
               p(data.get("closing") or f"Thank you again, {first}. We look forward to photographing your session.", body),
               Spacer(1, 4), p("Warm regards,", body), Paragraph("Ricky Vu", sig_name),
               p("Memory Lane Photo Studio", contact_v),
               Table([[""]], colWidths=["100%"], rowHeights=[5], style=[("LINEBELOW", (0, 0), (-1, -1), 0.8, GOLD)]),
               Spacer(1, 3), Paragraph(escape(STUDIO["tagline"]), tagline)]
    story += [KeepTogether(heading("Contact") + [Spacer(1, 3), contacts, Spacer(1, 5)] + closing)]

    doc.build(story, onFirstPage=lambda c, d: header(c, d, ref), onLaterPages=lambda c, d: header(c, d, ref))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    build(json.loads(Path(sys.argv[1]).read_text()), Path(sys.argv[2]))
