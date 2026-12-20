# BANKERCHANGER — Architecture Documentation

This document describes the high-level system architecture, data flows, and key interaction patterns of the BANKERCHANGER decentralized boxing prediction market.

## Table of Contents

- [System Overview](#system-overview)
- [System Diagram](#system-diagram)
- [Component Breakdown](#component-breakdown)
- [Data Flow: Contract Event to Frontend](#data-flow-contract-event-to-frontend)
- [Oracle Resolution Flow](#oracle-resolution-flow)
- [Bet Placement Flow](#bet-placement-flow)
- [Claim Payout Flow](#claim-payout-flow)
- [Security Architecture](#security-architecture)
- [Intrusion Detection and Prevention (IDS/IPS)](#intrusion-detection-and-prevention-idsips)
- [Zero-Trust Network Architecture](#zero-trust-network-architecture)
- [Security Awareness Training Program](#security-awareness-training-program)
- [Penetration Testing Framework](#penetration-testing-framework)

## System Overview

BANKERCHANGER is a full-stack decentralized application consisting of four main layers:

| Layer | Technology | Purpose |
|-------|-----------|---------|
| **Smart Contracts** | Rust / Soroban SDK | On-chain market logic, treasury, factory |
| **Indexer** | TypeScript | Polls Soroban events, persists to database |
| **Backend API** | Express / TypeScript | REST API, auth, caching, WebSocket feed |
| **Frontend** | Next.js 14 / React | User interface, wallet integration |

Supporting services include PostgreSQL (primary data store), Redis (caching and rate limiting), and Prometheus (metrics).

## System Diagram

```mermaid
graph LR
    subgraph Stellar Network
        MC[Market Contract]
        MF[Market Factory]
        TR[Treasury Contract]
    end

    subgraph Indexer
        PL[Event Poller]
    end

    subgraph Backend
        API[REST API]
        WS[WebSocket Server]
        CR[Cron Jobs]
        MT[Metrics /metrics]
        IDS[IDS/IPS Inspection Pipeline]
        ZT[Zero-Trust Policy Engine]
        AUD[Access Audit Log]
    end

    subgraph Data Stores
        PG[(PostgreSQL)]
        RD[(Redis)]
    end

    subgraph Frontend
        UI[Next.js App]
    end

    subgraph External
        OR[Oracle Nodes]
        PR[Prometheus]
    end

    MC -->|Events| PL
    MF -->|Events| PL
    TR -->|Events| PL
    PL -->|Write| PG
    API -->|Read/Write| PG
    API -->|Cache| RD
    CR -->|Cleanup| PG
    WS -->|Push| UI
    UI -->|HTTP| API
    UI -->|WS| WS
    UI -->|HTTPS| IDS
    IDS -->|Allow / Block| API
    IDS -->|Blocklist| RD
    API -->|Authorize| ZT
    ZT -->|Policy Check| RD
    API -->|Audit| AUD
    AUD -->|Append| PG
    UI -->|Sign Tx| MC
    OR -->|Submit Report| API
    API -->|Resolve| MC
    MT -->|Scrape| PR
```

## Component Breakdown

### Smart Contracts (Soroban)

| Contract | Responsibility |
|----------|---------------|
| **shared** | Common types, error codes, AMM math, event helpers |
| **market_factory** | Creates markets, manages oracle whitelist, emergency pause |
| **market** | Individual market logic — bet placement, claims, refunds |
| **treasury** | Fund custody, withdrawal limits, payout distribution |

**Security features:** Reentrancy guards (CLAIMING flag), emergency pause, oracle whitelist enforcement, 2-of-3 oracle consensus.

### Indexer

The indexer runs as a standalone TypeScript process that:

1. Polls the Soroban RPC endpoint every 5 seconds via `getEvents()`.
2. Filters events by contract ID and topic.
3. Parses `scVal` event payloads.
4. Upserts event data into PostgreSQL.
5. Maintains a cursor (`indexer_checkpoints` table) for crash recovery.

### Backend API

Express.js application providing:

- **REST API** — Markets, bets, claims, admin, auth, oracle endpoints.
- **Authentication** — JWT with session version tracking, 2FA/TOTP support.
- **Rate Limiting** — Redis-backed, per-route IP and user-based limits.
- **Caching** — Redis with 30-second TTLs and pattern-based invalidation.
- **WebSocket** — Real-time activity feed for live market updates.
- **Cron Jobs** — Auto-resolution, auto-lock, session/token cleanup.
- **Metrics** — Prometheus counters and histograms on `/metrics`.
- **IDS/IPS** — Inline request inspection, anomaly scoring, and automated blocking (see [Intrusion Detection and Prevention](#intrusion-detection-and-prevention-idsips)).
- **Zero-Trust** — Per-request authorization, service-to-service mTLS, and access auditing (see [Zero-Trust Network Architecture](#zero-trust-network-architecture)).

### Frontend

Next.js 14 App Router application with:

- **State management** — Zustand stores.
- **Data fetching** — TanStack React Query.
- **Wallet integration** — Stellar SDK for transaction signing.
- **Styling** — Tailwind CSS.

## Data Flow: Contract Event to Frontend

This diagram shows how an on-chain event propagates through the system to the end user.

```mermaid
sequenceDiagram
    participant SC as Soroban Contract
    participant IX as Indexer (Poller)
    participant DB as PostgreSQL
    participant API as REST API
    participant WS as WebSocket Server
    participant UI as Frontend

    SC->>IX: Emit contract event
    IX->>IX: Parse scVal payload
    IX->>DB: Upsert event record
    IX->>DB: Update indexer checkpoint

    Note over API: Cron or request triggers read

    UI->>API: GET /api/markets
    API->>DB: Query markets + events
    DB-->>API: Market data
    API-->>UI: JSON response

    API->>WS: Broadcast update
    WS->>UI: Push via WebSocket
    UI->>UI: Update UI state
```

## Oracle Resolution Flow

### Oracle Consensus Mechanism

Oracles are whitelisted Stellar accounts that submit match outcome reports to the backend. The system uses a **2-of-3 consensus model** to prevent any single oracle from unilaterally resolving a market.

#### How Consensus Works

1. **Report Submission**: After a boxing match concludes, each whitelisted oracle independently fetches the official result and submits a signed report via `POST /api/oracle/report`. The report includes the market ID, declared outcome (`fighter_a`, `fighter_b`, or `draw`), and a cryptographic signature.

2. **Report Storage**: Each report is stored in the `oracle_reports` table with the oracle's public key, reported outcome, signature, and timestamp. Reports are immutable once stored.

3. **Consensus Check**: After storing each new report, the backend queries all reports for that market. If **2 out of 3** whitelisted oracles have submitted reports with the **same outcome**, consensus is reached.

4. **On-Chain Resolution**: Once consensus is achieved, the backend invokes the `resolve()` method on the market's Soroban contract. The contract:
   - Validates the resolver is the factory contract (authorized caller)
   - Sets the market outcome to the consensus value
   - Unlocks the claim function for winning bettors
   - Emits a `MarketResolved` event

5. **Late Reports**: If a third oracle submits a report after resolution, the report is still stored for audit purposes but does not trigger any further action.

6. **No Consensus**: If oracles submit conflicting reports (e.g., 1 for `fighter_a`, 1 for `fighter_b`, 1 for `draw`), the market remains in `locked` status. An automated retry mechanism (`autoResolution.cron.ts`) will re-attempt resolution periodically, giving oracles time to converge.

#### Consensus Flow Diagram

```mermaid
sequenceDiagram
    participant O1 as Oracle 1
    participant O2 as Oracle 2
    participant O3 as Oracle 3
    participant API as Backend API
    participant DB as PostgreSQL
    participant MC as Market Contract

    Note over O1,O3: Boxing match concludes

    O1->>API: POST /api/oracle/report (outcome: fighter_a, sig: σ₁)
    API->>API: Verify oracle is whitelisted
    API->>API: Verify signature against oracle's public key
    API->>DB: INSERT oracle_report (oracle=O1, outcome=fighter_a)
    API->>DB: SELECT reports WHERE market_id = M
    DB-->>API: [{O1: fighter_a}]
    Note over API: 1/3 reports — no consensus yet
    API-->>O1: 200 OK { consensusReached: false }

    O2->>API: POST /api/oracle/report (outcome: fighter_a, sig: σ₂)
    API->>API: Verify oracle is whitelisted
    API->>API: Verify signature
    API->>DB: INSERT oracle_report (oracle=O2, outcome=fighter_a)
    API->>DB: SELECT reports WHERE market_id = M
    DB-->>API: [{O1: fighter_a}, {O2: fighter_a}]
    Note over API: 2/3 agree on fighter_a — CONSENSUS REACHED

    API->>MC: invoke resolve(market_id, fighter_a)
    MC->>MC: Validate authorized caller
    MC->>MC: Set market.outcome = fighter_a
    MC->>MC: Unlock claims for winning side
    MC->>MC: Emit MarketResolved event
    MC-->>API: Transaction confirmed

    API->>DB: UPDATE market SET status='resolved', outcome='fighter_a'
    API->>API: Broadcast via WebSocket
    API-->>O2: 200 OK { consensusReached: true, txHash: "..." }

    opt Late report (after resolution)
        O3->>API: POST /api/oracle/report (outcome: fighter_a, sig: σ₃)
        API->>DB: INSERT oracle_report (already resolved)
        API-->>O3: 200 OK { alreadyResolved: true }
    end
```

#### Oracle Security Model

| Property | Implementation |
|----------|---------------|
| **Identity** | Each oracle is identified by a whitelisted Stellar public key |
| **Authentication** | Reports must carry a valid Ed25519 signature verifiable against the oracle's key |
| **Authorization** | Only the oracle's registered public key can submit reports on its behalf |
| **Sybil resistance** | Oracles must be whitelisted by the market factory admin |
| **Collusion resistance** | 2-of-3 threshold means no single oracle can unilaterally resolve a market |
| **Non-repudiation** | Signed reports are stored immutably for audit |
| **Liveness** | Auto-resolution cron re-attempts resolution if oracles fail to converge initially |

### Original Oracle Resolution Sequence

Oracles are whitelisted accounts that submit match outcome reports. Resolution requires 2-of-3 consensus.

```mermaid
sequenceDiagram
    participant O1 as Oracle 1
    participant O2 as Oracle 2
    participant O3 as Oracle 3
    participant API as Backend API
    participant DB as PostgreSQL
    participant MC as Market Contract

    Note over O1,O3: Boxing match concludes

    O1->>API: POST /api/oracle/report (outcome: fighter_a)
    API->>DB: Store oracle_report
    API-->>O1: 200 OK

    O2->>API: POST /api/oracle/report (outcome: fighter_a)
    API->>DB: Store oracle_report
    API->>DB: Check consensus (2 of 3 agree)

    Note over API: Consensus reached (2/3)

    API->>MC: invoke resolve(market_id, outcome)
    MC->>MC: Set market outcome, unlock claims
    MC-->>API: Resolution tx confirmed

    API->>DB: Update market status = resolved
    API->>API: Broadcast via WebSocket

    Note over O3: Oracle 3 report is accepted but not required
    O3->>API: POST /api/oracle/report (outcome: fighter_a)
    API->>DB: Store oracle_report (already resolved)
```

## Bet Placement Flow

```mermaid
sequenceDiagram
    participant U as User (Frontend)
    participant W as Wallet (Freighter)
    participant MC as Market Contract
    participant API as Backend API
    participant DB as PostgreSQL
    participant IX as Indexer

    U->>API: GET /api/markets/:id (check market open)
    API->>DB: Query market details
    DB-->>API: Market data (status: open)
    API-->>U: Market details + odds

    U->>U: Select side (fighter_a / fighter_b / draw)
    U->>U: Enter bet amount

    U->>W: Request transaction signature
    W-->>U: Signed transaction

    U->>MC: Submit place_bet(market_id, side, amount)
    MC->>MC: Validate market open, transfer XLM to pool
    MC->>MC: Emit BetPlaced event

    IX->>MC: Poll events
    IX->>DB: Upsert bet record
    IX->>DB: Update market pool totals

    API->>DB: Read updated market
    API-->>U: Updated odds via WebSocket
```

## Claim Payout Flow

```mermaid
sequenceDiagram
    participant U as User (Frontend)
    participant W as Wallet (Freighter)
    participant MC as Market Contract
    participant TR as Treasury Contract
    participant API as Backend API
    participant DB as PostgreSQL

    Note over MC: Market resolved, outcome set

    U->>API: GET /api/markets/:id (check resolved)
    API->>DB: Query market + user bets
    DB-->>API: Market resolved, user has winning bet
    API-->>U: Claimable payout amount

    U->>W: Request claim transaction signature
    W-->>U: Signed transaction

    U->>MC: Submit claim(market_id, bet_id)
    MC->>MC: Verify bet on winning side
    MC->>MC: Set CLAIMING flag (reentrancy guard)
    MC->>TR: Request payout transfer
    TR->>U: Transfer XLM payout
    MC->>MC: Clear CLAIMING flag
    MC->>MC: Emit PayoutClaimed event

    API->>DB: Update bet status = claimed
    API-->>U: Confirmation via WebSocket
```

## Security Architecture

Security is enforced in depth across four complementary programs: an inline intrusion detection and prevention system, a zero-trust network model, a recurring security awareness training program, and an automated penetration testing framework. All four emit metrics and audit records that feed the same Prometheus and PostgreSQL observability stack described above.

```mermaid
graph LR
    subgraph Edge
        CL[Client]
        WAF[WAF Rules]
    end

    subgraph Inspection
        IDS[IDS/IPS Pipeline]
        RL[Rate Limiter]
        BL[IP Blocklist]
    end

    subgraph Services
        API[REST API]
        WS[WebSocket]
        IX[Indexer]
        CR[Cron Jobs]
    end

    subgraph Trust
        ZT[Policy Engine]
        MTLS[mTLS Mesh]
        AUD[Audit Log]
    end

    CL -->|HTTPS| WAF
    WAF --> IDS
    IDS --> RL
    IDS --> BL
    IDS -->|Allow| API
    IDS -->|Allow| WS
    API <-->|mTLS| IX
    API <-->|mTLS| CR
    API --> ZT
    WS --> ZT
    IX --> ZT
    CR --> ZT
    ZT --> MTLS
    API --> AUD
    WS --> AUD
    IX --> AUD
    CR --> AUD
```

## Intrusion Detection and Prevention (IDS/IPS)

Every inbound HTTP request and WebSocket upgrade passes through an inline inspection pipeline before reaching a route handler. The pipeline is synchronous and budgeted at **<100ms p99 detection latency**; slow or failing detectors degrade open (fail-safe) only for non-blocking detectors, while hard-block detectors fail closed.

### Detection Pipeline

```mermaid
sequenceDiagram
    participant C as Client
    participant E as Edge / WAF
    participant P as Inspection Pipeline
    participant D as Detectors
    participant R as Redis (state)
    participant H as Route Handler
    participant A as Audit Log

    C->>E: HTTPS request
    E->>P: Normalized request context
    P->>P: Parse headers, body, query, fingerprint
    par Parallel detectors (budget 100ms)
        P->>D: SQL injection / XSS signatures
        P->>D: Brute-force & credential stuffing
        P->>D: Anomalous traffic & DDoS scoring
        P->>D: Unusual API pattern detection
        P->>D: Geo & device fingerprint checks
    end
    D->>R: Read/write sliding-window counters
    R-->>D: Counters & reputation
    D-->>P: Verdicts + risk score
    alt Risk score >= block threshold
        P->>R: Add IP / fingerprint to blocklist
        P->>A: Record block event
        P-->>C: 403 Forbidden
    else Challenge required
        P-->>C: CAPTCHA / step-up challenge
    else Allowed
        P->>H: Forward request
        H-->>C: Response
    end
```

### Detectors

| Detector | Signal | Prevention Action |
|----------|--------|-------------------|
| **SQL injection** | Signature + tokenizer heuristics on query/body | Block request, WAF rule, alert |
| **XSS attempts** | HTML/JS payload signatures, encoding anomalies | Block request, sanitize, alert |
| **Brute force** | Failed auth attempts per IP/user/window | Temporary lockout, CAPTCHA, IP block |
| **DDoS / anomalous traffic** | Request rate, concurrency, entropy, bot signals | Rate limiting, IP blocking, challenge |
| **Unusual API patterns** | Endpoint sequence, enumeration, off-hours access | Throttle, step-up auth, alert |
| **Geographic anomalies** | Impossible travel, sanctioned/high-risk regions | Challenge, block, alert |
| **Device fingerprint mismatch** | Fingerprint vs. session/user history | Re-authentication, session revoke |

### Prevention Controls

- **Rate limiting** — Redis-backed sliding windows per IP, user, and route; tighter limits on auth and oracle endpoints.
- **IP blocking** — Automatic blocklist entries with TTLs, plus manual admin blocks; enforced at the edge and in the pipeline.
- **CAPTCHA** — Issued when risk score crosses the challenge threshold; successful challenge lowers the score.
- **Account lockouts** — Progressive lockouts after repeated failed authentication, with unlock notifications.
- **WAF rules** — Declarative rule set for known-bad signatures, path traversal, and protocol violations, versioned alongside the codebase.

## Zero-Trust Network Architecture

No request or service call is trusted based on network location. Every access is authenticated, authorized against least-privilege policy, encrypted in transit, and audited.

### Principles

| Principle | Implementation |
|-----------|---------------|
| **Verify every access** | Per-request identity (user JWT or service identity) validated before any handler runs |
| **Least privilege** | Scoped roles and per-service allowlists; deny-by-default policies |
| **Microsegmentation** | Services grouped into segments with explicit east-west allow rules only |
| **Service-to-service auth** | Short-lived service tokens plus mutual TLS between API, indexer, and cron jobs |
| **Encrypted communication** | TLS 1.2+ externally, mTLS internally; no plaintext cross-segment traffic |
| **Continuous monitoring** | Policy decisions, denials, and anomalies streamed to metrics and alerts |
| **Audit all access** | Append-only access audit log for every authenticated request and service call |

### Microsegmentation

```mermaid
graph TB
    subgraph DMZ["DMZ Segment"]
        EDGE[Edge / WAF / IDS]
    end

    subgraph APP["Application Segment"]
        API[REST API]
        WS[WebSocket]
    end

    subgraph WORKER["Worker Segment"]
        IX[Indexer]
        CR[Cron Jobs]
    end

    subgraph DATA["Data Segment"]
        PG[(PostgreSQL)]
        RD[(Redis)]
    end

    EDGE -->|443 only| API
    EDGE -->|443 only| WS
    API -->|5432 mTLS| PG
    API -->|6379 mTLS| RD
    WS -->|6379 mTLS| RD
    IX -->|5432 mTLS| PG
    CR -->|5432 mTLS| PG
    CR -->|6379 mTLS| RD
```

Cross-segment traffic is deny-by-default; only the edges shown above are permitted, and each is authenticated with mTLS and a scoped service identity.

### Service-to-Service Authentication

```mermaid
sequenceDiagram
    participant S as Calling Service
    participant I as Identity Issuer
    participant T as Target Service
    participant A as Audit Log

    S->>I: Request service token (mTLS client cert)
    I->>I: Verify cert + service identity
    I-->>S: Short-lived scoped token
    S->>T: Request + token (mTLS)
    T->>T: Verify mTLS peer + token scope
    alt Authorized
        T->>A: Record allow decision
        T-->>S: Response
    else Denied
        T->>A: Record deny decision
        T-->>S: 403 Forbidden
    end
```

### Access Auditing

Every authenticated request and service call writes an append-only audit record containing actor identity, target resource, action, decision (allow/deny), policy version, source segment, and correlation ID. Audit records are retained for compliance review and are queryable by security operators.

## Security Awareness Training Program

All team members complete security awareness training on a **quarterly** cadence. The program covers phishing, social engineering, secure coding, and incident response.

| Component | Detail |
|-----------|--------|
| **Curriculum** | Phishing, social engineering, secure coding, incident response |
| **Cadence** | Quarterly mandatory modules with completion tracking |
| **Simulated attacks** | Scheduled phishing and social-engineering simulations to measure real-world awareness |
| **Knowledge tests** | Post-training assessment; target **95%+ pass rate** across the team |
| **Tracking** | Per-member completion, test scores, and simulation click/report rates recorded and reported to leadership |
| **Remediation** | Members below the pass threshold retake the module and receive targeted follow-up |

## Penetration Testing Framework

An automated penetration testing framework runs on a **quarterly minimum** schedule and on demand, covering network, application, infrastructure, and social engineering surfaces.

```mermaid
sequenceDiagram
    participant SCH as Scheduler (Cron)
    participant PT as Pentest Orchestrator
    participant SC as Scanners (network/app/infra)
    participant SE as Social Engineering Simulator
    participant DB as Findings Store
    participant TR as Remediation Tracker

    SCH->>PT: Trigger quarterly / on-demand run
    PT->>SC: Execute network, application, infra scans
    PT->>SE: Execute phishing / social-engineering simulation
    SC-->>PT: Raw findings
    SE-->>PT: Awareness results
    PT->>PT: Deduplicate, score, and classify findings
    PT->>DB: Persist findings with severity and evidence
    PT->>TR: Open remediation tickets
    TR->>TR: Track owner, due date, status
    TR-->>PT: Verify fixes on re-test
    PT->>DB: Close findings and record continuous-improvement notes
```

| Capability | Detail |
|-----------|--------|
| **Coverage** | Network, applications, infrastructure, social engineering |
| **Scheduling** | Quarterly minimum, plus on-demand and post-incident runs |
| **Findings** | Documented with severity, evidence, affected asset, and reproduction steps |
| **Remediation tracking** | Every finding has an owner, due date, and status; fixes are verified by re-test |
| **Continuous improvement** | Findings feed back into WAF rules, IDS signatures, and training content |
