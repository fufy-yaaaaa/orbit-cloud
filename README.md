# Orbit Cloud — Netlify + GitHub + KaggleUI

This repository contains a static frontend and Netlify Functions. GitHub stores source code; it is not a continuously running application server. Netlify hosts the website and short-lived API functions. KaggleUI runs inside a Kaggle Notebook and provides the Heavy-AI API while that notebook session is active.

## Project structure

```text
orbit-cloud/
├── public/
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── netlify/
│   ├── functions/
│   │   ├── auth.mjs
│   │   ├── status.mjs
│   │   ├── quick-ai.mjs
│   │   ├── models.mjs
│   │   ├── nvidia-model-check.mjs
│   │   ├── nvidia-model-check-background.mjs
│   │   ├── heavy-ai.mjs
│   │   ├── wake.mjs
│   │   └── files.mjs
│   └── lib/
│       ├── _shared.mjs
│       └── nvidia-models.mjs
├── kaggle/
│   └── setup.py
├── netlify.toml
├── package.json
├── .env.example
└── .gitignore
```

## Deploy with Netlify

1. Push this repository to GitHub. Keep it private if it contains project-specific configuration.
2. In Netlify, choose **Add new site → Import an existing project** and select the GitHub repository.
3. Set the build command to empty (or leave it unset) and the publish directory to `public`. `netlify.toml` already declares both the publish and functions directories.
4. Deploy the site.
5. In **Site configuration → Environment variables**, add the secrets below. Set their scope to Functions and trigger a new deploy after changing values.

### Required Netlify environment variables

- `ADMIN_PASSWORD`: a long, unique admin password.
- `SESSION_SECRET`: at least 32 random characters. Generate one locally with `python -c "import secrets; print(secrets.token_urlsafe(48))"`.

### Optional environment variables

- `NVIDIA_API_KEY`: required for Quick AI; API key from NVIDIA Build / NIM.
- `NVIDIA_MODEL`: optional fallback only; normal model selection uses the verified daily model cache.
- `KAGGLEUI_BASE_URL`: the HTTPS base URL printed by KaggleUI, without a trailing slash.
- `KAGGLEUI_API_KEY`: API key printed by KaggleUI (not the browser admin token).
- `KAGGLE_NOTEBOOK_URL`: URL of your Kaggle Notebook.

Never put any of these values in `public/`, frontend JavaScript, GitHub commits, screenshots, or chat messages. Set them in Netlify's environment-variable UI only.

## API routes

- `GET /api/auth` — check whether the browser session is authenticated.
- `POST /api/auth` — login with `{ "password": "..." }`.
- `DELETE /api/auth` — logout.
- `GET /api/status` — check configured services and KaggleUI API availability.
- `GET /api/models` — returns only models that passed the last real NVIDIA chat-completion test.
- `nvidia-model-check` — Netlify Scheduled Function, runs daily at 03:17 UTC and starts the background verifier.
- `nvidia-model-check-background` — checks candidate models against NVIDIA and stores successful models in Netlify Blobs.
- `POST /api/quick-ai` — NVIDIA NIM chat; body: `{ "model":"provider/model-id", "messages": [{"role":"user","content":"Hi"}] }`.
- `GET /api/heavy-ai` — lists models exposed by the active KaggleUI instance.\n- `POST /api/heavy-ai` — KaggleUI chat; body has the same `messages` array and optional `model`. Temporary upstream failures are retried.
- `POST /api/wake` — returns the Kaggle Notebook link and explains that manual notebook execution is required.
- `/api/files` — deliberately returns HTTP 501 until a separate MTProto storage bridge and metadata index are implemented.

## KaggleUI setup

1. Open the Kaggle Notebook linked in `KAGGLE_NOTEBOOK_URL` (or create one).
2. In Notebook **Session options**, enable Internet and select an available GPU accelerator if your account has one.
3. Open `kaggle/setup.py`, copy its complete contents into a notebook cell and run it.
4. KaggleUI prints a panel URL and separate credentials. Copy the panel's API base URL and API key into Netlify as `KAGGLEUI_BASE_URL` and `KAGGLEUI_API_KEY`.
5. Redeploy the Netlify site after setting environment variables. Keep the Kaggle session alive while using Heavy AI.

KaggleUI's tunnel URL may change when the session restarts. Update `KAGGLEUI_BASE_URL` in Netlify whenever it changes. Kaggle notebook execution cannot be reliably started or stopped by a normal Netlify Function; `/api/wake` therefore provides a manual-start workflow instead of pretending that a remote start API exists.

## Current limitations

- KaggleUI runs only while its Kaggle notebook session is active. Kaggle has quotas and session limits; this is not guaranteed 24/7 compute.
- Quick AI uses only models that passed a real `POST /v1/chat/completions` test with your NVIDIA API key. A daily Netlify Scheduled Function starts a background check and persists results in Netlify Blobs. The first check must be started once manually in Netlify Functions after the first deploy. The scheduled check runs daily at 03:17 UTC. The probe sends a tiny prompt with a maximum of two output tokens per candidate; NVIDIA may count these probes against API rate limits or quotas. Availability, model names, token limits and pricing/free quotas depend on the NVIDIA account and model.
- The Telegram file-manager route is intentionally disabled. A reliable Telegram MTProto file manager needs a dedicated bridge/session and metadata index. Telegram is not unlimited storage, and a bot-based approach has different file-size and history limitations.
- Basic in-memory rate limiting is not durable across serverless instances. Add a shared rate-limit store before exposing this publicly.
- The single-admin password model is suitable only for a private personal tool, not a public multi-user service.

## NVIDIA daily model verification

The scheduled function runs daily at 03:17 UTC. Netlify Scheduled Functions are available on all plans and run in UTC. The scheduled function triggers a protected Background Function; `SESSION_SECRET` is used as the internal trigger secret, so no additional secret is required. The background function tests each candidate with a tiny real chat request and stores only successful model IDs in Netlify Blobs. The dashboard dropdown reads only this verified cache. After the first deployment, open Netlify **Functions**, select `nvidia-model-check`, and use **Run now** once to create the initial cache. The background function may take a few minutes depending on NVIDIA response times and model count. Check its logs if no models appear.

## Local testing

Install Node.js LTS and Netlify CLI, then run:

```bash
npm install -g netlify-cli
netlify dev
```

Set environment variables in the local Netlify CLI environment (for example via a local `.env` file, which is ignored by Git). Do not commit `.env`.
