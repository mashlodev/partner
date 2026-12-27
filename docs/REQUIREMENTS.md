# Partner — Monthly Partner (Pardna) App

A web and mobile app for running a Jamaican **partner**, a rotating savings circle. Each month every member **throws** their **hand**, and one member takes the whole pot as their **draw**. The **banker** organises the partner. The app replaces the banker's notebook and the WhatsApp reminders with one shared record: who has paid, who is owed, and who draws next.

> **Status:** Requirements draft v0.2 · December 2026. v0.2 adds codes instead of accounts, members added by the banker, and GitHub Pages hosting.
> **Positioning:** The app keeps the records. It does not hold or move anyone's money (see [§3 Scope](#3-scope-and-the-money-question)).

---

## Contents

1. [Terminology](#1-terminology)
2. [Roles](#2-roles)
3. [Scope and the money question](#3-scope-and-the-money-question)
4. [How a partner runs](#4-how-a-partner-runs-lifecycle)
5. [Business rules](#5-business-rules)
6. [Functional requirements](#6-functional-requirements)
7. [Non-functional requirements](#7-non-functional-requirements)
8. [Core data model](#8-core-data-model)
9. [Design decision: why a shared ledger](#9-design-decision-why-a-shared-ledger)
10. [Out of scope and later phases](#10-out-of-scope-and-later-phases)
11. [Open questions](#11-open-questions)
12. [References](#12-references)

---

## 1. Terminology

**Fact check: the organiser is the *banker*, not the *dealer*.** Jamaican press, the Bank of England Museum's pardner history and Jamaican patois references all use "banker" or "partner banker". None of the sources we found uses "dealer". The UI and the code should use the terms below.

| Term | Meaning | Notes |
|---|---|---|
| **Partner** (also *pardna*, *pardner*) | The savings circle itself | "Pardner" is common in the UK diaspora |
| **Banker** | The person who organises the partner, collects the hands and pays out the draws | "Circle admin" in some UK apps |
| **Member** | A participant | Jamaicans also call members "partners", but the UI uses *Member* so it doesn't clash with the circle's name |
| **Hand** | The fixed amount a member pays each period, e.g. J$10,000/month | A member can hold a **half hand**, **one-and-a-half hands**, or several hands |
| **Throw** | To pay in your hand ("throw partner", "throw your hand") | Used as the UI verb: *"Throw for March"* |
| **Draw** | The payout of the pot in one period | Each slot in the rotation is a **draw slot** |
| **Cycle** | One full rotation. Number of periods = total hands | 12 hands on a monthly cadence = a 12-month cycle |
| **Partner code** | Short public code for one partner, e.g. `OFC-7Q2K` | On its own it shows only the partner's name and banker. Safe to post in a group chat |
| **Member code** | Personal code for one member, e.g. `K7M-42Q`, made when they're added | Opens the partner *as that member*. Treat it like a key |
| **Personal link** | One link holding both codes | The easiest way in. Typing the codes is the backup |
| **Banker key** | Private key held only by the partner's creator | Opens the banker view, including on a new phone |
| **Banker's fee** | What the banker is paid, if anything | In practice this varies: the banker takes the first draw, keeps one hand, gets a voluntary tip, or takes nothing |

Other Caribbean names: *sou-sou* (Trinidad), *box hand / throw box* (Guyana), *san* (Dominican Republic), *sol* (Haiti). Keep these in mind for localisation later.

---

## 2. Roles

### Banker
- Creates the partner and sets its terms: hand amount, number of hands, start date, due day, draw day, grace period, fee and draw-order method.
- Adds members **by hand** (name, optional phone number, hands, slot), or shares the partner code and approves people who ask to join.
- Sends each member their personal link or code, by WhatsApp, a copied message, or a printed slip for members without a phone.
- Arranges the draw order by dragging members or using arrows, and resets codes that may have leaked.
- Records throws for members who don't use the app.
- Confirms each member's payment.
- Records each draw as paid out.
- Handles exceptions: late payers, draw swaps, replacing a member, emergency draws.
- A banker can also hold hands as a member in the same partner.

### Member
- Gets in with a personal link, or with the partner code plus their member code. No account is needed.
- May have been added by the banker by hand, or may have asked to join with the partner code. It works the same either way.
- Sees only the **member view**: the board, their own slot, receipts and activity. They never see settings.
- Can **start their own partner** at any time, and is then that partner's banker.
- Accepts the partner's terms the first time they open it.
- Sees their hands, their draw slot and date, and what they owe and when.
- Records a throw, with optional proof such as a transfer screenshot or receipt photo.
- Requests a preferred draw month or a swap with another member.
- Sees the whole partner's payment board, so transparency is the default.

### Co-banker *(Should)*
- A trusted member the banker delegates confirmation rights to.
- Covers the banker when they're away, and makes it harder for one person to run off with the money.

### Platform admin *(internal)*
- Support, abuse handling, account recovery.
- Cannot edit any partner's ledger.

---

## 3. Scope and the money question

**MVP decision: the app records payments and does not hold funds.** Money moves the way it does today: cash, bank transfer, Lynk and so on. The app records each payment, gets the banker to confirm it, and keeps an audit trail.

Reasons:
- **Regulation.** An app that holds or moves money for members is very likely a payment service in Bank of Jamaica's eyes. Today that means BOJ authorisation, usually through the Fintech Regulatory Sandbox and often alongside a deposit-taking institution. It also brings anti-money-laundering and know-your-customer duties under the Proceeds of Crime Act and the BOJ AML/CFT Guidance Notes. A licensing bill for payment service providers was still in draft in early 2026. A record-keeping app stays outside all of that. *This is a reading of public sources, not legal advice. Get counsel to confirm before any payments phase.*
- **Market gap.** Every active partner or ROSCA app we found (Pardna UK, Bloom Money, Money Fellows) moves the money itself. None of them offers a tracking-only mode for bankers who collect off-platform, which is how most Jamaican partners actually run.
- **Fit.** Partners run on trust between people who already know each other. The app should make that trust visible. It shouldn't try to replace it.

Payment-link integration (Lynk, bank transfer) is planned for Phase 2. See [§10](#10-out-of-scope-and-later-phases).

### 3.1 Access and identity (no accounts)

| Who | How they get in | What they see |
|---|---|---|
| Anyone | Opens the app | Welcome: *Open a partner I'm in* or *Start my own partner* |
| Anyone with the **partner code** | Types it | The partner's name, banker, hand and start date. **No member data** |
| A member | Personal link, or partner code + **member code** | The member view, with their own row highlighted. The phone remembers them |
| The banker | Automatic on the phone that created the partner; the **banker key** on any other phone | The banker view: members, draw order, confirming throws, payouts, codes |

Rules:
- Codes use letters and numbers that can't be confused with each other (no 0/O or 1/I/L).
- The server stores only hashes of member codes and banker keys.
- After 3 wrong member codes, that phone waits 10 minutes. After 20 wrong codes in an hour, the whole partner pauses code entry.
- Resetting a member's code signs that member out on every phone.
- Codes travel in the URL **hash**, which browsers don't send to servers, so they stay out of server logs.
- **Hosting.** The app is a static site on **GitHub Pages**. Shared data lives in a small hosted database (Supabase), reached only through server functions that check codes. Partner data never goes in the Git repo.

---

## 4. How a partner runs (lifecycle)

```mermaid
stateDiagram-v2
    [*] --> Draft: Banker creates partner
    Draft --> Recruiting: Terms published, invites sent
    Recruiting --> Ready: All hands filled + draw order set
    Ready --> Active: Start date reached
    Active --> Active: Each period — members throw, banker confirms, draw paid
    Active --> Paused: Banker pauses (dispute / emergency)
    Paused --> Active: Resumed
    Active --> Completed: Final draw paid
    Draft --> Cancelled
    Recruiting --> Cancelled
    Completed --> [*]
    Cancelled --> [*]
```

**Each period, on a monthly cadence:**
1. **Due date − 3 days:** members get a reminder to throw.
2. **Due date:** members throw and record it. The banker confirms each one, and the board updates for everyone.
3. **Grace period:** anyone still unpaid gets escalating reminders, and the banker sees an "at risk" flag.
4. **Draw date:** when the period's pot is complete (or the banker overrides), the banker pays the drawer and marks the draw as **paid out**. The drawer acknowledges receipt.
5. The next period opens.

---

## 5. Business rules

The functional requirements in §6 refer to these rules by ID.

### BR-1 Hands and slots
- A partner has **N whole draw slots** and runs for **N periods**.
- The total of all members' hands must equal N. Half hands are allowed: two half-hand holders **share one slot**, and each gets half of that period's pot.
- A member with 1.5 hands owns one full slot plus half of a shared slot.
- A member with 2 or more hands gets that many slots.

### BR-2 Amounts
- **Pot per period** = hand amount × N.
- **Member's throw per period** = hand amount × that member's hands.
- **Net draw** = pot − banker's fee for that period, if any.
- Every member throws every period, the last drawer included, unless the banker turns on the "last drawer exempt" variant. That variant makes the final pot smaller, and the app must show the effect before the partner starts.
- Amounts are stored as integer minor units (cents) with a currency code. JMD is the default.

### BR-3 Banker's fee
The banker picks one fee model when creating the partner, and every member sees it before joining:
- None
- Banker takes draw 1
- Fixed amount per draw
- Percentage per draw
- Banker keeps one hand

The fee can't be changed once the partner is **Active**.

### BR-4 Draw-order methods
The banker chooses one before the partner moves to **Ready**:

| Method | How it works |
|---|---|
| **Banker assigns** *(default)* | The banker sets the order, usually putting trusted long-standing members first |
| **Member requests** | Members ask for a preferred month, and the banker resolves clashes |
| **Ballot** | The app draws the order at random and records the seed and the timestamp, so anyone can check it |
| **Hybrid** | The banker pins some slots and the rest go to ballot |

### BR-5 Early slots and trust
- The banker can mark slots 1 to k as **trusted-only**. This is off unless the banker turns it on when setting the terms.
- Members who have no completed-partner history in the app are offered later slots by default. The banker can override this, and the override is logged.
- This rule targets the main default pattern: *"Some get draw and them don't throw back."*

### BR-6 Swaps and emergency draws
- Two members can swap slots if **both agree and the banker approves**.
- An emergency draw moves a member forward. It needs the agreement of the member who gets pushed back.
- Every swap is recorded in the audit log.

### BR-7 Late payment and default
| Stage | Trigger | System action |
|---|---|---|
| Due | Due date | Reminder |
| Late | Grace period passes | Member marked **Late**. Banker alerted. Optional late fee recorded, if the banker turned it on |
| Default | Late for longer than the banker's threshold (e.g. 14 days), or member says they're leaving | Member marked **In default** |

**When a member defaults:**
- If they have *not drawn yet*, the banker can **replace** them: the new member takes over their slot and throws for the remaining periods. Once a partner has started, nobody can be removed without a replacement, so every pot stays whole.
- If they have *already drawn*, what they still owe is recorded as **arrears**, and the shortfall in the pot is shown to everyone.
- The app **records and shows** arrears. It doesn't collect them.
- Default history appears on the member's reputation record (BR-8).

### BR-8 Reputation
- Each member has an in-app record of partners completed, on-time rate, lates, defaults, and arrears cleared.
- It is visible to bankers of partners the member asks to join.
- Members can see their own record.
- Disputed entries can be flagged for the banker to review.

### BR-9 Immutability
- Confirmed throws and paid-out draws are never edited. They're corrected with a reversing entry that carries a reason.
- The audit log is append-only and visible to every member of the partner.

### BR-10 Changes after the start
While a partner is **Active** or paused, the banker can still change:
- The partner's name, at once
- The throw due day, draw day and grace days, from the next month. The current month and every month before it keep the days they had. Members are asked to accept the new days
- A member's name and phone number, and turn "uses the app" on for someone who didn't have it

Every change is in the audit log, without the phone number. The hand amount, number of hands, currency, fee, start date, draw-order method and past months can't change, because money has already moved under them.

**Draw order.** The banker can also change who draws when, for any month nobody has drawn yet. The members don't have to agree, so:

- A reason is required, and the audit log shows everyone who moved, from which month to which, and why.
- Each member who moved is asked to accept the terms again, with their new date shown.
- Anyone who has drawn, in full or in part, stays where they are.
- Slots locked for trusted members still only take trusted members.
- With a first-draw fee the banker keeps the first slot. When the last drawer doesn't throw in their own month, the last slot can't change once that month has throws.
- An open swap for a slot that moved is closed.

Swaps (BR-6) and replacements (BR-7) still work as before.

---

## 6. Functional requirements

Priority uses MoSCoW: **M**ust, **S**hould, **C**ould, **W**on't (this release).

### 6.1 Accounts and onboarding
| ID | Requirement | Pri |
|---|---|---|
| FR-01 | First open shows Welcome with *Open a partner I'm in* and *Start my own partner*. No sign-up | M |
| FR-02 | Open a partner with the partner code (shows a preview only), then the member code. Show *"You're Devon Edwards · slot 12"* before opening | M |
| FR-03 | A personal link opens a *"Hi Devon, is this you?"* screen. *Yes* saves both codes on the phone; *This isn't me* goes to code entry | M |
| FR-04 | Members must accept the partner's terms (hand, dates, fee, draw method, default rules) before joining. The acceptance is timestamped | M |
| FR-05 | Wrong code: plain-language error, tries left, an *Ask the banker for my code* button, and a pause after repeated tries | M |
| FR-06 | Partners opened on this phone are listed on Home and tagged **Member** or **Banker**. *Remove from this phone* forgets the codes | M |
| FR-07 | Ask to join with only the partner code (name, phone, hands, preferred month). The banker approves, and the member code is then shown to the requester | S |

### 6.2 Creating and setting up a partner (Banker)
| ID | Requirement | Pri |
|---|---|---|
| FR-10 | Create a partner with name, currency, hand amount, number of hands (N), cadence (monthly by default; weekly and fortnightly as **S**), **start date**, due day, draw day and grace period | M |
| FR-11 | Choose the banker's fee model (BR-3) | M |
| FR-12 | Choose the draw-order method (BR-4) and the trusted-only early slots (BR-5) | M |
| FR-13 | Set late-fee and default thresholds (BR-7) | S |
| FR-14 | Add members by hand (name, optional phone, hands, slot), share the partner code, approve or decline join requests, and assign hands, including fractional hands (BR-1) | M |
| FR-14a | After adding a member, show their code panel: both codes, personal link, a ready message, and *Share on WhatsApp*, *Copy message* and *Print a slip* | M |
| FR-14b | Arrange draw order by drag or up/down arrows, with dates recalculated live. Quick sorts: by trust, by join date, ballot the rest | M |
| FR-14c | Codes & access: partner code (copy), banker key (hidden until revealed), and each member's code status (opened, not opened, slip printed) with *Resend* or *Reset* | M |
| FR-15 | Live check that the total hands equal N and that every slot has an owner. The partner can't move to **Ready** until both pass | M |
| FR-16 | Show the full schedule before starting: dates, who draws when, and the net draw amount for each period | M |
| FR-17 | Clone a finished partner into a new cycle with the same members | S |
| FR-18 | Appoint a co-banker | S |

### 6.3 Running a partner
| ID | Requirement | Pri |
|---|---|---|
| FR-20 | **Payment board**: a members × periods grid showing Paid / Pending confirmation / Due / Late / Default, visible to every member | M |
| FR-21 | Member records a throw: amount, method (cash, bank transfer, Lynk, other), date, optional proof image and note | M |
| FR-22 | Banker (or co-banker) confirms or rejects a throw. Rejecting requires a reason | M |
| FR-23 | Banker can record a throw for a member directly, e.g. cash handed over in person. The record shows who entered it | M |
| FR-24 | Banker marks a draw as paid out, with method and proof. The drawer acknowledges receipt, and if they don't within X days the record is flagged | M |
| FR-25 | Banker overrides a draw that goes out short, e.g. if the pot was incomplete. The override requires a reason and is visible to all | M |
| FR-26 | Swap and emergency-draw workflow with the approvals in BR-6 | S |
| FR-27 | Replace a defaulting member. No removal without a replacement once the partner has started (BR-7) | M |
| FR-28 | Pause or resume a partner, with a reason | S |
| FR-29 | Show arrears and the effect on each member's draw | M |
| FR-29a | Banker edits the partner and its members' details after the start, within BR-10, sees which month new days start before saving, and can change the draw order of anyone who hasn't drawn | M |

### 6.4 Member experience
| ID | Requirement | Pri |
|---|---|---|
| FR-30 | Home screen showing my partners, what I owe next and when, my draw date and amount, and my status | M |
| FR-31 | Request a preferred draw month (when the method is *Member requests*) | M |
| FR-32 | Personal history: everything I've thrown and drawn, across all partners | M |
| FR-33 | View my reputation record and flag disputed entries (BR-8) | S |
| FR-34 | Leave a partner before it starts, or file a leave request after it starts. A leave request after the start goes through the default rules | M |

### 6.5 Notifications
| ID | Requirement | Pri |
|---|---|---|
| FR-40 | Push notification reminders before the due date, on the due date and during the grace period. Times are configurable | M |
| FR-41 | SMS fallback for members without push notifications | S |
| FR-42 | Banker alerts: throw recorded and awaiting confirmation, member late, pot complete, draw due | M |
| FR-43 | "Your draw is next" notice to the upcoming drawer | M |
| FR-44 | Add the due date and draw date to my phone calendar (.ics) | C |
| FR-45 | Share a payment reminder to WhatsApp (deep link with pre-filled text) | S |

### 6.6 Records and reporting
| ID | Requirement | Pri |
|---|---|---|
| FR-50 | Append-only audit log for each partner, visible to all members (BR-9) | M |
| FR-51 | Download a receipt for each confirmed throw and each draw (PDF or image) | S |
| FR-52 | Export a partner statement for the banker (CSV or PDF) | S |
| FR-53 | End-of-cycle summary: totals, lates, arrears, and the banker's fee earned | S |

### 6.7 Help and safety
| ID | Requirement | Pri |
|---|---|---|
| FR-60 | Plain-language "How partner works" guide, plus a list of red flags before you join | S |
| FR-61 | Report a partner or a user to platform support | S |
| FR-62 | Delete my account. Ledger entries stay, but are anonymised where the law allows (see NFR-21) | M |

---

## 7. Non-functional requirements

### 7.1 Security
| ID | Requirement |
|---|---|
| NFR-01 | TLS 1.2+ for all traffic. Data at rest encrypted (AES-256). Proof images stored privately and served only through short-lived signed URLs |
| NFR-02 | Code checks are rate-limited (§3.1) and done only inside server functions. Member codes and banker keys are stored as slow hashes (bcrypt via pgcrypto). Codes are kept on the phone in localStorage and sent with each request |
| NFR-03 | Role checked **on the server** for every action: member code means the member view, banker key means the banker view. Database tables deny all direct access (row-level security), and every read and write goes through security-definer functions |
| NFR-08 | Static hosting on GitHub Pages: hash routing, no server code in the repo, database URL and public key injected at build time from repository secrets |
| NFR-04 | The ledger is append-only at the database level. Audit entries are hash-chained so tampering can be detected |
| NFR-05 | Uploaded proof images are checked for file type and size, scanned for malware, and stripped of EXIF location data |
| NFR-06 | OWASP ASVS Level 2 as the baseline. SAST, dependency and secret scanning, and container scanning in CI. DAST before each release |
| NFR-07 | No payment-card or bank-account numbers are collected or stored, in the MVP or ever |

### 7.2 Privacy and compliance (Jamaica)
| ID | Requirement |
|---|---|
| NFR-20 | Comply with the **Data Protection Act 2020** and its eight data protection standards. Register as a data controller with the Office of the Information Commissioner. Appoint a data protection officer if the criteria apply |
| NFR-21 | Collect only what's needed: phone number, display name, payment records. Retention periods documented. Deleted accounts anonymised, keeping only what the other members' ledgers need |
| NFR-22 | Breach-response runbook that meets the Act's 72-hour notification to the Commissioner and to affected people |
| NFR-23 | Privacy notice and consent at sign-up. Members' data is visible only inside the partners they belong to |
| NFR-24 | Hosting region and any cross-border data transfers documented against the Act's transfer rules |
| NFR-25 | The app's terms state that it does not hold funds and is not a bank, a credit union or an investment product |

### 7.3 Reliability and data integrity
| ID | Requirement |
|---|---|
| NFR-30 | 99.5% monthly availability for the API |
| NFR-31 | Recovery point objective ≤ 15 min, recovery time objective ≤ 4 h. Daily backups, with a restore tested every quarter |
| NFR-32 | All money arithmetic uses integer minor units. Every pot and draw must reconcile: Σ confirmed throws − fees = draws paid + amount held + arrears. A failed reconciliation raises an alert |
| NFR-33 | Write actions accept an idempotency key, so a weak connection can't record the same throw twice |
| NFR-34 | Scheduled jobs (reminders, status changes) are idempotent and use the **America/Jamaica** time zone by default |

### 7.4 Performance and scale
| ID | Requirement |
|---|---|
| NFR-40 | p95 API response under 300 ms. Payment board loads in under 2 s on a 3G connection |
| NFR-41 | Supports partners of 2–100 members at launch. Target of 10,000 active partners without changes to the architecture |
| NFR-42 | Reminder fan-out for every partner due on the same day finishes within 15 minutes |

### 7.5 Usability and accessibility
| ID | Requirement |
|---|---|
| NFR-50 | Works on low-end Android phones (Android 9+, 2 GB RAM) and iOS 16+. Installable web app as a fallback |
| NFR-51 | Members can view the board offline and record a throw offline; queued actions sync when the connection returns |
| NFR-52 | WCAG 2.2 AA. Readable at 200% text size. Status shown by label and icon, never by colour alone |
| NFR-53 | Plain Jamaican English using the terms in §1. Amounts in J$ with thousands separators. Dates shown as "25 Jan 2027" |
| NFR-54 | A new banker can set up a 12-hand partner in under 5 minutes, and a member can record a throw in 3 taps or fewer |
| NFR-56 | One app at every width: bottom tabs and sheets on a phone, a rail and drawers from 768px, panels beside the content from 1024px, and a sidebar and tables from 1280px. Reflows at 320px |
| NFR-55 | Compact, information-dense layout. No oversized type or padded cards |

### 7.6 Maintainability and operations
| ID | Requirement |
|---|---|
| NFR-60 | Infrastructure as code. Separate dev, staging and prod environments. CI/CD with automated tests on merge |
| NFR-61 | ≥ 80% unit-test coverage on the domain logic: slots, amounts, statuses, reconciliation |
| NFR-62 | Structured logs with no personal data. Metrics and alerts for errors, job failures and reconciliation breaks |
| NFR-63 | Versioned API (`/v1`). Feature flags for the Phase 2 payment features |

---

## 8. Core data model

```mermaid
erDiagram
    USER ||--o{ MEMBERSHIP : has
    PARTNER ||--o{ MEMBERSHIP : has
    PARTNER ||--o{ PERIOD : "runs for N"
    PARTNER ||--o{ DRAW_SLOT : "has N"
    MEMBERSHIP ||--o{ SLOT_SHARE : owns
    DRAW_SLOT ||--o{ SLOT_SHARE : "split into"
    PERIOD ||--|| DRAW_SLOT : "pays out"
    MEMBERSHIP ||--o{ THROW : records
    PERIOD ||--o{ THROW : "collected in"
    PERIOD ||--o| DRAW : "has"
    PARTNER ||--o{ AUDIT_EVENT : logs

    PARTNER {
        uuid id
        string name
        string currency
        int hand_minor
        int n_hands
        string cadence
        date start_date
        int due_day
        int draw_day
        int grace_days
        string fee_model
        int fee_value
        string draw_method
        string status
    }
    MEMBERSHIP {
        uuid id
        uuid user_id
        uuid partner_id
        string role
        decimal hands
        string status
        timestamp terms_accepted_at
    }
    DRAW_SLOT {
        uuid id
        int position
        bool trusted_only
    }
    SLOT_SHARE {
        uuid slot_id
        uuid membership_id
        decimal fraction
    }
    PERIOD {
        uuid id
        int index
        date due_date
        date draw_date
        string status
    }
    THROW {
        uuid id
        int amount_minor
        string method
        string proof_url
        string status
        uuid entered_by
        uuid confirmed_by
        timestamp confirmed_at
    }
    DRAW {
        uuid id
        int gross_minor
        int fee_minor
        int net_minor
        string status
        timestamp paid_at
        timestamp acknowledged_at
    }
    AUDIT_EVENT {
        uuid id
        string type
        json payload
        uuid actor_id
        string prev_hash
        string hash
        timestamp at
    }
```

---

## 9. Design decision: why a shared ledger

**Problem.** What core model makes a monthly partner run more reliably than a notebook and WhatsApp, without the app taking on a money licence? The two failures to guard against are members who draw and then stop throwing, and bankers who don't pay out.

**Hard constraints:**
- No holding of funds in the MVP (regulation).
- Usable by members who are only comfortable with WhatsApp.
- Buildable by a small team.

**Weighted criteria:**
- Reduces defaults and fraud: 30
- Fits how bankers already run partners: 20
- Feasible to build: 20
- Low regulatory exposure: 15
- Fair and pleasant for members: 15

Ten approaches were scored 1–5 on each criterion:

| # | Approach | Weighted /5 |
|---|---|---|
| 1 | **Shared transparent ledger**: everyone sees the board, members post proof, the banker confirms, history can't be edited, reputation carries across partners | **4.35** |
| 2 | Banker-only digital ledger (a private notebook app) | 3.80 |
| 3 | Vouching: each new member is backed by an existing one who covers their default | 3.65 |
| 4 | Security deposit, tracked in the app | 3.50 |
| 5 | Payment links with automatic reconciliation (Lynk / bank) | 3.40 |
| — | *Do nothing different (notebook + WhatsApp)* | *3.35* |
| 6 | WhatsApp bot with no app | 3.35 |
| 7 | Verifiable random draw as the only order method | 3.15 |
| 8 | Reporting to the credit bureau | 2.60 |
| 9 | Auction for early draws (as in Indian chit funds) | 2.10 |
| ✗ | In-app wallet or escrow | *Fails the regulation constraint* |

**Head to head.** The banker-only ledger is easier to build and fits current habits. But it leaves out the thing that actually stops a banker absconding: every member seeing the same record. Vouching and deposits cut defaults, but they add friction that small partners among friends won't put up with. Payment links are the best experience, but they depend on partner APIs and add regulatory exposure. They're the natural Phase 2.

**Winner:** the shared transparent ledger, plus one idea borrowed from another option: trusted-only early slots, taken from the reputation and early-slot rules other apps use (BR-5).

**Sensitivity.** Moving 10 points of weight from defaults to feasibility still leaves it ahead, 4.35 to 4.10.

**Pre-mortem.** The likeliest reason this fails is bankers not bothering to confirm throws. The guards against that:
- members can post proof and nudge the banker
- the banker can confirm in one tap from the notification
- the board is shared, so members can see when confirmations are missing

---

## 10. Out of scope and later phases

| Phase | Items |
|---|---|
| **MVP** | Everything marked **M** above |
| **Phase 1.1** | **S** items: co-banker, swaps, SMS fallback, receipts, statements, weekly/fortnightly cadence |
| **Phase 2 — payments** *(needs legal review and a licensed partner)* | "Pay with Lynk" or bank-transfer links that reconcile automatically. Draws paid out through a licensed provider. KYC levels tied to the size of the hand |
| **Phase 3** | Multi-currency for diaspora members (GBP, USD, CAD). Reporting on-time payment history to a credit bureau. In-partner chat |
| **Won't** | Interest, lending, auctions or bidding for draws, holding member funds without a licence |

---

## 11. Open questions

1. **Banker's fee norm.** Which fee models do our target bankers actually use? Interview 5–10 bankers before fixing the defaults.
2. **Last drawer.** Sources disagree on whether the last drawer keeps throwing. BR-2 assumes they do, with an opt-in variant. Confirm with bankers.
3. **Half-hand pairing.** Can a banker pair half hands across members who don't know each other, or only by agreement?
4. **Large draws in cash.** Proceeds of Crime Act s.101A restricts cash transactions over J$1,000,000 unless they go through a permitted person. Should the app warn when a draw would go over that and is recorded as cash?
5. **Legal opinion** on the record-keeping-only position, and on what Phase 2 would trigger: BOJ authorisation, AML/KYC, and possibly deposit-taking under the Banking Services Act.
6. **Reputation portability.** Should reputation be visible across partners by default, or only when the member chooses to share it?

---

## 12. References

- Jamaica Observer (2022), report on a partner banker charged with fraudulent conversion. Uses the terms *banker*, *hand*, *throw* and *draw*.
- Jamaica Observer (Dec 2025), a pardna draw kept in cash and lost when Hurricane Melissa destroyed the member's house.
- Bank of England Museum, history of the pardner in the Windrush generation.
- Handa, S. & Kirton, C. (1999), "The economics of rotating savings and credit associations: evidence from the Jamaican 'Partner'", *Journal of Development Economics*.
- JN Bank, *JN Partna Plan* (individual savings product, not a rotating circle).
- Bank of Jamaica: Payment Clearing and Settlement Act 2010, the Fintech Regulatory Sandbox, and the AML/CFT Guidance Notes.
- Office of the Information Commissioner (Jamaica): Data Protection Act 2020, registration and breach notification.
- Pardna (UK), Bloom Money (UK) and Money Fellows (Egypt): product listings and help pages, used for the feature comparison.

*This document is not legal or financial advice.*
