# AMBULINK — Working Test Credentials (Multi-Tenancy)

> Seeded 2026-06-21. All accounts are **active + verified**. Re-create/repair any time
> with `node backend/_seed_creds.js`. Verify all logins + tenant isolation with
> `node backend/_test_creds.js` (needs the backend running on :3000).

**Login = phone number + password. Password for EVERY account below: `Ambulink@123`**

(Login also accepts the local `0…` form, e.g. `0701000002`.)

## Cross-tenant
| Role        | Phone           |
|-------------|-----------------|
| super_admin | `+256701000000` |

Super admin sees all tenants. On web/mobile, pick a tenant in the **tenant switcher**
(top bar) to scope the live map to that hospital.

## Tenant 1 — Gulu Regional Referral Hospital
| Role               | Phone           |
|--------------------|-----------------|
| hospital_sysadmin  | `+256701000001` |
| hospital_admin     | `+256701000002` |
| dispatcher         | `+256701000003` |
| report_analyst     | `+256701000004` |
| fleet_manager      | `+256701000005` |
| driver             | `+256701000006` |
| client (patient)   | `+256701000901` |

## Tenant 2 — St. Mary's Hospital Lacor
| Role               | Phone           |
|--------------------|-----------------|
| hospital_sysadmin  | `+256702000001` |
| hospital_admin     | `+256702000002` |
| dispatcher         | `+256702000003` |
| report_analyst     | `+256702000004` |
| fleet_manager      | `+256702000005` |
| driver             | `+256702000006` |
| client (patient)   | `+256701000902` |

## Tenant 3 — Lira Regional Referral Hospital
| Role               | Phone           |
|--------------------|-----------------|
| hospital_sysadmin  | `+256703000001` |
| hospital_admin     | `+256703000002` |
| dispatcher         | `+256703000003` |
| report_analyst     | `+256703000004` |
| fleet_manager      | `+256703000005` |
| driver             | `+256703000006` |

## Extra DRIVERS (5 per tenant — for deploying multiple ambulances)
Re-seed/verify: `node backend/_seed_more.js` then `node backend/_test_more.js`.

| Tenant | Driver phones (`Driver 2`…`Driver 6`) |
|--------|----------------------------------------|
| 1 Gulu  | `+256711000001` `+256711000002` `+256711000003` `+256711000004` `+256711000005` |
| 2 Lacor | `+256712000001` `+256712000002` `+256712000003` `+256712000004` `+256712000005` |
| 3 Lira  | `+256713000001` `+256713000002` `+256713000003` `+256713000004` `+256713000005` |

> A driver can only deploy if a free ambulance exists in their tenant: Gulu has ~4 usable,
> Lacor 2, Lira 2. Extra driver logins beyond that still work — they just wait for a free unit.

## Extra CLIENTS / patients (10, tenant-agnostic — like real self-registration)
`Patient 01` … `Patient 10`:

`+256720000001` `+256720000002` `+256720000003` `+256720000004` `+256720000005`
`+256720000006` `+256720000007` `+256720000008` `+256720000009` `+256720000010`

## Multi-tenancy proof (verified)
- Gulu admin sees only tenant-1 ambulances; Lacor admin sees only tenant-2 — **isolated**.
- super_admin sees all tenants (god mode).
- Log in as the Gulu admin and the Lacor admin in two browsers to watch each
  hospital's fleet independently.
