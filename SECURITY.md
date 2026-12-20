# Security Policy

## Supported Versions

| Version | Supported          |
| ------- | ------------------ |
| 0.x     | :white_check_mark: |

## Reporting a Vulnerability

We take the security of BANKERCHANGER seriously. If you believe you have found a security vulnerability, please report it to us as described below.

**Please do not report security vulnerabilities through public GitHub issues.**

Instead, please report them via email to **security@bankerchanger.app** (or the maintainer's email listed in the repository's commit history).

You should receive a response within 48 hours. If you do not, please follow up to ensure your message was received.

### What to include

- Type of issue (e.g. buffer overflow, SQL injection, cross-site scripting, etc.)
- Full paths of source file(s) related to the manifestation of the issue
- The location of the affected source code (tag/branch/commit or direct URL)
- Any special configuration required to reproduce the issue
- Step-by-step instructions to reproduce the issue
- Proof-of-concept or exploit code (if possible)
- Impact of the issue, including how an attacker might exploit it

### What to expect

- We will acknowledge receipt of your vulnerability report within 48 hours
- We will provide an estimated timeline for a fix and follow-up
- We will notify you when the vulnerability is fixed
- We will publicly acknowledge your responsible disclosure if you wish

## Security Controls

### Intrusion Detection and Prevention (IDS/IPS)

BANKERCHANGER runs an intrusion detection and prevention system that inspects traffic and API usage in real time, with a detection latency target of under 100ms.

**Detection**

- Anomalous traffic and volumetric DDoS patterns
- Brute-force and credential-stuffing attempts
- SQL injection and cross-site scripting (XSS) payloads
- Unusual API usage patterns (rate, sequence, and parameter anomalies)
- Geographic anomalies (impossible travel, unexpected regions)
- Device fingerprint mismatches

**Prevention**

- Rate limiting on authentication and API endpoints
- Automatic IP blocking for confirmed malicious sources
- CAPTCHA challenges on suspicious authentication flows
- Account lockouts after repeated failed attempts
- Web application firewall (WAF) rules for known attack signatures

### Zero-Trust Network Architecture

We follow a zero-trust model: no request is trusted based on network location alone.

- **Microsegmentation** — workloads are isolated by network policy and only reachable through explicitly allowed paths
- **Verify every access** — every request is authenticated and authorized, including service-to-service calls
- **Least privilege** — services and operators receive the minimum permissions required for their function
- **Encrypted communication** — all traffic in transit is encrypted
- **Continuous monitoring** — access decisions and traffic are logged and audited
- **Audit all access** — authentication, authorization, and administrative actions are recorded for review

### Security Awareness Training Program

All team members complete security awareness training on a quarterly cadence.

**Curriculum**

- Phishing and credential-harvesting awareness
- Social engineering tactics and defenses
- Secure coding practices
- Incident response procedures and reporting

**Measurement**

- Awareness is measured through simulated attacks (e.g. phishing simulations) and security knowledge tests
- Target: **95%+ pass rate** on security knowledge tests each quarter
- Results are reviewed and training content is updated to address gaps

### Penetration Testing Framework

We maintain an automated penetration testing framework with testing performed at least quarterly.

- **Coverage** — network, applications, infrastructure, and social engineering
- **Findings** — all findings are documented with severity, evidence, and reproduction steps
- **Remediation tracking** — each finding is assigned an owner and tracked to closure
- **Continuous improvement** — test coverage and rules are updated after each cycle based on findings

## Preferred Languages

We prefer all communications to be in English.

## Policy

We follow the principle of responsible disclosure. We ask that you:

- Give us a reasonable time to fix the issue before disclosing it publicly
- Make a good faith effort to avoid privacy violations, destruction of data, and interruption of our services
- Do not exploit the vulnerability beyond what is necessary to demonstrate the issue
- Do not access or modify user data without explicit consent
