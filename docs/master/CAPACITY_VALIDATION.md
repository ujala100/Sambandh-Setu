# Capacity validation

Only measured numbers count as validated. Models are labelled "modelled". Load tests run only against isolated environments with synthetic data, never production or third-party systems.

## Measured

Nothing measured yet. First runs (W15): k6 against a local API + local Postgres, then against an isolated preview with its own database.

## Milestones

| Concurrent users | State |
|---|---|
| 100 | not yet run |
| 1,000 | not yet run |
| 10,000 | not yet run (likely beyond one local machine) |
| 100,000 – 1,000,000,000 | modelled only (needs distributed infrastructure, X-12) |

## Model basics

- 1,000,000,000 connected users × 1 request / 30 s ≈ 33,300,000 requests per second, before background work, fan-out and media.
- Today's deployment (Vercel Hobby functions + Render free instance + a database of unknown size) is sized for early-stage traffic. Its real limits are to be measured, not assumed.
