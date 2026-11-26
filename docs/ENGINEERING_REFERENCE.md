# Hustlrzz engineering reference

[Back to the project overview](../README.md)

## Designed for reliable AI practice

| Layer | Production approach |
| --- | --- |
| **Interface** | Next.js 16, TypeScript, Tailwind, accessible responsive UI with light, dark, and system themes |
| **Live service** | Python FastAPI and WebSockets |
| **AI resilience** | Free-tier providers only by default (Groq, then Gemini). Each provider is attempted once, then the request fails loudly rather than falling through into a paid provider. Paid providers are unreachable unless a user supplies a key or `AI_PROVIDER_ALLOW_PAID=1` |
| **Data & identity** | Supabase Auth + PostgreSQL with Row-Level Security |
| **Voice & camera** | Browser-native Web Speech and in-browser MediaPipe |
| **Deployment** | Vercel frontend + Render API (Docker, free tier) |

## Retrieval-Augmented Generation (RAG)

RAG is implemented as an optional, safe enhancement — it never blocks an
interview if embeddings or the knowledge database are unavailable.

1. Candidate-owned material (resume, portfolio notes, practice notes, or prior
   reports) is validated, chunked, embedded with Gemini, and stored in
   Supabase pgvector.
2. Every query is filtered by `user_id` at the API and database levels.
3. During a live interview, the three most relevant **source-labelled** chunks
   can ground a follow-up question or feedback without inventing experience.
4. Final reports can be indexed to make future practice sessions progressively
   more useful.

## Bring your own key (BYOK)

Interview preparation costs several LLM calls per run. On a shared free tier those
calls are rate-limited, so HUSTLRZZ lets a user attach their own provider key.

- A user's key is stored per provider in `user_ai_keys` as **AES-256-GCM**
  ciphertext. The provider name and the owning user id are bound in as additional
  authenticated data, so a ciphertext cannot be replayed under a different provider
  or a different user.
- The master key is `AI_KEYS_ENCRYPTION_KEY`. **There is deliberately no default.**
  When it is absent the keyring is disabled, the key routes return 503, and nothing
  is stored — a misconfigured deployment holds no keys rather than plaintext ones.
- The API never returns key material. Responses carry only the provider and the last
  four characters, and a middleware releases the decrypted value once the response
  has been produced.
- Without a user key, only providers with a usable free tier are reachable. A
  rate-limited free tier therefore cannot silently fall through into a paid
  provider — which is what previously turned a free-tier 429 into a bill.

**Limitation, stated plainly:** a server-side BYOK means this backend can decrypt
user keys while handling a request. That is inherent to proxying. Being structurally
unable to read them would require calling the provider from the browser, which is a
substantially larger change.

## Your data: export and deletion

GDPR and CCPA give users the right to take their data and to have it erased. Both
are implemented rather than handled by hand on request.

**Export** — `GET /account/export` returns every row this account holds across
thirteen tables as JSON, downloaded as a file. Stored provider keys are reported as
a hint rather than their ciphertext: the caller cannot decrypt the blob, and
shipping it in a JSON response would only expose ciphertext to anything
intercepting the download.

**Deletion** — `DELETE /account` clears thirteen user-scoped tables plus this user's
rate-limit keys, then removes the Supabase login. Three properties make it safe to
expose:

- **The login is deleted last, and only if every table succeeded.** If any table
  fails, the login survives so the caller can retry, rather than being locked out of
  data that is still there. The response names exactly what cleared and what did not.
- **Every table is attempted even after one fails**, so a partial erasure is
  reported rather than silently partial.
- **`company_intelligence` is never touched.** It is shared company research keyed
  by company, not by user; erasing it would destroy data belonging to every other
  account.

Both are rate limited (5 exports and 3 deletions per hour), the delete requires the
caller to type `DELETE`, and every erasure is written to the audit log as an id and
row counts only — never personal data.

**Backup caveat, stated plainly:** this erases rows from the live database. Rows
already captured in a database backup or a WAL snapshot are outside the reach of any
application-level delete, so "deleted" means "no longer in the live system".

## Built-in safeguards

- Candidate data is protected by Supabase Row-Level Security.
- The service-role key stays backend-only.
- Camera analysis stays in the browser; the app does not upload video frames.
- Source-aware web research is time-bounded, ignores instructions found in source snippets, and falls back to a labelled built-in profile when unavailable.
- Timeouts and non-fatal RAG failures keep preparation and interviews responsive.
- Paid AI providers are unreachable without a user key or an explicit operator opt-in.
- Stored user keys are encrypted at rest, are never returned by the API, and are bound
  to their provider and owning user.
- Stored user keys are never returned by any endpoint, including the account export.
- Account deletion is rate limited, requires explicit confirmation, deletes the login
  last, and reports per-table results.
- `GET /health` reports API liveness and whether AI/database credentials are configured; it does not call a model or database. `GET /ready` performs a cached, zero-row database query and returns HTTP 503 when Supabase is unreachable. Verify sign-in and a real AI request separately before a demo.

