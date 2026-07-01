# -*- coding: utf-8 -*-
"""Generate workflows.docx — actor workflow summaries for AMBULINK."""
from docx import Document
from docx.shared import Pt, RGBColor, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH

RED  = RGBColor(0xDC, 0x26, 0x26)
INK  = RGBColor(0x0F, 0x17, 0x2A)
GREY = RGBColor(0x55, 0x5F, 0x6D)

doc = Document()

# base font
normal = doc.styles['Normal']
normal.font.name = 'Calibri'
normal.font.size = Pt(11.5)
normal.font.color.rgb = INK

def title(text, sub=None):
    p = doc.add_paragraph()
    r = p.add_run(text); r.bold = True; r.font.size = Pt(26); r.font.color.rgb = RED
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    if sub:
        ps = doc.add_paragraph()
        rs = ps.add_run(sub); rs.italic = True; rs.font.size = Pt(12); rs.font.color.rgb = GREY

def h1(text):
    p = doc.add_paragraph()
    p.space_before = Pt(14)
    r = p.add_run(text); r.bold = True; r.font.size = Pt(16); r.font.color.rgb = RED
    return p

def role_line(label):
    p = doc.add_paragraph()
    r = p.add_run(label); r.bold = True; r.font.size = Pt(11); r.font.color.rgb = GREY

def step(text, n=None):
    p = doc.add_paragraph(style='List Number' if n is None else 'List Number')
    p.add_run(text)
    return p

def bullet(text):
    p = doc.add_paragraph(style='List Bullet')
    p.add_run(text)
    return p

def para(text, italic=False, bold=False):
    p = doc.add_paragraph()
    r = p.add_run(text); r.italic = italic; r.bold = bold
    return p

def note(text):
    p = doc.add_paragraph()
    r = p.add_run("Note: "); r.bold = True; r.font.color.rgb = RED; r.font.size = Pt(10.5)
    r2 = p.add_run(text); r2.italic = True; r2.font.size = Pt(10.5); r2.font.color.rgb = GREY

# ---------------------------------------------------------------------------
title("AMBULINK — Actor Workflows",
      "A summary of how each role uses the system, from login to completion.")

para("AMBULINK is a multi-tenant platform: each hospital or ambulance provider is a "
     "\"tenant\", and every user belongs to one tenant (except the Super Admin, who "
     "oversees all of them). The workflows below describe the role-based path each "
     "actor follows. They connect into one chain — a client raises a request, the "
     "driver and the hospital admin are alerted in parallel, one of them confirms, "
     "and the ambulance is tracked live to the scene and on to the destination.")

# ====== END-TO-END (context) ======
h1("Emergency — end-to-end at a glance")
para("Client raises emergency  →  system finds the nearest eligible ambulance  →  the "
     "Driver AND the Hospital Admin are alerted at the same time (full-screen siren)  →  "
     "either one accepts (dual-confirmation)  →  the unit streams live on the map with "
     "road route and ETA  →  the driver advances the trip status  →  the trip completes  "
     "→  the client rates the service. Every decision is written to the audit log.")

# ====== HOSPITAL / TENANT ADMIN (primary) ======
h1("1.  Hospital / Tenant Admin  (the Authority)")
role_line("Authorises and coordinates every emergency for their hospital/tenant.")
step("Log in with phone number and password; land on the tenant dashboard scoped to "
     "their own hospital — pending requests, live fleet map and key statistics.")
step("When a client in their tenant raises an emergency, receive an interrupting "
     "full-screen siren alert showing the patient details, the scene location on a live "
     "map, and the nearest unit's plate and model. (This alert fires in parallel with "
     "the driver's alert.)")
step("Act on the request — three options:")
bullet("Accept — confirm the dispatch (Step 1 of the dual-confirmation). The client is "
       "immediately notified that the hospital has confirmed; the system waits for the "
       "driver to confirm (Step 2).")
bullet("Assign a specific unit — choose a particular ambulance/driver rather than the "
       "auto-selected nearest one.")
bullet("Decline — with a mandatory reason; the request is re-routed / escalated to "
       "another unit or tenant.")
step("Coordinate and force-dispatch — open the Coordination panel to see requests still "
     "waiting for a unit and manually push an ambulance out.")
