# Owner directive, 24 Dec 2026 (verbatim)

Two messages, pasted together on 24 Dec 2026. Part B overrides Part A wherever they conflict. Read with `MASTER_DIRECTIVE_2026-12-23.md` (still in force where not superseded). Status of every requirement: `REQUIREMENTS_MATRIX.md`.

---

## Part A

```
SAMBANDH.ONLINE — COMPREHENSIVE PRODUCT, SOCIAL NETWORK,
VERIFICATION, DISCOVERY AND GLOBAL INFRASTRUCTURE IMPLEMENTATION

Continue working in the existing Sambandh project and conversation.

This is a comprehensive implementation assignment. Execute the work
in sequential phases, maintaining persistent progress documentation
so that context compaction, token limits and session interruptions
do not cause requirements to be forgotten.

Do not stop after producing a plan, architecture document, prototype,
static interface or recommendations. Implement all feasible engineering
work, test it, review it, correct defects and deploy authorised releases
when their prerequisites are satisfied.

==================================================
PHASE 0 — COMPLETE ALL PREVIOUSLY ASSIGNED WORK
==================================================

Before implementing new requirements:

1. Review the entire existing conversation, repository, outstanding
   tasks, previous implementation reports and current deployments.

2. Complete all previously requested work, including:
   - Careers redesign
   - Hiring console
   - Registration and authentication
   - Existing dating and matchmaking features
   - Membership and pricing
   - Administrative systems
   - Security and privacy
   - Database persistence
   - Pending frontend and backend corrections
   - Previously identified bugs
   - Responsive layouts
   - Production deployment requirements

3. Preserve all existing working functionality and approved business
   rules unless explicitly superseded by this prompt.

4. Preserve the recently completed Careers redesign.

5. Investigate the current Render, Vercel and database configuration
   using authorised access.

6. NEVER connect Sambandh to another company's or another platform's
   database.

7. Never expose credentials in chat, documentation, logs or commits.

8. Establish a dedicated persistent Sambandh production database.
   Identify the existing authoritative data source before migration.
   Preserve existing member data through verified backups,
   reconciliation and recovery testing.

9. Use separate development, preview, staging and production databases
   or appropriately isolated environments.

10. If production credentials or infrastructure permissions are
    missing, document the exact blocker and continue independent
    development using an isolated persistent development environment.

11. Do not fabricate job vacancies, applicants, members, testimonials,
    achievements or verification records.

12. Do not delete unrelated backup folders or external platform data.

13. Finish and verify all unblocked previous tasks before proceeding
    with the following phases.

Maintain:

- IMPLEMENTATION_STATUS.md
- REQUIREMENTS_MATRIX.md
- ARCHITECTURE.md
- DATABASE_MIGRATIONS.md
- DEPLOYMENT_STATUS.md
- EXTERNAL_DEPENDENCIES.md
- SECURITY_REVIEW.md
- CAPACITY_VALIDATION.md
- CHANGELOG.md

Keep these documents updated throughout implementation.

==================================================
PHASE 1 — PRODUCT VISION
==================================================

Transform Sambandh into a premium, international, adult-only,
verified social, creative and relationship network.

The platform must allow individuals to discover one another through:

- Personality
- Creativity
- Intelligence
- Original thinking
- Writing
- Art
- Professional accomplishments
- Technological innovation
- Research
- Personal experiences
- Generosity
- Social contributions
- Shared aspirations
- Life values
- Interests
- Genuine compatibility
- Meaningful conversations

Study relevant interaction patterns from:

- LinkedIn
- YourQuote
- Medium
- Substack
- Instagram
- Pinterest
- Reddit
- Behance
- GitHub
- ORCID
- Hinge
- Bumble
- Other leading global relationship platforms

Develop an original Sambandh identity and experience.
Do not copy proprietary designs, assets or branding.

Retain the existing Sambandh identity unless a brand change has
been expressly approved.

The product should allow people to build meaningful social
connections even when they are not actively seeking romantic
relationships.

==================================================
PHASE 2 — EXTREMELY MINIMAL PREMIUM INTERFACE
==================================================

Despite the extensive functionality, keep the visible interface
exceptionally simple.

Only five primary authenticated navigation destinations:

1. Home
2. Discover
3. Pen
4. Conversations
5. Profile

Pen should have a distinctive, elegant central creation action.

Place secondary functionality inside contextual menus, profile
sections, drawers and progressive disclosure interfaces.

Do not create dozens of navigation buttons.

Visible profile sections:

- About
- Pen
- Showcase
- Honours

Keep connectors, settings, verification, privacy, memberships,
analytics and other utilities within appropriate secondary menus.

Design requirements:

- Preserve successful elements of the current website
- Premium editorial appearance
- Clean white and warm neutral backgrounds
- Restrained existing brand colours
- Elegant typography
- Balanced spacing
- Subtle animations
- Smooth transitions
- Original visual identity
- Responsive mobile-first design
- Accessible keyboard navigation
- Reduced-motion support
- Dark mode
- High contrast support
- Excellent low-bandwidth experience
- No unnecessary cards
- No excessive badges
- No unnecessary gradients
- No cluttered dashboards
- No walls of text
- No intrusive popups
- No excessive reaction buttons
- No manipulative engagement patterns

Design and test complete loading, empty, error, offline,
permission-denied and success states.

The system should feel simple even when the underlying functionality
is extensive.

==================================================
PHASE 3 — SAMBANDH PEN
==================================================

Build a dedicated publishing and creative expression ecosystem
called PEN.

Users should be able to create:

- Short posts
- Quotes
- Poetry
- Shayari
- Ghazals
- Stories
- Essays
- Open letters
- Personal journals
- Articles
- Research summaries
- Technological innovations
- Product demonstrations
- Inventions
- Engineering projects
- Artwork
- Drawings
- Photography
- Original music uploads
- Audio recordings
- Video publications
- Professional experiences
- Entrepreneurship journeys
- Sporting achievements
- Personal milestones
- Philosophical perspectives
- Advice
- Personal opinions
- Questions
- Polls
- Challenges
- Collaborative publications
- Dedications
- Tributes
- Charitable initiatives
- Collections
- Multi-part series
- Future aspirations
- Failures and lessons learned
- Project progress reports

Implement a professional publishing editor with:

- Rich text editing
- Markdown support
- Mathematical expressions
- Code blocks
- Tables
- Citations
- References
- Footnotes
- Image galleries
- Accessible captions
- Authorised media embedding
- Audio and video uploads
- Creative typography
- Quote design templates
- Cover images
- Drafts
- Autosave
- Scheduling
- Revision history
- Preview
- Co-authorship
- Attribution
- Contributor permissions
- Language selection
- Translation controls
- Audience selection
- Content ownership declaration
- AI-assisted content disclosure
- Reporting and copyright workflows

Support multiple Indian and international languages through a
scalable internationalisation framework.

Every publication must have a stable unique identifier and
appropriate canonical URL.

==================================================
PHASE 4 — SOCIAL FEED AND LIMITED REACTIONS
==================================================

Build a highly engaging personalised social feed.

Support:

- Personalised recommendations
- Following feed
- Chronological feed
- Interest-based discovery
- Topic subscriptions
- Author subscriptions
- Featured creators
- Editorial selections
- Trending publications
- New creator discovery
- Creative challenges
- Daily writing prompts
- Weekly discussions
- Collaborative writing
- Collections
- Reposts with attribution
- Project updates
- Achievement announcements
- Optional personalised digests

Keep only these interactions visibly available beneath a post:

1. Appreciate
2. Respond
3. Share
4. More options

Inside More options:

- Save
- Add to collection
- Dedicate
- Support creator
- Collaborate
- Recommend
- View supporting evidence
- Request connection
- Express private interest
- Mute
- Hide
- Report
- Block

Do not introduce excessive public reaction types.

Romantic interest must remain private.

Allow members to hide public engagement counters.

Implement:

- Follow and unfollow
- Mutual connections
- Collaboration requests
- Private romantic interest
- Mutual matching
- Close circles
- Restricted audiences
- Comment permissions
- Reply permissions
- Moderation settings
- Notification controls

Following someone must never automatically grant access to
private communication.

==================================================
PHASE 5 — SHOWCASE AND ACCOMPLISHMENTS
==================================================

Build a dedicated personal Showcase integrated into profiles.

Showcase categories:

- Built
- Created
- Achieved
- Invented
- Discovered
- Published
- Experienced
- Mastered
- Contributed
- Overcame
- Currently working on
- Future ambitions

Members may showcase:

- Companies
- Startups
- Products
- Ventures
- Software
- Research
- Patents
- Innovations
- Inventions
- Awards
- Qualifications
- Publications
- Competitions
- Athletic accomplishments
- Creative achievements
- Social impact
- Volunteering
- Personal development
- Professional experience
- Artistic work
- International experiences

Allow users to pin five meaningful accomplishments.

Each accomplishment can contain:

- Title
- Description
- Date
- Organisation
- Individual contribution
- Collaborators
- Evidence
- External references
- Media
- Verification status
- Audience settings

Distinguish accurately between proposed, ongoing, completed,
independently verified and disputed accomplishments.

Never automatically promote a user based on declared wealth,
luxury possessions or financial contributions.

==================================================
PHASE 6 — EXPERIENCE-BACKED ADVICE
==================================================

Whenever a member publishes advice, allow them to establish
the basis of that advice.

Provide classifications:

- I have personally accomplished this
- I have professionally practised this
- I have researched this
- I have personally experienced this
- I attempted this and failed
- I am currently working on this
- This is my personal opinion
- This is a theoretical proposal
- This is based on another person's work

Support evidence submission and references.

Publication labels may include:

- Identity verified
- Profession verified
- Achievement verified
- Evidence reviewed
- Contribution verified
- Original work
- Personal experience
- Personal opinion
- Work in progress
- Research-backed
- AI-assisted
- Collaborative
- Fiction
- Unverified claim

Do not present evidence of experience as proof that advice is
accurate or universally applicable.

Apply additional review and appropriate safeguards for medical,
financial, legal and other high-stakes advice.

==================================================
PHASE 7 — PROFESSIONAL AND IDENTITY VERIFICATION
==================================================

Build a comprehensive verification centre.

Members making professional claims should provide appropriate
supporting evidence before receiving verified professional status.

For example, a person claiming to be an AI Engineer may establish
their professional role through:

- Work email ownership
- Employment confirmation
- Professional credentials
- Employer directory
- Verified employment documents
- Public technical contributions
- Project evidence
- Independent professional review

Work email ownership alone must not establish job designation.

Support verification for:

- Engineers
- AI researchers
- Scientists
- Academics
- Doctors
- Lawyers
- Entrepreneurs
- Company founders
- Directors
- Investors
- Pilots
- Athletes
- Artists
- Writers
- Students
- Freelancers
- Government professionals
- Chartered professionals
- Consultants
- Skilled trades
- Other legitimate professions

Provide equivalent evidence routes for independent professionals
and people without conventional employment documentation.

Verification statuses:

- Self-declared
- Pending
- Linked
- Ownership verified
- Identity matched
- Institution verified
- Credential verified
- Employment verified
- Contribution verified
- Achievement verified
- Expired
- Revoked
- Disputed
- Rejected
- Under appeal

Implement:

- Age assurance for adult-only access
- Identity verification
- Employment verification
- Educational verification
- Institutional verification
- Licence verification
- Achievement verification
- Verification renewal
- Reviewer assignment
- Maker-checker approval where appropriate
- Appeals
- Fraud reporting
- Expiry reminders
- Evidence retention limits
- Secure deletion
- Audit trails

Never publicly expose identity documents, employment letters,
private email addresses, identification numbers or sensitive
verification evidence.

==================================================
PHASE 8 — SAMBANDH CONNECTORS
==================================================

Develop a modular integration framework allowing users to connect
professional, academic, creative and institutional profiles.

Support integrations or verified external links for:

PROFESSIONAL

- LinkedIn
- Company websites
- Employer directories
- Personal portfolios
- Institutional websites
- Professional associations

ACADEMIC AND RESEARCH

- ORCID
- Google Scholar
- ResearchGate
- Academia.edu
- arXiv
- PubMed
- Crossref
- Zenodo
- SSRN
- University directories
- DOI publications
- Patent databases

TECHNOLOGY

- GitHub
- GitLab
- Bitbucket
- Hugging Face
- Kaggle
- Stack Overflow
- LeetCode
- Codeforces
- CodeChef
- HackerRank
- npm
- PyPI
- Docker Hub

WRITING AND PUBLISHING

- Substack
- Medium
- WordPress
- YourQuote
- Wattpad
- Personal blogs
- RSS
- Atom
- Newspaper author profiles
- Publisher profiles
- Goodreads

CREATIVE

- Behance
- Dribbble
- Figma Community
- Flickr
- 500px
- Unsplash
- YouTube
- Vimeo
- SoundCloud
- Bandcamp
- Authorised artist profiles

BUSINESS AND CREDENTIALS

- Crunchbase
- Wellfound
- Product Hunt
- Credly
- Accredible
- Authorised DigiLocker integrations
- Company registration references
- Professional licence directories

SPORTS

- Official sports federations
- Athlete profiles
- Official competition records
- FIDE
- Chess.com
- Lichess

SOCIAL

- Instagram
- Facebook
- Threads
- X
- Mastodon
- Bluesky
- Other supported platforms

CUSTOM CONNECTORS

Allow any legitimate website, institutional directory or personal
portfolio to be submitted for review.

For every connector implement the strongest legitimately available
method:

- Official OAuth
- Official API
- Authorised feed
- Domain ownership verification
- Website ownership verification
- Public profile reference
- Manual evidence review

Do not claim that an API integration exists when only an external
link is supported.

Do not bypass platform restrictions or use unauthorised scraping.

Implement:

- Connector registry
- Provider configuration
- Permission scopes
- Token lifecycle management
- Encrypted credential storage
- Connection health
- Synchronisation history
- Import preview
- Duplicate detection
- Source attribution
- Revocation
- Disconnect
- Data removal
- Individual privacy settings
- Administrative integration controls

Support authorised imports into Pen.

External content must retain attribution and original publication
dates. Full-text republication requires appropriate rights.

==================================================
PHASE 9 — DEDICATIONS AND TRIBUTES
==================================================

Create a beautiful dedication system.

Members may dedicate:

- Poems
- Stories
- Artwork
- Songs
- Photographs
- Letters
- Innovations
- Achievements
- Research
- Personal milestones
- Charitable contributions
- Memorial tributes
- Books
- Creative collections

Recipients may include consenting members, parents, teachers,
friends, mentors, family, communities and organisations.

Support:

- Private dedications
- Public dedications with consent
- Anonymous-to-public dedications
- Scheduled dedications
- Special occasions
- Personalised cards
- Collaborative dedications
- Memorial tributes
- Recipient acceptance
- Declining a dedication
- Removal requests
- Blocking and reporting

A dedication must never bypass communication restrictions,
rejection, blocking or recipient preferences.

Do not publicly associate a non-consenting person with romantic
content or expose their personal details.

==================================================
PHASE 10 — SAMBANDH GIVING
==================================================

Build an independent contribution and creator-support system
called Sambandh Giving.

Support the following categories where legally permitted:

- Creator appreciation
- Artist patronage
- Writer support
- Educational assistance
- Research support
- Sports sponsorship
- Innovation sponsorship
- Social causes
- Verified charitable organisations
- Project sponsorship
- Memorial contributions
- Anonymous-to-public contributions
- Non-financial contributions
- Volunteering
- Mentorship

Distinguish clearly between:

- Creator tips
- Gifts
- Sponsorships
- Charitable donations
- Commercial purchases
- Membership payments

Implement:

- Recipient onboarding
- Recipient verification
- Campaign review
- Payment provider adapters
- Supported currencies
- Payment initiation
- Payment confirmation
- Idempotent payment processing
- Signed webhook verification
- Transaction ledger
- Reconciliation
- Receipts
- Refund workflows
- Dispute management
- Chargeback handling
- Payout controls
- Fraud monitoring
- Transaction limits
- Campaign reporting
- Contribution visibility controls
- Audit logs
- Administrative suspension controls

Build the complete software and sandbox workflows first.

Do not activate real-money fundraising, cross-border collections,
charitable transfers or creator payouts until the required payment
provider approvals, regulatory review, tax handling and recipient
verification are completed.

Do not create an unlicensed internal financial wallet.

Do not advertise tax deductions without verified legal eligibility.

Financial contributions must never purchase:

- Romantic access
- Preferential matching
- Private communication
- Verification
- Relationship ranking
- Access to personal information
- Exemptions from moderation

Implement strong anti-romance-scam protections.

Provide controls preventing unsolicited payment requests,
financial coercion and repeated solicitation.

==================================================
PHASE 11 — HONOURS AND PUBLIC RECOGNITION
==================================================

Develop Sambandh Honours.

Allow individuals to gain recognition through:

- Original creativity
- Verified achievements
- Exceptional writing
- Innovation
- Research contributions
- Artistic excellence
- Mentorship
- Education
- Volunteering
- Philanthropic impact
- Community service
- Meaningful contributions
- Sports achievements
- Inspiring personal journeys

Possible honours:

- Distinguished Creator
- Emerging Artist
- Featured Poet
- Innovative Thinker
- Research Contributor
- Community Contributor
- Patron of the Arts
- Education Supporter
- Social Impact Contributor
- Outstanding Mentor
- Creator of the Month
- Inspiring Personality

Build:

/honours
/honours/creators
/honours/innovation
/honours/arts
/honours/community
/honours/impact
/honours/mentorship
/honours/achievements

Support nominations, evidence review, editorial selection,
conflict-of-interest declarations, award history, corrections,
appeals and removal.

Allow voluntary public recognition for verified donations without
publishing financial amounts by default.

Do not create pay-to-win popularity or wealth rankings.

Honours must remain independent of romantic recommendations.

==================================================
PHASE 12 — DIGITAL GIFTS
==================================================

Support optional digital appreciation:

- Digital flowers
- Personalised cards
- Handwritten-style letters
- Digital artwork
- Appreciation certificates
- Dedications
- Sponsored charitable activities
- Authorised book gifting
- Environmental contributions

Provide recipient controls, spending limits, refunds where
applicable, blocking, reporting and fraud prevention.

Do not expose physical delivery addresses.

Implement premium original visual designs without making the
platform resemble a gambling or virtual currency application.

==================================================
PHASE 13 — SAMBANDH JOURNAL AND ORGANIC DISCOVERY
==================================================

Do not create thousands of repetitive location-based dating
landing pages.

Build an interconnected premium publishing ecosystem.

Primary sections:

/journal
/pen
/showcase
/honours
/research
/innovation
/collections
/topics
/conversations/public
/creators
/people
/impact

Support optional public portfolios:

/@username
/@username/pen
/@username/showcase
/@username/honours

Build public content around:

- Original publications
- Verified contributor interviews
- Personal achievements
- Relationship experiences
- Research
- Creativity
- Career and relationships
- Innovation
- Culture
- Art
- Philosophy
- Professional perspectives
- Expert guidance
- Social impact
- Authentic success stories

Implement contextual interconnection between:

- Authors
- Publications
- Topics
- Collections
- Collaborators
- Interviews
- Projects
- Research
- Achievements
- Related articles
- Sources

Create a proper editorial management system with:

- Authors
- Editors
- Reviewers
- Drafts
- Approvals
- Scheduling
- Revisions
- Corrections
- Retractions
- Featured content
- Citations
- Copyright management
- Editorial standards

Do not fabricate real people, professional credentials, research,
testimonials, interviews or success stories.

==================================================
PHASE 14 — SEO, SEARCH AND AI DISCOVERY
==================================================

Audit the current production website thoroughly.

Investigate why public searches may not return Sambandh pages.
Do not assume that an empty site search proves deindexing.

Implement:

- Server-rendered public pages
- Crawlable HTML
- Correct HTTP status codes
- Canonical URLs
- Unique titles
- Meaningful descriptions
- Structured internal linking
- Sitemap indexes
- Dynamic XML sitemaps
- Image sitemaps
- Video sitemaps where appropriate
- RSS and Atom feeds
- Open Graph metadata
- Social sharing previews
- Multilingual hreflang
- Pagination
- Breadcrumbs
- Author attribution
- Publication and modification dates
- Correct redirects
- Broken link detection
- Core Web Vitals monitoring
- Google Search Console integration where authorised
- Bing Webmaster Tools integration where authorised
- IndexNow where supported

Use accurate structured data where applicable:

- Organization
- WebSite
- Article
- BlogPosting
- Person
- ProfilePage
- CreativeWork
- VisualArtwork
- VideoObject
- ImageObject
- ScholarlyArticle
- CollectionPage
- BreadcrumbList
- JobPosting

Use structured data only when supported by visible content.

Make approved public content accessible to legitimate search
engines and permitted AI discovery systems.

Do not manufacture AI citations or guarantee recommendation
placement.

Implement quality thresholds so that thin, duplicated, spammy,
unreviewed and inappropriate pages remain outside indexing.

Never use indexing APIs for unsupported content types.

==================================================
PHASE 15 — PRIVACY AND AUDIENCE MANAGEMENT
==================================================

Privacy is a foundational requirement.

Every publication, connector, accomplishment and profile section
must support appropriate independent visibility controls:

- Only me
- Selected people
- Close circle
- Mutual connections
- Mutual matches
- Verified members
- Registered members
- Public
- Public and eligible for search indexing

Default sensitive and dating information to private.

Require explicit informed consent for publicly indexed content.

Allow pen names while maintaining private verification.

Separate public creator identity from private dating profiles.

Never index:

- Dating preferences
- Romantic interest
- Match history
- Private conversations
- Private photographs
- Precise location
- Identity documents
- Employment evidence
- Verification documents
- Contact information
- Payment details
- Sensitive personal information

Enforce permissions on the server, database, search index,
media delivery and cache layers.

Implement removal from public pages, search indexes, sitemaps,
cached responses and content delivery systems when visibility
changes.

Explain that third-party caches may retain previously public data.

Provide account export, deletion, correction and retention controls.

Do not promise absolute screenshot prevention where operating
systems or browsers cannot enforce it.

==================================================
PHASE 16 — INTELLIGENT DISCOVERY AND RECOMMENDATIONS
==================================================

Build separate recommendation systems for:

- Publications
- Creators
- Topics
- Projects
- Professional connections
- Creative collaborations
- Community participation
- Romantic compatibility

Use consented signals such as:

- Explicit interests
- Followed topics
- Selected preferences
- Reading history where permitted
- Meaningful interactions
- Shared aspirations
- Creative interests
- Relationship intentions
- User-selected professional interests

Provide:

- Why am I seeing this?
- Show less
- Not interested
- Reset recommendations
- Chronological feed
- Personalisation controls
- Discovery filters
- Recommendation diversity
- New creator exploration

Do not infer sensitive characteristics without appropriate
permission.

Do not use donations, spending, attractiveness rankings, wealth
or professional prestige as romantic recommendation advantages.

Measure genuine engagement through:

- Meaningful conversations
- Returning creators
- Quality interactions
- Accepted connections
- Mutual matches
- Publication completion
- User satisfaction
- Successful reporting resolution

Avoid manipulative engagement mechanisms.

==================================================
PHASE 17 — TRUST, SAFETY AND MODERATION
==================================================

Build comprehensive protections against:

- Impersonation
- Fake professional credentials
- Romance scams
- Financial solicitation
- Harassment
- Stalking
- Spam
- Fake engagement
- Plagiarism
- Copyright infringement
- Non-consensual media
- Misleading fundraising
- Fraudulent campaigns
- Unwanted dedications
- Coordinated abuse
- Underage access
- Account takeover

Implement:

- Reporting
- Blocking
- Muting
- Restriction
- Moderation queues
- Appeals
- Evidence preservation under authorised policies
- Reviewer permissions
- Audit records
- Escalation workflows
- Risk-based transaction controls
- Emergency suspension capabilities
- Privacy-preserving safety analytics

Provide appropriate role-based access.

Private communications must not be freely accessible to ordinary
administrators.

Any legally authorised disclosure process must include documented
authority, restricted access, approvals and auditability.

==================================================
PHASE 18 — CENTRAL ADMINISTRATION
==================================================

Expand the existing administration system.

Provide dedicated modules for:

- Members
- Verification
- Credentials
- Connectors
- Pen
- Publications
- Editorial management
- Showcase
- Achievements
- Dedications
- Honours
- Giving
- Payments
- Reconciliation
- Campaigns
- Disputes
- Moderation
- Appeals
- Recommendations
- Search visibility
- SEO
- Analytics
- Membership
- Careers
- Recruitment
- Infrastructure
- System health
- Audit logs
- Feature flags
- Internationalisation

Implement granular roles and permissions.

Provide configurable workflows rather than hardcoding every
administrative decision.

Sensitive actions require appropriate approvals and immutable
audit records.

==================================================
PHASE 19 — GLOBAL SCALE: 100 CRORE CONCURRENT USERS
==================================================

LONG-TERM ENGINEERING TARGET:

1,000,000,000 SIMULTANEOUSLY CONNECTED USERS.

This means one billion concurrent users, not merely one billion
registered accounts.

Design the platform so it can evolve towards this target without
requiring a complete product rewrite.

Do not falsely claim that the existing hosting subscription,
database, deployment or application can currently handle this load.

First audit the actual technology stack and measure its limitations.

Prepare separate capacity models for:

- Registered accounts
- Daily active users
- Simultaneously connected users
- Active browsing users
- Concurrent realtime connections
- Requests per second
- Publications per second
- Messages per second
- Media uploads per second
- Feed reads per second
- Search queries per second
- Notification delivery
- Storage growth
- Bandwidth
- Database operations
- Regional traffic distribution

For example, one billion connected users performing one request
every 30 seconds would already represent approximately 33.3 million
requests per second, before background operations.

Model realistic normal, peak and exceptional traffic patterns.

ARCHITECTURE REQUIREMENTS

Implement immediately applicable improvements and establish
production-ready migration paths for:

- Stateless application services
- Horizontal scaling
- Global traffic management
- Regional routing
- Edge caching
- CDN media delivery
- Multi-region architecture
- Independent failure domains
- Database partitioning
- Sharding strategies
- Read replicas
- Connection pooling
- Distributed caching
- Event-driven processing
- Durable message queues
- Background workers
- Independent media processing
- Object storage
- Search infrastructure
- Realtime messaging gateways
- Presence services
- Notification infrastructure
- Rate limiting
- Backpressure
- Graceful degradation
- Circuit breakers
- Retry budgets
- Idempotency
- Transactional outbox patterns
- Dead-letter queues
- Fault isolation
- Distributed tracing
- Automated recovery
- Disaster recovery
- Cost monitoring

Use the existing architecture where appropriate.

Avoid introducing excessive microservices before measurements
justify operational complexity.

Create clear domain boundaries so that heavily used components
can be extracted independently.

Separate scaling paths for:

- Authentication
- Profiles
- Verification
- Social graph
- Feed
- Pen
- Recommendations
- Search
- Messaging
- Media
- Payments
- Notifications
- Moderation
- Analytics
- Careers

REALTIME SYSTEM

Design for enormous numbers of persistent connections using
appropriate regional connection gateways.

Implement:

- Connection lifecycle handling
- Reconnection
- Heartbeats
- Presence expiry
- Offline message delivery
- Delivery acknowledgements
- Message ordering where required
- Duplicate prevention
- Regional failover
- Bursty traffic handling
- Notification aggregation

FEED SCALABILITY

Implement an appropriate hybrid feed architecture supporting:

- Ordinary creators
- Highly followed creators
- Viral publications
- Fan-out-on-write where suitable
- Fan-out-on-read where suitable
- Cursor pagination
- Efficient ranking
- Cache invalidation
- Hot-key protection
- Content removal propagation
- Privacy-aware caching

DATABASE

Implement and verify:

- Proper indexes
- Efficient queries
- No unbounded scans in user-facing operations
- Prevention of N+1 queries
- Partition-ready identifiers
- Migration safety
- Query monitoring
- Bounded connection pools
- Data lifecycle management
- Regional data requirements
- Backup and restore procedures
- Appropriate consistency per domain

Financial records, access-control changes and critical identity
operations must receive appropriately strong consistency.

MEDIA

Implement:

- Direct authorised uploads
- Resumable uploads
- File validation
- Safe media processing
- Image optimisation
- Responsive images
- Adaptive video delivery where applicable
- Thumbnail generation
- Object storage lifecycle policies
- Authorised private media delivery
- Global CDN distribution
- Efficient cache invalidation

Do not route every large media file through application servers.

==================================================
PHASE 20 — PERFORMANCE AND CAPACITY VALIDATION
==================================================

Create reproducible capacity testing infrastructure using suitable
tools such as k6, Locust, Artillery or equivalent.

Use only authorised isolated testing environments, synthetic data
and controlled infrastructure.

Never conduct uncontrolled load tests against production,
external integrations or third-party systems.

Establish progressive test milestones:

- 100 concurrent users
- 1,000 concurrent users
- 10,000 concurrent users
- 100,000 concurrent users
- 1 million concurrent users
- 10 million concurrent users
- 100 million concurrent users
- 1 billion concurrent users

Execute only the stages supported by authorised resources.

For unsupported stages, prepare reproducible distributed test plans,
capacity models, infrastructure requirements and estimated costs.

Test:

- Registration
- Login
- Profile viewing
- Feed browsing
- Publishing
- Reactions
- Comments
- Following
- Matching
- Messaging
- Search
- Uploads
- Notifications
- Verification
- Giving sandbox flows
- Privacy changes
- Viral posts
- Regional outages
- Database failover
- Cache failures
- Queue overload
- Recovery

Initial engineering objectives, subject to measurement:

- Core public page LCP ≤ 2.5 seconds at p75
- INP ≤ 200 milliseconds at p75
- CLS ≤ 0.1 at p75
- Regional cached API p95 below 200 milliseconds
- Ordinary regional API p95 below 500 milliseconds
- Same-region realtime message delivery p95 below 1 second
  under defined operating conditions
- No authorised test data loss
- No duplicate financial transactions
- Reliable recovery from component failure
- Long-term core service availability objective of 99.99%

Report the actually measured values.

Never mark one billion concurrent users as supported based solely
on theoretical calculations, extrapolation, mocked services or
successful unit tests.

==================================================
PHASE 21 — INFRASTRUCTURE AND COST PLANNING
==================================================

Evaluate the current Render, Vercel, Supabase or other existing
infrastructure before selecting an expansion strategy.

Determine the limits of the current hosting architecture.

Prepare infrastructure-as-code and migration plans where appropriate.

Provide capacity and cost estimates for:

- Current usage
- 10,000 concurrent users
- 100,000 concurrent users
- 1 million concurrent users
- 10 million concurrent users
- 100 million concurrent users
- 1 billion concurrent users

Include:

- Compute
- Databases
- Storage
- CDN
- Bandwidth and egress
- Search
- Caching
- Queues
- Realtime connections
- Notifications
- Monitoring
- Security
- Backup
- Disaster recovery
- Moderation
- Verification providers
- Payment processing
- Regional redundancy

Use current provider pricing when available.

Document assumptions and uncertainty.

Do not purchase infrastructure, upgrade subscriptions or create
unbounded cloud expenditure without explicit authorisation.

Develop for efficient operation at today's actual scale while
retaining a credible expansion path.

==================================================
PHASE 22 — APPLICATION AND MOBILE EXPERIENCE
==================================================

Deliver a responsive web application and complete PWA experience.

Implement:

- Installable experience
- Appropriate offline support
- Draft preservation
- Slow-network handling
- Optional push notifications
- Safe notification previews
- Media optimisation
- Low-data mode
- Accessible touch targets
- Seamless mobile navigation

Prepare reusable APIs and architecture for dedicated Android
and iOS applications.

Where an existing mobile application project exists, integrate
the same functionality and business rules.

Do not claim app-store publication without actual approval and
release evidence.

==================================================
PHASE 23 — ENGINEERING QUALITY AND RELEASE
==================================================

For every phase:

1. Inspect existing implementation.
2. Identify missing functionality.
3. Implement required database changes.
4. Implement backend logic.
5. Implement frontend functionality.
6. Implement permissions.
7. Implement administrative controls.
8. Implement analytics.
9. Add automated tests.
10. Run regression tests.
11. Review desktop and mobile screenshots.
12. Test actual workflows.
13. Fix discovered issues.
14. Update persistent implementation documentation.
15. Commit coherent, tested changes.
16. Deploy to authorised preview or staging.
17. Verify the deployed version.
18. Deploy authorised production-ready changes only when safe.

Include:

- Unit tests
- Integration tests
- End-to-end tests
- Permission tests
- Accessibility tests
- Responsive tests
- Database migration tests
- Backup restoration tests
- Privacy tests
- Search indexing tests
- Payment sandbox tests
- Performance tests
- Regression tests
- Failure recovery tests

Use feature flags for unfinished or externally dependent functions.

Never expose incomplete payment, verification, donation or sensitive
administrative functionality publicly.

Do not introduce fake buttons, mock success messages, placeholder
dashboards, invented analytics or simulated production records.

==================================================
FINAL EXECUTION INSTRUCTIONS
==================================================

This is a long-running comprehensive implementation assignment.

Maintain a detailed requirements matrix covering every requirement
in this prompt.

Use the following statuses:

- Completed and production verified
- Completed and preview verified
- Implemented and locally tested
- Implemented but awaiting external integration
- Blocked by credentials
- Blocked by provider approval
- Blocked by infrastructure
- Blocked by legal or financial approval
- Pending implementation
- Capacity modelled but not load-tested

Do not confuse these statuses.

Continue through all independent work without repeatedly asking
for permission to perform routine engineering tasks.

Do not abandon remaining phases because a particular API,
credential, payment integration or production database is missing.

After every major phase, provide a concise summary of:

- What was implemented
- What was corrected
- What was tested
- Actual test results
- Deployment status
- Remaining blockers
- Next phase

If context compaction occurs, recover the complete remaining
assignment from the persistent project documentation.

At the end provide:

1. Complete implementation report.
2. Production and preview URLs.
3. Feature-by-feature status.
4. Pending external credentials and provider approvals.
5. Database migration and recovery status.
6. Security and privacy review.
7. SEO and indexing readiness.
8. Current verified concurrent capacity.
9. Architecture roadmap towards one billion concurrent users.
10. Infrastructure cost estimates.
11. Remaining operational requirements.
12. Complete list of unresolved defects.
13. Evidence of successful production checks where authorised.

BEGIN BY COMPLETING THE EXISTING PENDING WORK AND THEN EXECUTE
ALL PHASES SEQUENTIALLY.

The final experience must be exceptionally simple, elegant,
trustworthy, internationally scalable and technically robust.
```

