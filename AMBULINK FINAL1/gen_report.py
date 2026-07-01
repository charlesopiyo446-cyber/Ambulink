# -*- coding: utf-8 -*-
"""Generate the AMBULINK final system report (Word .docx, black & white) with
clean B/W diagrams drawn with Pillow. Follows the structure in system report.docx,
content from FINAL PROPOSAL FOR AMBULINK.pdf, updated to the as-built system."""
import os
from PIL import Image, ImageDraw, ImageFont
from docx import Document
from docx.shared import Inches, Pt, RGBColor, Mm
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT

OUT = r"C:\finalyear\AMBULINK FINAL1\AMBULINK_Final_System_Report.docx"
IMG = r"C:\finalyear\AMBULINK FINAL1\report_assets"
os.makedirs(IMG, exist_ok=True)

# ---------------------------------------------------------------- fonts (B/W)
FP = "C:/Windows/Fonts/arial.ttf"
FPB = "C:/Windows/Fonts/arialbd.ttf"
def F(s, bold=False):
    return ImageFont.truetype(FPB if bold else FP, s)

BLACK = (0, 0, 0); WHITE = (255, 255, 255); GREY = (90, 90, 90)

# ---------------------------------------------------------------- PIL helpers
def wrap(d, text, font, maxw):
    words = text.split(); lines = []; cur = ""
    for w in words:
        t = (cur + " " + w).strip()
        if d.textlength(t, font=font) <= maxw:
            cur = t
        else:
            if cur: lines.append(cur)
            cur = w
    if cur: lines.append(cur)
    return lines

def box(d, x, y, w, h, text, fs=24, bold=True, dash=False, fill=WHITE):
    d.rectangle([x, y, x + w, y + h], outline=BLACK, width=3, fill=fill)
    if dash:  # inner dashed hint -> draw double border
        d.rectangle([x + 5, y + 5, x + w - 5, y + h - 5], outline=BLACK, width=1)
    font = F(fs, bold)
    lines = wrap(d, text, font, w - 16)
    lh = fs + 6
    ty = y + (h - lh * len(lines)) / 2
    for ln in lines:
        tw = d.textlength(ln, font=font)
        d.text((x + (w - tw) / 2, ty), ln, fill=BLACK, font=font)
        ty += lh

def oval(d, x, y, w, h, text, fs=22):
    d.ellipse([x, y, x + w, y + h], outline=BLACK, width=3, fill=WHITE)
    font = F(fs, False)
    lines = wrap(d, text, font, w - 24)
    lh = fs + 4
    ty = y + (h - lh * len(lines)) / 2
    for ln in lines:
        tw = d.textlength(ln, font=font)
        d.text((x + (w - tw) / 2, ty), ln, fill=BLACK, font=font)
        ty += lh

def arrow(d, x1, y1, x2, y2, label=None, fs=20, width=3):
    d.line([x1, y1, x2, y2], fill=BLACK, width=width)
    import math
    ang = math.atan2(y2 - y1, x2 - x1); L = 14
    for s in (-0.4, 0.4):
        d.line([x2, y2, x2 - L * math.cos(ang + s), y2 - L * math.sin(ang + s)], fill=BLACK, width=width)
    if label:
        font = F(fs, False)
        mx, my = (x1 + x2) / 2, (y1 + y2) / 2
        tw = d.textlength(label, font=font)
        d.rectangle([mx - tw/2 - 4, my - fs/2 - 12, mx + tw/2 + 4, my + fs/2 - 8], fill=WHITE)
        d.text((mx - tw / 2, my - fs / 2 - 10), label, fill=BLACK, font=font)

def title(d, w, text, fs=30):
    font = F(fs, True); tw = d.textlength(text, font=font)
    d.text(((w - tw) / 2, 18), text, fill=BLACK, font=font)

def save(img, name):
    p = os.path.join(IMG, name); img.save(p, "PNG"); return p

def placeholder(name, label, w=760, h=1080):
    img = Image.new("RGB", (w, h), WHITE); d = ImageDraw.Draw(img)
    d.rectangle([3, 3, w - 3, h - 3], outline=BLACK, width=3)
    d.line([3, 3, w - 3, h - 3], fill=(165, 165, 165), width=1)
    d.line([3, h - 3, w - 3, 3], fill=(165, 165, 165), width=1)
    f = F(30, True)
    for k, t in enumerate(["SCREENSHOT", "PLACEHOLDER"]):
        tw = d.textlength(t, font=f); d.text(((w - tw) / 2, h / 2 - 110 + k * 38), t, fill=BLACK, font=f)
    f2 = F(21, False); yy = h / 2 - 14
    for ln in wrap(d, label, f2, w - 60):
        tw = d.textlength(ln, font=f2); d.text(((w - tw) / 2, yy), ln, fill=BLACK, font=f2); yy += 29
    d.text((16, h - 30), "Replace this box with the actual screenshot; keep the figure caption.", fill=(110, 110, 110), font=F(14, False))
    return save(img, name)

# ============================================================ DIAGRAM 1: ARCH
def diag_architecture():
    W, H = 1500, 1080
    img = Image.new("RGB", (W, H), WHITE); d = ImageDraw.Draw(img)
    title(d, W, "Figure: AMBULINK Three-Tier System Architecture")
    # Presentation layer
    d.rectangle([40, 90, W - 40, 300], outline=BLACK, width=2)
    d.text((55, 100), "PRESENTATION LAYER  (clients)", fill=BLACK, font=F(22, True))
    box(d, 80, 150, 300, 120, "React Native Mobile App (Android) - Client, Driver, Admin, Sysadmin, Fleet, Super Admin", 19)
    box(d, 430, 150, 300, 120, "React + Vite Web Dashboard (browser) - same roles, live maps", 19)
    box(d, 780, 150, 300, 120, "USSD / SMS channel (feature phones)", 19)
    box(d, 1130, 150, 290, 120, "IoT GPS unit / phone GPS (location source)", 19)
    # Application layer
    d.rectangle([40, 340, W - 40, 600], outline=BLACK, width=2)
    d.text((55, 350), "APPLICATION LAYER  (Node.js + Express.js backend)", fill=BLACK, font=F(22, True))
    box(d, 80, 410, 250, 150, "REST API + JWT Auth + RBAC middleware", 19)
    box(d, 360, 410, 250, 150, "Dispatch Engine (nearest unit, escalation)", 19)
    box(d, 640, 410, 250, 150, "WebSocket server (real-time fan-out)", 19)
    box(d, 920, 410, 230, 150, "Notification engine (FCM + SMS)", 19)
    box(d, 1180, 410, 240, 150, "Audit logging + Reports", 19)
    # Data layer
    d.rectangle([40, 640, W - 40, 880], outline=BLACK, width=2)
    d.text((55, 650), "DATA LAYER", fill=BLACK, font=F(22, True))
    box(d, 80, 705, 300, 130, "MySQL (users, tenants, requests, assignments, audit)", 19)
    box(d, 430, 705, 300, 130, "Redis (live GPS, locks, sessions, flags)", 19)
    box(d, 780, 705, 300, 130, "Firebase RTDB (GPS mirror - fallback)", 19)
    box(d, 1130, 705, 290, 130, "External: Google Maps / Routes, Africa's Talking SMS, FCM", 18)
    # arrows between tiers
    arrow(d, W/2, 300, W/2, 340, "HTTPS / WSS")
    arrow(d, W/2, 600, W/2, 640, "SQL / Redis / RTDB")
    d.text((55, 905), "Connectivity: mobile = USB (adb reverse) first, then ngrok internet (auto-learned) and WiFi-LAN; web = localhost and ngrok.", fill=BLACK, font=F(18, False))
    d.text((55, 935), "Real-time: WebSocket is primary; Firebase RTDB + FCM are fallbacks so alerts arrive even on a flaky socket.", fill=BLACK, font=F(18, False))
    return save(img, "fig_architecture.png")

# ============================================================ DIAGRAM 2: USECASE
def diag_usecase():
    W, H = 1700, 1620
    img = Image.new("RGB", (W, H), WHITE); d = ImageDraw.Draw(img)
    title(d, W, "Figure: AMBULINK Use-Case Diagram")
    bx0, by0, bx1, by1 = 560, 95, 1140, H - 30
    d.rectangle([bx0, by0, bx1, by1], outline=BLACK, width=3)
    d.text((bx0 + 16, by0 + 12), "AMBULINK System", fill=BLACK, font=F(22, True))
    ucs = ["Make emergency request (Get Ambulance)", "Book non-emergency ambulance",
           "Track assigned ambulance live", "Receive dispatch alert (Accept / Decline)",
           "Stream GPS and update trip status", "Report ambulance incident",
           "Deploy driver and manage fleet", "Monitor fleet health",
           "Accept / assign / decline emergency", "Coordinate and force-dispatch",
           "Toggle availability (Call Busy)", "Manage staff and reset passwords",
           "View audit log and system health", "Create tenant", "Create tenant admin / sysadmin"]
    ow, oh, ox = 520, 60, 600
    y0, step = 150, 95
    cen = []  # (left_x, mid_y, right_x)
    for i, u in enumerate(ucs):
        y = y0 + i * step
        oval(d, ox, y, ow, oh, u, 18)
        cen.append((ox, y + oh / 2, ox + ow))
    def actor(cx, top, name):
        d.ellipse([cx - 16, top, cx + 16, top + 32], outline=BLACK, width=3)
        d.line([cx, top + 32, cx, top + 82], fill=BLACK, width=3)
        d.line([cx - 28, top + 50, cx + 28, top + 50], fill=BLACK, width=3)
        d.line([cx, top + 82, cx - 22, top + 116], fill=BLACK, width=3)
        d.line([cx, top + 82, cx + 22, top + 116], fill=BLACK, width=3)
        f = F(19, True); tw = d.textlength(name, font=f)
        d.text((cx - tw / 2, top + 122), name, fill=BLACK, font=f)
    LAX, RAX = 150, 1545
    left_actors = [("Client", [0, 1, 2]), ("Driver", [3, 4, 5]), ("Fleet Manager", [6, 7])]
    right_actors = [("Hospital Admin", [8, 9, 10]), ("Sysadmin", [11, 12]), ("Super Admin", [13, 14])]
    for name, idxs in left_actors:
        cy = sum(cen[i][1] for i in idxs) / len(idxs); top = cy - 74
        actor(LAX, top, name)
        for i in idxs:
            lx, my, rx = cen[i]
            arrow(d, LAX + 28, top + 50, lx, my, width=2)
    for name, idxs in right_actors:
        cy = sum(cen[i][1] for i in idxs) / len(idxs); top = cy - 74
        actor(RAX, top, name)
        for i in idxs:
            lx, my, rx = cen[i]
            arrow(d, RAX - 28, top + 50, rx, my, width=2)
    d.text((bx0 + 16, by1 - 34), "Note: the Super Admin also inherits every tenant use case (override) across all tenants.", fill=BLACK, font=F(16, False))
    return save(img, "fig_usecase.png")

