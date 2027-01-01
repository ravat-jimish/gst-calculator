# LekhaVahi

Open LekhaVahi at [localhost:3000/projects/gstledger](http://localhost:3000/projects/gstledger).
Set `BETTER_AUTH_URL` to the public origin, such as `https://example.com`.
Next.js adds the application prefix, and Better Auth uses
`/projects/gstledger/api/auth` for authentication endpoints.

## Support registration lookup

Use `GET /projects/gstledger/api/support/verify` with `gstin`, `email`, or `mobile` as URL-encoded query parameters. A GSTIN-only lookup is public. For email or mobile, send `Authorization: Bearer <SUPPORT_VERIFICATION_KEY>` from a server. The endpoint requires no customer session.

The response is `{"registered":true}` or `{"registered":false}`. All supplied identifiers must match the same active business and verified owner or active team member. A match confirms registration, not the identity of the caller.

The support portal sends the GSTIN and either the registered email or the registered mobile. A mismatch, invalid request (400), missing or incorrect key (401), or unavailable database (503) prevents ticket creation. Responses are not cached.

Set the same server-only `SUPPORT_VERIFICATION_KEY` in the app and portal. Set `SUPPORT_VERIFICATION_URL` in the portal to the full endpoint URL, including the application prefix. For local development with the portal on port 3000, run the app on port 3001 and use `http://127.0.0.1:3001/projects/gstledger/api/support/verify`.

## Vercel deployments

Vercel runs `npm run vercel-build` from `vercel.json`. It applies pending
migrations with `prisma migrate deploy`, then generates Prisma Client and
builds Next.js. A failed migration stops the deployment. Commit new migration
files under `prisma/migrations` with each schema change.

Set `DATABASE_URL` in Vercel for each environment you deploy to. Use separate
databases for Production and Preview so preview builds do not migrate production.
The connection must allow schema changes. The ordinary local `npm run build`
only generates Prisma Client and builds the application.

The daily Vercel cron at 03:00 UTC calls
`/projects/gstledger/api/cron/retention-cleanup`. Configure a separate,
random `CRON_SECRET` in each deployed environment before enabling it. The job
expires invitations after 30 days, completes due account closures, and archives
legal acceptance and billing records under a legal-review hold. Retained
Cloudinary PDFs are deleted only after a retention expiry is explicitly set.
Security incident emails are attempted immediately and queued failures are
retried by this daily job; Super Admins can also retry them from Security
incidents.

The current project assumption is that Neon and Cloudinary backups may retain
deleted data for up to one year. This is an owner-provided assumption, not a
provider-verified setting. Confirm actual backup expiry and restore behavior
with both providers before treating production deletion as complete.

### Email sender addresses

Configure `RESEND_API_KEY` and the sender addresses in each environment:

- `RESEND_AUTH_FROM_EMAIL`: authentication emails, such as verification and
  password resets. For example, `Auth LekhaVahi <auth@lekhavahi.in>`.
- `RESEND_NO_REPLY_FROM_EMAIL`: non-authentication emails that do not need a
  reply. For example, `no-reply <no-reply@lekhavahi.in>`.

Current email flows use the auth sender. New non-authentication email flows can
use the no-reply sender through `queueEmail("noReply", ...)`. The existing
`RESEND_FROM_EMAIL` setting remains a fallback for either sender while the new
settings are being configured.

## Platform administrator setup

The administrator portal is available at `/projects/gstledger/admin/login`.
Configure `ADMIN_AUTH_SECRET` independently of `BETTER_AUTH_SECRET` in each
local or deployed environment (generate at least 32 random bytes). Apply the
Prisma migrations, then run the initial account provisioning command in an
interactive terminal with the intended database configured:

```sh
npm run db:migrate
npm run db:generate
npm run admin:create
```

Enter the administrator's name, controlled email address and password when
prompted. On first login, configure a time-based authenticator and save the
recovery codes. Further administrators can be created from the Administrators
page by an authenticated platform administrator. Administrator password reset
uses the existing Resend email configuration. Admin authentication has its own
session cookies, credential records and rate-limit table.

### Platform access management

The original `admin` role is the protected Super Admin. Administrator, Support
and Finance start with their previous permissions. Super Admins can create and
edit roles under Roles & permissions, edit capability labels and descriptions
under Permission master, and assign roles to administrators. Grants are stored
in PostgreSQL and checked again for every protected request. Platform security
permissions remain exclusive to Super Admin. Status and permission changes
record audit events; customer suspension invalidates customer sessions, while
business suspension restricts that registration and preserves its records.

### Business catalogue and plan configuration

The admin portal's Business catalogue contains business features and action
identifiers, plus quota definitions. Subscription plans are reusable templates
with INR prices, billing intervals, grants and explicit quota values. A blank
quota means unlimited; zero means zero allowance. Starter and Professional
are initial inactive examples pending pricing decisions.

On a business's Manage plan page, assign a template, then save optional
business-specific permission and quota overrides. Create custom plan starts
with the business's effective configuration and creates and assigns a new
active template in one transaction. Template changes update the
materialized business configurations in a transaction, preserving the stored
overrides. Manual template assignments also preserve overrides. Approving a
customer-requested plan change resets the previous business-specific overrides
so the newly approved plan's permissions and limits apply. Administrators can
also reset a single customized business to its assigned template from its
Manage plan page. Existing businesses remain unassigned until an administrator
chooses a plan. Usage counters and plan limits are enforced for customer
actions. Downgrades preserve existing records and block new actions that exceed
the new plan. Paid plans are activated after an administrator verifies the UPI
payment and records its reference, amount and paid-through date. Recurring
plans enter a 10-day grace period after that date, then become view/export-only;
past-due status does not delete data. Refund records do not automatically
change access.
