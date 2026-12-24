# Owner's master directive — 23 Dec 2026 (verbatim)

Received from the owner on 23 Dec 2026 in answer to "how should the finished work go live?". It supersedes earlier conflicting instructions (its own words below). Kept verbatim; progress is tracked in `docs/master/PROGRESS.md`.

---

SAMBANDH.ONLINE — COMPREHENSIVE PRODUCTION IMPLEMENTATION

Act as the principal software architect, full-stack engineer,
database architect, security engineer, product designer,
performance engineer and QA lead for Sambandh.online.

Audit and upgrade the entire existing platform into a
production-ready, internationally scalable, privacy-focused,
intelligent dating and relationship platform.

This prompt consolidates and supersedes previous conflicting
infrastructure, authentication, membership, pricing, privacy,
safety and administration instructions.

Preserve all existing working functionality, unique features,
design improvements, careers systems and previous development
unless explicitly superseded below.

Do not stop at recommendations, documentation, planning,
mockups or incomplete scaffolding.

Implement, test, validate and prepare everything for production.

==========================================================
01. COMPLETE EXISTING SYSTEM AUDIT
==========================================================

Inspect the entire repository and deployment architecture.

Audit:

- All application directories
- Existing frontend and backend
- Production branch and active development branches
- Karan's frontend branch and existing production code
- Database schemas and migrations
- Render dependencies
- Vercel deployments
- Supabase configuration
- Authentication and authorisation
- Existing APIs
- WebSocket and Socket.IO implementations
- Messaging and matching systems
- Storage and media delivery
- Email infrastructure
- Payment integrations
- Administrative dashboards
- Existing security controls
- Background jobs
- Environment variables
- Existing user experience
- Mobile responsiveness
- Accessibility
- SEO and structured data
- Existing tests and deployment pipelines

Reconcile development changes without losing existing work.

Identify broken, incomplete, duplicated, simulated, insecure
or unnecessarily expensive functionality.

Maintain a persistent implementation checklist and progress
file so development continues across context compaction
without repeating completed work.

==========================================================
02. INFRASTRUCTURE — REMOVE RENDER DEPENDENCY
==========================================================

The preferred core infrastructure is:

- Vercel
- Supabase
- Existing company-owned GoDaddy email infrastructure

Use Vercel for:

- Frontend hosting
- Server-side rendering
- Backend APIs
- Server-side business logic
- Secure webhooks
- Appropriate scheduled operations
- Image optimisation
- CDN delivery
- Application monitoring

Use Supabase for:

- PostgreSQL
- Authentication
- Realtime
- Broadcast
- Presence
- Private storage
- Edge Functions
- Database functions
- Queues
- Cron
- PostGIS
- Row Level Security
- Database migrations
- Appropriate vector search functionality

Migrate the existing Render backend to compatible Vercel
and Supabase infrastructure.

Remove unnecessary permanently running backend services.

Avoid introducing additional paid infrastructure when
existing infrastructure can reliably provide the capability.

Identify genuine external dependencies for payment processing,
identity verification, native push notifications, video calls,
media processing and advanced intelligent systems.

Create provider-independent integration interfaces.

Never falsely represent an unavailable integration as working.

Preserve all existing:

- Accounts
- Authentication identities
- Profiles
- Preferences
- Matches
- Likes
- Conversations
- Attachments
- Reports
- Blocks
- Subscriptions
- Payment records
- Administrative permissions
- Historical information

Prepare backups, rollback procedures and migration checks.

Do not disable Render or delete production resources until
the replacement is validated and production traffic has
successfully migrated.

Use company-controlled infrastructure accounts.

==========================================================
03. PERFORMANCE AND LOW-LATENCY EXPERIENCE
==========================================================

Engineer the platform for an exceptionally responsive,
lightweight and smooth experience.

Use:

