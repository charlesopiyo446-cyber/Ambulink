# -*- coding: utf-8 -*-
"""AMBULINK presentation — 10 core slides + 1 access slide.
Bigger, high-contrast fonts; clean colour system (red accent + blue sub +
green highlights); coloured bullet markers; light tinted header band.
"""
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

# ---- palette ----------------------------------------------------------------
RED    = RGBColor(0xDC, 0x26, 0x26)   # AMBULINK accent
REDBG  = RGBColor(0xFE, 0xF2, 0xF2)   # very light red header band
INK    = RGBColor(0x0F, 0x17, 0x2A)   # near-black body text (high contrast)
SLATE  = RGBColor(0x33, 0x41, 0x55)   # sub-bullet text
BLUE   = RGBColor(0x1D, 0x4E, 0xD8)   # secondary accent (sub markers / labels)
GREEN  = RGBColor(0x05, 0x96, 0x69)   # positive / "what AMBULINK delivers"
GREY   = RGBColor(0x64, 0x74, 0x8B)
LIGHT  = RGBColor(0xF1, 0xF5, 0xF9)
WHITE  = RGBColor(0xFF, 0xFF, 0xFF)
FONT   = "Calibri"

prs = Presentation()
prs.slide_width  = Inches(13.333)
prs.slide_height = Inches(7.5)
SW, SH = prs.slide_width, prs.slide_height
BLANK = prs.slide_layouts[6]

def slide():
    return prs.slides.add_slide(BLANK)

def rect(s, x, y, w, h, fill):
    sp = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, x, y, w, h)
    sp.fill.solid(); sp.fill.fore_color.rgb = fill
    sp.line.fill.background(); sp.shadow.inherit = False
    return sp

def textbox(s, x, y, w, h):
    tb = s.shapes.add_textbox(x, y, w, h); tb.text_frame.word_wrap = True
    return tb

def run(p, text, size, color=INK, bold=False, italic=False):
    r = p.add_run(); r.text = text; f = r.font
    f.name = FONT; f.size = Pt(size); f.bold = bold; f.italic = italic
    f.color.rgb = color
    return r

def header(s, title, kicker=None):
    rect(s, 0, 0, SW, Inches(1.45), REDBG)        # tinted band
    rect(s, 0, Inches(1.45), SW, Pt(3), RED)      # red divider
    rect(s, Inches(0.55), Inches(0.34), Inches(0.22), Inches(0.78), RED)  # accent bar
    tb = textbox(s, Inches(0.95), Inches(0.24), Inches(11.9), Inches(1.15))
    tf = tb.text_frame
    p = tf.paragraphs[0]; run(p, title, 36, INK, bold=True)
    if kicker:
        p2 = tf.add_paragraph(); run(p2, kicker.upper(), 15, RED, bold=True)

def body(s, items, top=1.75, size0=22, size1=19, gap=12):
    """items: (level, text) or (level, text, kind) where kind in
    {'', 'label', 'good'} controls colour."""
    tb = textbox(s, Inches(0.85), Inches(top), Inches(11.7), Inches(5.4))
    tf = tb.text_frame; tf.word_wrap = True
    first = True
    for it in items:
        lvl, txt = it[0], it[1]
        kind = it[2] if len(it) > 2 else ''
        p = tf.paragraphs[0] if first else tf.add_paragraph()
        first = False
        p.level = 0
        p.space_after = Pt(gap); p.space_before = Pt(0)
        if lvl == 0:
            run(p, "●  ", size0, RED, bold=True)
            if kind == 'label':
                run(p, txt, size0 + 1, RED, bold=True)
            elif kind == 'good':
                run(p, txt, size0, GREEN, bold=True)
            else:
                run(p, txt, size0, INK, bold=(kind == 'strong'))
        else:
            # indent sub-bullet
            p.text = "      "
            run(p, "▸  ", size1, BLUE, bold=True)
            run(p, txt, size1, GREEN if kind == 'good' else SLATE,
                bold=(kind == 'good'))
    return tb

# =============================================================================
# 1 — TITLE
# =============================================================================
s = slide()
rect(s, 0, 0, SW, SH, WHITE)
rect(s, 0, 0, SW, Inches(0.45), RED)
rect(s, 0, SH - Inches(0.45), SW, Inches(0.45), RED)
tb = textbox(s, Inches(0.7), Inches(0.85), Inches(11.9), Inches(1.7))
tf = tb.text_frame
p = tf.paragraphs[0]; p.alignment = PP_ALIGN.CENTER
run(p, "AMBULINK", 72, RED, bold=True)
p = tf.add_paragraph(); p.alignment = PP_ALIGN.CENTER
run(p, "An IoT-Based Mobile & Web Application for", 24, INK, bold=True)
p = tf.add_paragraph(); p.alignment = PP_ALIGN.CENTER
run(p, "Ambulance Approval and Disbursement", 24, INK, bold=True)
p = tf.add_paragraph(); p.alignment = PP_ALIGN.CENTER
run(p, "Gulu City, Northern Uganda", 18, GREY, italic=True)

