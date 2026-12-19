# Client Credentials Vault

Staff at an accounting firm can open a client and keep that client's portal logins on a Credentials tab. Passwords stay masked until someone asks to reveal or copy them.

This is a take-home exercise for AccruSys. All logins in the seed data are synthetic.

## Stack

- React for the client page
- Deno for the API
- PostgreSQL for storage, migrations and seed data

The React app talks to the Deno API in `server/`. The API checks the signed-in staff member on every request, encrypts passwords before they are written to Postgres, and never returns a password from the list endpoint.

## Prerequisites

- Node.js 20+
- Deno 2+
- A PostgreSQL database. This project is set up for Neon.

On Windows, the npm scripts look for Deno on PATH and in `%USERPROFILE%\.deno\bin`. If `deno` itself is not recognized, open a new terminal or use the npm scripts.

## Environment variables

Copy `.env.example` to `.env.local` and fill in:

| Name | Used for |
| --- | --- |
| `DATABASE_URL` | Pooled Neon connection used by the API |
| `DATABASE_URL_UNPOOLED` | Direct Neon connection used by migrations and seed |
| `CREDENTIALS_ENCRYPTION_KEY` | 32-byte key, base64 encoded |
| `SESSION_SECRET` | Signs the demo session cookie |
| `PORT` | API port, default `8000` |

Create an encryption key with:

```bash
deno eval "console.log(btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))))"
```

## Local setup

```bash
npm install
npm run db:setup
npm run dev
```

`npm run dev` starts the Deno API on port 8000 and the React app on port 5173.

For a production-style local run:

```bash
npm run build
npm start
```

Then open `http://localhost:8000`.

## Demo identities

There is no password login in this exercise. The API uses a server-side demo identity stored in an HttpOnly cookie.

On the first screen, pick one of these staff members:

| Staff | Email | Firm | Access |
| --- | --- | --- | --- |
| Sairam | sairam@gmail.com | Ivory Ledger LLP | Can manage Harbor Textiles and Lotus Foods |
| Rambabu | rambabu@gmail.com | Ivory Ledger LLP | Same firm, but credential access is turned off |
| Varun | varun@gmail.com | Northline Associates | Can manage Cedar Mills only |

Sairam cannot open Cedar Mills credentials. Varun cannot open Harbor Textiles credentials. The Gmail addresses are demo contacts only.

## Tests

```bash
npm test
```

The API tests need `DATABASE_URL`, the encryption key, and seeded data.

The checks cover:

- list responses do not include passwords
- a request for another firm's credential is denied
- staff cannot create, update, or delete another firm's credentials
- an authorized reveal returns the password
- create responses return a summary without the password
- a pending reveal is ignored after the client changes
- a revealed password is hidden after 30 seconds and when the client changes

## Vercel

Live demo: https://cred-vault-liard.vercel.app

The live demo uses the same request handlers. Vercel runs them on Node because that is the official function runtime there. Local `npm run dev` and `npm start` still use Deno.

Set these environment variables on the Vercel project:

- `DATABASE_URL`
- `CREDENTIALS_ENCRYPTION_KEY`
- `SESSION_SECRET`

The database still needs the migration and seed from `npm run db:setup`.

## Assumptions

- Demo identity selection is enough for this exercise. A real product would use the firm's normal sign-in.
- Lotus Foods is seeded with no credentials so the empty state is easy to review.
- If an edit is saved with a blank password, the existing password is kept.
- Reveal lasts up to 30 seconds. Copy does not have to unmask the row.
- The Vercel deployment reuses the Deno handlers on Node. The repository API for local review is Deno.

## Unfinished work

- No production sign-in or password reset
- No audit log of who revealed a password
- Encryption key rotation is not implemented