- Geographically aligned application and database regions
- Connection pooling
- Indexed database queries
- Cursor-based pagination
- Optimistic interface updates
- Intelligent prefetching
- Incremental loading
- Virtualised conversation lists
- Image compression
- Responsive image formats
- Adaptive media quality
- Lazy loading
- Code splitting
- Database query optimisation
- Real-time subscription deduplication
- Efficient caching
- Background processing
- Event-driven architecture
- Network reconnection
- Idempotent operations
- Offline message synchronisation

Avoid:

- Excessive API calls
- Continuous unnecessary polling
- Unbounded subscriptions
- N+1 queries
- Loading entire conversation histories
- Expensive database operations on every interaction
- Blocking the interface during email delivery
- Exposing private information through shared caches

Engineering targets under representative normal conditions:

- Swipe interaction feedback below 50 ms
- Smooth animations targeting 60 FPS
- Profile discovery API p95 below 300 ms
- Message delivery p95 below 300 ms
- Match notifications p95 below 500 ms
- Search API p95 below 300 ms
- Excellent Core Web Vitals

Treat these as measurable targets.

Do not claim performance that has not been tested.

==========================================================
04. ONE UNIVERSAL MEMBERSHIP
==========================================================

IMPORTANT: THERE MUST BE EXACTLY ONE MEMBERSHIP.

Do not create:

- Basic membership
- Premium membership
- Gold membership
- Platinum membership
- VIP membership
- Different feature packages
- Named verification levels
- Membership tiers
- Separate privilege classes
- Paid profile ranking advantages
- Artificial restrictions designed to force upgrades

Every paying member receives the same complete product.

Users choose only the duration of access.

The price varies according to duration and eligible
authenticity discounts.

Implement the following pricing:

Duration        Standard Price    Lowest Eligible Price

24 hours        CHF 1.00          CHF 0.10
7 days          CHF 5.00          CHF 0.25
1 month         CHF 14.00         CHF 0.80
3 months        CHF 30.00         CHF 1.20

The lowest three-month price is CHF 1.20 TOTAL,
equivalent to CHF 0.40 per month.

The maximum standard monthly membership price is CHF 14.

There must be only one membership entitlement in the
application and database.

Purchase durations are billing options, not membership
categories.

All durations provide the same features, functionality,
privacy, safety and matching opportunities.

Include:

- Profile discovery
- Matching
- Messaging
- Advanced preferences
- Search
- Privacy controls
- Incognito functionality
- Profile concealment
- Appropriate communication features
- Safety tools
- Authentication
- Reporting
- Blocking
- Existing unique platform features

Apply reasonable anti-abuse limits equally to everyone.

Safety functions, account recovery, reporting, blocking,
privacy management, subscription cancellation and statutory
account rights must remain accessible without payment.

==========================================================
05. DYNAMIC AUTHENTICITY-BASED DISCOUNTS
==========================================================

Build a continuous authenticity discount calculation system.

Do not create fixed verification levels or membership tiers.

Each eligible verification action contributes independently
towards the available discount.

Users should see:

- Current personalised price
- Standard price
- Amount saved
- Available additional savings
- Completed verification actions
- Optional remaining verification actions
- Lowest achievable price
- Verification validity and expiry
- Price calculation explanation

Implement a configurable internal verification completion
factor between 0 and 1.

Use a server-side pricing formula equivalent to:

Final price =
Standard price -
((Standard price - Minimum price) × Completion factor)

Round using appropriate CHF monetary precision.

Enforce the specified minimum and maximum price for every
duration.

Never allow client-side manipulation of prices.

Eligible actions may include:

- Verified email ownership
- Strong account authentication
- Passkey or authenticator enrolment
- Verified mobile ownership
- Live selfie verification
- Liveness verification
- Profile photograph consistency
- Identity authenticity verification
- Independent equivalent verification methods

Create configurable contribution weights.

Avoid double-counting equivalent verification actions.

Provide accessible alternative verification routes so
users can qualify for the maximum discount without being
forced to provide unnecessary sensitive information.

Never determine pricing using:

- Gender
- Religion
- Caste
- Race
- Nationality
- Disability
- Sexual orientation
- Income
- Wealth
- Occupation
- Appearance
- Attractiveness
- Popularity
- Number of matches
- Rejections
- Relationship history
- Unverified reports
- Willingness to reveal private conversations