---

## Part B (overrides Part A where they conflict)

```
IMPORTANT ARCHITECTURAL AND DESIGN CLARIFICATION
OVERRIDE ANY CONFLICTING INSTRUCTIONS IN THE PREVIOUS PROMPT.

Sambandh must remain primarily a dating, relationship discovery
and matchmaking platform.

Do not unnecessarily redesign, replace or interfere with the
existing dating experience.

Preserve the existing:

- Homepage and dating-focused positioning
- Registration and onboarding
- Matchmaking algorithms
- Profile discovery
- Compatibility assessments
- Matching and romantic interest
- Conversations and communication
- Family involvement features
- Membership and pricing
- Authentication and verification
- Existing navigation structure
- Administrative functionality
- Previously implemented features

PEN must be introduced as one additional integrated feature.

1. WEBSITE INTEGRATION

Add a single elegant feather-pen icon with the label "Pen"
in an appropriate existing navigation position.

Clicking Pen should open the dedicated publishing and social
expression ecosystem at:

/pen

The Pen section should contain all previously specified features:

- Social publishing feed
- Blogs and articles
- Poetry and creative writing
- Art and photography
- Innovation and research
- Professional achievements
- Personal experiences
- Advice and supporting evidence
- External portfolio connectors
- Dedications
- Creator appreciation
- Donations and giving
- Honours and recognition
- Collaboration
- Limited reactions
- Following and subscriptions
- Public discovery
- Search engine indexing

Keep all these capabilities within Pen and its contextual menus.

Do not introduce separate primary navigation buttons for every
individual feature.

2. PROFILE INTEGRATION

Add a dedicated Pen tab or elegant Pen icon inside existing
member profiles.

When someone visits another member's profile, they should be
able to explore that person's permitted:

- Publications
- Thoughts
- Creativity
- Achievements
- Projects
- Portfolio
- Research
- Connected professional accounts
- Dedications
- Honours
- Contributions

Provide an optional "Featured from Pen" section within dating
profiles.

Allow members to select up to three publications or achievements
to feature on their dating profile.

Keep this section compact and optional.

Members who do not use Pen must retain a complete and seamless
dating experience.

3. MOBILE APPLICATION INTEGRATION

Implement Pen across both the website and mobile applications.

Use the same:

- User accounts
- Authentication
- Database
- Backend APIs
- Publications
- Followers
- Connections
- Verification records
- Privacy settings
- Notifications
- Membership entitlements
- Moderation systems
- Administrative controls
- Analytics

A publication created on the website must automatically become
available in the mobile application according to its permissions,
and vice versa.

Support synchronised drafts, edits, deletions, reactions,
comments, bookmarks and privacy changes.

Implement appropriate universal links and deep links so that
shared Pen publications open in the installed application when
available and otherwise open on the website.

Do not create separate databases, duplicate accounts or isolated
social networks.

If native Android and iOS applications do not currently exist,
implement the responsive web/PWA experience, shared backend,
documented APIs and native application clients with feature
parity. Clearly report any build, signing or store-release
dependencies.

4. PUBLIC DISCOVERY

Make eligible public Pen publications accessible without login.

Visitors should be able to discover publications through:

- Google
- Bing
- Other search engines
- AI discovery platforms
- Social media sharing
- Direct links
- Internal recommendations

Interested visitors may register to interact or connect.

Public author profiles must remain separate from private dating
information.

Never expose someone's dating participation, relationship
preferences or private profile through public Pen content without
specific informed consent.

5. DATING AND PEN INTERCONNECTION

Allow members to discover each other through creativity,
professional accomplishments and shared interests.

Provide subtle contextual options:

- View Pen
- View permitted profile
- Appreciate
- Respond
- Follow
- Request connection
- Express interest privately

Do not automatically turn followers into matches.

Do not make Pen activity mandatory for matchmaking.

Do not disadvantage users who never publish.

Do not allow donations, popularity or follower counts to purchase
romantic visibility.

6. DESIGN PRINCIPLE

The existing dating platform remains the main experience.

Pen is an optional, deeply integrated publishing and expression
section accessible through one additional icon.

Avoid cluttering the main interface.

Implement extensive functionality behind simple, elegant and
contextual controls.

7. ENGINEERING

Retain all previously specified security, verification, SEO,
administration, performance and scalability requirements,
including the long-term target of 100 crore concurrent users.

Maintain backward compatibility with existing accounts and data.

Perform regression testing to confirm that introducing Pen does
not break or degrade existing dating functionality.

Implement this clarification together with every applicable
requirement from the previous master prompt.

Continue existing pending work first, then complete this
implementation.
```
