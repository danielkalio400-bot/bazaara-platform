# Bazaara Authenticator — staging only

Independent frontend shell on `http://127.0.0.1:3065`. No production connection or deployment. The local demo uses memory-only synthetic records and clears on refresh.

With the Bazaara source dependencies already installed:

```bash
cd apps/expansion/bazaara-authenticator
npm run dev
```

To run the folder independently, copy this folder outside the repository, install Node 22.6 or newer, run `npm install`, then `npm run dev`. Its package and color tokens are local; it has no dependency on an existing app. `npm test`, `npm run typecheck` and `npm run build` verify the shell. No environment file or provider credential is needed.

See `docs/PRODUCT-REQUIREMENTS.md` for ownership, scope and outstanding release gates.