Do not publicly display numerical trust scores.

Do not equate verification with guaranteed personal safety.

Keep fraud risk assessment separate from membership pricing.

Make discounts transparent, reviewable and appealable.

Do not unexpectedly withdraw discounts or charge higher
amounts without appropriate notice and consent.

==========================================================
06. BILLING AND MICROPAYMENTS
==========================================================

Implement:

- 24-hour access
- Seven-day access
- Calendar-month access
- Three-calendar-month access
- Immediate activation
- Scheduled activation where appropriate
- Optional automatic renewal
- Explicit renewal consent
- Exact activation and expiry timestamps
- Subscription extensions
- Payment history
- Invoices
- Receipts
- Refund management
- Failed payment handling
- Duplicate payment protection
- Webhook signature verification
- Payment reconciliation
- Currency conversion estimates
- Applicable tax configuration
- Versioned pricing policies

Use CHF as the reference currency.

Clearly display the actual charge before checkout.

Use integer minor units or exact decimal arithmetic.

Validate gateway minimum transaction amounts and processing
fees before implementing CHF 0.10 and CHF 0.25 purchases.

Where individual micropayments are unsupported, implement
appropriate bundled access-day purchases or another
compliant supported payment arrangement.

Do not introduce an unlicensed stored-value wallet.

Track financial sustainability including:

- Payment processing fees
- Verification expenses
- Storage costs
- Messaging costs
- Media delivery costs
- Infrastructure expenses
- Refund costs
- Net revenue per subscription

Never misrepresent the CHF 0.40 monthly equivalent.

Always show that CHF 1.20 is billed for three months and
that maximum authenticity discounts are required.

==========================================================
07. AUTHENTICATION AND ACCOUNT SECURITY
==========================================================

Implement a modern authentication architecture supporting:

- Passkeys
- WebAuthn
- Password authentication
- TOTP authenticator applications
- Google Authenticator
- Microsoft Authenticator
- Compatible authenticator applications
- Trusted devices
- Device management
- Session history
- Session revocation
- New-device verification
- Suspicious login challenges
- Single-use backup recovery codes
- Strong authentication for sensitive operations

Regular trusted-device access should be frictionless.

Require appropriate additional authentication when:

- Signing in from a new device
- Suspicious activity is detected
- Changing credentials
- Changing recovery information
- Disabling authentication protections
- Exporting sensitive account information
- Deleting an account

Implement secure forgotten-password recovery.

Allow users to locate their account using appropriate
identifiers such as username or registered email.

Never permit password resets based solely on a person's
name, birthday, hometown, photographs or personal details.

Support controlled recovery through:

- Previously registered authenticators
- Recovery codes
- Verified recovery channels
- Identity re-verification where appropriate
- Manual recovery with independent safeguards

Prevent account enumeration and fraudulent account recovery.

Notify previously registered channels when sensitive
credentials or recovery settings change.

==========================================================
08. EXISTING GODADDY EMAIL INFRASTRUCTURE
==========================================================

Use our existing GoDaddy business email for essential
communications wherever supported.

Identify whether our service uses Microsoft 365,
Professional Email or another GoDaddy email product.

Implement the officially supported secure authentication
and sending method.

Use email primarily for:

- Initial email verification
- Account recovery
- Critical security alerts
- Important credential changes
- Important financial communications
- Required legal notifications
- Important account-related communications

Do not send unnecessary emails for:

- Every login
- Every like
- Every match
- Every message
- Profile visits
- Routine recommendations
- Ordinary activity

Use real-time in-app notifications and supported push
notifications for those activities.

Implement:

- Email queue
- Sending limits
- Retry handling
- Deduplication
- Delivery status
- Failure monitoring
- SPF configuration guidance
- DKIM configuration guidance
- DMARC configuration guidance
- Secure secret management
- Provider-independent email architecture

Do not expose SMTP credentials to the frontend.

==========================================================
09. MAXIMUM PRIVACY AND CONCEALMENT
==========================================================