tb = textbox(s, Inches(1.4), Inches(3.25), Inches(10.5), Inches(2.0))
tf = tb.text_frame
rows = [("Group 05  —  Department of Computer Science", 20, INK, True),
        ("RUBANGAKENE SAMUEL          23/U/3568/GIM", 18, SLATE, False),
        ("OPIYO CHARLES WATMON        23/U/2343/GIW/PS", 18, SLATE, False),
        ("BONGA RICKY ERICK           23/U/0294/GIW/PS", 18, SLATE, False)]
for i, (t, sz, col, b) in enumerate(rows):
    p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
    p.alignment = PP_ALIGN.CENTER; p.space_after = Pt(7)
    run(p, t, sz, col, bold=b)

tb = textbox(s, Inches(0.7), Inches(5.5), Inches(11.9), Inches(1.5))
tf = tb.text_frame
p = tf.paragraphs[0]; p.alignment = PP_ALIGN.CENTER
run(p, "Supervisor:  Mr. Patrick Okot", 18, RED, bold=True)
p = tf.add_paragraph(); p.alignment = PP_ALIGN.CENTER
run(p, "Bachelor of Information and Communication Technology (BICT), Gulu University", 16, INK)
p = tf.add_paragraph(); p.alignment = PP_ALIGN.CENTER
run(p, "February, 2026", 17, INK, bold=True)

# =============================================================================
# 2 — INTRODUCTION & PROBLEM
# =============================================================================
s = slide(); header(s, "Introduction & Problem", "Why AMBULINK")
body(s, [
    (0, "In an emergency every second counts — yet ambulances often wait for manual approval before they can leave."),
    (0, "Requests still run on phone calls and paper forms; the approval chain is fragmented."),
    (0, "Public and private fleets work in isolation, with no shared digital workflow."),
    (0, "No GPS visibility, no verification, no records → guesswork, false requests, zero accountability."),
    (0, "AMBULINK digitizes request → approval → dispatch so the right unit is released by the right authority at the right time.", "good"),
], size0=22, gap=18)

# =============================================================================
# 3 — PROBLEM STATEMENT
# =============================================================================
s = slide(); header(s, "Problem Statement", "The core problem")
body(s, [
    (0, "Emergency ambulance response in Gulu City still depends on phone calls and paper-based approval, so a unit waits for manual authorization before it can leave."),
    (0, "The internal approval chain is fragmented and undocumented — no one can see which requests are awaiting authorization or who is responsible."),
    (0, "Public and private fleets operate in isolation with no shared digital workflow, so the nearest available unit is often not the one dispatched."),
    (0, "There is no live location of the patient or the en-route ambulance, no request verification, and no audit records — causing false requests, guesswork and zero accountability."),
    (0, "The result is avoidable minutes lost in pre-hospital care, directly putting lives at risk.", "good"),
], size0=22, gap=16)

# =============================================================================
# 4 — OBJECTIVES & SCOPE
# =============================================================================
s = slide(); header(s, "Objectives & Scope")
body(s, [
    (0, "Main objective", "label"),
    (1, "Build an IoT-based mobile & web app that digitizes the full authorize-and-dispatch workflow."),
    (0, "Specific objectives", "label"),
    (1, "Analyse and document the existing request–approval–disbursement workflow."),
    (1, "Design a modular architecture with real-time tracking and role-based approval."),
    (1, "Implement verification that reduces false requests; build all role interfaces."),
    (1, "Test and validate functionality, workflow integrity and performance."),
    (0, "Scope", "label"),
    (1, "Gulu City's mixed public–private fleets; a working mobile + web + USSD prototype."),
], size0=21, size1=19, gap=10)