# ============================================================ DIAGRAM: ERD
def _edge(box, tx, ty):
    x, y, w, h = box; cx, cy = x + w / 2, y + h / 2
    if abs(tx - cx) >= abs(ty - cy):
        return (x + w if tx > cx else x), cy
    return cx, (y + h if ty > cy else y)

def diag_erd():
    W, H = 1680, 1120
    img = Image.new("RGB", (W, H), WHITE); d = ImageDraw.Draw(img)
    title(d, W, "Figure: Entity-Relationship Diagram (key columns and cardinalities)")
    ew = 470
    C1, C2, C3 = 50, 590, 1140
    R1, R2, R3 = 105, 460, 815
    ents = {
        'TENANTS': (C1, R1, ['id [PK]', 'name, type, district', 'region, coverage_radius_km', 'contact_phone, dpo_email', 'rate_card, is_active']),
        'USERS': (C1, R2, ['id [PK]', 'tenant_id [FK] -> tenants', 'role, full_name, phone', 'password_hash, national_id', 'is_active, is_verified', 'failed_login_count, locked_until']),
        'DISPATCH_REQUESTS': (C1, R3, ['id [PK]', 'client_id [FK] -> users', 'request_type, emergency_type', 'scene_lat, scene_lng, scene_address', 'ambulances_needed, slots_filled', 'status, response_time_s']),
        'AMBULANCES': (C2, R1, ['id [PK]', 'tenant_id [FK] -> tenants', 'plate_number, model, status', 'current_driver_id [FK] -> users', 'fuel_level, insurance_expiry', 'last_lat, last_lng, last_gps_at']),
        'DEPLOYMENTS': (C2, R2, ['id [PK]', 'driver_id [FK] -> users', 'ambulance_id [FK] -> ambulances', 'tenant_id [FK], deployed_by [FK]', 'status, deployed_at, undeployed_at']),
        'DISPATCH_ASSIGNMENTS': (C2, R3, ['id [PK]', 'request_id [FK] -> dispatch_requests', 'ambulance_id [FK], driver_id [FK]', 'admin_id [FK], tenant_id [FK]', 'status, escalation_level', 'haversine_dist_km, road_dist_km']),
        'INCIDENT_REPORTS': (C3, R1, ['id [PK]', 'ambulance_id [FK], driver_id [FK]', 'request_id [FK], tenant_id [FK]', 'incident_type, severity', 'resolution_status, resolved_by']),
        'LOCATION_HISTORY': (C3, R2, ['id [PK]', 'ambulance_id [FK] -> ambulances', 'request_id [FK] -> requests', 'lat, lng, accuracy_m', 'speed_kmh, heading, recorded_at']),
        'FEEDBACK_RATINGS': (C3, R3, ['id [PK]', 'request_id [FK] -> requests', 'client_id [FK], driver_id [FK]', 'rating, comment', 'response_time / conduct / vehicle']),
    }
    pos = {}
    for name, (x, y, cols) in ents.items():
        eh = 42 + len(cols) * 23 + 8
        d.rectangle([x, y, x + ew, y + eh], outline=BLACK, width=3)
        d.line([x, y + 36, x + ew, y + 36], fill=BLACK, width=2)
        nf = F(18, True); tw = d.textlength(name, font=nf); d.text((x + (ew - tw) / 2, y + 8), name, fill=BLACK, font=nf)
        for j, c in enumerate(cols):
            d.text((x + 10, y + 42 + j * 23), c, fill=BLACK, font=F(15, False))
        pos[name] = (x, y, ew, eh)
    def card(p1, p2):
        f = F(17, True)
        d.text((p1[0] + (10 if p2[0] >= p1[0] else -18), p1[1] - 22 if p2[1] >= p1[1] else p1[1] + 4), "1", fill=BLACK, font=f)
        d.text((p2[0] + (-20 if p2[0] >= p1[0] else 10), p2[1] + 4 if p2[1] >= p1[1] else p2[1] - 22), "M", fill=BLACK, font=f)
    def rel(a, b):
        ba, bb = pos[a], pos[b]
        ca = (ba[0] + ba[2] / 2, ba[1] + ba[3] / 2); cb = (bb[0] + bb[2] / 2, bb[1] + bb[3] / 2)
        p1 = _edge(ba, cb[0], cb[1]); p2 = _edge(bb, ca[0], ca[1])
        d.line([p1[0], p1[1], p2[0], p2[1]], fill=BLACK, width=2); card(p1, p2)
    def relbow_right(a, b):  # route on the right side to avoid passing a middle box
        ba, bb = pos[a], pos[b]
        p1 = (ba[0] + ba[2], ba[1] + ba[3] / 2); p2 = (bb[0] + bb[2], bb[1] + bb[3] / 2)
        rx = max(p1[0], p2[0]) + 25
        d.line([p1[0], p1[1], rx, p1[1]], fill=BLACK, width=2)
        d.line([rx, p1[1], rx, p2[1]], fill=BLACK, width=2)
        d.line([rx, p2[1], p2[0], p2[1]], fill=BLACK, width=2)
        card(p1, p2)
    def relbow_bottom(a, b):
        ba, bb = pos[a], pos[b]
        p1 = (ba[0] + ba[2] / 2, ba[1] + ba[3]); p2 = (bb[0] + bb[2] / 2, bb[1] + bb[3])
        by = max(p1[1], p2[1]) + 22
        d.line([p1[0], p1[1], p1[0], by], fill=BLACK, width=2)
        d.line([p1[0], by, p2[0], by], fill=BLACK, width=2)
        d.line([p2[0], by, p2[0], p2[1]], fill=BLACK, width=2)
        card(p1, p2)
    for a, b in [('TENANTS', 'USERS'), ('TENANTS', 'AMBULANCES'), ('USERS', 'DEPLOYMENTS'),
                 ('AMBULANCES', 'DEPLOYMENTS'), ('USERS', 'DISPATCH_REQUESTS'),
                 ('DISPATCH_REQUESTS', 'DISPATCH_ASSIGNMENTS'), ('AMBULANCES', 'INCIDENT_REPORTS'),
                 ('AMBULANCES', 'LOCATION_HISTORY')]:
        rel(a, b)
    relbow_right('AMBULANCES', 'DISPATCH_ASSIGNMENTS')   # avoid passing through DEPLOYMENTS
    relbow_bottom('DISPATCH_REQUESTS', 'FEEDBACK_RATINGS')  # avoid passing through ASSIGNMENTS
    d.text((C1, H - 40), "Relationships read 1 .. M (one-to-many). Supporting tables (audit_log, notifications, sla_violations, payment_transactions, otp_codes, refresh_tokens, etc.) are listed in Table 6.", fill=BLACK, font=F(15, False))
    return save(img, "fig_erd.png")

# ============================================================ DIAGRAM: SEQUENCE
def diag_sequence():
    W, H = 1520, 1020
    img = Image.new("RGB", (W, H), WHITE); d = ImageDraw.Draw(img)
    title(d, W, "Figure: Sequence Diagram - Emergency Dispatch")
    lls = [("Client", 175), ("Backend / Dispatch", 575), ("Driver", 960), ("Tenant Admin", 1320)]
    top, bot = 110, H - 40
    xof = {}
    for name, x in lls:
        box(d, x - 120, top, 240, 56, name, 18); xof[name] = x
        yy = top + 56
        while yy < bot:
            d.line([x, yy, x, min(yy + 13, bot)], fill=BLACK, width=2); yy += 24
    def msg(y, a, b, label):
        x1, x2 = xof[a], xof[b]
        arrow(d, x1, y, x2, y, width=2)
        f = F(16, False); mx = (x1 + x2) / 2; tw = d.textlength(label, font=f)
        d.rectangle([mx - tw/2 - 3, y - 24, mx + tw/2 + 3, y - 4], fill=WHITE)
        d.text((mx - tw / 2, y - 22), label, fill=BLACK, font=f)
    def selfmsg(y, a, label):
        x = xof[a]
        d.line([x, y, x + 60, y], fill=BLACK, width=2); d.line([x + 60, y, x + 60, y + 24], fill=BLACK, width=2)
        arrow(d, x + 60, y + 24, x, y + 24, width=2)
        d.text((x + 70, y - 2), label, fill=BLACK, font=F(16, False))
    msg(210, "Client", "Backend / Dispatch", "1. emergency request (GPS)")
    selfmsg(250, "Backend / Dispatch", "2. validate + rank nearest eligible unit")
    msg(330, "Backend / Dispatch", "Driver", "3. emergency_dispatch (WS+FCM) [siren]")
    msg(400, "Backend / Dispatch", "Tenant Admin", "4. emergency_admin_alert (WS+FCM) [siren]")
    msg(470, "Driver", "Backend / Dispatch", "5. Accept (driver-accept)")
    msg(540, "Backend / Dispatch", "Client", "6. dispatched + ETA (SMS/WS)")
    msg(610, "Driver", "Backend / Dispatch", "7. GPS stream (ambulance_moved)")
    msg(680, "Backend / Dispatch", "Client", "8a. live position")
    msg(750, "Backend / Dispatch", "Tenant Admin", "8b. live position")
    msg(820, "Driver", "Backend / Dispatch", "9. trip status (on_scene .. completed)")
    selfmsg(860, "Backend / Dispatch", "10. write audit log")
    return save(img, "fig_sequence.png")

