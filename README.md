# Partner

A shared record for a Jamaican monthly partner (pardna): who has thrown, who is owed, and who draws next. The app keeps records only. It never holds or moves money.

- [Requirements](docs/REQUIREMENTS.md)

## Run it

```bash
npm ci
npm run dev
```

## Check it

```bash
npm run typecheck && npm run lint && npm run format:check
npm run test:coverage
npx playwright install chromium
npm run build && npm run size && npm run test:e2e
npm run test:speed   # Lighthouse, loading and taps, as a mid-range phone on slow 4G
```

## The shared database

Without a database the app runs on sample data that stays on the phone. With one, it calls seven functions in a Supabase project. Each checks the member code or banker key itself, and nothing can reach the tables directly.

To work on it, start Docker, then:

```bash
npm run db:start && npm run db:reset
npm run db:lint && npm run test:db
npm run test:e2e:db
```

- `supabase/migrations/` holds the tables, the rules and the API. The rules mirror `src/core/`, so a change to one needs the same change in the other.
- `supabase/tests/` sends the same random events to both and compares every answer. It also tests access, limits and speed.
- `npx supabase stop` shuts the local database down.

## Deploy

Every push to `main` runs the checks, then deploys the tested build to GitHub Pages. In the repository's Pages settings, set the source to **GitHub Actions**.

The published site uses sample data until the Actions variable `USE_SUPABASE` is `true`. It then connects with the secrets `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the publishable key). Apply the migrations to that project first. To go back to sample data, delete the variable and run the Deploy workflow again.

The site path follows the repository name. For a custom domain, set the Actions variable `BASE_PATH` to `/`.