# =============================================================================
# 5 — RELATED SYSTEMS & THE GAP  (Chapter 2 — Literature Review)
# =============================================================================
s = slide(); header(s, "Related Systems & the Gap", "Literature")
body(s, [
    (0, "What exists today", "label"),
    (1, "CAD platforms (NHS 999/111, Denmark's Corti AI) — powerful but costly; Rescue.co (Kenya); Lira Smart Hub; MobiKlinic."),
    (0, "What no other system does — the AMBULINK gap", "label"),
    (1, "Locates and tracks the CLIENT/patient live on GPS — others track vehicles, not the requester.", "good"),
    (1, "Tracks the en-route driver on live maps with road route & ETA to the scene.", "good"),
    (1, "Models and enforces the internal approval chain with role-based access control.", "good"),
    (1, "Provides an audit trail and visibility of every request awaiting authorization.", "good"),
], size0=21, size1=18, gap=13)

# =============================================================================
# 6 — METHODOLOGY  (Chapter 3)
# =============================================================================
s = slide(); header(s, "Methodology", "How the system was built")
body(s, [
    (0, "Research approach", "label"),
    (1, "Applied, experimental study; the existing request–approval–dispatch workflow was investigated through interviews and document review."),
    (0, "Development methodology — Agile / iterative", "label"),
    (1, "Incremental sprints of requirements → design → implementation → testing, with continuous on-device testing each cycle."),
    (0, "Requirements & design", "label"),
    (1, "Actors, roles and use cases documented; functional & non-functional requirements derived; three-tier modular architecture and data model designed."),
    (0, "Implementation & validation", "label"),
    (1, "Built mobile, web, USSD and the Node.js backend; validated with automated test suites and iterative testing."),
], size0=21, size1=18, gap=10)

# =============================================================================
# 5 — ACTORS & ROLES
# =============================================================================
s = slide(); header(s, "Actors & Roles", "Multi-tenant, role-based platform")
body(s, [
    (0, "Client / Requester — raises an emergency or booking; tracked live; rates the trip."),
    (0, "Driver — full-screen siren Accept/Decline; streams GPS; advances trip status; reports faults."),
    (0, "Hospital Admin — receives every tenant emergency (siren + live map); accepts / assigns / declines."),
    (0, "Hospital Sysadmin — admin powers + manages users, audit log and tenant settings."),
    (0, "Fleet Manager — deploys drivers; manages fuel, insurance, maintenance; resolves incidents."),
    (0, "Super Admin — creates tenants & their admins; full cross-tenant oversight."),
    (1, "Also Dispatcher (requests on behalf of callers) and Report Analyst (reports & audit)."),
], size0=20, size1=18, gap=11)

# =============================================================================
# 6 — ARCHITECTURE
# =============================================================================
s = slide(); header(s, "System Architecture", "Three-tier design")
body(s, [
    (0, "Presentation layer", "label"),
    (1, "React Native mobile + React (Vite) web dashboard + USSD/SMS for feature phones — over HTTPS & WebSocket."),
    (0, "Application layer — Node.js / Express", "label"),
    (1, "REST API (JWT + RBAC), dispatch engine, WebSocket server, notification engine, audit logging."),
    (0, "Data layer", "label"),
    (1, "MySQL (persistent) · Redis (live GPS, locks, sessions) · Firebase RTDB (GPS mirror / fallback)."),
    (0, "External services", "label"),
    (1, "Google Maps & Routes · Africa's Talking SMS · Firebase Cloud Messaging."),
], size0=21, size1=18, gap=10)

# =============================================================================
# 7 — WORKFLOW & DISPATCH LOGIC
# =============================================================================
s = slide(); header(s, "Core Workflow & Dispatch Logic", "Emergency path")
body(s, [
    (0, "Request → Locate → Alert → Confirm → Track → Complete → Rate", "label"),
    (1, "Client taps Get Ambulance; scene GPS captured; a PENDING emergency is created."),
    (1, "Engine finds the nearest eligible unit and alerts the driver AND admins in parallel (siren)."),
    (1, "Dual-confirmation: either accepts; the unit streams live with road route & ETA."),
    (1, "Driver advances en_route → on_scene → transporting → completed; client rates."),
    (0, "A unit is eligible only if:", "label"),
    (1, "deployed · available · fresh GPS · not locked · fuel & insurance OK · no open high/critical incident."),
], size0=21, size1=18, gap=11)

# =============================================================================
# 8 — REAL-TIME MODEL & SAFEGUARDS
# =============================================================================
s = slide(); header(s, "Real-Time Model & Safeguards", "Logic that keeps it reliable")
body(s, [
    (0, "Live experience over WebSocket", "label"),
    (1, "emergency_dispatch, emergency_admin_alert, ambulance_moved, client_moved, driver_status_changed."),
    (1, "Firebase + Cloud Messaging fallback so critical alerts arrive even if a socket is briefly down."),
    (0, "Adaptive GPS — ~15 s emergency / 5 s on-scene / 30 s idle (freshness vs. battery).", "label"),
    (0, "Integrity", "label"),
    (1, "Auto-reassign after 60 s (emergency) / 180 s (non-emergency) if unaccepted."),
    (1, "Per-unit collision lock prevents double-dispatch; tenant isolation + audit trail enforce accountability."),
], size0=21, size1=18, gap=11)