Build a comprehensive Privacy Centre.

Allow users to independently control:

- Profile visibility
- Incognito browsing
- Discoverability
- Search visibility
- Photograph visibility
- Private photographs
- Private albums
- Individual recipient access
- Photograph blurring
- Profile detail concealment
- Online status
- Last-seen status
- Read receipts
- Typing indicators
- Notification previews
- Approximate distance
- Location visibility
- Age display where legally appropriate
- Workplace visibility
- Educational information visibility
- Social information visibility

Where appropriate support visibility choices:

- Everyone eligible
- People I have liked
- Matches only
- Selected people
- Nobody

Implement:

- Revocable media permissions
- Expiring media
- View-once media
- Private storage buckets
- Short-lived signed URLs
- Media metadata removal
- Optional pseudonymous watermarking
- Personal information redaction
- Secure media access validation
- Sensitive screen concealment
- Background application blur
- Quick privacy exit
- Discreet notification content
- Contact blocking
- Privacy-preserving contact matching where feasible

Never expose exact coordinates through API responses,
photograph metadata or client-side application state.

Prevent location triangulation through repeated searches
and excessively precise distance information.

Protect users against stalking, unwanted discovery and
unauthorised profile sharing.

==========================================================
10. SCREENSHOT AND SCREEN RECORDING PROTECTION
==========================================================

Implement the strongest technically supported protections
for each platform.

Android native applications:

- FLAG_SECURE on sensitive screens
- Sensitive content protection
- Background preview concealment
- Supported screen recording restrictions

iOS native applications:

- Supported screen capture detection
- Sensitive content concealment during recording
- Screenshot notifications where supported
- Background preview protection

Web and PWA:

- Sensitive content concealment
- Optional recipient-specific watermarking
- Expiring media access
- Restricted media URLs
- Appropriate cache-control
- Privacy mode

Do not falsely claim that browser or operating-system
screenshots can always be prevented.

Do not use disabling right-click as a security solution.

Ensure users can safely report abuse and preserve relevant
evidence even when capture restrictions are enabled.

==========================================================
11. COMPLETE DATING AND RELATIONSHIP EXPERIENCE
==========================================================

Audit and complete existing features including:

- Personalised onboarding
- Profile creation
- Profile completion assistance
- Photograph management
- Relationship intentions
- Interests
- Lifestyle preferences
- Values and compatibility
- Language preferences
- Geographic preferences
- Advanced discovery
- Mutual matching
- Likes
- Undo functionality
- Saved profiles
- Conversation starters
- Compatibility explanations
- Private introductions
- Profile controls
- Relationship preference management
- Appropriate accessibility settings

Preserve all existing distinctive Sambandh features.

Offer intelligent recommendations based on mutually
compatible preferences and user-controlled information.

Do not rank people by payment amount.

Avoid manipulative engagement mechanisms.

Avoid fake users, artificial matches, simulated activity
and fabricated popularity.

Optimise for genuine introductions, meaningful conversation
and successful relationships.

==========================================================
12. REAL-TIME COMMUNICATION
==========================================================

Implement production-ready communication including:

- Individual messaging
- Durable message storage
- Real-time delivery
- Message ordering
- Delivery acknowledgement
- Optional read receipts
- Typing indicators
- Online presence
- Message reactions
- Replies
- Message editing
- Appropriate deletion controls
- Photograph sharing
- Voice messages
- Video messages
- Expiring media
- Conversation search
- Archived conversations
- Muting
- Blocking
- Reporting
- Unmatching
- Offline synchronisation
- Reconnection recovery
- Duplicate prevention

Use private authorised Realtime channels.

Persist messages before acknowledging successful delivery.

Ensure blocked users cannot continue communicating through
old subscriptions, alternative endpoints or cached URLs.

Implement consent-based audio and video calling where
supported.

Identify required WebRTC, TURN, STUN and SFU infrastructure.

Do not claim production reliability for calls without
actual infrastructure and network testing.

==========================================================
13. ADVANCED TRUST AND SAFETY SYSTEM
==========================================================

