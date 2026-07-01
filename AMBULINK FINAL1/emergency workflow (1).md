# Complete Emergency Ambulance Dispatch System Workflow

Below is the fully revised end-to-end emergency ambulance system workflow, incorporating all improvements:

- Client owns the request (not tenant-based)
- Ambulances belong to tenants
- Tenant admins approve ambulance release
- First admin approval wins
- All other admin approvals auto-cancel
- After approval, all ambulances under that tenant are covered (no repeated approvals)
- If driver fails → system reassigns within same tenant without re-approval
- Only cross-tenant escalation triggers new approval
- Multiple admins can monitor same incident
- One becomes Lead Admin after approval
- No system idle states or dead ends

---

## Phase 1: Client Emergency Request

### Client Action (Mobile App)

Client submits emergency request.

System captures:

- Client identity
- Phone number
- GPS location
- Emergency description (optional)
- Timestamp

### Client Screen (Immediately After Submission)

Client sees:

- Live Google Map
- Human icon = client location
- Status: **"Searching for nearest ambulance…"**
- Request ID
- Cancel button

Map continuously updates without interruption.

---

## Phase 2: System Ambulance Selection

System searches across ALL tenants.

Only ambulances that are:

- Available
- Online
- GPS active
- Driver logged in
- Not assigned to emergency

are considered.

System selects:

- **Nearest ambulance globally**

Then identifies:

- Tenant that owns ambulance

---

## Phase 3: Tenant Admin Approval Request

System sends approval request to ALL admins of that tenant.

### Admin Screen (Popup – High Priority)

**Emergency Approval Popup Contains:**

**Live Map**

- Ambulance icon
- Client icon
- Route line
- Distance in KM

**Details Panel**

- Client name
- Ambulance number plate
- Driver name
- Tenant name
- Distance to scene
- Incident location (if available)

**Button**

- **APPROVE AMBULANCE RELEASE**

### Admin Alert Behavior

- Siren ON (60 seconds)
- Full-screen popup
- Blocks interaction with other screens (but does not stop system activity)

### Admin Decision Rules

**If ANY admin approves:**

- Approval instantly recorded
- Other admin popups auto-cancel
- They receive message: **"Incident already approved by another admin."**
- System moves to driver dispatch stage

**If NO admin responds within 60 seconds:**

- System auto-excludes that ambulance
- System immediately selects next nearest ambulance
- If new ambulance belongs to new tenant → new approval required
- No system pause occurs

---

## Phase 4: Incident Ownership (Admin Role Logic)

Once approval is granted:

### Lead Admin Assignment

- First approving admin becomes **Lead Admin**
- Other admins become **Observers**

### Observer Admin Screen

They see:

- Live incident dashboard
- Map tracking
- Ambulance status
- Client location
- ETA updates

They CANNOT:

- Re-approve
- Change ambulance
- Cancel dispatch

They only monitor.

### Lead Admin Role

Lead Admin:

- Does not control ambulance anymore after approval
- Only monitors system
- Can be replaced if disconnected

---

## Phase 5: Driver Dispatch

Approved ambulance driver receives:

### Driver Popup Screen

**Map Shows:**

- Ambulance icon
- Client icon
- Route line
- Distance

**Details:**

- Client name
- Ambulance number
- Tenant name
- Distance to scene

**Button:**

- **CONFIRM GOING TO SCENE**

### Driver Alert Rules

- Siren for 60 seconds
- Full-screen popup

---

## Phase 6: Driver Response Logic

### Case A: Driver Accepts

Driver clicks:

→ CONFIRM GOING TO SCENE

System:

- Marks ambulance EN ROUTE
- Opens live navigation screen
- Sends updates to client and admins

### Case B: Driver Does Not Respond in 60 Seconds

System checks next available ambulance:

#### Case B1: Same Tenant Ambulance Exists

IMPORTANT RULE (improvement):

✔ NO NEW ADMIN APPROVAL REQUIRED

System:

- Immediately assigns next ambulance
- Sends dispatch directly to next driver
- No admin popup
- Repeats until one driver accepts

#### Case B2: No More Ambulances in Tenant

System:

- Moves to next nearest ambulance from another tenant
- Sends NEW admin approval request
- Approval cycle restarts

---

## Phase 7: Driver Live Navigation

After acceptance:

### Driver Screen

- Google Map live tracking
- Ambulance icon moving
- Client icon static/moving
- Route line
- ETA updates
- Distance countdown

Buttons:

- ARRIVED AT SCENE

**System Status:**

- EN ROUTE TO SCENE
- Ambulance locked (not available for other requests)

---

## Phase 8: Client Live Tracking

Client sees:

- Ambulance approaching
- Live map
- ETA
- Driver info
- Ambulance number plate
- Distance decreasing

Status updates:

- Ambulance approved
- Ambulance en route
- Arriving soon

---

## Phase 9: Arrival at Scene

Driver presses:

→ ARRIVED AT SCENE

System:

- Records arrival time
- Updates status to AT SCENE
- Notifies client instantly

### Client Screen Update

- "Ambulance has arrived"
- Map shows both icons merged location

---

## Phase 10: Patient Pickup

Driver presses:

→ CLIENT ON BOARD

System:

- Locks transport stage
- Updates all dashboards

Status:

- TRANSPORTING CLIENT

---

## Phase 11: Hospital Route

Driver screen:

- Route to hospital
- ETA
- Distance remaining
- Hospital name

Button:

- CLIENT DELIVERED

### Client Screen

- "Transporting to hospital"
- Live route shown

---

## Phase 12: Hospital Delivery

Driver presses:

→ CLIENT DELIVERED

System:

- Marks case COMPLETED
- Logs hospital handover
- Ends emergency workflow

---

## Phase 13: Completion Screen

Client sees:

- Case completed
- Hospital name
- Ambulance details
- Driver name
- Timeline summary

Buttons:

- Rate service
- Close

---

## Phase 14: Ambulance Release

System:

- Marks ambulance AVAILABLE again
- Returns it to global pool

---

## System Guarantees (No Deadlock Design)

The system NEVER stalls because:

- ✔ Every stage has timeout
- ✔ Every timeout triggers escalation
- ✔ Every escalation has fallback
- ✔ No manual blocking required
- ✔ No idle waiting states

---

## Key Intelligent Rules Summary

**1. Approval Rule**

- First admin approval wins
- Others auto-cancel

**2. Tenant Approval Optimization**

- Approval applies to ALL ambulances in that tenant for that incident

**3. Driver Optimization Rule (VERY IMPORTANT)**

- If driver fails → next driver in SAME tenant gets request instantly
- No admin re-approval required

**4. Cross-Tenant Rule**

- Only when moving to another tenant → new admin approval required

**5. Admin Role Separation**

- Lead Admin = first approver
- Other admins = observers only

---

## Next Steps (Optional)

This workflow can be turned into:

- System architecture diagram
- Database schema
- API endpoints (REST or GraphQL)
- Mobile app screen flows (UI/UX wireframe)
- A full technical specification document for developers
