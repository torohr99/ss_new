# SportSmack advertising readiness and moderation plan

Status: implementation planning; **not approved for AdSense application or live ad serving**  
Initial target geography: United States only  
Incremental recurring spend authorization: $0/month

## Core policy

SportSmack must not place advertisements on user-generated content (UGC) pages at launch. Google publisher policies apply to the whole page and content adjacent to ad units, including user posts, comments, images, links, profiles, forums, and chat. SportSmack remains responsible for content published by users.

Initial advertising eligibility is limited to public, original, editorial pages that are reviewed by a human editor before publication. An allowlist is required; do not use a global AdSense script or global ad component that automatically serves ads on every route.

### Initial surface policy

| Surface | Initial ad eligibility |
|---|---|
| Public editorial articles | Eligible only after human review and page-level approval |
| Public editorial index | Eligible only after it contains substantial original editorial content |
| Homepage / product landing page | No ads initially |
| Authenticated social feed | Never at launch |
| User profiles, posts, comments | Never at launch |
| Forums, live game chat, direct/private messages | Never at launch |
| Fantasy league interaction pages | Never at launch |
| Login, registration, password reset, account settings | Never |
| Admin/moderation pages | Never |
| Reported, disputed, unreviewed, or policy-ineligible pages | Never |

A page-level allowlist is the default-deny control. A page becomes eligible only after content, surrounding links/media, metadata, and all visible comments/embedded content are reviewed. If an editorial page gains UGC or is reported for a credible policy issue, ad serving must be disabled pending review.

## Moderation controls required before application

1. Accessible report controls for posts, comments, users, and game chat.
2. Rate limits, input validation, duplicate-report handling, audit trail, and report confidentiality.
3. An admin queue with target preview, reporter reason/details, age, status, and a clear action: dismiss, mark reviewed, or remove supported content.
4. Content removal must be transactional and auditable; do not delete accounts or user data automatically based on a report.
5. Report counts alone must not permanently suppress content: coordinated false-reporting is possible. Keep all UGC pages ad-free independently; use reports to prioritize human moderation.
6. Clear user-facing community rules and escalation procedures for credible threats, exploitation, illegal content, and repeat abuse.
7. Moderator access must remain admin-only and use existing authentication/authorization controls.
8. Preserve evidence only as necessary and with access controls; define retention before broad launch.

## Privacy, consent, and publisher disclosures

Before applying:
- Replace placeholder Privacy Policy and Terms pages with accurate, reviewed documents.
- Verify actual data flows, retention, deletion, subprocessors, analytics, email delivery, authentication cookies, media storage, and support contacts. Do not claim practices that are not implemented.
- Disclose Google and other advertising vendors, cookies/local storage or similar technologies, personalized advertising choices, and applicable opt-out controls after the actual integration is selected.
- Publish a clear contact and content-reporting process.
- Obtain appropriate legal review; these documents are operational drafts, not legal advice.
- Add a consent-management flow before serving personalized ads where legally required. For EEA/UK/Switzerland traffic, Google requires a Google-certified CMP integrated with IAB TCF for covered personalized-ad use. Do not serve covered personalized ads there until compliant.

## United States-first rollout

1. Build and review original editorial content; do not create thin placeholder pages solely for approval.
2. Keep all UGC and authenticated surfaces ad-free.
3. Verify privacy disclosures, terms, reporting, moderation queue, contact information, and site ownership.
4. Apply for AdSense only after a manual eligibility review. Do not represent acceptance as guaranteed.
5. After approval, configure publisher ID and ad slots through explicit page-level allowlisting; never add a global ad script.
6. Start with one conservative placement on approved editorial pages, lazy-load below-the-fold units, reserve layout space, and keep ad density low.
7. Monitor policy notices, page eligibility, ad serving, Core Web Vitals, revenue, and incremental infrastructure cost. Do not click or generate artificial impressions.
8. Keep staging, preview, automated test, and load-test traffic excluded from ad delivery.

## International expansion — future work, not enabled

Before expanding outside the United States:
- Perform a jurisdiction-by-jurisdiction privacy and advertising review (at minimum EEA, UK, Switzerland, Canada, and any other intended markets).
- Implement a Google-certified CMP integrated with IAB TCF for EEA/UK/Switzerland where required; configure purpose/vendor disclosures and consent storage.
- Provide required notice, lawful basis/consent, opt-out/withdrawal, and data-subject rights workflows for applicable jurisdictions.
- Review US state privacy laws and Global Privacy Control handling as applicable; do not assume US-only means no privacy obligations.
- Review children's privacy/age handling and exclude child-directed or underage audiences from inappropriate personalized advertising.
- Review international transfers, vendor contracts, retention, deletion, and data-subject request procedures.
- Validate geo-based consent/ad configuration in test mode before enabling each new region.
- Update privacy policy, terms, and support processes before enabling each region.

## Explicit launch gates

No AdSense application, publisher ID, live ad script, or production ad serving until:
- Content quality and site ownership review passes.
- Legal/privacy review is complete.
- Moderation/reporting controls are operational and tested.
- Ad allowlist defaults to deny and is tested against all UGC/auth/admin/authentication routes.
- US-only geography is enforced initially.
- Google approval is received.
- Operator explicitly authorizes production activation.

No additional recurring spend is authorized. Do not purchase a CMP, moderation service, or advertising service without a separate operator decision.


### Public contact address

The current operator-designated public contact address is tor99runner@gmail.com. The frontend reads it from one shared module, SportSmack/frontend/lib/siteConfig.js, and uses it on the Privacy Policy, Terms, and homepage contact link. This is a temporary personal address for testing and early operation; confirm it is monitored and suitable for public requests before broad launch.

The contact can later be changed centrally by setting the Vercel build-time environment variable NEXT_PUBLIC_CONTACT_EMAIL for the relevant deployments, or by changing the fallback in the shared module. This is a public address, not a credential; never put mailbox passwords or SMTP credentials in it. Before switching, acquire and verify a domain you control, configure a mailbox or alias such as privacy@yourdomain (and optionally support@yourdomain), set up SPF/DKIM/DMARC if sending mail from the domain, test inbound and outbound delivery, and then update the public address. A free alias/forwarder may be sufficient initially; no paid mailbox or service is authorized under the current $0/month ceiling.


## Phase 27 validation log — 2026-12-12

- Operator verified that the homepage Contact link, Privacy Policy email and Terms email open the intended mail client and that a sent message was received at the configured inbox.
- Operator attempted to report a post but could not access /admin/moderation. Source review confirms the page and backend require the database role ADMIN; there is no separate MODERATOR role. The UI copy is being clarified to state the exact role requirement.
- No moderator account names are recorded in source/docs; the normal seed script creates teams, not admin users. The live staging account table has not been queried and no account role has been changed. See phase27-moderation-validation.md for safe read-only role checks and the disposable-content acceptance procedure.
- The default-deny advertising allowlist is still required. No AdSense code or live ads are enabled.


## Default-deny code control — Phase 27

The frontend now contains an inert page eligibility helper at `SportSmack/frontend/lib/ads/pageEligibility.mjs`. Its approved path set is intentionally empty, so every route is ineligible by default, including the editorial `/insights` page. It does not load AdSense, create ad slots, or enable advertising. A future route must be added only after an explicit human content/policy review and operator approval. Frontend CI tests assert that public, UGC, authenticated, admin, account, and legal routes all remain denied until that approval is made.
