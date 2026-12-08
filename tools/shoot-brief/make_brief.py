#!/usr/bin/env python3
"""Concept Pack for Ricky (Oscar, Studio Operations): one PDF per shoot, sent once when the client books.

Usage:  python3 make_brief.py brief.json output.pdf
Input JSON (see sample.json): reference, client_name, people, date, time, location, meeting_point,
  style_key, sunset ("8:12 PM"), weather ("24°C, light wind, 10% rain"), permit, client_notes,
  timeline [[time, what]], extra_shots [..], mood_links [[label, url]]
Internal document for Ricky only: never send it to clients, never commit generated files.
"""
import importlib.util
import json
import sys
from pathlib import Path

from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.platypus import KeepTogether, ListFlowable, ListItem, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from xml.sax.saxutils import escape

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("ml_booking", HERE.parent / "booking-confirmation" / "make_pdf.py")
bk = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bk)  # fonts, colours, paragraph styles and the style section from the booking PDF


def header(canvas, doc, reference, title="Concept Pack"):
    w, h = A4
    x, top, bw, bh = 12 * mm, h - 10 * mm, w - 24 * mm, 24 * mm
    canvas.saveState()
    canvas.setFillColor(bk.HexColor("#2F6F5E"))
    canvas.rect(x, top - bh, bw, bh, stroke=0, fill=1)
    canvas.setFillColor(bk.GOLD)
    canvas.setFont("Carlito-Bold", 8.5)
    canvas.drawCentredString(w / 2, top - 7.5 * mm, "OSCAR · STUDIO OPERATIONS · INTERNAL", charSpace=2)
    canvas.setFillColor(bk.HexColor("#FFFFFF"))
    canvas.setFont("Caladea-Bold", 20)
    canvas.drawCentredString(w / 2, top - 17 * mm, f"{title}  ·  {reference}")
    canvas.setFillColor(bk.MUTED)
    canvas.setFont("Carlito-Regular", 8)
    canvas.drawRightString(w - 12 * mm, 8 * mm, f"{reference}  ·  page {doc.page}")
    canvas.restoreState()


def bullets(items):
    return ListFlowable([ListItem(bk.p(t, bk.value), leftIndent=12) for t in items], bulletType="bullet", start="•",
                        leftIndent=12, bulletFontSize=8, bulletColor=bk.NAVY)


def grid(rows, first=48 * mm):
    t = Table([[bk.p(k.upper(), bk.label), bk.p(v or bk.TBC, bk.value)] for k, v in rows], colWidths=[first, None])
    t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("LINEBELOW", (0, 0), (-1, -1), 0.6, bk.RULE),
                           ("TOPPADDING", (0, 0), (-1, -1), 2.2), ("BOTTOMPADDING", (0, 0), (-1, -1), 2.2),
                           ("LEFTPADDING", (0, 0), (-1, -1), 0)]))
    return t


def build(d, out):
    ref = d["reference"]
    style = bk.style_by_key(d.get("style_key"))
    doc = SimpleDocTemplate(str(out), pagesize=A4, leftMargin=12 * mm, rightMargin=12 * mm, topMargin=40 * mm,
                            bottomMargin=14 * mm, title=f"Concept Pack {ref}", author="Memory Lane Photo Studio")
    story = [grid([("Client", d.get("client_name")), ("Who is in the photos", d.get("people")), ("Date", d.get("date")),
                   ("Time", d.get("time")), ("Location", d.get("location")), ("Meeting point", d.get("meeting_point")),
                   ("Sunset", d.get("sunset")), ("Weather", d.get("weather")), ("Permit", d.get("permit"))])]
    if d.get("client_notes"):
        story += [Spacer(1, 4), bk.p("Client notes: " + d["client_notes"], bk.note)]
    if style:
        story += [bk.style_section(style)]
        poses = Table([[bk.p(x["name"], bk.body_bold), bk.p("“" + x["cue"] + "”", bk.value)] for x in style["poses"]],
                      colWidths=[48 * mm, None])
        poses.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0), ("VALIGN", (0, 0), (-1, -1), "TOP"),
                                   ("LINEBELOW", (0, 0), (-1, -1), 0.4, bk.RULE)]))
        story += [KeepTogether(bk.heading("Posing plan (cue to say)") + [Spacer(1, 3), poses])]
        e = style["editing"]
        story += [KeepTogether(bk.heading("Colour grading recipe") + [Spacer(1, 3), grid(
            [("Look", e["look"]), ("White balance", e["white_balance"]), ("Contrast", e["contrast"]),
             ("Saturation", e["saturation"]), ("Skin", e["skin"]), ("Preset", e.get("preset"))])])]
    else:
        story += [Spacer(1, 6), bk.p("No style chosen yet: confirm it with the client before the shoot.", bk.note)]
    if d.get("timeline"):
        plan = Table([[bk.p(t, bk.plan_time), bk.p(w, bk.value)] for t, w in d["timeline"]], colWidths=[48 * mm, None])
        plan.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0), ("TOPPADDING", (0, 0), (-1, -1), 1.5)]))
        story += [KeepTogether(bk.heading("Timeline") + [Spacer(1, 3), plan])]
    shots = list(d.get("extra_shots") or [])
    if shots:
        story += [KeepTogether(bk.heading("Must-have shots") + [Spacer(1, 3), bullets(shots)])]
    links = d.get("mood_links") or ([["Mood board search", u] for u in style["references"]] if style else [])
    if links:
        story += [KeepTogether(bk.heading("Mood board references") + [Spacer(1, 3)] +
                               [Paragraph(f'{escape(lbl)}: <link href="{escape(u)}" color="#1F2C3F"><u>{escape(u)}</u></link>',
                                          bk.value) for lbl, u in links])]
    gear = d.get("gear") or ["Two charged batteries and spare SD cards", "Reflector or small LED for shade and backlight",
                             "Client phone number saved; meeting point pinned", "Permit printout if needed"]
    story += [KeepTogether(bk.heading("Before you leave") + [Spacer(1, 3), bullets(gear)])]
    doc.build(story, onFirstPage=lambda c, x: header(c, x, ref), onLaterPages=lambda c, x: header(c, x, ref))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    build(json.loads(Path(sys.argv[1]).read_text()), Path(sys.argv[2]))
