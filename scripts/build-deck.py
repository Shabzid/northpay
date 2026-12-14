#!/usr/bin/env python3
"""Build the NorthPay fundraising deck (PPTX + PDF) and the 2-page investor one-pager.

    python3 scripts/build-deck.py            # writes docs/presentation/*
    SOFFICE="soffice" python3 scripts/build-deck.py

Needs: python-pptx, reportlab, Pillow, and LibreOffice (`soffice`) for the PDF export.
Financial numbers come from scripts/fundraising_model.py, the same model behind
docs/FINANCIALS.md, so the deck, one-pager and docs cannot drift apart.

Every projection is ILLUSTRATIVE, NOT ACTUALS. NorthPay is at sandbox stage.
"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LEGEND_POSITION, XL_LABEL_POSITION
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.util import Inches, Pt

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import fundraising_model as fm  # noqa: E402

OUT = ROOT / "docs" / "presentation"
BRAND = ROOT / "branding"
BANNER = BRAND / "northpay-banner-wide.jpg"
POSTER = BRAND / "northpay-poster-no-pos-machine.jpg"
LOGO = BRAND / "northpay-logo-crop.jpg"

# Facts shared by every surface. Keep in sync with README / docs (checked in Phase 5).
TESTS = dict(shared=78, backend=172)
TESTS_TOTAL = TESTS["shared"] + TESTS["backend"]
TAGLINE = "Tap. Pay. Done."
CONTACT_NAME = "Abu Samet Ibna Haque, Founder"
CONTACT_EMAIL = "abusamet10@gmail.com"
CONTACT_PHONE = "+880 1761-617876 (phone / WhatsApp)"
CONTACT_CITY = "Dhaka, Bangladesh"
LINKEDIN = "https://www.linkedin.com/company/northpay-bd/"
DISCLAIMER = ("Sandbox stage: no live payments, revenue, merchants or signed bank partner. "
              "Live payments subject to Bangladesh Bank licensing and a licensed acquiring bank partner.")

# Brand palette — marketing identity: blue / white / yellow (branding/README.md).
NAVY = RGBColor(0x0A, 0x2A, 0x6B)
BLUE = RGBColor(0x0B, 0x4F, 0xA8)
SKY = RGBColor(0xE8, 0xF0, 0xFB)
YELLOW = RGBColor(0xF5, 0xB8, 0x00)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
INK = RGBColor(0x14, 0x1C, 0x2E)
MUTED = RGBColor(0x55, 0x60, 0x75)
LINE = RGBColor(0xD5, 0xDE, 0xEA)
HEAD_FONT = "Arial"
BODY_FONT = "Calibri"

W, H = Inches(13.333), Inches(7.5)
M = Inches(0.6)


# ── helpers ──────────────────────────────────────────────────────────────────
def bg(slide, color):
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = color


def text(slide, x, y, w, h, runs, size=16, color=INK, bold=False, align=PP_ALIGN.LEFT,
         font=BODY_FONT, anchor=MSO_ANCHOR.TOP, name=None, space_after=6):
    """runs: str, or list of paragraphs; a paragraph is str or list of (text, {opts})."""
    box = slide.shapes.add_textbox(x, y, w, h)
    if name:
        box.name = name
    tf = box.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = anchor
    paras = runs if isinstance(runs, list) else [runs]
    for i, para in enumerate(paras):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        p.space_after = Pt(space_after)
        parts = para if isinstance(para, list) else [(para, {})]
        for t, o in parts:
            r = p.add_run()
            r.text = t
            f = r.font
            f.name = o.get("font", font)
            f.size = Pt(o.get("size", size))
            f.bold = o.get("bold", bold)
            f.italic = o.get("italic", False)
            f.color.rgb = o.get("color", color)
    return box


def rect(slide, x, y, w, h, fill, line=None, rounded=True, name=None):
    shp = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE if rounded else MSO_SHAPE.RECTANGLE,
                                 x, y, w, h)
    if rounded:
        shp.adjustments[0] = 0.08
    shp.fill.solid()
    shp.fill.fore_color.rgb = fill
    if line is None:
        shp.line.fill.background()
    else:
        shp.line.color.rgb = line
        shp.line.width = Pt(1)
    shp.shadow.inherit = False
    if name:
        shp.name = name
    return shp


def title(slide, t, sub=None, dark=False):
    text(slide, M, Inches(0.45), W - 2 * M, Inches(0.8), t, size=34, bold=True,
         color=WHITE if dark else NAVY, font=HEAD_FONT, name="Title")
    if sub:
        text(slide, M, Inches(1.2), W - 2 * M, Inches(0.5), sub, size=16,
             color=SKY if dark else MUTED, name="Subtitle")


def footer(slide, n, dark=False, extra=None):
    c = SKY if dark else MUTED
    msg = "NorthPay · sandbox stage — no live payments, revenue or signed bank partner"
    if extra:
        msg += " · " + extra
    text(slide, M, H - Inches(0.45), Inches(10.5), Inches(0.3), msg, size=10, color=c, name="Footer")
    text(slide, W - M - Inches(1), H - Inches(0.45), Inches(1), Inches(0.3), str(n), size=10,
         color=c, align=PP_ALIGN.RIGHT, name="Slide number")


def card(slide, x, y, w, h, head, body, fill=SKY, head_color=NAVY, body_color=INK,
         head_size=20, body_size=14):
    rect(slide, x, y, w, h, fill)
    pad = Inches(0.25)
    text(slide, x + pad, y + pad, w - 2 * pad, Inches(0.6), head, size=head_size, bold=True,
         color=head_color, font=HEAD_FONT)
    text(slide, x + pad, y + pad + Inches(0.55 if head_size <= 20 else 0.85), w - 2 * pad,
         h - 2 * pad - Inches(0.55), body, size=body_size, color=body_color)


def stat(slide, x, y, w, h, big, label, source, fill=SKY, big_color=BLUE, label_color=INK):
    rect(slide, x, y, w, h, fill)
    pad = Inches(0.25)
    text(slide, x + pad, y + pad, w - 2 * pad, Inches(0.8), big, size=36, bold=True,
         color=big_color, font=HEAD_FONT)
    text(slide, x + pad, y + pad + Inches(0.85), w - 2 * pad, h - Inches(1.4), label, size=14,
         color=label_color)
    text(slide, x + pad, y + h - Inches(0.45), w - 2 * pad, Inches(0.3), source, size=10,
         color=MUTED if fill != NAVY else SKY, bold=True)


def table(slide, rows, x, y, w, col_w, size=13, row_h=0.42, head_fill=NAVY):
    nrows, ncols = len(rows), len(rows[0])
    shp = slide.shapes.add_table(nrows, ncols, x, y, w, Inches(row_h * nrows))
    tbl = shp.table
    for j, cw in enumerate(col_w):
        tbl.columns[j].width = Inches(cw)
    for i, row in enumerate(rows):
        tbl.rows[i].height = Inches(row_h)
        for j, val in enumerate(row):
            cell = tbl.cell(i, j)
            cell.fill.solid()
            cell.fill.fore_color.rgb = head_fill if i == 0 else (WHITE if i % 2 else SKY)
            cell.margin_left = cell.margin_right = Inches(0.1)
            cell.margin_top = cell.margin_bottom = Inches(0.04)
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            tf = cell.text_frame
            tf.word_wrap = True
            p = tf.paragraphs[0]
            r = p.add_run()
            r.text = str(val)
            r.font.name = BODY_FONT
            r.font.size = Pt(size)
            r.font.bold = i == 0 or j == 0
            r.font.color.rgb = WHITE if i == 0 else INK
    return shp


def picture(slide, path, x, y, w=None, h=None, name=None):
    pic = slide.shapes.add_picture(str(path), x, y, w, h)
    if name:
        pic.name = name
    return pic


# ── deck ─────────────────────────────────────────────────────────────────────
def build_deck(path: Path) -> None:
    prs = Presentation()
    prs.slide_width, prs.slide_height = W, H
    blank = prs.slide_layouts[6]
    base = fm.project("Base")
    scen = {s: fm.project(s) for s in fm.SCENARIOS}
    a = fm.SCENARIOS["Base"]
    n = 0

    def new(dark=False):
        nonlocal n
        n += 1
        s = prs.slides.add_slide(blank)
        bg(s, NAVY if dark else WHITE)
        return s

    # 1 Title
    s = new(dark=True)
    picture(s, BANNER, 0, 0, W, Inches(13.333 / 4), name="Wide banner")
    text(s, M, Inches(3.75), Inches(9), Inches(0.9), TAGLINE, size=44, bold=True, color=YELLOW,
         font=HEAD_FONT)
    text(s, M, Inches(4.65), Inches(11), Inches(1.0),
         "SoftPOS (Tap-to-Phone) + Bangla QR merchant acceptance for Bangladesh — "
         "any NFC Android phone becomes a payment terminal.", size=20, color=WHITE)
    text(s, M, Inches(5.7), Inches(11), Inches(0.5),
         "Fundraising presentation · December 2026 · Abu Samet Ibna Haque, Founder",
         size=16, color=SKY)
    text(s, M, Inches(6.5), W - 2 * M, Inches(0.6), DISCLAIMER, size=11, color=SKY)
    s.notes_slide.notes_text_frame.text = (
        "Open with the one-liner: NorthPay turns the phone a merchant already owns into a "
        "payment terminal, for cards and Bangla QR. Be clear from the first minute: this is a "
        "complete sandbox platform; there are no live payments, no revenue and no signed bank "
        "partner yet. Live payments depend on Bangladesh Bank licensing and a sponsor bank.")

    # 2 Problem
    s = new()
    title(s, "Small merchants are locked out of card acceptance",
          "Cash-heavy SME economy; hardware and urban concentration keep cards away from the long tail")
    cw = Inches(3.55)
    stat(s, M, Inches(2.0), cw, Inches(2.3), "Tk 15–20k",
         "POS terminal cost, plus 1–2% MDR", "[S6] market observation")
    stat(s, M + cw + Inches(0.3), Inches(2.0), cw, Inches(2.3), "~161k",
         "POS terminals in Bangladesh, ~87% urban (Sep 2026)", "[S3] Bangladesh Bank")
    stat(s, M, Inches(4.55), cw, Inches(2.3), "~262M",
         "MFS accounts — digital money exists, card acceptance does not", "[S4] Bangladesh Bank")
    stat(s, M + cw + Inches(0.3), Inches(4.55), cw, Inches(2.3), "1 Jul 2026",
         "Bangla QR mandatory for all merchant QR payments", "[S2] Bangladesh Bank")
    picture(s, POSTER, Inches(8.13), Inches(2.0), Inches(4.6), Inches(4.6), name="No POS Machine Needed poster")
    footer(s, n)
    s.notes_slide.notes_text_frame.text = (
        "Most neighbourhood shops, cafés, pharmacies and f-commerce sellers still take cash only. "
        "Sources: POS cost Tk 15,000–20,000 + 1–2% MDR is a founder market observation [S6], not a "
        "published statistic. ~161k POS terminals, ~87% urban, September 2026 [S3]. ~262M MFS "
        "accounts [S4]. Bangla QR mandatory from 1 July 2026 [S2]. See docs/SOURCES.md.")

    # 3 Solution
    s = new()
    title(s, "One app for cards, wallets and Bangla QR",
          "No terminal to buy, rent or repair — onboarding is app-based")
    gw, gh = Inches(5.9), Inches(1.95)
    items = [
        ("Tap to Pay (SoftPOS)", "Visa, Mastercard, UnionPay, TakaPay, Amex contactless; Apple Pay, Google Pay, Samsung Pay over NFC"),
        ("Bangla QR", "EMVCo merchant-presented QR generated on the phone; immediate settlement"),
        ("Payment links", "Share a link and get paid remotely; public /pay page"),
        ("Portal + bank console", "Transactions, refunds, statements, terminals, eKYC, pricing, clearing, disputes"),
    ]
    for i, (h_, b_) in enumerate(items):
        x = M + (i % 2) * (gw + Inches(0.3))
        y = Inches(1.95) + (i // 2) * (gh + Inches(0.3))
        card(s, x, y, gw, gh, h_, b_)
    rect(s, M, Inches(6.25), W - 2 * M, Inches(0.6), NAVY)
    text(s, M + Inches(0.25), Inches(6.25), W - 2 * M - Inches(0.5), Inches(0.6),
         [[("Settlement: ", {"bold": True, "color": YELLOW}),
           ("QR immediate · cards T+1 · bank or MFS payout · funds held by the sponsor bank",
            {"color": WHITE})]], size=15, anchor=MSO_ANCHOR.MIDDLE)
    footer(s, n)
    s.notes_slide.notes_text_frame.text = (
        "Everything on this slide is built and tested in sandbox. NorthPay never holds merchant "
        "funds: in production the sponsor bank acquires and settles. Amex routes over the Visa "
        "network in the sandbox; a separate Amex connection depends on the bank.")

    # 4 Product
    s = new()
    title(s, "Built: Phases 1–5 and MFA, complete in sandbox",
          "Verified in code; live money needs a certified MPoC SDK and a sponsor bank")
    rows = [["Phase", "Delivers (sandbox)"],
            ["1 Foundation", "Poisha money engine, MDR/VAT fees, PCI guards, 14-model schema, double-entry ledger"],
            ["2 Backend", "Fastify APIs, transaction engine, switch routing, ARQC replay, velocity, Bangla QR, clearing"],
            ["3 Android", "Kotlin/Compose SoftPOS: NFC checkout, PIN-on-Glass to kernel, QR, receipts, history"],
            ["4 Portal", "Merchant portal, acquirer console, public /pay/[reference] page"],
            ["5 Docs & demo", "Architecture, MPoC guide, BD compliance checklist, spec audit, end-to-end demo"],
            ["MFA", "Two-step sign-in: TOTP for admins, SMS code for merchants; lockouts; audit"]]
    table(s, rows, M, Inches(1.95), Inches(8.4), [1.8, 6.6], size=13, row_h=0.6)
    rect(s, Inches(9.35), Inches(1.95), Inches(3.4), Inches(4.2), NAVY)
    text(s, Inches(9.6), Inches(2.2), Inches(2.9), Inches(1.2), str(TESTS_TOTAL), size=72, bold=True,
         color=YELLOW, font=HEAD_FONT)
    text(s, Inches(9.6), Inches(3.5), Inches(2.9), Inches(2.5),
         [f"automated tests passing", f"{TESTS['shared']} shared-types + {TESTS['backend']} backend",
          "14 December 2026"], size=16, color=WHITE)
    footer(s, n)
    s.notes_slide.notes_text_frame.text = (
        f"Test counts are from `pnpm test` on 14 December 2026: shared-types {TESTS['shared']}, "
        f"backend {TESTS['backend']}, total {TESTS_TOTAL}. Portal lint/typecheck/build and the Android "
        "build and unit tests also pass. Not done: MPoC-certified SDK integration, bank switch "
        "connection, any live money movement.")

    # 5 Why now
    s = new(dark=True)
    title(s, "Why now: Bangla QR becomes mandatory", "Merchant QR moved to one national standard in 2026", dark=True)
    steps = [("End-2025", "~9.63 lakh Bangla QR merchants; ~Tk 2,700 crore volume in 2025", "[S1]"),
             ("1 Jul 2026", "Bangla QR mandatory for all merchant QR payments", "[S2]"),
             ("1 Oct 2026", "Instant settlement for Bangla QR", "[S2]"),
             ("Next", "Cards next to QR on the same phone — NorthPay", "")]
    sw = Inches(2.85)
    for i, (d, b_, src) in enumerate(steps):
        x = M + i * (sw + Inches(0.2))
        rect(s, x, Inches(2.3), sw, Inches(3.3), BLUE if i < 3 else YELLOW)
        text(s, x + Inches(0.25), Inches(2.55), sw - Inches(0.5), Inches(0.7), d, size=26, bold=True,
             color=YELLOW if i < 3 else NAVY, font=HEAD_FONT)
        text(s, x + Inches(0.25), Inches(3.4), sw - Inches(0.5), Inches(1.7), b_, size=16,
             color=WHITE if i < 3 else NAVY)
        if src:
            text(s, x + Inches(0.25), Inches(5.1), sw - Inches(0.5), Inches(0.3), src, size=11,
                 color=SKY, bold=True)
    text(s, M, Inches(5.95), W - 2 * M, Inches(0.8),
         "NFC Android phones are common, and pre-certified SoftPOS SDKs make PCI MPoC reachable for a small team.",
         size=16, color=WHITE)
    footer(s, n, dark=True)
    s.notes_slide.notes_text_frame.text = (
        "Sources: [S1] Bangladesh Bank Payment Systems Report 2025 / press — ~9.63 lakh Bangla QR "
        "merchants by end-2025, ~Tk 2,700 crore volume in 2025. [S2] Bangladesh Bank circulars / press "
        "— mandatory from 1 July 2026, instant settlement from 1 October 2026. QR has trained "
        "merchants to accept digital payments; cards on the same phone are the natural next step.")

    # 6 Market
    s = new()
    title(s, "Market: sourced figures only", "No TAM claimed until it can be sourced — see docs/SOURCES.md")
    stats = [("~9.63 lakh", "Bangla QR merchants (end-2025)", "[S1]"),
             ("~Tk 2,700 cr", "Bangla QR volume in 2025", "[S1]"),
             ("~161k", "POS terminals, ~87% urban (Sep 2026)", "[S3]"),
             ("~262M", "MFS accounts", "[S4]"),
             ("1.15%", "NPSB MDR cap", "[S5]"),
             ("0%", "Bangla QR interchange; BB incentive 0.10% / 0.20% on ≤ Tk 2,000", "[S5]")]
    sw2, sh2 = Inches(3.8), Inches(2.15)
    for i, (b_, l_, src) in enumerate(stats):
        x = M + (i % 3) * (sw2 + Inches(0.27))
        y = Inches(1.95) + (i // 3) * (sh2 + Inches(0.3))
        stat(s, x, y, sw2, sh2, b_, l_, src)
    footer(s, n)
    s.notes_slide.notes_text_frame.text = (
        "All figures: docs/SOURCES.md. [S1] BB Payment Systems Report 2025 / press. [S3] BB payment "
        "systems statistics, September 2026. [S4] BB MFS statistics. [S5] BB circulars on NPSB MDR cap "
        "and Bangla QR interchange and incentive. Beachhead: Dhaka cafés, pharmacies, grocery and "
        "fashion retail, f-commerce sellers.")

    # 7 Business model
    s = new()
    title(s, "Business model (model — no revenue yet)", "Three revenue lines, shared with the sponsor bank")
    cols = [("MDR share", "A share of net MDR on card volume, agreed with the sponsor bank. Bangla QR carries 0% interchange [S5]."),
            ("SaaS subscription", f"Merchant tools: portal, statements, multi-terminal, catalogue. Base case Tk {a['saas_month'][0]}–{a['saas_month'][2]} / month."),
            ("Value-added services", "Payment links, chain management, later bank-led working-capital referrals from settlement history.")]
    cw3 = Inches(3.9)
    for i, (h_, b_) in enumerate(cols):
        card(s, M + i * (cw3 + Inches(0.27)), Inches(1.95), cw3, Inches(3.0), h_, b_, body_size=15)
    rect(s, M, Inches(5.25), W - 2 * M, Inches(1.4), SKY)
    text(s, M + Inches(0.25), Inches(5.4), W - 2 * M - Inches(0.5), Inches(1.2),
         [[("Base-case assumptions (illustrative): ", {"bold": True, "color": NAVY}),
           (f"net take-rate {a['take_rate'][0]*100:.2f}% of TPV · {a['tx_per_day'][0]}–{a['tx_per_day'][2]} transactions per merchant per day · "
            f"Tk {a['ticket'][0]}–{a['ticket'][2]} average ticket · {int(a['paying_share'][0]*100)}–{int(a['paying_share'][2]*100)}% of merchants pay SaaS. "
            "No hardware cost to merchant or bank.", {})]], size=15)
    footer(s, n)
    s.notes_slide.notes_text_frame.text = (
        "This is a business model, not revenue — NorthPay has none yet. Because Bangla QR has 0% "
        "interchange [S5], QR volume earns through SaaS and services, which is why SaaS is about "
        "half of projected revenue. Assumptions in docs/FINANCIALS.md.")

    # 8 Competition
    s = new()
    title(s, "Competition: SoftPOS already exists here",
          "NorthPay does not claim to be first — it competes on QR + cards + SME reach")
    rows = [["Player", "Offer", "NorthPay's angle"],
            ["MTB MuthoPay", "Bank SoftPOS for its own merchants", "Multi-bank partner model; QR + cards in one SME app"],
            ["UCB with Visa Accept", "Bank SoftPOS on Visa's programme", "Merchant tools: portal, links, statements, বাংলা UI"],
            ["Bank POS terminals", "Hardware POS, rental, mostly urban", "No hardware; app onboarding"],
            ["bKash / Nagad merchant QR", "Wallet QR acceptance", "Adds cards and interoperable Bangla QR"]]
    table(s, rows, M, Inches(1.95), W - 2 * M, [3.0, 4.4, 4.733], size=15, row_h=0.75)
    text(s, M, Inches(6.0), W - 2 * M, Inches(0.6),
         "Differentiation: Bangla QR + cards in one app · SME distribution through partner banks · merchant experience.",
         size=16, bold=True, color=NAVY)
    footer(s, n)
    s.notes_slide.notes_text_frame.text = (
        "Be explicit that SoftPOS is already offered in Bangladesh by MTB (MuthoPay) and UCB with "
        "Visa Accept. Our claim is not novelty; it is the combination of Bangla QR and cards in one "
        "SME app, distributed through partner banks, with better merchant tools.")

    # 9 Compliance & bank partnership
    s = new()
    title(s, "Compliance and the sponsor-bank model", "The bank holds the licence and the funds; NorthPay runs the technology")
    rows = [["Area", "Bank", "NorthPay"],
            ["Licence & BB reporting", "Owner", "Data, reports"],
            ["Merchant eKYC / AML", "Standards, approval", "Collection, review queue"],
            ["Risk & fraud", "Oversight, limits", "Velocity, attestation, kill switch"],
            ["Chargebacks", "Scheme-facing owner", "Workflow, evidence"],
            ["Settlement", "Owner of funds", "Ledger, reconciliation"],
            ["PCI MPoC", "Accepts SDK", "Integrates certified SDK"]]
    table(s, rows, M, Inches(1.95), Inches(7.4), [2.6, 2.3, 2.5], size=13, row_h=0.6)
    path_ = [("1", "Bank-sponsored launch"), ("2", "BB approval via the bank"), ("3", "Own PSP / PSO licence in parallel")]
    for i, (k, v) in enumerate(path_):
        y = Inches(1.95) + i * Inches(1.45)
        rect(s, Inches(8.4), y, Inches(4.33), Inches(1.25), SKY)
        oval = s.shapes.add_shape(MSO_SHAPE.OVAL, Inches(8.6), y + Inches(0.3), Inches(0.65), Inches(0.65))
        oval.fill.solid(); oval.fill.fore_color.rgb = YELLOW; oval.line.fill.background()
        text(s, Inches(8.6), y + Inches(0.3), Inches(0.65), Inches(0.65), k, size=20, bold=True,
             color=NAVY, align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)
        text(s, Inches(9.45), y, Inches(3.1), Inches(1.25), v, size=17, bold=True, color=NAVY,
             anchor=MSO_ANCHOR.MIDDLE)
    footer(s, n)
    s.notes_slide.notes_text_frame.text = (
        "No card data is stored by design; PIN goes to the certified kernel; MFA, device attestation "
        "and kill switch are built. PCI MPoC certification comes through a pre-certified SDK. "
        "Details: docs/SECURITY.md, docs/BD_COMPLIANCE_CHECKLIST.md, docs/BANK-PARTNERSHIP.md.")

    # 10 Roadmap
    s = new()
    title(s, "Roadmap: from sandbox to launch", "Dates assume funding and a pilot agreement in Q1 2027")
    qs = [("Q1 2027", "Pilot agreement; MPoC SDK integrated in test build"),
          ("Q2 2027", "Bank UAT; programme filed with BB; 100-merchant pilot"),
          ("Q3 2027", "MPoC certification; pilot review; go-live approval"),
          ("Q4 2027", "Phased launch with sponsor bank; SaaS tier"),
          ("Q1 2028", "Second bank; own PSP / PSO licence application"),
          ("Q2 2028", "Value-added services; scale with bank SME networks")]
    qw = Inches(1.9)
    line = s.shapes.add_connector(1, M, Inches(2.6), W - M, Inches(2.6))
    line.line.color.rgb = LINE; line.line.width = Pt(3)
    for i, (q, d) in enumerate(qs):
        x = M + i * (qw + Inches(0.13))
        dot = s.shapes.add_shape(MSO_SHAPE.OVAL, x + Inches(0.8), Inches(2.45), Inches(0.3), Inches(0.3))
        dot.fill.solid(); dot.fill.fore_color.rgb = YELLOW if i == 1 else BLUE; dot.line.fill.background()
        text(s, x, Inches(1.95), qw, Inches(0.4), q, size=16, bold=True, color=NAVY, align=PP_ALIGN.CENTER)
        rect(s, x, Inches(3.0), qw, Inches(2.8), SKY)
        text(s, x + Inches(0.18), Inches(3.2), qw - Inches(0.36), Inches(2.5), d, size=14)
    text(s, M, Inches(6.1), W - 2 * M, Inches(0.5), "Details and targets: docs/ROADMAP.md",
         size=14, color=MUTED)
    footer(s, n)
    s.notes_slide.notes_text_frame.text = (
        "Each quarter depends on the previous one; if funding or the bank agreement slips, the "
        "whole line moves. Merchant numbers appear on slide 15 and are targets, not actuals.")

    # 11 Bank pilot
    s = new()
    title(s, "Bank pilot: 100 merchants, 90 days, Dhaka", "Low cost and low risk for the bank; it can stop the pilot at any time")
    ph = [("A · Days 1–30", "Sandbox integration", "Terms, SDK choice, UAT switch and settlement files, security review"),
          ("B · Days 31–75", "Pilot merchants", "Recruit and onboard 100 merchants; live tap, QR and links; daily reconciliation"),
          ("C · Days 76–90", "Measure & roll out", "Review against metrics; go / no-go for phased launch")]
    pw = Inches(3.9)
    for i, (k, h_, b_) in enumerate(ph):
        x = M + i * (pw + Inches(0.27))
        rect(s, x, Inches(1.95), pw, Inches(2.15), NAVY)
        text(s, x + Inches(0.25), Inches(2.1), pw - Inches(0.5), Inches(0.4), k, size=14, bold=True, color=YELLOW)
        text(s, x + Inches(0.25), Inches(2.5), pw - Inches(0.5), Inches(0.5), h_, size=20, bold=True, color=WHITE, font=HEAD_FONT)
        text(s, x + Inches(0.25), Inches(3.05), pw - Inches(0.5), Inches(1.0), b_, size=14, color=WHITE)
    rows = [["Success metric", "Target", "Success metric", "Target"],
            ["Merchants activated", "≥ 80 of 100", "Authorisation success", "≥ 98%"],
            ["Active in last 30 days", "≥ 60%", "Disputes / fraud", "Below bank benchmark"],
            ["Settlement accuracy", "100% reconciled", "Merchant NPS", "≥ 30"]]
    table(s, rows, M, Inches(4.35), W - 2 * M, [3.3, 2.766, 3.3, 2.766], size=14, row_h=0.5)
    footer(s, n)
    s.notes_slide.notes_text_frame.text = (
        "Exit criteria: the pilot ends early on a security incident involving card data, three "
        "consecutive days of unreconciled settlement, or a dispute rate above the agreed limit. "
        "Every terminal can be disabled centrally. The pilot also measures the two assumptions the "
        "financial model depends on most: transactions per merchant per day and average ticket.")

    # 12 Financial projections
    s = new()
    title(s, "Financial projections — illustrative, not actuals", "Revenue by scenario, Tk crore; base case EBITDA turns positive only in the upside")
    cd = CategoryChartData()
    cd.categories = ["Year 1", "Year 2", "Year 3"]
    for sname, rows_ in scen.items():
        cd.add_series(sname, [round(r["revenue"] / fm.CRORE, 2) for r in rows_])
    gf = s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, M, Inches(1.85), Inches(7.3), Inches(4.6), cd)
    ch = gf.chart
    ch.has_legend = True
    ch.legend.position = XL_LEGEND_POSITION.TOP
    ch.legend.include_in_layout = False
    ch.legend.font.size = Pt(12); ch.legend.font.name = BODY_FONT
    for ser, col in zip(ch.series, [LINE, BLUE, YELLOW]):
        ser.format.fill.solid(); ser.format.fill.fore_color.rgb = col
    pl = ch.plots[0]
    pl.has_data_labels = True
    pl.data_labels.number_format = '0.00'
    pl.data_labels.number_format_is_linked = False
    pl.data_labels.position = XL_LABEL_POSITION.OUTSIDE_END
    pl.data_labels.font.size = Pt(11); pl.data_labels.font.name = BODY_FONT
    ch.value_axis.has_major_gridlines = True
    ch.value_axis.major_gridlines.format.line.color.rgb = LINE
    ch.value_axis.tick_labels.font.size = Pt(11)
    ch.category_axis.tick_labels.font.size = Pt(12)
    rect(s, Inches(8.2), Inches(1.85), Inches(4.53), Inches(4.6), SKY)
    b = base
    text(s, Inches(8.45), Inches(2.0), Inches(4.1), Inches(4.4),
         [[("Base case (Y1 / Y2 / Y3)", {"bold": True, "color": NAVY, "size": 16})],
          f"Avg merchants: {' / '.join(f'{r['merchants']:,}' for r in b)}",
          f"Tx / merchant / day: {' / '.join(map(str, a['tx_per_day']))}",
          f"Avg ticket Tk: {' / '.join(map(str, a['ticket']))}",
          f"Net take-rate: {a['take_rate'][0]*100:.2f}% of TPV",
          f"SaaS Tk / month: {' / '.join(map(str, a['saas_month']))}",
          f"Revenue Tk cr: {' / '.join(f'{r['revenue']/fm.CRORE:.2f}' for r in b)}",
          f"EBITDA Tk cr: {' / '.join(f'{r['ebitda']/fm.CRORE:.2f}' for r in b)}"],
         size=14, space_after=5)
    footer(s, n, extra="projections illustrative")
    s.notes_slide.notes_text_frame.text = (
        "ILLUSTRATIVE PROJECTION — NOT ACTUALS. Generated from scripts/fundraising_model.py, the same "
        "model as docs/FINANCIALS.md. Revenue = TPV x net take-rate + SaaS. The base case is lower "
        "than an earlier draft (Tk 0.5 / 4.5 / 22.8 cr) because we only show volume per merchant we "
        "can explain; the pilot will measure it. Base-case Y1+Y2 operating loss is about Tk 4.2 crore.")

    # 13 Use of funds
    s = new()
    title(s, "Use of funds (placeholder split — TBD by founder)", "Most of the money goes to certification, merchants and the bank integration")
    cd = CategoryChartData()
    cd.categories = [u for u, _ in reversed(fm.USE_OF_FUNDS)]
    cd.add_series("Share", [p / 100 for _, p in reversed(fm.USE_OF_FUNDS)])
    gf = s.shapes.add_chart(XL_CHART_TYPE.BAR_CLUSTERED, M, Inches(1.85), Inches(7.6), Inches(4.6), cd)
    ch = gf.chart
    ch.has_legend = False
    ch.has_title = False
    ch.plots[0].gap_width = 60
    ser = ch.series[0]
    ser.format.fill.solid(); ser.format.fill.fore_color.rgb = BLUE
    pl = ch.plots[0]
    pl.has_data_labels = True
    pl.data_labels.number_format = '0%'
    pl.data_labels.number_format_is_linked = False
    pl.data_labels.position = XL_LABEL_POSITION.OUTSIDE_END
    pl.data_labels.font.size = Pt(12); pl.data_labels.font.name = BODY_FONT
    ch.value_axis.visible = False
    ch.value_axis.has_major_gridlines = False
    ch.value_axis.maximum_scale = 0.45
    ch.category_axis.tick_labels.font.size = Pt(13)
    rows = [["Use", "Of Tk 3 cr", "Of Tk 6 cr"]] + [
        [u, f"Tk {3 * p / 100:.2f} cr", f"Tk {6 * p / 100:.2f} cr"] for u, p in fm.USE_OF_FUNDS]
    table(s, rows, Inches(8.5), Inches(1.95), Inches(4.23), [2.03, 1.1, 1.1], size=12, row_h=0.62)
    footer(s, n)
    s.notes_slide.notes_text_frame.text = (
        "The split is a placeholder to be decided by the founder: product and MPoC certification 35%, "
        "merchant acquisition 25%, bank integration and compliance 20%, team and operations 15%, "
        "working capital 5%.")

    # 14 Ask
    s = new(dark=True)
    title(s, "The ask: three scenarios (TBD by founder)", "No valuation or instrument proposed yet · reference ~Tk 120 / USD", dark=True)
    desc = {"Pilot": "MPoC SDK, bank UAT and the 100-merchant / 90-day pilot",
            "Pre-seed": "Pilot plus phased launch with the first sponsor bank",
            "Seed": "Covers the base-case Y1–Y2 operating loss (~Tk 4.2 cr) with buffer"}
    aw = Inches(3.9)
    for i, (name, amt) in enumerate(fm.ASKS):
        x = M + i * (aw + Inches(0.27))
        rect(s, x, Inches(2.1), aw, Inches(3.9), YELLOW if name == "Pre-seed" else BLUE)
        dark_txt = name == "Pre-seed"
        text(s, x + Inches(0.3), Inches(2.35), aw - Inches(0.6), Inches(0.5), name, size=20, bold=True,
             color=NAVY if dark_txt else YELLOW)
        text(s, x + Inches(0.3), Inches(2.9), aw - Inches(0.6), Inches(1.0), f"Tk {amt:g} crore", size=40,
             bold=True, color=NAVY if dark_txt else WHITE, font=HEAD_FONT)
        text(s, x + Inches(0.3), Inches(3.85), aw - Inches(0.6), Inches(0.5), f"~${amt * fm.CRORE / fm.FX / 1000:,.0f}k",
             size=18, color=NAVY if dark_txt else SKY)
        text(s, x + Inches(0.3), Inches(4.5), aw - Inches(0.6), Inches(1.4), desc[name], size=15,
             color=NAVY if dark_txt else WHITE)
    text(s, M, Inches(6.25), W - 2 * M, Inches(0.5),
         "Also seeking: a sponsor / acquiring bank for the pilot (docs/BANK-PARTNERSHIP.md).", size=16, color=WHITE)
    footer(s, n, dark=True)
    s.notes_slide.notes_text_frame.text = (
        "All three amounts are scenarios for the founder to decide. Pilot Tk 1.5 crore (~$125k), "
        "pre-seed Tk 3 crore (~$250k), seed Tk 6 crore (~$500k) at ~Tk 120/$. No valuation, "
        "instrument or terms are claimed. The seed scenario is sized from the base-case operating loss "
        "in docs/FINANCIALS.md.")

    # 15 18-month milestones
    s = new()
    title(s, "18-month milestones (targets, not actuals)", "Merchant targets match the base case in docs/FINANCIALS.md")
    rows = [["Quarter", "Milestone", "Merchants (target)", "Team"],
            ["Q1 2027", "Pilot agreement; MPoC SDK integrated", "—", "Founder + 2 engineers"],
            ["Q2 2027", "UAT sign-off; 100-merchant pilot", "100", "+ ops lead, support"],
            ["Q3 2027", "MPoC certified; go-live approval", "300", "+ 2 field sales"],
            ["Q4 2027", "Phased launch with sponsor bank", "800", "~8 FTE"],
            ["Q1 2028", "Second bank; own licence application", "1,800", "~12 FTE"],
            ["Q2 2028", "Value-added services", "3,000", "~16 FTE"]]
    table(s, rows, M, Inches(1.95), W - 2 * M, [1.6, 5.6, 2.4, 2.533], size=15, row_h=0.62)
    footer(s, n)
    s.notes_slide.notes_text_frame.text = (
        "Merchant figures are targets. Base case: 800 active merchants at the end of year 1 and 4,000 "
        "at the end of year 2. The hiring plan scales with the funding scenario: the pilot scenario "
        "funds about 4 people; seed funds 12–16 by mid-2028.")

    # 16 Team
    s = new()
    title(s, "Team", "Founder-led; hiring plan tied to the funding scenario")
    picture(s, LOGO, M, Inches(2.0), Inches(4.6), Inches(4.6 * 310 / 920), name="NorthPay logo")
    rect(s, M, Inches(3.8), Inches(5.6), Inches(2.6), SKY)
    text(s, M + Inches(0.25), Inches(4.0), Inches(5.1), Inches(2.3),
         [[("Abu Samet Ibna Haque", {"bold": True, "size": 22, "color": NAVY})],
          "Founder",
          "BBA in International Business, Independent University, Bangladesh",
          "Real-estate and digital-services operator in Dhaka; builder of True North Digital"],
         size=15)
    rows = [["Scenario", "Team it funds"],
            ["Pilot · Tk 1.5 cr", "Founder + 2 engineers + 1 ops / support"],
            ["Pre-seed · Tk 3 cr", "+ 2 field sales, 1 compliance"],
            ["Seed · Tk 6 cr", "~12–16 FTE by mid-2028"]]
    table(s, rows, Inches(6.7), Inches(2.0), Inches(6.03), [2.4, 3.63], size=14, row_h=0.6)
    text(s, Inches(6.7), Inches(4.7), Inches(6.03), Inches(1.5),
         "First hires: Android / payments engineer, backend engineer, merchant operations lead.",
         size=15, color=INK)
    footer(s, n)
    s.notes_slide.notes_text_frame.text = (
        "NorthPay is founder-led today. The team slide is honest about that; the hiring plan shows "
        "how each funding scenario turns into people. Contact: " + CONTACT_EMAIL + ".")

    # 17 Data room
    s = new()
    title(s, "Data-room index", "Honest status: ✅ ready · 🟡 in progress · ❌ missing — docs/DATA-ROOM.md")
    left = [["Item", "Status"], ["Architecture & MPoC guide", "✅ Ready"], ["Compliance checklist", "✅ Ready"],
            ["Security overview", "✅ Ready"], ["Spec audit / 250 tests", "✅ Ready"], ["Pitch deck & one-pager", "✅ Ready"],
            ["Bank partnership proposal", "✅ Ready"], ["Financial model", "🟡 In progress"]]
    right = [["Item", "Status"], ["Market sources (links)", "🟡 In progress"], ["Incorporation documents", "❌ TBD by founder"],
             ["Demo video (on-phone tap)", "🟡 Portal demo ready"], ["Merchant LOIs", "❌ Missing"], ["Bank correspondence", "❌ Missing"],
             ["IP / trademark", "❌ Missing"], ["Cap table & round terms", "❌ TBD by founder"]]
    table(s, left, M, Inches(1.95), Inches(5.9), [3.9, 2.0], size=14, row_h=0.55)
    table(s, right, Inches(6.83), Inches(1.95), Inches(5.9), [3.6, 2.3], size=14, row_h=0.55)
    footer(s, n)
    s.notes_slide.notes_text_frame.text = (
        "Nothing missing is marked ready. Priorities before outreach: demo video, merchant letters of "
        "intent, incorporation documents, and attaching primary-source links for every market figure.")

    # 18 Closing
    s = new(dark=True)
    picture(s, POSTER, Inches(7.73), Inches(0.9), Inches(5.0), Inches(5.0), name="No POS Machine Needed poster")
    picture(s, LOGO, M, Inches(0.9), Inches(3.6), Inches(3.6 * 310 / 920), name="NorthPay logo")
    text(s, M, Inches(2.4), Inches(6.8), Inches(1.0), TAGLINE, size=48, bold=True, color=YELLOW, font=HEAD_FONT)
    text(s, M, Inches(3.4), Inches(6.8), Inches(0.9),
         "Bangla QR is now mandatory. NorthPay puts cards next to it on the phone the merchant already has.",
         size=18, color=WHITE)
    text(s, M, Inches(4.5), Inches(6.8), Inches(1.6),
         [[(CONTACT_NAME, {"bold": True, "color": WHITE, "size": 18})],
          f"{CONTACT_EMAIL} · {CONTACT_PHONE}", CONTACT_CITY, f"LinkedIn: {LINKEDIN}"],
         size=15, color=SKY)
    text(s, M, Inches(6.35), W - 2 * M, Inches(0.6), DISCLAIMER, size=11, color=SKY)
    s.notes_slide.notes_text_frame.text = (
        "Close with the two asks: a sponsor bank for the 100-merchant pilot, and the raise scenario the "
        "founder chooses. Repeat the honest status: sandbox complete, no live payments yet. "
        f"Contact {CONTACT_NAME}, {CONTACT_EMAIL}, {LINKEDIN}.")

    prs.core_properties.title = "NorthPay — Fundraising Presentation"
    prs.core_properties.author = "NorthPay"
    prs.save(path)


# ── one-pager ────────────────────────────────────────────────────────────────
def build_one_pager(path: Path) -> None:
    from reportlab.lib.colors import HexColor, white
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.platypus import (Image, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table,
                                    TableStyle)

    navy, blue, sky, yellow = HexColor("#0A2A6B"), HexColor("#0B4FA8"), HexColor("#E8F0FB"), HexColor("#F5B800")
    h = ParagraphStyle("h", fontName="Helvetica-Bold", fontSize=14, leading=17, textColor=navy, spaceBefore=10, spaceAfter=4)
    p = ParagraphStyle("p", fontName="Helvetica", fontSize=10.5, leading=14.5)
    small = ParagraphStyle("s", parent=p, fontSize=8.5, leading=11, textColor=HexColor("#555F75"))
    big = ParagraphStyle("b", fontName="Helvetica-Bold", fontSize=18, leading=23, textColor=navy, spaceBefore=4, spaceAfter=6)

    def tbl(rows, widths, size=9.6):
        t = Table([[Paragraph(str(c), ParagraphStyle("c", parent=p, fontSize=size, leading=size + 2.5,
                    textColor=white if i == 0 else HexColor("#141C2E"),
                    fontName="Helvetica-Bold" if i == 0 else "Helvetica")) for c in r]
                   for i, r in enumerate(rows)], colWidths=widths)
        t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), navy),
                               ("ROWBACKGROUNDS", (0, 1), (-1, -1), [white, sky]),
                               ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                               ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4)]))
        return t

    pw = A4[0] - 30 * mm
    doc = SimpleDocTemplate(str(path), pagesize=A4, leftMargin=15 * mm, rightMargin=15 * mm,
                            topMargin=12 * mm, bottomMargin=14 * mm,
                            title="NorthPay — Investor One-Pager", author="NorthPay")

    def foot(c, d):
        c.saveState()
        c.setFont("Helvetica", 7.5)
        c.setFillColor(HexColor("#555F75"))
        first, second = DISCLAIMER.split(". ", 1)
        c.drawString(15 * mm, 9 * mm, first + ".")
        c.drawString(15 * mm, 5.5 * mm, second)
        c.drawRightString(A4[0] - 15 * mm, 9 * mm, f"Page {d.page} of 2 · Sources: docs/SOURCES.md")
        c.restoreState()

    b = fm.project("Base")
    s = []
    s.append(Image(str(BANNER), width=pw, height=pw / 4))
    s.append(Spacer(1, 4))
    s.append(Paragraph(f"{TAGLINE} — SoftPOS + Bangla QR for Bangladeshi merchants", big))
    s.append(Paragraph("NorthPay turns any NFC Android phone into a payment terminal: contactless cards and "
                       "wallets, Bangla QR and payment links in one app, with a merchant portal and a bank "
                       "console. <b>Stage: sandbox platform complete — no live payments, revenue, merchants "
                       "or signed bank partner yet.</b>", p))
    s.append(Paragraph("Problem", h))
    s.append(Paragraph("Most small merchants still take cash only. A POS terminal costs ~Tk 15,000–20,000 plus "
                       "1–2% MDR (market observation [S6]); Bangladesh's ~161,000 POS terminals are ~87% urban "
                       "(Sep 2026) [S3], against ~262M MFS accounts [S4].", p))
    s.append(Paragraph("Solution", h))
    s.append(Paragraph("SoftPOS for Visa, Mastercard, UnionPay, TakaPay, Amex, Apple Pay, Google Pay and Samsung "
                       "Pay; Bangla QR; payment links. Bangla QR settles immediately, cards T+1, payout to bank or "
                       "MFS — through the sponsor bank, which holds the funds. No hardware cost.", p))
    s.append(Paragraph("Market (sourced)", h))
    s.append(tbl([["Figure", "Value", "Source"],
                  ["Bangla QR merchants / volume", "~9.63 lakh (end-2025) / ~Tk 2,700 cr (2025)", "[S1]"],
                  ["Bangla QR mandate", "Mandatory 1 Jul 2026; instant settlement 1 Oct 2026", "[S2]"],
                  ["POS terminals", "~161k (Sep 2026), ~87% urban", "[S3]"],
                  ["MFS accounts", "~262M", "[S4]"],
                  ["Pricing rules", "NPSB MDR cap 1.15%; QR interchange 0% + BB incentive 0.10/0.20% (≤ Tk 2,000)", "[S5]"]],
                 [pw * 0.3, pw * 0.58, pw * 0.12]))
    s.append(Paragraph("The ask (scenarios — TBD by founder)", h))
    s.append(tbl([["Scenario", "Amount", "Funds"],
                  ["Pilot", "Tk 1.5 crore (~$125k)", "MPoC SDK, bank UAT, 100-merchant / 90-day pilot"],
                  ["Pre-seed", "Tk 3 crore (~$250k)", "Pilot + phased launch with the first sponsor bank"],
                  ["Seed", "Tk 6 crore (~$500k)", "Base-case Y1–Y2 operating loss (~Tk 4.2 cr) with buffer"]],
                 [pw * 0.18, pw * 0.27, pw * 0.55]))
    s.append(Spacer(1, 3))
    s.append(Paragraph("Also seeking a sponsor / acquiring bank. No valuation or instrument proposed. Reference ~Tk 120/$.", small))
    s.append(PageBreak())

    left = [Paragraph("Product status", h),
            tbl([["Phase", "Delivered (sandbox)"],
                 ["1 Foundation", "Money & fee engines, PCI guards, ledger"],
                 ["2 Backend", "APIs, routing, Bangla QR, clearing, settlement"],
                 ["3 Android", "NFC SoftPOS, PIN-on-Glass to kernel, QR"],
                 ["4 Portal", "Merchant portal, acquirer console, pay page"],
                 ["5 Docs", "Architecture, MPoC, compliance, demo"],
                 ["MFA", "TOTP admins, SMS merchants"]], [pw * 0.17, pw * 0.38], size=9),
            Spacer(1, 3),
            Paragraph(f"<b>{TESTS_TOTAL} automated tests passing</b> ({TESTS['shared']} shared-types + "
                      f"{TESTS['backend']} backend, 14 Dec 2026).", p)]
    right = [Image(str(POSTER), width=pw * 0.4, height=pw * 0.4)]
    top = Table([[left, right]], colWidths=[pw * 0.58, pw * 0.42])
    top.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0)]))
    s.append(top)
    s.append(Paragraph("Bank pilot — 100 merchants, 90 days, Dhaka", h))
    s.append(Paragraph("<b>A</b> days 1–30: terms, SDK, UAT integration · <b>B</b> days 31–75: onboard 100 merchants, "
                       "live tap / QR / links, daily reconciliation · <b>C</b> days 76–90: review, go / no-go. "
                       "Targets: ≥ 80 activated, ≥ 60% active monthly, 100% settlement reconciled, ≥ 98% "
                       "authorisation success, NPS ≥ 30. The bank can stop the pilot at any time.", p))
    s.append(Paragraph("Financial snapshot — illustrative projection, not actuals", h))
    s.append(tbl([["Base case", "Y1", "Y2", "Y3"],
                  ["Average active merchants"] + [f"{r['merchants']:,}" for r in b],
                  ["Revenue (Tk crore)"] + [f"{r['revenue'] / fm.CRORE:.2f}" for r in b],
                  ["EBITDA (Tk crore)"] + [f"{r['ebitda'] / fm.CRORE:.2f}" for r in b]],
                 [pw * 0.4, pw * 0.2, pw * 0.2, pw * 0.2]))
    s.append(Spacer(1, 2))
    a = fm.SCENARIOS["Base"]
    s.append(Paragraph(f"Assumptions: {'/'.join(map(str, a['tx_per_day']))} transactions per merchant per day; "
                       f"Tk {'/'.join(map(str, a['ticket']))} average ticket; {a['take_rate'][0]*100:.2f}% net take-rate; "
                       f"SaaS Tk {'/'.join(map(str, a['saas_month']))} per month. Full model: docs/FINANCIALS.md.", small))
    s.append(Paragraph("Contact", h))
    ct = Table([[Paragraph(f"<b>{CONTACT_NAME}</b><br/>{CONTACT_EMAIL} · {CONTACT_PHONE}<br/>{CONTACT_CITY}"
                           f"<br/>LinkedIn: {LINKEDIN}",
                           ParagraphStyle("ct", parent=p, textColor=white, fontSize=10, leading=14)),
                 Image(str(LOGO), width=55 * mm, height=55 * mm * 310 / 920)]],
               colWidths=[pw * 0.62, pw * 0.38])
    ct.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), navy), ("BACKGROUND", (1, 0), (1, 0), white),
                            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("BOX", (0, 0), (-1, -1), 1, navy),
                            ("TOPPADDING", (0, 0), (-1, -1), 8), ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                            ("LEFTPADDING", (0, 0), (-1, -1), 10)]))
    s.append(ct)
    doc.build(s, onFirstPage=foot, onLaterPages=foot)


def export_pdf(pptx: Path) -> None:
    soffice = os.environ.get("SOFFICE") or shutil.which("soffice") or shutil.which("libreoffice")
    if not soffice:
        print("LibreOffice not found: PDF of the deck not generated.", file=sys.stderr)
        return
    subprocess.run(soffice.split() + ["--headless", "--convert-to", "pdf", "--outdir", str(pptx.parent), str(pptx)],
                   check=True, timeout=300)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    deck = OUT / "NorthPay-Fundraising-Presentation.pptx"
    build_deck(deck)
    print("wrote", deck)
    build_one_pager(OUT / "NorthPay-Investor-One-Pager.pdf")
    print("wrote", OUT / "NorthPay-Investor-One-Pager.pdf")
    if "--no-pdf" not in sys.argv:
        export_pdf(deck)
        print("wrote", deck.with_suffix(".pdf"))