# ============================================================ DIAGRAM 3: EMERGENCY FLOW
def diag_workflow():
    W, H = 1180, 1500
    img = Image.new("RGB", (W, H), WHITE); d = ImageDraw.Draw(img)
    title(d, W, "Figure: Emergency Dispatch Workflow (parallel + admin override)")
    cx = W/2 - 170
    y = 90; gap = 30; bh = 86; bw = 360
    steps = [
        ("Client taps 'Get Ambulance' (SOS); phone GPS captured", WHITE),
        ("Backend validates + creates PENDING emergency request", WHITE),
        ("Dispatch engine ranks ELIGIBLE units (haversine then Google road distance)", WHITE),
    ]
    ys = []
    for t, fc in steps:
        box(d, cx, y, bw, bh, t, 19, True, fill=fc); ys.append(y); y += bh + gap
    # decision diamond: unit found?
    dy = y
    d.polygon([(cx+bw/2, dy), (cx+bw, dy+70), (cx+bw/2, dy+140), (cx, dy+70)], outline=BLACK)
    d.line([(cx+bw/2, dy),(cx+bw,dy+70)],fill=BLACK,width=3); d.line([(cx+bw,dy+70),(cx+bw/2,dy+140)],fill=BLACK,width=3)
    d.line([(cx+bw/2,dy+140),(cx,dy+70)],fill=BLACK,width=3); d.line([(cx,dy+70),(cx+bw/2,dy)],fill=BLACK,width=3)
    f=F(19,True)
    for i,ln in enumerate(["Eligible unit","available?"]):
        tw=d.textlength(ln,font=f); d.text((cx+bw/2-tw/2, dy+50+i*24),ln,fill=BLACK,font=f)
    y = dy + 140 + gap
    box(d, cx, y, bw, bh, "PARALLEL alert: driver (siren + Accept/Decline) AND tenant admins (Accept/Assign/Decline) via WebSocket + FCM", 18)
    yp = y; y += bh + gap
    box(d, cx, y, bw, bh, "Driver OR admin Accepts -> one dispatch_assignment confirmed (dual-confirmation)", 18)
    y += bh + gap
    box(d, cx, y, bw, bh, "Ambulance status = en_route; live GPS streams to client + admin maps (road route + ETA)", 18)
    y += bh + gap
    box(d, cx, y, bw, bh, "Trip status: on_scene -> transporting -> completed; unit returns to available", 18)
    y += bh + gap
    box(d, cx, y, bw, bh, "Audit log records every decision with actor + timestamp", 18, fill=WHITE)
    for i in range(len(ys)-1):
        arrow(d, cx+bw/2, ys[i]+bh, cx+bw/2, ys[i+1], width=3)
    arrow(d, cx+bw/2, ys[-1]+bh, cx+bw/2, dy, width=3)
    arrow(d, cx+bw/2, dy+140, cx+bw/2, yp, "Yes", width=3)
    # No branch -> escalation
    box(d, cx+bw+60, dy+25, 230, 90, "No unit: queue 'no units' + notify admins to coordinate", 17)
    arrow(d, cx+bw, dy+70, cx+bw+60, dy+70, "No", width=3)
    # escalation side note
    box(d, cx-330, yp, 280, 90, "If no Accept in 60 s: escalate to next-nearest unit", 17, dash=True)
    arrow(d, cx, yp+bh/2, cx-50, yp+bh/2, width=2)
    return save(img, "fig_workflow.png")

# ============================================================ DIAGRAM 4: DFD L0
def diag_dfd():
    W, H = 1500, 900
    img = Image.new("RGB", (W, H), WHITE); d = ImageDraw.Draw(img)
    title(d, W, "Figure: Context-Level Data Flow Diagram (Level 0)")
    # center process
    d.ellipse([590, 360, 910, 560], outline=BLACK, width=3)
    f=F(24,True);
    for i,ln in enumerate(["AMBULINK","Dispatch","System"]):
        tw=d.textlength(ln,font=f); d.text((750-tw/2, 400+i*40),ln,fill=BLACK,font=f)
    ents = [(120,120,"Client / Requester","request, GPS","status, SMS, ETA"),
            (1080,120,"Hospital Admin / Authority","accept/decline","pending list, alert"),
            (120,640,"Driver","status updates","mission, alert, route"),
            (1080,640,"Fleet Manager","assign, deploy","approved list, map"),
            (590,80,"Super Admin","tenant/user config","health, audit"),
            (590,760,"Google Maps / FCM / SMS / Firebase","API calls","routes, push, mirror")]
    for x,y,name,a,b in ents:
        box(d, x, y, 300, 110, name, 18)
    # arrows
    arrow(d, 270, 230, 600, 400, width=2)
    arrow(d, 1080, 230, 905, 400, width=2)
    arrow(d, 270, 640, 600, 520, width=2)
    arrow(d, 1080, 640, 905, 520, width=2)
    arrow(d, 740, 190, 740, 360, width=2)
    arrow(d, 740, 760, 750, 560, width=2)
    return save(img, "fig_dfd.png")

# ============================================================ DIAGRAM 5: CONNECTIVITY
def diag_connectivity():
    W, H = 1500, 820
    img = Image.new("RGB", (W, H), WHITE); d = ImageDraw.Draw(img)
    title(d, W, "Figure: Deployment & Connectivity (USB, WiFi-LAN, ngrok internet)")
    box(d, 80, 360, 300, 120, "Backend (Node.js) on host PC :3000  + ngrok agent", 19)
    box(d, 760, 150, 320, 110, "Mobile app (USB cable)\nlocalhost via adb reverse", 18)
    box(d, 760, 360, 320, 110, "Mobile app (WiFi LAN)\nhost PC IP :3000", 18)
    box(d, 760, 570, 320, 110, "Mobile app (cellular / any WiFi)\nngrok public URL", 18)
    box(d, 1170, 360, 260, 110, "Web browser\nlocalhost or ngrok URL", 18)
    box(d, 430, 150, 250, 110, "ngrok cloud edge (HTTPS/WSS)", 18)
    arrow(d, 760, 205, 380, 400, "USB (preferred)", 18)
    arrow(d, 760, 415, 380, 420, "LAN scan", 18)
    arrow(d, 760, 625, 680, 205, "internet", 18)
    arrow(d, 430, 205, 380, 360, width=2)
    arrow(d, 1170, 415, 380, 430, "localhost / ngrok", 16)
    d.text((80, 520), "Mobile auto-detects: USB -> last-good -> LAN(ENV) -> WiFi scan -> ngrok. It auto-learns the live ngrok URL", fill=BLACK, font=F(17, False))
    d.text((80, 548), "from the backend (/public-url) so a changed free-tier URL needs no rebuild. Web uses relative URLs so it", fill=BLACK, font=F(17, False))
    d.text((80, 576), "works from whatever origin serves it (localhost or ngrok).", fill=BLACK, font=F(17, False))
    return save(img, "fig_connectivity.png")

print("drawing diagrams...")
A = diag_architecture(); U = diag_usecase(); Wf = diag_workflow(); Dfd = diag_dfd(); Cn = diag_connectivity()
E = diag_erd(); Sq = diag_sequence()

# ============================================================ BUILD DOCX
doc = Document()
sec = doc.sections[0]
sec.page_height = Mm(297); sec.page_width = Mm(210)
sec.top_margin = Inches(1); sec.bottom_margin = Inches(1); sec.left_margin = Inches(1); sec.right_margin = Inches(1)

# all-black, clean styles
styles = doc.styles
normal = styles['Normal']; normal.font.name = 'Times New Roman'; normal.font.size = Pt(12); normal.font.color.rgb = RGBColor(0,0,0)
for i in range(1, 5):
    st = styles['Heading %d' % i]; st.font.name = 'Times New Roman'; st.font.color.rgb = RGBColor(0,0,0)
    st.font.size = Pt(16 - (i-1)*1); st.font.bold = True
try:
    styles['Title'].font.color.rgb = RGBColor(0,0,0); styles['Title'].font.name='Times New Roman'
except Exception: pass

CENTER = WD_ALIGN_PARAGRAPH.CENTER
JUST = WD_ALIGN_PARAGRAPH.JUSTIFY

_fig = [0]; _tab = [0]
def P(text, just=True, bold=False, size=None):
    p = doc.add_paragraph(); r = p.add_run(text); r.bold = bold
    if size: r.font.size = Pt(size)
    p.alignment = JUST if just else WD_ALIGN_PARAGRAPH.LEFT
    return p
def H(text, level=1): doc.add_heading(text, level)
def figure(path, caption, width=6.2):
    doc.add_picture(path, width=Inches(width))
    doc.paragraphs[-1].alignment = CENTER
    _fig[0]+=1; c = doc.add_paragraph(); c.alignment=CENTER
    r=c.add_run("Figure %d: %s" % (_fig[0], caption)); r.italic=True; r.font.size=Pt(10); r.bold=True
_ph = [0]
def shot(caption, label, explain, mobile=True):
    _ph[0] += 1
    if mobile:
        p = placeholder('ph_%02d.png' % _ph[0], label, 760, 1080); figure(p, caption, 2.7)
    else:
        p = placeholder('ph_%02d.png' % _ph[0], label, 1240, 760); figure(p, caption, 6.0)
    P(explain)
def tablecap(caption):
    _tab[0]+=1; c=doc.add_paragraph(); r=c.add_run("Table %d: %s"%(_tab[0],caption)); r.italic=True; r.font.size=Pt(10); r.bold=True
def table(headers, rows, widths=None):
    t = doc.add_table(rows=1, cols=len(headers)); t.style='Table Grid'; t.alignment=WD_TABLE_ALIGNMENT.CENTER
    hc = t.rows[0].cells
    for i,h in enumerate(headers):
        hc[i].text=''; rr=hc[i].paragraphs[0].add_run(h); rr.bold=True; rr.font.size=Pt(10.5)
    for row in rows:
        cells = t.add_row().cells
        for i,v in enumerate(row):
            cells[i].text=''; rn=cells[i].paragraphs[0].add_run(str(v)); rn.font.size=Pt(10.5)
    return t

