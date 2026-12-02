# gst-calculator

Open GST Ledger at [localhost:3000/projects/gstledger](http://localhost:3000/projects/gstledger).
Set `BETTER_AUTH_URL` to the public origin, such as `https://example.com`.
Next.js adds the application prefix, and Better Auth uses
`/projects/gstledger/api/auth` for authentication endpoints.

## Vercel deployments

Vercel runs `npm run vercel-build` from `vercel.json`. It applies pending
migrations with `prisma migrate deploy`, then generates Prisma Client and
builds Next.js. A failed migration stops the deployment. Commit new migration
files under `prisma/migrations` with each schema change.

Set `DATABASE_URL` in Vercel for each environment you deploy to. Use separate
databases for Production and Preview so preview builds do not migrate production.
The connection must allow schema changes. The ordinary local `npm run build`
only generates Prisma Client and builds the application.