step("Toggle personal availability (\"Call Busy\") — mark themselves busy so new "
     "emergencies route to other administrators in the tenant who can cover.")
step("Manage requests — view all of the tenant's requests, open details, follow live "
     "tracking, and handle non-emergency bookings (which are always assigned manually, "
     "never auto nearest-search).")
step("Create staff for the tenant (e.g. drivers) and monitor operations on the live map "
     "and through reports.")
note("Concurrent acceptance is safe — a database transaction and a per-unit lock prevent "
     "two admins (or an admin and a driver) from double-filling the same slot. Every "
     "accept / assign / decline is recorded in the audit log.")

# ====== CLIENT ======
h1("2.  Client  (the Requester)")
role_line("The person raising the alarm — a patient, relative or health worker.")
step("Self-register and log in (the app verifies the account; OTP is optional).")
step("Raise an emergency by tapping \"Get Ambulance\" — the app captures the scene GPS "
     "location automatically and creates a PENDING emergency that is dispatched at once "
     "to the nearest eligible unit.")
step("Or book a non-emergency transport — enter pickup, destination and time; staff "
     "assign an ambulance manually.")
step("Track the assigned ambulance live on a map, with the road route and ETA, while it "
     "approaches.")
step("Receive notifications at each step — hospital confirmed, driver confirmed/on the "
     "way, and arrival.")
step("Cancel the request if no longer needed, and rate the service after completion.")

# ====== DRIVER ======
h1("3.  Driver")
role_line("Executes the mission and keeps the live position and trip status updated.")
step("Log in and deploy onto an ambulance (self-deploy) — this makes the unit available "
     "for dispatch and starts live GPS streaming.")
step("Receive the dispatch alert as a full-screen siren showing the patient, the scene "
     "location and the unit; Accept or Decline.")
step("On accepting, navigate to the scene using the in-app map and road route, then "
     "advance the trip status: en_route → on_scene → transporting → completed.")
step("Report an incident (severity high/critical) if the vehicle becomes unusable — the "
     "unit is then excluded from dispatch until the fault is resolved.")
step("Undeploy at the end of the shift; view performance and earnings.")

# ====== HOSPITAL SYSADMIN ======
h1("4.  Hospital Sysadmin")
role_line("A senior tenant administrator — everything the Hospital Admin does, plus user "
          "and system management.")
step("Perform all Hospital Admin functions (alerts, accept/assign/decline, coordination).")
step("Manage tenant users — create driver, fleet-manager and sysadmin accounts, reset "
     "passwords, and enable/disable users.")
step("Review the tenant's audit log and adjust tenant settings.")

# ====== FLEET MANAGER ======
h1("5.  Fleet Manager")
role_line("Keeps the fleet ready and assigns crews; does not authorise emergencies.")
step("Log in and view the fleet and approved requests on the live map.")
step("Deploy a driver onto an available ambulance.")
step("Manage the fleet — status, fuel level, insurance expiry and maintenance schedules.")
step("Monitor fleet health and act on alerts (low fuel, expiring insurance, maintenance due).")
step("Review and resolve incident reports so flagged units can return to service.")
step("Coordinate / force-dispatch requests that still need a unit, and view operational reports.")

# ====== SUPER ADMIN ======
h1("6.  Super Admin")
role_line("Oversees the whole platform across all tenants.")
step("Log in with platform-wide access.")
step("Create tenants (hospitals / providers) and create each new tenant's first "
     "Hospital Admin / Sysadmin (selecting the tenant).")
step("Enter a tenant's context (\"act as\") for full god-mode access and a per-tenant "
     "live deployment map.")
step("Exercise cross-tenant oversight — view any tenant's data and override any "
     "tenant-level action.")
step("Monitor overall system and services health (database, cache, maps, messaging).")

# ====== SUPPORTING ROLES ======
h1("7.  Supporting roles")
role_line("Narrower roles that reuse the flows above.")
bullet("Dispatcher — creates emergency or non-emergency requests on behalf of callers "
       "(e.g. a phone/USSD caller), using the same request flow as a client.")
bullet("Report Analyst — read-only access to operational reports and the audit log for "
       "monitoring and accountability.")

doc.save("workflows.docx")
print("SAVED workflows.docx")