# ---------------- TITLE PAGE
tp = doc.add_paragraph(); tp.alignment=CENTER
r=tp.add_run("AMBULINK"); r.bold=True; r.font.size=Pt(30)
sp=doc.add_paragraph(); sp.alignment=CENTER
r=sp.add_run("AN INTERNET OF THINGS-BASED MOBILE APPLICATION FOR AMBULANCE APPROVAL AND DISBURSEMENT"); r.bold=True; r.font.size=Pt(15)
doc.add_paragraph()
st=doc.add_paragraph(); st.alignment=CENTER; st.add_run("FINAL SYSTEM REPORT").bold=True
doc.add_paragraph()
for line in ["Group No. 05",
             "RUBANGAKENE SAMUEL  -  23/U/3568/GIM",
             "OPIYO CHARLES WATMON  -  23/U/2343/GIW/PS",
             "BONGA RICKY ERICK  -  23/U/0294/GIW/PS"]:
    pp=doc.add_paragraph(); pp.alignment=CENTER; pp.add_run(line)
doc.add_paragraph()
for line in ["A report submitted to the Department of Computer Science in partial fulfilment of the requirements for the award of the Degree of Bachelor of Information and Communication Technology of Gulu University.",
             "Supervisor: Mr. Patrick Okot",
             "Department of Computer Science, Gulu University", "2026"]:
    pp=doc.add_paragraph(); pp.alignment=CENTER; pp.add_run(line)
doc.add_page_break()

# ---------------- ABSTRACT
H("Abstract", 1)
P("AMBULINK is an Internet of Things (IoT)-based mobile and web application that digitizes the complete workflow for requesting, authorizing and dispatching ambulances in Gulu City, Northern Uganda. The system replaces fragmented phone calls and paper forms with a single, role-based digital platform that connects the person raising the alarm (client/requester), the authorizing authority (hospital administrator), the fleet manager and the driver, and unifies public and private ambulance fleets under a multi-tenant model overseen by a super administrator. Using real-time GPS, the system locates the nearest eligible ambulance, alerts the driver and the tenant's administrators simultaneously, and tracks the unit live on a map from acceptance to completion. This report documents the background, objectives, methodology, analysis and design, the as-built implementation, and the testing and validation of the system.")

# ================================================== CHAPTER 1
H("Chapter One: Introduction", 1)
H("1.1 Introduction and Background", 2)
P("When someone suffers a medical emergency, every second counts; yet too often the ambulance that is needed is delayed waiting for approval before it can leave the station. In many settings, especially where public and private services operate side by side, requesting an ambulance still means phone calls, paper forms and chasing authorizations while a patient's condition worsens. This invisible bottleneck between recognising an emergency and dispatching help can be as deadly as the journey itself. AMBULINK is a mobile and web application that uses IoT technology to bring this process into the digital age. Designed for Gulu City, it connects real-time GPS tracking with a clear digital workflow that guides every request from the requester, through the authority who must act on it, to the fleet manager and finally the driver.")
P("Globally, emergency medical service effectiveness is measured by response time, but a growing body of research shows that the most significant delays often occur within the administrative chain required to authorize a vehicle's departure rather than during transit. Mature Computer-Aided Dispatch (CAD) systems have reduced these delays in high-income countries, yet coordination across multiple providers remains a challenge. Across Africa and East Africa, platforms such as Rescue.co in Kenya and GPS-equipped hubs in Uganda (for example the Lira Regional Referral Hospital smart dispatch hub) have improved patient-to-ambulance matching, but few model or enforce the internal approval workflow that determines whether an ambulance is released. In Uganda's mixed public-private model, an ambulance request must navigate several layers of authority through phone calls and paper forms before a driver is authorized to depart. AMBULINK targets exactly this gap by integrating IoT visibility with procedural governance.")
H("1.2 Statement of the Problem", 2)
P("In Uganda's medical emergencies, every minute of delay risks lives, yet requesting an ambulance in Gulu City still depends on phone calls and paper forms. This outdated process fragments the approval chain, leaving hospital staff, authorizing officers, fleet managers and drivers with no shared digital workflow. Public and private services operate in isolation, the absence of GPS visibility forces dispatchers to guess rather than decide, unverified requests waste resources meant for genuine emergencies, and the lack of record-keeping makes accountability impossible. AMBULINK eliminates each failure directly: digital requests deliver verified information to the right personnel instantly; a role-based approval chain connects all users on one platform; real-time IoT GPS replaces guesswork with data; authentication blocks false requests; public and private fleets are unified into one responsive network; and an automatic audit trail enforces accountability at every stage.")
H("1.3 Objectives", 2)
P("Main objective:", just=False, bold=True)
P("To design and develop an IoT-based mobile and web application that streamlines and digitizes the complete workflow for authorizing and dispatching ambulances.")
P("Specific objectives:", just=False, bold=True)
for s in [
 "i. To gather, analyze and document the existing workflow for ambulance request, approval and disbursement within public and private service models, identifying key stakeholders and requirements.",
 "ii. To design a modular IoT-based system architecture featuring real-time ambulance tracking and a secure, role-based digital approval workflow.",
 "iii. To implement verification mechanisms that reduce false requests, together with a requester portal, an authority dashboard, a fleet-manager interface and a driver dispatch module.",
 "iv. To test and validate the system's functionality, workflow integrity and performance across the complete approval-to-disbursement process."]:
    P(s)
H("1.4 Scope, Significance and Justification", 2)
P("Geographically the project focuses on the emergency medical service ecosystem of Gulu City, Northern Uganda, where coordinating mixed public and private fleets is particularly difficult. Technically it covers the design and development of application modules for requesters (clients), authorities (administrators), fleet managers and drivers, plus a super-administrator for multi-tenant oversight. A functional prototype was built using React Native (mobile), React (web), Node.js/Express (backend), MySQL (database), Redis (cache and live state), WebSocket and Firebase (real-time), with smartphone GPS as the primary location source and provision for dedicated IoT GPS units. The significance lies in converting procedural delays into saved minutes during emergencies, providing a scalable, accountable and unified platform that strengthens pre-hospital care and ensures the right ambulance is released by the right authority at the right time.")

# ================================================== CHAPTER 2
H("Chapter Two: Literature Review", 1)
P("This chapter reviews literature relevant to AMBULINK, organised around IoT applications in healthcare, existing ambulance dispatch systems and the state of emergency medical services and digital health in Uganda. It identifies a clear gap: the absence of a practical, workflow-focused digital tool for the administrative approval and disbursement of ambulances in fragmented, multi-authority, resource-constrained contexts.")
H("2.1 State of the Art (Global)", 2)
P("The gold standard in emergency dispatch is the integrated Computer-Aided Dispatch (CAD) platform, combining automatic vehicle location, centralized call centres (911 in the USA, 999 in the UK, 112 in the EU) and real-time resource optimization. In the UK the NHS has standardized CAD across all ambulance trusts and unified ambulance data nationally since 2022. In Denmark, Copenhagen's triage centres embed artificial intelligence (the Corti system) that detects out-of-hospital cardiac arrest with about 92% accuracy and roughly 30 seconds faster than human operators alone. The Netherlands deploys demand-prediction software that pre-positions ambulances based on predicted call volumes. These systems are powerful but remain costly and infrastructure-heavy for low-resource settings.")
H("2.2 State of Practice (Uganda)", 2)
P("Several Ugandan initiatives provide context. The Kampala Digital Emergency Transport System (KDETS), from the Kampala Slum Maternal and Newborn Health project (2020-2021), let facilities request ambulances digitally and dispatchers track them in real time; over 14 months the centre received more than 10,000 calls. The Lira Regional Referral Hospital Smart Dispatch Hub (2025) coordinates 12 ambulances across 10 districts with GPS and reported a 10% drop in maternal mortality in one financial year. MobiKlinic, a start-up founded in 2019, lets community health workers store records, consult remotely and call ambulances, serving over 40,000 people.")
H("2.3 Strengths, Weaknesses and the Gap", 2)
P("Platforms such as Rescue.co show that technology can aggregate disparate ambulance resources and improve response times, and Lira's hub provides a locally-owned model of GPS-enabled dispatch. However, none of these systems model, digitize or enforce the internal chain of command that decides whether an ambulance can be released; they offer no audit trail for approval decisions, no role-based access control across authority levels, and no visibility into requests awaiting authorization. AMBULINK directly addresses this gap, and extends it with a multi-tenant model that unifies several hospitals/providers under one platform.")

# ================================================== CHAPTER 3
H("Chapter Three: Methodology", 1)
P("AMBULINK was designed, developed and evaluated using the Agile Software Development Life Cycle with Scrum, chosen for its flexibility, iterative delivery and suitability where requirements evolve as feedback is gathered. The work was organised into four phases, each tied to a specific objective.")
H("3.1 Phase 1 - Requirements Gathering and Analysis", 2)
P("Stakeholders in the current approval chain were identified: hospital requesters, approving authorities (administrators and duty officers), fleet managers and drivers operating in Gulu City. Data was collected through semi-structured interviews and process-mapping with public facilities such as Gulu Regional Referral Hospital and private providers, and by examining paper-based request forms and approval logs. The current 'as-is' process was mapped and translated into a functional and non-functional requirements specification (see the interview guide in the appendices).")
H("3.2 Phase 2 - System Design", 2)
P("A three-tier architecture was designed (presentation, application and data layers). The logical design captured the actors and use cases, role-based access control, the dispatch and approval workflow, and the data flows between the system and external entities and services. The design is presented in Chapter Five.")
H("3.3 Phase 3 - System Development and Implementation", 2)
P("The system was built in two-week sprints, each delivering a working increment. The backend implemented JWT authentication, RBAC middleware and API endpoints for requests, dispatch, status updates and audit logging; the frontends implemented the role-specific screens, integrated the APIs, and displayed real-time locations using maps over WebSocket. (Note: the as-built backend is implemented entirely in Node.js/Express rather than the Node.js-plus-Laravel split anticipated in the proposal, simplifying deployment and unifying the codebase.)")
H("3.4 Phase 4 - Testing, Validation and Deployment", 2)
P("Unit, integration and functional testing verified the workflow end-to-end, complemented by scripted system tests and usability walkthroughs of simulated emergency scenarios. The application was then packaged for demonstration and documented. Results are reported in Chapter Six.")