Build a dedicated Trust and Safety Centre.

Implement layered prevention and detection for:

IDENTITY FRAUD

- Fake identities
- Impersonation
- Duplicate accounts
- Stolen photographs
- Deepfakes
- Photograph manipulation
- Suspicious identity inconsistencies
- Automated accounts
- Account takeover
- Ban evasion

FINANCIAL AND ROMANCE SCAMS

- Suspicious financial requests
- Cryptocurrency solicitation
- Investment manipulation
- Gift card requests
- Fake medical emergencies
- Suspicious payment links
- Fraudulent fundraising
- Requests for OTPs
- Requests for banking credentials
- Repeated financial pressure
- Coordinated scam activity

PERSONAL SAFETY

- Harassment
- Stalking
- Threats
- Blackmail
- Sextortion
- Unsolicited intimate content
- Coercion
- Spam
- Mass messaging
- Malicious URLs
- Suspicious automated behaviour
- Underage access

Implement:

- Context-sensitive safety warnings
- Appropriate rate limits
- Risk-based temporary restrictions
- Suspicious link warnings
- Consent-based sensitive image blurring
- Immediate blocking
- Reporting after unmatching
- Reporting after blocking
- Human moderation
- Appeals
- Case management
- Evidence preservation
- False-positive monitoring

Use privacy-preserving detection wherever practical.

Disclose any automated content analysis clearly.

Do not grant moderators unrestricted access to conversations.

Never permanently punish someone solely because an
automated model assigns a high risk score.

Implement appropriate adult-only registration and age
assurance.

==========================================================
14. REAL-WORLD DATE SAFETY
==========================================================

Build optional personal safety tools including:

- Trusted contacts
- Date planning
- Scheduled check-ins
- Date safety reminders
- Emergency assistance shortcuts
- Temporary location sharing
- Automatic sharing expiry
- Immediate sharing revocation
- Meeting location sharing
- Quick access to safety controls
- Post-date safety reporting
- Consent-based emergency notifications

Never share location without specific permission.

Do not imply that emergency services have been contacted
unless the system has confirmation.

==========================================================
15. MESSAGE SECURITY AND LAWFUL RETRIEVAL
==========================================================

Implement encrypted, server-recoverable communication
because the platform requires controlled lawful evidence
retrieval.

Use:

- Encryption in transit
- Encryption at rest
- Appropriate application-level encryption
- Established encryption libraries
- Managed key infrastructure where required
- Key separation
- Key rotation
- Least-privilege access
- Secure secret management
- Independently protected audit records

Never invent custom cryptographic algorithms.

Never advertise conventional end-to-end encryption when
the platform retains authorised message recovery capability.

Clearly disclose the communication security architecture
and lawful disclosure policy.

Normal administrators, developers and customer support
personnel must not have unrestricted conversation access.

Do not implement an unrestricted Super Admin inbox.

==========================================================
16. SUPER ADMIN — LEGAL AND COMPLIANCE CENTRE
==========================================================

Build a separate production-grade Legal and Compliance
Centre inside the administrative system.

The Super Admin must be able to initiate, manage and
complete authorised legal evidence retrieval.

Include:

- Legal case registration
- Unique case identifiers
- Court order management
- Law enforcement request management
- Authority verification
- Request authenticity checks
- Jurisdiction review
- Applicable legal basis
- Request scope validation
- Target account identifiers
- Relevant conversation identifiers
- Authorised date ranges
- Legal hold management
- Evidence preservation
- Review and approval workflows
- Emergency disclosure procedures
- Expiring evidence access
- Strong administrator reauthentication
- Independent approval
- Evidence export
- Secure evidence transmission
- Disclosure history
- Chain of custody
- Tamper-evident audit records
- Case closure
- Retention and deletion policies

Implement the following workflow:

1. Receive and register the request.
2. Verify the requesting authority.
3. Validate legal authority and jurisdiction.
4. Define exact information and date scope.
5. Preserve relevant retained evidence where authorised.
6. Obtain required approval.
7. Retrieve only authorised information.
8. Generate a controlled evidence package.
9. Verify package integrity.
10. Obtain final disclosure approval.
11. Securely transmit to the verified recipient.
12. Record disclosure and close or monitor the case.

Support authorised evidence packages containing:

- Relevant account identifiers
- Retained messages
- Relevant attachments
- Message timestamps
- Message identifiers
- Available delivery information
- Relevant account activity
- Relevant security events
- Evidence integrity hashes
- Export manifest
- Chain-of-custody information

Support structured JSON, readable PDF and appropriate
encrypted evidence archives.

Do not automatically send evidence to an unverified
email address or requester.

Do not fabricate unavailable information.

Do not secretly retain all deleted messages indefinitely.

Implement legally reviewed retention schedules, deletion
policies and case-specific preservation orders.

Ensure user-facing disappearing-message and deletion
promises accurately describe actual system behaviour.

==========================================================
17. ADMINISTRATION AND ACCESS GOVERNANCE
==========================================================

Build configurable role-based and attribute-based access
controls supporting:

- Super Administrator
- Platform Administrator
- Security Administrator
- Trust and Safety Manager
- Fraud Investigator
- Identity Verification Officer
- Content Moderator
- Legal Officer
- Compliance Officer
- Privacy Officer
- Customer Support
- Billing Administrator
- Independent Auditor

Implement:

- Granular permissions
- Separate approval permissions
- Temporary access
- Session restrictions
- Administrative MFA
- Sensitive action reauthentication
- Access justification
- Approval workflows
- Permission history
- Administrative audit logs
- Suspicious administrator activity alerts
- Access revocation
- Separation of duties
- Controlled emergency access

Prevent routine database access from bypassing application
privacy controls wherever technically possible.

Protect administrative records against unauthorised
alteration and deletion.

==========================================================
18. ADMINISTRATIVE INTELLIGENCE AND ANALYTICS
==========================================================

Provide dashboards for:

- Registered users
- Active users
- Concurrent users
- Membership purchases
- Membership expiry
- Renewals
- Duration preferences
- Authenticity discount distribution
- Verification completion
- Revenue
- Net revenue
- Infrastructure expenses
- Payment processing expenses
- Messaging performance
- Matching performance
- User retention
- Safety reports
- Scam detection
- Fraud trends
- Appeals
- False positives
- Legal requests
- Security incidents
- Service reliability
- Database performance
- Email delivery performance

Use aggregated and appropriately pseudonymised analytics.

Do not expose private conversations through analytics.

Provide configurable exports and permission-controlled
reporting.

==========================================================
19. DATA PROTECTION AND INTERNATIONAL READINESS
==========================================================

Build configurable support for applicable privacy and
platform obligations, including relevant Indian requirements
and international requirements where applicable.

Implement:

- Consent management
- Consent withdrawal
- Purpose limitation
- Data minimisation
- Privacy preference management
- Account data export
- Account correction
- Account deletion
- Retention schedules
- Legal holds
- Grievance management
- Privacy request tracking
- Security incident management
- Data breach response workflows
- Regional configuration
- Age restrictions
- Verification data deletion
- Vendor and processor records

Minimise collection and retention of identity documents,
biometric information and exact location.

Prefer verification results over permanent storage of raw
identity documents wherever feasible.

Prepare accurate dedicated pages for:

- Privacy Policy
- Terms of Service
- Community Guidelines
- Safety Centre
- Authenticity and Verification
- Membership and Pricing
- Cancellation and Refunds
- Data Retention
- Law Enforcement Requests
- Grievance Redressal
- Account Deletion
- Security
- Cookie Policy

Do not fabricate legal compliance, certifications,
registrations or regulatory approvals.

Identify provisions requiring qualified legal review.

==========================================================
20. DESIGN AND USER EXPERIENCE
==========================================================

Create a premium, elegant, modern and emotionally intelligent
experience throughout the platform.

Audit and improve:

- Homepage
- Navigation
- Header
- Footer
- Registration
- Login
- Onboarding
- Profile
- Discovery
- Matches
- Messaging
- Calls
- Privacy Centre
- Safety Centre
- Verification
- Membership
- Checkout
- Settings
- Help Centre
- Administrative dashboards
- Empty states
- Loading states
- Error states

Use:

- Clean typography
- Generous spacing
- Smooth micro-interactions
- Lightweight motion graphics
- Consistent visual hierarchy
- High-quality responsive layouts
- Accessible colour contrast
- Comfortable mobile navigation
- Keyboard accessibility
- Reduced-motion support
- Consistent design components

Avoid:

- Cluttered dashboards
- Excessive gradients
- Excessive cards
- Aggressive subscription popups
- Confusing pricing tables
- Forced verification interruptions
- Manipulative countdown timers
- Artificial scarcity
- Unnecessary fear-based messaging

The membership page should feature one elegant membership
with a duration selector and personalised price.

Suggested positioning:

"One membership. Every feature."

"Greater authenticity. Greater savings."

"Choose how long you wish to stay."

"From CHF 0.40 per month, billed at CHF 1.20
for three months with maximum eligible discounts."

Do not display multiple membership cards suggesting
different classes of users.

==========================================================
21. SEO, GEO AND PUBLIC DISCOVERABILITY
==========================================================

Audit and implement technical SEO and generative engine
optimisation for appropriate public pages.

Include:

- Accurate metadata
- Canonical URLs
- Structured data
- XML sitemaps
- Open Graph metadata
- Appropriate robots directives
- Internal linking
- Internationalisation support
- Fast server-rendered public pages
- Accessible content
- Accurate pricing information
- Relevant FAQs
- Genuine editorial content
- Safety education
- Relationship education
- Scam prevention resources
- Verification explanations

Never index:

- Private user profiles
- Private photographs
- Conversations
- Matches
- Personal search results
- Administrative pages
- Identity documents
- Private media URLs
- Personal account data

Preserve existing careers and recruitment functionality.

Prevent low-quality automatically generated doorway pages,
duplicate content and misleading claims.

==========================================================
22. APPLICATION SECURITY
==========================================================

Implement comprehensive defensive security controls:

- Strict Supabase Row Level Security
- Server-side authorisation
- Secure session cookies
- Input validation
- Output encoding
- CSRF protections where applicable
- Content Security Policy
- Secure HTTP headers
- API rate limits
- File type validation
- Secure upload processing
- Malware screening where supported
- Signed media URLs
- Secret management
- Dependency monitoring
- Database backups
- Recovery procedures
- Security event monitoring
- Secure administrative access
- Personal information redaction in logs
- Environment isolation

Never expose Supabase service-role credentials, payment
secrets or mail credentials to the browser.

Verify that private information remains inaccessible across
accounts, roles and unauthorised sessions.

==========================================================
23. SCALABILITY AND COST ENGINEERING
==========================================================

Design for progressive growth towards millions of registered
users without unnecessary premature infrastructure costs.

Model workloads covering:

- 1,000 registered users
- 10,000 registered users
- 100,000 registered users
- 1 million registered users
- 10 million registered users

Separate registered users, monthly active users, daily
active users and concurrent connections.

Estimate infrastructure requirements for:

- Database compute
- Realtime connections
- Messages per second
- Media storage
- Bandwidth
- Authentication
- Email
- Verification
- Moderation
- Audio and video communication
- Payment processing

Run controlled staging load tests, subject to provisioned
capacity and approved spending, for:

- 100 concurrent users
- 500 concurrent users
- 1,000 concurrent users
- 5,000 concurrent users
- 10,000 concurrent users

Measure:

- p50 latency
- p95 latency
- p99 latency
- Error rates
- Database utilisation
- Connection utilisation
- Message delivery reliability
- Reconnection behaviour
- Memory consumption
- Bandwidth
- Estimated operational costs

Do not conduct disruptive production load testing.

Identify realistic scaling thresholds and upgrade paths.

==========================================================
24. AUTOMATED TESTING AND QUALITY ASSURANCE
==========================================================

