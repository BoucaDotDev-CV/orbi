# Orbi project instructions

- Build the Portuguese task-management prototype from the supplied Orbi identity: Outfit, DM Sans, purple `#7045F6`, lime `#C5F567`, background `#F5F2FF`.
- Use Next.js App Router and TypeScript. Read the version-matched docs in `node_modules/next/dist/docs/` and current official security notices before changing framework behavior. Keep exact dependency versions and the lockfile in sync.
- Use the owner's **self-hosted Supabase**. Never substitute a connected Supabase Cloud project. Request `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` when needed, store values only in ignored environment configuration, and never commit keys.
- Payments are intentionally simulated. Do not collect card details or introduce billing services without a new request.
- Verify sessions on the server, validate inputs, preserve ownership predicates and RLS, and keep private data out of shared caches. Never use `service_role` in this frontend project.
- Preserve local data on errors. Import must be explicit and atomic. Recurring completion must remain idempotent.
- Verify changes with `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` as relevant. Test real Supabase separately when configured; PGlite tests do not prove remote installation or email delivery.
- Follow `docs/architecture.md` and report verification limits honestly. Do not claim Lighthouse scores, visual approval, or live integration without actual evidence.