# ================================================== CHAPTER 4
H("Chapter Four: Results (from the field)", 1)
P("Requirements gathering confirmed that, in the current manual process, an ambulance request typically begins with a phone call to a known driver, fleet manager or administrator, followed by verbal or paper-based authorization before the driver departs. Respondents reported delays from unclear lines of authority, difficulty knowing which unit is available and nearest, and the absence of any shared record of who approved what and when. There was no GPS visibility, coordination between public and private fleets was informal, and false or duplicate requests occasionally consumed scarce resources.")
P("These findings translated directly into the system requirements summarised in Chapter Five: verified digital requests, a role-based approval/dispatch chain on one platform, real-time GPS location and nearest-unit selection, authentication to block false requests, unification of public and private fleets through a multi-tenant model, and an automatic audit trail. The 'as-is' problems and the 'to-be' digital responses are mapped one-to-one in the problem statement (Section 1.2), and the prototype was demonstrated against simulated emergency scenarios drawn from these field findings.")

# ================================================== CHAPTER 5
H("Chapter Five: System Analysis and Design", 1)
H("5.1 Functional Requirements", 2)
tablecap("Core functional requirements of AMBULINK")
table(["#","Functional requirement"],[
 ["FR1","Users can register and authenticate; clients can self-register and request ambulances."],
 ["FR2","Clients can raise an emergency (Get Ambulance) or book a non-emergency, with location captured automatically."],
 ["FR3","The system selects the nearest ELIGIBLE ambulance using GPS distance and road distance/ETA."],
 ["FR4","For emergencies, the driver and the tenant's administrators are alerted simultaneously (parallel + override)."],
 ["FR5","Driver or administrator can Accept/Decline; acceptance is confirmed on a single shared assignment."],
 ["FR6","Non-emergency bookings are assigned manually (never auto nearest-search)."],
 ["FR7","Live ambulance and client positions are streamed to the relevant maps with route and ETA."],
 ["FR8","Drivers progress trip status (en_route, on_scene, transporting, completed) and can report incidents."],
 ["FR9","Fleet managers deploy drivers/ambulances and monitor fleet health; admins coordinate and force-dispatch."],
 ["FR10","Super administrator creates tenants and tenant administrators/sysadmins and oversees all tenants."],
 ["FR11","Every sensitive action is written to an immutable audit log."],
 ["FR12","Notifications are delivered via WebSocket, FCM push and SMS fallback."]])
H("5.2 Non-Functional Requirements", 2)
tablecap("Key non-functional requirements")
table(["#","Non-functional requirement"],[
 ["NFR1","Real-time: GPS and alerts propagate within seconds using WebSocket (Firebase/FCM fallback)."],
 ["NFR2","Reliability: alerts reach admins even on a flaky socket through an FCM fallback path."],
 ["NFR3","Security: JWT authentication, hashed passwords, RBAC, and per-tenant data isolation."],
 ["NFR4","Availability/connectivity: mobile works over USB and the internet (ngrok); web over localhost and ngrok."],
 ["NFR5","Usability: role-specific interfaces; emergency alert interrupts with a siren and clear Accept/Decline."],
 ["NFR6","Scalability: multi-tenant model supporting many hospitals/providers on one deployment."],
 ["NFR7","Maintainability: single Node.js codebase; automated test suites."]])
H("5.3 System Architecture", 2)
P("AMBULINK uses a three-tier architecture. The presentation layer comprises the React Native mobile application and the React web dashboard (with a USSD/SMS channel for feature phones). The application layer is a Node.js/Express backend containing the REST API with JWT authentication and RBAC, the dispatch engine, the WebSocket server, the notification engine and audit logging. The data layer uses MySQL for persistent data, Redis for live GPS, locks and sessions, and Firebase Realtime Database as a GPS mirror; external services are Google Maps/Routes, Africa's Talking SMS and Firebase Cloud Messaging.")
figure(A, "AMBULINK three-tier system architecture and external integrations")
P("Figure 1 shows the three tiers and how clients reach the backend over HTTPS and WSS, and how the backend persists to MySQL/Redis and mirrors GPS to Firebase. Connectivity is automatic: the mobile app prefers USB (via adb reverse) and falls back to the WiFi LAN and the ngrok public URL; the web app works from whatever origin serves it.")
H("5.4 Actors and Use Cases", 2)
P("The system implements exactly six roles, stored in the role column of the users table: client, driver, fleet_manager, hospital_admin, hospital_sysadmin and super_admin. The proposal's five conceptual actors map onto these as the platform became multi-tenant: the Requester is the Client, the Authority is the Hospital Administrator, and the original Admin is the Super Administrator, with the Hospital Sysadmin added for per-tenant system administration. Each role determines, through RBAC middleware, which endpoints and screens the user can reach, and tenant staff are confined to their own tenant's data.")
figure(U, "AMBULINK use-case diagram showing the six actors and system use cases")
tablecap("Actors (roles) and their responsibilities")
table(["Actor (role)","Responsibilities"],[
 ["Client (Requester)","Self-registers and authenticates; raises an emergency (Get Ambulance) or books a non-emergency ambulance; the app captures the scene location automatically; tracks the assigned ambulance live with road route and ETA; cancels a request; and rates the service after completion."],
 ["Driver","Deploys onto and undeploys from an ambulance; receives the dispatch alert as a full-screen siren with Accept/Decline; streams live GPS while deployed; advances the trip through en_route, on_scene, transporting and completed; reports incidents that make a unit unusable; and views performance/earnings."],
 ["Hospital Admin (Authority)","Receives every emergency for the tenant as a full-screen Accept/Assign/Decline alert with a live map and siren; accepts, assigns a specific unit, or declines; coordinates and force-dispatches requests still needing a unit; toggles personal availability (Call Busy); manages requests; and creates staff for the tenant."],
 ["Hospital Sysadmin","Performs all administrator functions and, in addition, manages tenant users (create driver, fleet manager and sysadmin accounts, reset passwords, enable/disable), reviews the audit log, and adjusts tenant settings."],
 ["Fleet Manager","Deploys drivers onto available ambulances, manages the ambulance fleet (status, fuel, insurance, maintenance), monitors fleet health, reviews and resolves incident reports, and views operational reports."],
 ["Super Admin","Oversees the whole platform: creates tenants, creates a new tenant's hospital_admin/hospital_sysadmin (selecting the tenant), has full cross-tenant access and can override any tenant-level action, and monitors overall system and services health."]])
tablecap("Use cases by actor, with preconditions and main flow")
table(["ID / name","Actor","Precondition","Main flow / outcome"],[
 ["UC1 Make emergency request","Client","Authenticated; GPS available","Tap Get Ambulance; scene location captured; a PENDING emergency is created and immediately dispatched to the nearest eligible unit."],
 ["UC2 Book non-emergency","Client","Authenticated","Submit pickup, destination and time; a booking is created and assigned manually by staff (never auto nearest-search)."],
 ["UC3 Track ambulance live","Client","Has an active request","Watch the assigned unit move on a live map with road route and ETA via WebSocket."],
 ["UC4 Receive dispatch alert","Driver","Deployed; unit selected","Full-screen siren alert shows patient/location/unit; driver Accepts or Declines."],
 ["UC5 Stream GPS and trip status","Driver","Accepted an assignment","Live location is posted continuously; status advances en_route, on_scene, transporting, completed."],
 ["UC6 Report incident","Driver","Deployed","Flag a fault (severity high/critical); the unit is excluded from dispatch until resolved."],
 ["UC7 Accept / assign / decline","Hospital Admin","Emergency in own tenant","Act in parallel with the driver: accept, assign a specific unit, or decline with a reason; recorded in the audit log."],
 ["UC8 Coordinate / force-dispatch","Hospital Admin, Fleet Manager","Request needs a unit","View requests still needing units and push a unit out manually."],
 ["UC9 Toggle availability (Call Busy)","Hospital Admin","Authenticated","Mark self busy so emergencies route to other tenant administrators."],
 ["UC10 Manage staff","Hospital Sysadmin, Hospital Admin","Tenant context","Create driver, fleet-manager and sysadmin accounts; reset passwords; enable/disable users."],
 ["UC11 Deploy and manage fleet","Fleet Manager","Tenant context","Deploy a driver onto an ambulance; monitor fuel, insurance and maintenance; resolve incidents."],
 ["UC12 Create tenant","Super Admin","Super-admin session","Onboard a new hospital/provider as a tenant."],
 ["UC13 Create tenant administrator","Super Admin","Tenant exists","Create that tenant's hospital_admin/hospital_sysadmin and assign the tenant_id."],
 ["UC14 View audit log and health","Hospital Sysadmin, Super Admin","Authorized","Inspect the immutable audit trail and the status of services (DB, Redis, Maps, FCM)."],
 ["UC15 View reports","Hospital Admin, Sysadmin, Fleet Manager, Super Admin","Authorized","Dispatch metrics, driver performance, SLA compliance and financial summaries."],
 ["UC16 Register and verify","Client","None","Self-register with phone and password; optional OTP verification; failed attempts may trigger lockout."],
 ["UC17 Cancel request","Client","Has an active request","Cancel a pending/active request; the assigned unit is released back to available."],
 ["UC18 Rate completed trip","Client","Trip completed","Submit a star rating and optional comments on response time, driver conduct and vehicle condition."],
 ["UC19 View notifications","All staff and clients","Authenticated","Read the in-app notification inbox of status changes and alerts."],
 ["UC20 Request via USSD","Client (feature phone)","Has a phone line","Dial the USSD code and follow the menu to raise a request without a smartphone."],
 ["UC21 View earnings / performance","Driver","Authenticated","Review completed trips and performance statistics."],
 ["UC22 Manage ambulances","Fleet Manager, Sysadmin","Tenant context","Add/edit ambulances, set status, fuel, insurance and maintenance, and record incidents."]])