Implement automated tests covering:

- Registration
- Authentication
- Authenticator enrolment
- Password recovery
- Trusted devices
- Membership duration calculation
- Continuous discount calculation
- Minimum and maximum prices
- Monetary rounding
- Checkout
- Payment webhooks
- Subscription expiry
- Refunds
- Profile creation
- Matching
- Messaging
- Realtime reconnection
- Privacy controls
- Media access
- Screenshot protection where supported
- Blocking
- Reporting
- Scam prevention workflows
- Verification
- Account deletion
- Data export
- Administrative permissions
- Legal case management
- Evidence access approval
- Legal holds
- Audit logging
- Database migrations
- Backup restoration
- Responsive design
- Accessibility
- Performance

Use synthetic test accounts and isolated test data.

Test all four membership durations across the full continuous
discount range, including rounding and boundary conditions.

Verify that no additional membership level exists anywhere
in the frontend, backend, database, billing or documentation.

==========================================================
25. IMPLEMENTATION ORDER AND PRODUCTION DELIVERY
==========================================================

Execute in this order:

Phase 1:
Repository audit, architecture mapping, backups and baseline
testing.

Phase 2:
Infrastructure migration and database consolidation.

Phase 3:
Authentication, recovery and email infrastructure.

Phase 4:
Universal membership, continuous discounts and billing.

Phase 5:
Discovery, matching and communication.

Phase 6:
Privacy, concealment and media protection.

Phase 7:
Anti-scam, moderation and personal safety.

Phase 8:
Administration, legal evidence management and governance.

Phase 9:
Design refinement, mobile experience, SEO and accessibility.

Phase 10:
Security validation, automated testing, performance testing
and cost optimisation.

Phase 11:
Staging deployment, migration validation and controlled
production release.

Maintain a persistent progress checklist across every phase.

Do not repeatedly ask me to choose between routine technical
implementation options.

Use the most reliable, maintainable, secure and financially
sustainable implementation compatible with these requirements.

Continue independent development when an external credential
or integration is unavailable.

Collect outstanding external dependencies into one concise
configuration checklist.

Do not purchase services, delete existing production data,
disable working infrastructure or perform irreversible
production changes without appropriate authorisation.

At completion provide:

1. Complete implementation inventory.
2. Existing features preserved.
3. New features implemented.
4. Features verified through testing.
5. Remaining external dependencies.
6. Required credentials and configuration.
7. Database migration status.
8. Render removal readiness.
9. Vercel deployment status.
10. Supabase configuration status.
11. GoDaddy email status.
12. Payment integration status.
13. Performance measurements.
14. Security validation results.
15. Estimated recurring expenses.
16. Known limitations.
17. Production readiness assessment.
18. Exact remaining actions, if any.

Never mark a feature completed merely because a button,
screen, route or placeholder exists.

Never claim a deployment is live without verifying the
actual deployed application.

FINAL NON-NEGOTIABLE PRODUCT REQUIREMENTS:

ONE MEMBERSHIP.
FOUR PURCHASE DURATIONS.
NO MEMBERSHIP LEVELS.
NO VERIFICATION TIERS.
NO PREMIUM FEATURE RESTRICTIONS.
NO PAID RANKING ADVANTAGES.
CONTINUOUS AUTHENTICITY-BASED DISCOUNTS.
IDENTICAL CORE FEATURES FOR ALL MEMBERS.
MAXIMUM MONTHLY STANDARD PRICE CHF 14.
MINIMUM DAILY PRICE CHF 0.10.
MINIMUM WEEKLY PRICE CHF 0.25.
MINIMUM MONTHLY PRICE CHF 0.80.
MINIMUM THREE-MONTH TOTAL CHF 1.20.
EFFECTIVE MINIMUM MONTHLY PRICE CHF 0.40
WHEN PURCHASED FOR THREE MONTHS.

Prioritise genuine relationships, authenticity, affordability,
personal safety, privacy and an exceptional user experience.

Begin by inspecting the existing repository and proceed
directly with implementation.