---

## Deployment checklist

- **Supabase:** fresh installs use `supabase/schema.sql`; existing installs
  apply every migration in `supabase/migrations/` in order. The migration set
  includes Resume Analyzer, company intelligence + assessment rounds, workflow
  interview context, report feedback, privacy-safe analytics, spaced-repetition
  drills, interview intensity, practice-feedback ownership, and `user_ai_keys` for
  bring-your-own-key. Never expose `SUPABASE_SERVICE_ROLE_KEY` in frontend variables.
- **Vercel:** set the project root to `frontend`; configure
  `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and
  `NEXT_PUBLIC_API_URL` for Preview and Production.
- **Render:** apply `render.yaml` (Docker, free tier, `/health` check); fill `GROQ_API_KEY`, `GEMINI_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` once in the dashboard; add permitted custom origins to `CORS_ORIGINS`.
  Set `ENABLE_WEB_SEARCH=true` for on-demand company intelligence (enabled by
  default in new deployments). `WEB_SEARCH_TIMEOUT_SECONDS=15` keeps broad web
  research bounded and lets preparation fall back safely when sources are slow.
  - **Bring your own key:** apply the `user_ai_keys` migration, then set
    `AI_KEYS_ENCRYPTION_KEY` to a 32-byte URL-safe base64 value. Generate one with
    `python3 -c "import base64,os;print(base64.urlsafe_b64encode(os.urandom(32)).decode())"`.
    **Store it somewhere durable** — it is the only thing that can decrypt stored
    user keys, and it cannot be recovered. With it unset, BYOK stays disabled and the
    key routes return 503. Both steps are optional; without them the shared free tier
    is used and nothing is stored.
  - `AI_PROVIDER_ALLOW_PAID=1` re-enables paid providers (OpenAI, OpenRouter) for
    **all** users. Unset by default. Prefer BYOK, which is per-user and metered
    against the user's own quota.
  - `AI_DAILY_RUN_CAP` bounds runs per user per UTC day and is `0` (off) by default.
    It is not applied to a caller using their own key, since that quota is theirs.
- **Google sign-in:** enable the Google provider and register the production
  callback URLs by following [the Google authentication setup](GOOGLE_AUTH_SETUP.md).
- **RAG:** configure `GEMINI_API_KEY` to enable embeddings. The app remains
  fully usable if candidate knowledge retrieval is unavailable.
- **Error monitoring (optional):** set `SENTRY_DSN` on Render and
  `NEXT_PUBLIC_SENTRY_DSN` on Vercel to a [sentry.io](https://sentry.io) DSN.
  Both apps run fine without it. Leaving either unset disables reporting there.
- **Resume Analyzer:** apply the Resume Analyzer migration before deploying.
  It enforces a row-locked daily quota in Asia/Kolkata and stores structured
  results only; raw resume files and extracted text are not persisted.

## Key API routes

| Route | Purpose |
| --- | --- |
| `POST /workflows/start` | Resume + JD → tailored interview pack (+ auto-refreshed company intelligence fed into RAG) |
| `POST /interviews/start` | Create a mock interview with a selected round, persona, and intensity |
| `WS /ws/{session_id}` | Exchange live interview turns and receive the coaching report |
| `POST /interviews/retry` | Compare an original answer with a revised attempt |
| `GET /workflows`, `GET /interviews` | Candidate history |
| `GET /companies/{name}/intelligence` | Auto-updating company hiring intelligence (rounds, patterns, difficulty) |
| `POST /assessment/start` | Timed multi-round screening battery (aptitude → technical → judgment) |
| `POST /assessment/attempts/{id}/submit` | Server-side graded round submission and final readiness report |
| `POST /coaching/analyze` | JD-versus-resume analysis |
| `POST /coaching/salary` | Salary negotiation coaching |
| `POST /coaching/practice` | Typed/voice rehearsal → combined content and delivery coaching |
| `POST /coaching/practice/turn` | Secure multi-turn coaching follow-up or objection |
| `POST /coaching/explain` | Learn mode: why a model answer works (standard or ELI5) |
| `GET /memory/drills` | Due spaced-repetition drills from your weak areas |
| `GET /knowledge/status`, `POST /knowledge/documents`, `POST /knowledge/search` | Candidate-owned RAG knowledge |
| `POST /resume-analyzer/analyze`, `GET /resume-analyzer/usage` | In-memory PDF/DOCX analysis with quota and history |
| `GET /ai/quota` | Shared free-tier quota, BYOK availability, and enabled providers |
| `GET /account/export` | Everything this account stores, as JSON, owner-scoped |
| `DELETE /account` | Irreversibly erase the account. Requires `{"confirm": "DELETE"}`; data first, login last |
| `GET /ai/keys` | List the caller's own provider keys (hints only, never key material) |
| `PUT /ai/keys` | Store or replace one key; takes `{"provider": "...", "api_key": "..."}` in the body |
| `DELETE /ai/keys/{provider_name}` | Remove one stored key |