H("5.4.1 Detailed Use-Case Descriptions", 2)
P("The following structured descriptions detail the principal use cases, including preconditions, the numbered main flow, alternate or exception flows, and postconditions.")
tablecap("UC1 - Make Emergency Request (Get Ambulance)")
table(["Field","Detail"],[
 ["Actor","Client (requester)"],
 ["Precondition","The client is authenticated and the device location service is enabled."],
 ["Main flow","1. The client opens the app and taps Get Ambulance. 2. The app captures the current GPS coordinates as the scene location. 3. The client optionally adds emergency type and notes and confirms. 4. The backend validates the data and creates a PENDING emergency request. 5. The dispatch engine ranks eligible ambulances by straight-line then road distance. 6. The nearest unit's driver and the tenant's administrators are alerted in parallel (WebSocket + FCM, with a siren). 7. The first to accept confirms the assignment; the client is notified and live tracking begins."],
 ["Alternate / exception","2a. If GPS accuracy is poor the fix is gated and the client is asked to retry. 5a. If no unit is eligible the request is queued as 'no units' and administrators are prompted to coordinate. 6a. If nobody accepts within 60 seconds the request escalates to the next-nearest unit."],
 ["Postcondition","An ambulance is dispatched and en route, or the request is queued for manual coordination; an audit entry is recorded."]])
tablecap("UC4/UC5 - Driver Receives, Accepts and Executes a Dispatch")
table(["Field","Detail"],[
 ["Actor","Driver"],
 ["Precondition","The driver is deployed on an available ambulance with live GPS."],
 ["Main flow","1. The backend pushes the dispatch to the driver; a full-screen siren alert shows the patient, location and unit. 2. The driver taps Accept. 3. The assignment is confirmed and the ambulance status becomes en_route. 4. The app navigates with the road route to the scene and streams GPS continuously. 5. The driver advances the status to on_scene, then transporting, then completed."],
 ["Alternate / exception","2a. The driver taps Decline (with a reason); the request re-dispatches to the next unit. 1a. If the socket is down the alert still arrives via FCM."],
 ["Postcondition","The trip is completed and the unit returns to available; timestamps for each stage are stored."]])
tablecap("UC7 - Administrator Accepts / Assigns / Declines an Emergency")
table(["Field","Detail"],[
 ["Actor","Hospital Admin (and Hospital Sysadmin)"],
 ["Precondition","An emergency exists in the administrator's own tenant; the administrator is available (not on Call Busy)."],
 ["Main flow","1. The administrator receives the same emergency as a full-screen Accept/Assign/Decline alert with a live map. 2. The administrator either accepts (confirming the offered unit), assigns a specific unit, or declines with a mandatory reason. 3. The decision updates the shared dispatch assignment and is written to the audit log."],
 ["Alternate / exception","2a. If the driver has already accepted, the administrator's screen reflects the live status. 2b. Concurrent acceptances are resolved on a single shared assignment so the unit is never double-committed."],
 ["Postcondition","The request is assigned or declined; all parties are notified."]])
tablecap("UC12/UC13 - Super Admin Onboards a Tenant and its Administrator")
table(["Field","Detail"],[
 ["Actor","Super Admin"],
 ["Precondition","A valid super-admin session."],
 ["Main flow","1. The super admin opens Tenant Management and creates a tenant (name, type, district, contacts). 2. The super admin opens User Management, chooses role hospital_sysadmin (or hospital_admin), selects the new tenant, and creates the account. 3. The new administrator can log in scoped to that tenant and begin managing it."],
 ["Alternate / exception","2a. Creating a tenant-scoped role without selecting a tenant is rejected. 1a. Duplicate tenant or phone values are rejected."],
 ["Postcondition","A new tenant and its first administrator exist; the tenant is ready to operate."]])
H("5.5 Access Control (Role-Based Access Control)", 2)
P("Access is enforced by RBAC middleware on every protected endpoint and by per-tenant data isolation: tenant staff only see and act within their own tenant, while the super administrator has full access across all tenants and can override tenant-level actions. Table 5 summarises the main capabilities per role (X = permitted).")
tablecap("Access-control matrix (X = permitted)")
table(["Capability","Client","Driver","Fleet Mgr","Hosp Admin","Sysadmin","Super Admin"],[
 ["Request / track ambulance","X","","","","",""],
 ["Receive dispatch & drive","","X","","","",""],
 ["Deploy drivers / fleet","","","X","X","X","X"],
 ["Accept/assign/decline emergency","","X*","X","X","X","X"],
 ["Coordinate / force-dispatch","","","X","X","X","X"],
 ["Manage staff / reset passwords","","","","X","X","X"],
 ["Audit log / settings","","","","","X","X"],
 ["Create tenants & tenant admins","","","","","","X"],
 ["Cross-tenant access / override","","","","","","X"]])
P("Note: a driver (X*) accepts/declines only the specific assignment offered to their own ambulance; administrators act on behalf of the tenant. Authentication uses JWT with hashed passwords, and all decisions are recorded in the audit log.")
H("5.6 Workflows", 2)
P("Emergencies use a parallel-with-override model: the backend alerts the driver and the tenant's administrators at the same time. The driver can accept directly, or an administrator can accept, assign a specific unit, or decline; both confirmations share one dispatch assignment so the unit is never double-committed. If no one accepts within 60 seconds the request escalates to the next-nearest eligible unit. Non-emergency bookings are always assigned manually and never trigger a nearest-unit search.")
figure(Wf, "Emergency dispatch workflow (parallel alerting with 60-second escalation)")
P("Figure 3 traces an emergency from the client's Get Ambulance tap through eligibility ranking, parallel alerting, dual-confirmation, live tracking and completion, with the no-units and escalation branches shown. Eligibility requires an active deployment, status available, a fresh GPS fix, no dispatch lock, adequate fuel/insurance, and no open high/critical incident.")
H("5.7 Data Flow", 2)
figure(Dfd, "Context-level (Level 0) data-flow diagram")
P("Figure 4 shows the system exchanging data with its external entities (client, hospital admin, driver, fleet manager, super admin) and external services (Google Maps/Routes, FCM, SMS, Firebase): requests and GPS flow in, while status updates, alerts, maps, routes and SMS flow out.")
H("5.8 Database Design (logical and physical)", 2)
P("AMBULINK persists data in a relational MySQL schema. The core entities and their relationships are shown in Figure 5, and the full set of tables (including the audit and notification stores) is summarised in Table 6. The design enforces referential integrity through foreign keys and supports multi-tenancy by carrying a tenant_id on tenant-owned rows so that data is isolated per organisation.")
figure(E, "Entity-relationship diagram of the core AMBULINK data model")
P("Figure 5 reads one-to-many (1 .. M): a tenant has many users and ambulances; a user (driver) and an ambulance have many deployments; a client raises many dispatch requests; a request has many assignments (one per ambulance needed); and an ambulance has many assignments and incident reports.")
P("The deployed schema contains 23 tables. Table 6 lists each one with its key columns (PK = primary key, FK = foreign key) and purpose.")
tablecap("Database schema - all tables, key columns and purpose")
table(["Table","Key columns","Purpose"],[
 ["tenants","id (PK), name, type, district, region, rate_card, is_active","Each hospital/provider organisation; the root of multi-tenancy."],
 ["users","id (PK), tenant_id (FK), role, full_name, phone, password_hash, is_active, is_verified, failed_login_count, locked_until","All actors; role drives RBAC; tenant_id isolates data."],
 ["ambulances","id (PK), tenant_id (FK), plate_number, model, status, fuel_level, insurance_expiry, current_driver_id (FK), last_lat, last_lng, last_gps_at","Fleet vehicles, their state and last known position."],
 ["deployments","id (PK), driver_id (FK), ambulance_id (FK), tenant_id (FK), deployed_by (FK), status, deployed_at, undeployed_at","A driver-on-vehicle shift; the basis for availability."],
 ["dispatch_requests","id (PK), client_id (FK), request_type, emergency_type, ambulances_needed, scene_lat, scene_lng, status, slots_filled, response_time_s","Emergency and non-emergency ambulance requests."],
 ["dispatch_assignments","id (PK), request_id (FK), ambulance_id (FK), driver_id (FK), admin_id (FK), tenant_id (FK), status, escalation_level, haversine_dist_km, road_dist_km","One row per (request, unit); the dual-confirmation record."],
 ["incident_reports","id (PK), ambulance_id, driver_id (FK), request_id (FK), tenant_id (FK), incident_type, severity, resolution_status","Faults that exclude a unit from dispatch until resolved."],
 ["location_history","id (PK), ambulance_id (FK), request_id (FK), lat, lng, accuracy_m, speed_kmh, heading, recorded_at","Historical GPS trail per unit and trip."],
 ["feedback_ratings","id (PK), request_id (FK), client_id (FK), driver_id (FK), rating, comment, response_time/conduct/vehicle ratings","Client feedback after a completed trip."],
 ["maintenance_records","id (PK), ambulance_id (FK), service details, dates","Vehicle service and maintenance history."],
 ["driver_documents","id (PK), driver_id (FK), document fields","Driver licences and supporting documents."],
 ["driver_stats / driver_stats_cache","driver_id (FK), aggregated performance metrics","Driver performance statistics (live and cached)."],
 ["payment_transactions","id (PK), request_id (FK), client_id (FK), tenant_id (FK), transaction_type, amount_ugx, momo_transaction_id, status","Payment and mobile-money records for paid transports."],
 ["sla_violations","id (PK), request_id (FK), tenant_id (FK), violation_type, severity, response_time_s, threshold_s","Recorded breaches of response-time service levels."],
 ["notifications","id (PK), recipient_id (FK), recipient_role, tenant_id (FK), title, message, notification_type, read_status","In-app notification inbox."],
 ["push_notification_logs","id (PK), recipient, payload, status","Delivery log for FCM push notifications."],
 ["audit_log","id (PK), actor_id (FK), actor_role, action, entity_type, entity_id, metadata, ip_address, created_at","Immutable trail of every sensitive action."],
 ["otp_codes","id (PK), phone/user, code, expiry","One-time passwords for verification."],
 ["refresh_tokens / client_sessions","id (PK), user_id (FK), token, expiry","JWT refresh tokens and client session records."],
 ["ussd_sessions","id (PK), session state","USSD interaction state for feature-phone access."],
 ["system_config","key, value","Runtime configuration parameters."]])
