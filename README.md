# Split // it

A Next.js application for splitting bills with friends. No fuss.

## Prerequisites

- Node.js 20+ (Next.js 16)
- npm, yarn, pnpm, or bun

## Environment Variables

Create a `.env.local` file in the root directory with the following variables:

```bash
OPENAI_API_KEY=your_openai_api_key
BLOB_READ_WRITE_TOKEN=your_blob_read_write_token

# Sharing (optional for local work: bills stay on the device without these)
SUPABASE_URL=...
SUPABASE_SERVICE_ROLE_KEY=...
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY=...
```

The table definition is in `lib/supabase/schema.sql`.

## Getting Started

First, run the development server:

```bash
pnpm install
```

## Development

Run the development server:

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

Tests: `pnpm test:run` (vitest). The split maths has property tests that check the
exact-cent invariant on hundreds of random bills.

## How splitting works

All money is integer cents. `lib/split/engine.ts` turns a bill into who owes what, and
guarantees that everyone's totals plus anything still unclaimed add up to the bill total
exactly (leftover cents go by largest remainder, deterministically).

- **Items** are split by quantity (take 2 of 3 beers), as shared (everyone ticked splits
  it, optionally weighted), or by exact amounts.
- **Tax, tips, fees and discounts** are split by spend (proportional to items), evenly,
  between chosen people, or by exact amounts. Money on unclaimed items is shown as
  "still to claim" rather than silently spread.
- **Settling up**: pick who paid; everyone else marks when they've paid them back. A
  payment records the amount, so later changes show as "owes $x more" or "owed $x back".
  Finalising locks the splits but still allows payments.

Every change is an operation (`lib/split/ops.ts`) run by the same reducer on the device
and on the server. Shared bills send operations, not whole bills, and the server applies
them with compare-and-swap retries, so two people claiming at once both stick.

## Sharing

A bill lives only on the device that scanned it until it's shared. Sharing uploads it and
gives a link, `/s/{shareKey}`; anyone with the link can claim items. Personal links add
`?as={personId}` to skip the "who are you?" step. The owner (the device that shared it)
can edit items, choose who paid, finalise, and reset the link to cut off old copies.
Links in the old `/split/{id}?key=` format redirect to the new one.

## Progressive Web App (PWA)

The application is configured as a PWA using Serwist (formerly Workbox). The service worker configuration can be found in `app/sw.ts`.
