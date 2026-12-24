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
```

## Deploy

Every push to `main` runs the checks, then deploys the tested build to GitHub Pages. In the repository's Pages settings, set the source to **GitHub Actions**.

The site path follows the repository name. For a custom domain, set the Actions variable `BASE_PATH` to `/`.