H("5.9 Sequence of Operations", 2)
P("Figure 6 shows the time-ordered messages exchanged during an emergency dispatch, including the parallel alerts to the driver and the tenant administrators, the dual-confirmation acceptance, live GPS streaming and the final audit write.")
figure(Sq, "Sequence diagram for the emergency dispatch operation")
P("The driver and the tenant administrators are alerted in parallel (messages 3 and 4) and either party can confirm (message 5); the client is then informed and the unit streams its live position to the client and administrator maps.")
H("5.10 Real-Time Event Model", 2)
P("Real-time behaviour is driven by a small set of WebSocket events, with Firebase and Cloud Messaging as a fallback channel so that critical alerts arrive even when a socket is briefly unhealthy.")
tablecap("Real-time WebSocket events and push actions")
table(["Event / action","Direction","Purpose"],[
 ["emergency_dispatch","server -> driver","New emergency offered to the assigned driver (siren alert)."],
 ["emergency_admin_alert","server -> tenant admins","Same emergency surfaced to administrators (siren alert)."],
 ["ambulance_moved","server -> tracking clients","Live ambulance position updates for maps."],
 ["client_moved","server -> tenant","Live client/scene position updates."],
 ["driver_status_changed","server -> tenant","Trip-status transitions (en_route, on_scene, ...)."],
 ["request_created / request_updated","server -> staff","Request lifecycle changes for dashboards."]])
H("5.11 Dispatch Eligibility and Timing Rules", 2)
tablecap("Conditions a unit must satisfy and key timing parameters")
table(["Rule / parameter","Value / condition"],[
 ["Active deployment","A driver must be deployed on the ambulance."],
 ["Status","Ambulance status = available (not already on a trip)."],
 ["Fresh GPS","A live GPS fix within the staleness threshold."],
 ["Not locked","No active dispatch (collision) lock on the unit."],
 ["Fuel / insurance","Adequate fuel and valid insurance."],
 ["No open incident","No unresolved high/critical incident on the unit."],
 ["GPS interval (emergency / on-scene / idle)","approx. 15 s / 5 s / 30 s (adaptive)."],
 ["Escalation window (emergency / non-emergency)","60 s / 180 s before reassignment."]])
H("5.12 Security and Data Protection", 2)
P("Security is enforced at several layers. Authentication uses JSON Web Tokens (JWT) with bcrypt-hashed passwords; client registration can require one-time-password (OTP) verification and repeated failures trigger account lockout. Authorization uses RBAC middleware on every protected endpoint, combined with strict per-tenant data isolation so tenant staff can only see and act within their own tenant, while the super administrator alone holds cross-tenant access. Concurrency is protected against double-dispatch using per-unit collision locks, slot caps enforced with database row locks, conditional (compare-and-set) escalation updates, and idempotency keys on offline-replayed requests. Every sensitive action is written to an immutable audit log with the actor and timestamp, and coordinates received from devices are validated and coerced to prevent malformed-data faults.")

# ================================================== CHAPTER 6
H("Chapter Six: System Implementation, Testing and Validation", 1)
H("6.1 Technologies Used", 2)
tablecap("Technologies used and their purpose")
table(["Component","Technology","Purpose"],[
 ["Mobile frontend","React Native (Android), react-native-maps","Cross-platform app for every role; live Google maps and GPS streaming."],
 ["Web frontend","React + Vite, @react-google-maps/api","Browser dashboard for staff/admin; same real-time data as mobile."],
 ["Backend API","Node.js + Express.js","RESTful API, dispatch logic, workflow and business rules."],
 ["Database","MySQL","Persistent data: users, tenants, requests, assignments, audit logs."],
 ["Cache / live state","Redis","Live GPS, dispatch locks, sessions, admin-busy flags."],
 ["Real-time transport","WebSocket (ws)","ambulance_moved, client_moved, emergency_dispatch, emergency_admin_alert."],
 ["Real-time fallback","Firebase RTDB + Cloud Messaging","GPS mirror and reliable push alerts when the socket is flaky."],
 ["Maps & routing","Google Maps SDK (Android), Maps JavaScript API (web), Routes API","Maps, road distance and ETA via a backend proxy."],
 ["SMS","Africa's Talking","SMS fallback confirmations and alerts."],
 ["Security","JWT, bcrypt, RBAC middleware","Authentication, password hashing, authorization, tenant isolation."],
 ["Connectivity","ngrok, adb reverse (USB)","Internet exposure and USB localhost transport for the mobile app."],
 ["Testing","Custom Node test harness","Unit, integration and functional/end-to-end test suites."]])
H("6.2 Implemented Modules and Interfaces", 2)
P("The prototype implements the full role set across mobile and web with feature parity. Key implemented capabilities include: client emergency (Get Ambulance) and non-emergency booking with live tracking; the driver console (deploy, siren alert with Accept/Decline, GPS streaming, trip-status progression, navigation and incident reporting); the administrator emergency interrupt (a full-screen Accept/Assign/Decline modal with a live map and siren on both mobile and web); fleet management and deployment; coordination and force-dispatch; the super-administrator tenant and user onboarding (create tenant, then create that tenant's sysadmin/admin with a tenant selector); audit log and system-health views; and reports. The connectivity model is shown in Figure 5.")
figure(Cn, "Deployment and connectivity across USB, WiFi-LAN and ngrok")
P("Figure 5 shows the mobile app reaching the backend over USB (preferred), the WiFi LAN, or the ngrok public URL (internet), and the web app over localhost or ngrok. The mobile app auto-learns the live ngrok URL from the backend so a changed free-tier URL needs no rebuild.")
H("6.2.1 Mobile Application Screens", 3)
P("The mobile application (React Native, Android) gives each role a dedicated interface. The figures below show the principal mobile screens. Each placeholder should be replaced with the corresponding screenshot from the running app; the figure number and caption are already set.")
shot("Mobile - Login screen", "MOBILE: Login (phone number + password)", "This screen authenticates the user with a phone number and password; on success the user is routed to the interface for their role.", True)
shot("Mobile (Client) - Get Ambulance / emergency request", "MOBILE - CLIENT: Get Ambulance (SOS) screen with captured location", "The client raises an emergency by tapping Get Ambulance; the app captures the current GPS position automatically and submits the request.", True)
shot("Mobile (Client) - Live tracking", "MOBILE - CLIENT: live map tracking the assigned ambulance with route and ETA", "After dispatch, the client tracks the assigned ambulance moving toward the scene on a live map showing the road route and estimated time of arrival.", True)
shot("Mobile (Driver) - Console and deployment", "MOBILE - DRIVER: console showing deploy / trip-status controls", "The driver deploys onto an ambulance and manages the active trip, advancing its status through the stages of the mission.", True)
shot("Mobile (Driver) - Emergency alert", "MOBILE - DRIVER: full-screen emergency alert with Accept / Decline and siren", "A new dispatch interrupts the driver with a full-screen siren alert showing the patient, location and unit, and Accept/Decline buttons.", True)
shot("Mobile (Driver) - Navigation", "MOBILE - DRIVER: navigation map with route to the scene", "Once accepted, the app guides the driver to the scene along the road route while streaming the ambulance's live GPS.", True)
shot("Mobile (Hospital Admin) - Emergency alert modal", "MOBILE - ADMIN: full-screen Accept / Assign / Decline alert with live map", "The administrator receives the same emergency as a full-screen alert with a live map and can accept, assign a specific unit, or decline.", True)
shot("Mobile (Fleet Manager) - Live fleet map", "MOBILE - FLEET: live map of deployed ambulances with plate labels", "The fleet manager sees every deployed ambulance on a live map, each marker placed on its GPS position with its number plate.", True)
shot("Mobile (Super Admin) - User and tenant management", "MOBILE - SUPER ADMIN: create staff with role + tenant selector", "The super admin creates a tenant and then its administrator, selecting the role and the target tenant for the new account.", True)
H("6.2.2 Web Dashboard Screens", 3)
P("The web dashboard (React) mirrors the mobile features for staff and administrators in the browser. The figures below show the principal web screens.")
shot("Web - Administrator dashboard", "WEB - ADMIN: dashboard with metrics and navigation", "The dashboard summarises pending requests and fleet status, with role-based navigation to the management modules.", False)
shot("Web - Live map", "WEB: live map of ambulances and active requests", "The live map shows ambulances and requests in real time, fed by the same WebSocket stream as the mobile app.", False)
shot("Web (Hospital Admin) - Emergency interrupt modal", "WEB - ADMIN: full-screen Accept / Decline emergency modal with live map", "On a new emergency the web raises a full-screen interrupt with a siren, a live map and Accept/Decline, matching the mobile experience.", False)
shot("Web (Driver) - Driver console", "WEB - DRIVER: console (deploy, accept, trip-status, live map)", "The browser-based driver console lets a driver deploy, accept assignments, progress trip status and stream the browser's GPS.", False)
shot("Web (Super Admin) - Tenant management", "WEB - SUPER ADMIN: create / manage tenants", "The super admin onboards and manages tenants (hospitals/providers) from the web.", False)
shot("Web - Reports", "WEB: dispatch / driver-performance / SLA / financial reports", "Management views dispatch metrics, driver performance, SLA compliance and financial summaries, exportable for analysis.", False)
H("6.3 Key API Endpoints and Resilience", 2)
P("The backend exposes a RESTful API secured with JWT and RBAC; representative endpoints are listed in Table 8.")
tablecap("Representative REST API endpoints by module")
table(["Module","Endpoint (method)","Purpose"],[
 ["Auth","POST /auth/login, /auth/register","Authenticate / self-register a client."],
 ["Requests","POST /requests/emergency, /requests/non-emergency","Raise an emergency or a booking."],
 ["Requests","PATCH /requests/:id/accept, /decline","Administrator acts on a request."],
 ["Requests","PATCH /requests/:id/driver-accept, /driver-decline","Driver acts on an assignment."],
 ["Deployment","POST /deployment/deploy/self, /undeploy","Driver deploys / undeploys."],
 ["Location","POST /location/update; GET /location/fleet","Ingest GPS; read live fleet positions."],
 ["Users","POST /users/staff; PATCH /users/:id/reset-password","Create staff; reset a password."],
 ["Tenants","POST /tenants; GET /tenants/:id","Create / read a tenant (super admin)."],
 ["Reports","GET /reports/dispatch-metrics, /driver, /sla","Operational and SLA reports."],
 ["System","GET /health, /public-url","Health check; report current public (ngrok) URL."]])