# =============================================================================
# 9 — TECHNOLOGIES
# =============================================================================
s = slide(); header(s, "Technologies Used")
body(s, [
    (0, "Mobile — React Native (Android) + react-native-maps (live maps, GPS)."),
    (0, "Web — React + Vite + Google Maps JavaScript API."),
    (0, "Backend — Node.js + Express.js (REST API, dispatch logic)."),
    (0, "Database — MySQL  ·  Cache / live state — Redis."),
    (0, "Real-time — WebSocket (ws); Firebase RTDB + FCM as fallback."),
    (0, "Maps & routing — Google Maps SDK / Routes API (road distance & ETA)."),
    (0, "Security — JWT, bcrypt, RBAC, tenant isolation."),
    (0, "Connectivity — ngrok (internet) + USB (adb reverse) + WiFi-LAN fallback."),
], size0=21, gap=13)

# =============================================================================
# 10 — TESTING, VALIDATION & CONCLUSION
# =============================================================================
s = slide(); header(s, "Testing, Validation & Conclusion")
body(s, [
    (0, "Validation", "label"),
    (1, "Automated suites cover auth, RBAC, emergency & non-emergency flows, dispatch eligibility, escalation, concurrency and idempotency (no double-dispatch)."),
    (1, "All suites pass — workflow integrity, role access, tenant isolation and real-time reliability confirmed."),
    (0, "Conclusion", "label"),
    (0, "AMBULINK turns procedural approval delays into saved minutes — unifying public & private fleets on one role-based, GPS-aware, auditable platform.", "good"),
    (1, "A scalable model for strengthening pre-hospital emergency care in resource-constrained settings."),
], size0=21, size1=18, gap=13)

# =============================================================================
# 11 — (EXTRA) SYSTEM ACCESS & DEMO CREDENTIALS
# =============================================================================
s = slide()
rect(s, 0, 0, SW, SH, LIGHT)
header(s, "System Access & Demo Credentials", "Live demonstration — extra slide")
tb = textbox(s, Inches(0.9), Inches(1.7), Inches(11.7), Inches(1.25))
tf = tb.text_frame
p = tf.paragraphs[0]
run(p, "Web dashboard:  ", 21, INK, bold=True)
run(p, "https://strudel-imprison-squiggly.ngrok-free.dev", 21, BLUE, bold=True)
p = tf.add_paragraph()
run(p, "Mobile app installed on the demo device — connects over USB, then ngrok automatically.", 16, SLATE)
p = tf.add_paragraph()
run(p, "All accounts use the password:  Password123!", 19, RED, bold=True)

creds = [("Role", "Phone", "Name"),
         ("Super Admin", "+256700000001", "System Administrator"),
         ("Hospital Admin", "+256771000001", "Dr. Sarah Okello"),
         ("Hospital Sysadmin", "+256771000002", "John Opio"),
         ("Fleet Manager", "+256771000003", "Patrick Okot"),
         ("Driver", "+256771000010", "James Oryem"),
         ("Client", "+256771000020", "Alice Akello")]
gt = s.shapes.add_table(len(creds), 3, Inches(0.9), Inches(3.35),
                        Inches(11.5), Inches(3.5)).table
gt.columns[0].width = Inches(3.5); gt.columns[1].width = Inches(4.0); gt.columns[2].width = Inches(4.0)
for ri, row in enumerate(creds):
    gt.rows[ri].height = Inches(0.5)
    for ci, val in enumerate(row):
        cell = gt.cell(ri, ci)
        cell.vertical_anchor = MSO_ANCHOR.MIDDLE
        cell.margin_left = Inches(0.18); cell.margin_top = Inches(0.03); cell.margin_bottom = Inches(0.03)
        p = cell.text_frame.paragraphs[0]
        if ri == 0:
            run(p, val, 18, WHITE, bold=True)
            cell.fill.solid(); cell.fill.fore_color.rgb = RED
        else:
            run(p, val, 17, INK, bold=(ci == 0))
            cell.fill.solid(); cell.fill.fore_color.rgb = WHITE if ri % 2 else LIGHT

prs.save("AMBULINK_Presentation_v4.pptx")
print("SAVED | slides:", len(prs.slides._sldIdLst))
