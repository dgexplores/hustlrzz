<h1 align="center">Hustlrzz</h1>

## Get a follow-up about your own answer

[**Start a live AI interview**](https://dgexplores.github.io/hustlrzz/) · [Watch the 36-second rule-based exercise](https://dgexplores.github.io/hustlrzz/demo.mp4) · [Source](interviewer-demo/)

Choose **Software engineer** or **Product manager**, type a short answer in English and select **Get AI feedback**. Try describing a slow checkout you fixed. Qwen reads your answer, suggests a specific improvement and asks a follow-up. Answer twice more, then open **Review this round** to revisit the conversation.

**Live AI** runs Qwen2.5-0.5B-Instruct (int8) in a browser worker via Transformers.js and WebAssembly. First use downloads about 512 MB of model weights plus runtime files from Hugging Face and jsDelivr. Use a recent desktop browser on Wi-Fi and allow a few minutes. Browser caches may be cleared. No account, API key or backend inference service is needed. The app keeps answers in tab memory. Avoid confidential details. This small model can misunderstand answers and invent details. Treat feedback as practice advice.

**Quick practice** uses LangGraph and keyword checks instead. Select it for a low-bandwidth device or if the AI download fails. Switching modes or roles resets the round. AI errors never silently switch you to rule-based feedback. The video shows this lighter mode. The separate full application supports résumé retrieval and voice interviews.

To rebuild from `interviewer-demo`, use Node 24 and run `npm ci && npm test && npx esbuild main.js --bundle --platform=browser --minify --outfile=app.js`. Serve the folder on localhost or HTTPS. Keep `coach.js` next to the bundle.

[![Hustlrzz sample workflow](interviewer-demo/preview.png)](https://dgexplores.github.io/hustlrzz/demo.mp4)

---


<p align="center"><strong>Real-time AI mock interviews for the role you’re applying to.</strong></p>

<p align="center">
  Bring a résumé and job description. Practice with an AI interviewer by voice or text.<br />
  Review what you said and rehearse a stronger answer.
</p>

<p align="center">
  <a href="https://hustlrzz.vercel.app"><strong>Launch the live app ↗</strong></a>
  &nbsp;·&nbsp;
  <a href="#try-a-session">Demo walkthrough</a>
  &nbsp;·&nbsp;
  <a href="#run-locally">Local setup</a>
  &nbsp;·&nbsp;
  <a href="docs/images_project/INDEX.md">Interface gallery</a>
</p>

<p align="center">
  <a href="https://github.com/dgexplores/hustlrzz/actions/workflows/ci.yml"><img src="https://github.com/dgexplores/hustlrzz/actions/workflows/ci.yml/badge.svg" alt="GitHub Actions CI" /></a>
</p>

<p align="center">
  <img src="docs/images_project/17-interview-studio-preview.png" width="960" alt="Hustlrzz studio showing the current interview question, answer composer, session timer, and transcript" />
  <br /><sub>Development preview with a sample role and transcript.</sub>
</p>

## Try without signing in

[Open the account-free practice studio](https://hustlrzz.vercel.app/sample/index.html). It uses fictional GenAI interview questions and a transparent topic-coverage checklist. It runs entirely in the browser, makes no provider call, and does not assess hiring suitability. Try an answer, view the detected and missing topics, refine it and compare attempts. The authenticated workspace below uses the actual AI and account features, and requires a healthy API and database.

## Try a session

| Step | What you do |
| :--- | :--- |
| **Prepare** | Upload a PDF or DOCX résumé, or paste your experience and a target job description. Review the question pack, skill coverage, answer guidance, and optional company research. |
| **Practice** | Choose a recruiter screen, behavioral round, technical deep dive, system design, hiring-manager interview, or mixed session. Hear and replay questions, then type or dictate an answer, review it, and send it. |
| **Improve** | Review scores and verified excerpts from your answers. Retry a question and compare the two attempts from the debrief or session history. |

The interviewer adapts its follow-ups to the role, the round, and your answers. Prepared packs can draw on curated market scenarios with their source, level, and review date. Optional camera coaching analyzes posture, gaze, and gestures in the browser without uploading video frames.

> **Hosted demo status · 26 November 2026**
>
> The public frontend and API health endpoint returned HTTP 200. The API database readiness probe returned HTTP 503. The interview updates shown here are on the development branch, and an authenticated live session is still unverified. [API health](https://hustlrzz-api.onrender.com/health) · [Database readiness](https://hustlrzz-api.onrender.com/ready)

## More ways to practice

- **Coaching Lab** for introductions, behavioral stories, leadership conversations, and salary negotiation.
- **Timed assessments** for aptitude, technical skills, and judgment.
- **Progress and due practice** for saved reports and spaced-repetition drills.
- **Candidate knowledge** for grounding follow-ups in your résumé, portfolio, notes, or past practice.

## Architecture

```mermaid
flowchart LR
    A["Prepare a role"] --> B["Generated question pack"]
    B --> C["Live voice or text interview"]
    C --> D["Scored debrief and answer retry"]
    E["Candidate knowledge · optional"] -.-> C
```

| Layer | Implementation |
| :--- | :--- |
| Web and browser tools | Next.js, TypeScript, Tailwind CSS, Web Speech, and MediaPipe |
| API and interviews | FastAPI, WebSockets, and provider routing for Gemini and Groq |
| Identity and storage | Supabase Auth, PostgreSQL with row-level security, and optional pgvector |
| Hosted services | Vercel frontend and Render API |

[Engineering reference](docs/ENGINEERING_REFERENCE.md) covers deployment, API routes, retrieval, provider keys, and account data controls.

## Run locally

Use Python 3.12, Node.js 22, a Supabase project, and a Gemini or Groq key.

1. For a fresh Supabase project, apply [the schema](supabase/schema.sql). For an existing project, apply the pending [migrations](supabase/migrations) in order.
2. From the repository root, create and configure the API environment.

   ```bash
   python3.12 -m venv .venv
   source .venv/bin/activate
   python -m pip install -r backend/requirements.txt
   cp backend/.env.example backend/.env
   ```

   Set the Supabase URL, service-role key, and AI provider key in `backend/.env`, then run:

   ```bash
   python -m uvicorn backend.app:app --reload --port 8000
   ```

3. In a second terminal, configure and start the web app.

   ```bash
   cd frontend
   npm ci
   cp .env.local.example .env.local
   ```

   Set the Supabase URL and public key in `frontend/.env.local`. Keep the service-role key in the API environment. Run `npm run dev` and open [localhost:3000](http://localhost:3000). The API reference runs at [localhost:8000/docs](http://localhost:8000/docs).

<details>
<summary>Run the test suites</summary>

```bash
python -m pip install -r backend/requirements-dev.txt
python -m pytest backend/tests
```

```bash
cd frontend
npm run lint
npx tsc --noEmit
npm test
npm run build
```

</details>

## Project resources

| Resource | Contents |
| :--- | :--- |
| [Interface gallery](docs/images_project/INDEX.md) | Screens from the hosted app |
| [Launch readiness](docs/LAUNCH_READINESS.md) | Deployment and release checks |
| [Google sign-in](docs/GOOGLE_AUTH_SETUP.md) and [email setup](docs/EMAIL_SETUP.md) | Authentication configuration |
| [Demo script](docs/DEMO_VIDEO_SCRIPT.md) and [submission pack](docs/SUBMISSION_prometheus.md) | Walkthrough and judging materials |
| [Final-year submission](project-docs/final-year-submission/) | Project report, presentation, and guide |