P("The clients are designed for unreliable field conditions. The mobile app keeps an offline queue that buffers GPS pings and emergency requests when the network drops and replays them on reconnect (with idempotency keys to prevent duplicates); it auto-reconnects its WebSocket, automatically discovers the backend across USB, WiFi-LAN and the internet, and auto-learns the live public URL so a changed tunnel needs no rebuild. The backend self-heals the USB bridge and falls back from WebSocket to Firebase/FCM so alerts are not lost on a flaky socket.")
H("6.4 Testing and Validation", 2)
P("The system was validated with automated suites exercising authentication, RBAC, the emergency and non-emergency workflows, dispatch eligibility and escalation, concurrency and idempotency (no double-dispatch), the web emergency flow, and the super-admin onboarding flow. Functional walkthroughs confirmed the end-to-end path: client requests, the driver and admin are alerted in parallel, one of them accepts, the unit streams live to the maps, and the trip completes. Table 8 summarises representative results.")
tablecap("Representative test results")
table(["Test suite","Checks","Result"],[
 ["Backend functional (full)","196","196 passed"],
 ["Endpoint coverage","35","35 passed"],
 ["Admin features (availability/RBAC/eligibility)","9","9 passed"],
 ["Web emergency flow (WS + accept)","12","12 passed"],
 ["Super-admin onboarding (tenant + sysadmin)","9","9 passed"],
 ["Concurrency / idempotency (no double-dispatch)","9","9 passed"]])
P("All suites passed, validating workflow integrity, role-based access control, tenant isolation and the reliability of the real-time alerting and dispatch logic.")

# ================================================== CHAPTER 7
H("Chapter Seven: Discussion, Recommendations and Conclusion", 1)
H("7.1 Discussion", 2)
P("AMBULINK demonstrates that the administrative bottleneck preceding dispatch can be removed without expensive infrastructure by combining IoT GPS visibility with a role-based digital workflow. Compared with the reviewed systems, its distinctive contributions are the explicit modelling and enforcement of the approval/dispatch chain, a complete audit trail, fine-grained role-based access control, and a multi-tenant design that unifies several public and private providers on one platform. The parallel-with-override emergency model balances speed (the driver can accept immediately) with governance (an administrator can override), and the layered real-time design (WebSocket with FCM/Firebase fallback) keeps alerts reliable on imperfect networks.")
H("7.2 Limitations and Assumptions", 2)
P("The system is a functional prototype validated in a controlled environment with simulated emergencies; it has not yet been deployed in live operations. It assumes that drivers and clients carry a smartphone with GPS and data connectivity, with smartphone GPS as the primary location source and dedicated IoT GPS units as planned future hardware. Public internet access during demonstration relied on a free ngrok tunnel, which is subject to changing URLs and network restrictions (for example, some WiFi networks use client isolation that blocks device-to-device traffic); USB and a stable hosted URL remove these constraints. GPS accuracy is gated to avoid acting on poor fixes, and the prototype is scoped to the Gulu City context.")
H("7.3 Recommendations", 2)
for s in ["Integrate dedicated SIM-based IoT GPS units alongside smartphone GPS for ambulances without a crew phone.",
          "Pilot the system with Gulu Regional Referral Hospital and one private provider to gather live operational data.",
          "Add a reserved public domain (or low-cost hosting) so the internet URL is permanently stable for field use.",
          "Extend analytics with response-time dashboards and SLA monitoring to support continuous improvement.",
          "Conduct broader usability testing with frontline staff and incorporate accessibility and local-language support."]:
    P("- " + s, just=False)
H("7.4 Conclusion", 2)
P("This project set out to digitize the complete workflow for authorizing and dispatching ambulances in Gulu City. The resulting system gathers verified digital requests, locates the nearest eligible ambulance using real-time GPS, alerts the driver and the authorizing administrators simultaneously, tracks the unit live from acceptance to completion, and records every decision for accountability, all within a secure, role-based, multi-tenant platform spanning mobile and web. Testing confirmed that the workflow, access control and real-time features function correctly. AMBULINK therefore converts procedural delay into saved minutes and provides a scalable foundation for strengthening pre-hospital emergency care.")

# ================================================== REFERENCES
H("References", 1)
for r in [
 "Boutilier, J. J., & Chan, T. C. Y. (2020). Ambulance Emergency Response Optimization in Developing Countries. Operations Research, 68(5), 1315-1334.",
 "Friesen, J., Kharel, R., & Delaney, P. G. (2024). Emergency medical dispatch technologies: Addressing communication challenges and coordinating emergency response in low and middle-income countries. Surgery, 176(1), 223-225.",
 "Gooding, K., Bertone, M. P., Loredo, G., & Witter, S. (2022). How can we strengthen partnership and coordination for health system emergency preparedness and response? BMC Health Services Research, 22(1), 1441.",
 "NHS England Digital (2022). Ambulance Data Set and national CAD framework.",
 "Tumuhimbise, W., Atwine, D., Kaggwa, F., & Musiimenta, A. (2023). Acceptability and feasibility of a mobile health application for public-private mix for TB care in Southwestern Uganda. BMC Digital Health, 1(1), 9.",
 "Wasukira, S. B., et al. (2025). Implementation of a cascade training model to enhance emergency care capacity of healthcare workers during the COVID-19 outbreak in Uganda. African Journal of Emergency Medicine, 15(1), 565-570.",
 "World Health Organization (2021). Emergency care systems and dispatch governance."]:
    p=doc.add_paragraph(); p.add_run(r); p.alignment=JUST

# ================================================== APPENDICES
H("Appendices", 1)
H("Appendix I: Login Credentials (demonstration)", 2)
tablecap("Demonstration accounts (password: Password123!)")
table(["Role","Phone","Name"],[
 ["Super Admin","+256700000001","System Administrator"],
 ["Hospital Admin","+256771000001","Dr. Sarah Okello"],
 ["Hospital Sysadmin","+256771000002","John Opio"],
 ["Fleet Manager","+256771000003","Patrick Okot"],
 ["Driver","+256771000010","James Oryem"],
 ["Client","+256771000020","Alice Akello"]])
H("Appendix II: Interview Guide (summary)", 2)
P("Section A - Respondent information (role, institution, experience). Section B - Current request process (how an ambulance is requested, who is contacted first, time to confirmation, challenges). Section C - Approval/authorization (who approves, steps before departure, how approvals are recorded, delays experienced). Section D - Public/private coordination (whether providers coordinate, challenges, how the nearest available unit is determined). Section E - Technology expectations (current digital tools, desired features, comfort with smartphones, concerns).")
H("Appendix III: Project Timeline (phased)", 2)
tablecap("Project phases and activities")
table(["Phase","Activities"],[
 ["1. Requirements","Stakeholder interviews; requirements specification."],
 ["2. Design","Architecture design; database design; use-case and workflow design."],
 ["3. Development","Backend API; mobile and web frontends; IoT/GPS integration."],
 ["4. Testing","Unit/integration testing; usability testing; system testing; documentation."]])
H("Appendix IV: Budget (summary, UGX)", 2)
tablecap("Summary budget")
table(["Item","Amount (UGX)"],[
 ["Research & data collection","98,000"],
 ["Software development (open-source tools; existing laptop)","150,000"],
 ["Testing & evaluation","-"],
 ["Documentation & final submission","75,000"],
 ["Grand total","323,000"]])
H("Appendix V: Glossary of Abbreviations", 2)
tablecap("Glossary of abbreviations used in this report")
table(["Term","Meaning"],[
 ["RBAC","Role-Based Access Control"],["JWT","JSON Web Token"],["FCM","Firebase Cloud Messaging"],
 ["WS / WSS","WebSocket / WebSocket Secure"],["GPS","Global Positioning System"],["IoT","Internet of Things"],
 ["CAD","Computer-Aided Dispatch"],["ETA","Estimated Time of Arrival"],["OTP","One-Time Password"],
 ["DFD","Data-Flow Diagram"],["ERD","Entity-Relationship Diagram"],["SLA","Service-Level Agreement"],
 ["API","Application Programming Interface"],["USSD","Unstructured Supplementary Service Data"]])
H("Appendix VI: Deployment and System Requirements", 2)
tablecap("Deployment and runtime requirements")
table(["Component","Requirement"],[
 ["Backend host","Node.js runtime, MySQL and Redis; listens on port 3000."],
 ["Maps & routing","Google Maps API key enabled for Maps SDK (Android), Maps JavaScript API (web) and Routes API."],
 ["Notifications","Firebase project (Cloud Messaging) and Africa's Talking SMS credentials."],
 ["Mobile device","Android 6.0 (API 23) or later; GPS and data/WiFi connectivity."],
 ["Web client","Modern browser; localhost or an HTTPS (ngrok) origin for browser geolocation."],
 ["Internet exposure","ngrok tunnel or a hosted HTTPS endpoint (optional, for off-LAN use)."]])

import time
_saved = False
for _cand in [OUT, OUT.replace('.docx', '_v2.docx'), OUT.replace('.docx', '_v3.docx'),
              OUT.replace('.docx', '_%d.docx' % int(time.time()))]:
    try:
        doc.save(_cand); print("SAVED:", _cand); _saved = True; break
    except PermissionError:
        print("locked (open in Word):", _cand)
if not _saved:
    print("ALL TARGETS LOCKED - please close the report files in Word and re-run.")
