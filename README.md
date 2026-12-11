# Career Companion

A candidate workspace for structured resume extraction, explainable job matching, local semantic ranking, and resume improvement. Compatibility is an evidence-based estimate for the supplied role. The bundled job listings and example documents are synthetic.

## Start locally

Use Node.js 24, npm, Python 3.12, and MongoDB 8.0. Run the commands below from the project root. The first dependency install and model preparation require network access. The running application uses local MongoDB and the cached model, with no paid API key.

1. Start MongoDB 8. With Docker, a loopback-only development instance is enough.

   ~~~sh
   docker run -d --name career-companion-mongo \
     -p 127.0.0.1:27017:27017 \
     -v career_companion_mongo:/data/db mongo:8.0
   ~~~

   If this container already exists, start it with **docker start career-companion-mongo**.

2. Install dependencies and generate a session signing secret. Keep any existing server/.env and use server/.env.example to review the supported settings.

   ~~~sh
   npm ci --prefix server
   npm ci --prefix client
   python3.12 -m venv .venv
   .venv/bin/python -m pip install -r nlp_service/requirements.txt
   if [ ! -e server/.env ]; then
     (umask 077; cp server/.env.example server/.env; printf '\nJWT_SECRET=%s\n' "$(openssl rand -hex 32)" >> server/.env)
   fi
   npm run seed --prefix server
   .venv/bin/python -m nlp_service.prepare_model
   npm run build --prefix client
   ~~~

   The skill seed inserts missing canonical records and preserves administrator edits. The seven demo jobs come from a checked-in fixture with stable IDs and require no database inserts.

3. Start NLP and Express in two terminals at the project root.

   ~~~sh
   .venv/bin/python -m uvicorn nlp_service.app.main:app --host 127.0.0.1 --port 8009 --no-access-log
   ~~~

   ~~~sh
   npm start --prefix server
   ~~~

   Open **http://localhost:5050**. Express serves the built client and /api on the same origin. For frontend development, run **npm run dev --prefix client** and open the URL reported by Vite. Its /api requests proxy to port 5050.

### Local Docker Compose

Prepare the model as above or start with an empty .model-cache directory to use TF-IDF. Compose isolates MongoDB and NLP from the host. The browser-facing service binds to loopback on port 3000.

~~~sh
mkdir -p .model-cache
chmod 755 .model-cache
docker compose --env-file server/.env up --build -d
curl -fsS http://localhost:3000/api/health
~~~

Open **http://localhost:3000**. Set UI_PORT when starting Compose to use a different host port. Stop containers with **docker compose --env-file server/.env down**. The named MongoDB volume persists across ordinary shutdowns.

If a trusted corporate HTTPS proxy intercepts package registry traffic during builds, supply its CA bundle as a BuildKit secret.

~~~sh
BUILD_CA_FILE=/path/to/trusted-ca-bundle.crt docker compose \
  --env-file server/.env -f compose.yaml -f deployment/compose.proxy.yaml up --build -d
~~~

The CA is available during dependency installation and is excluded from the final image.

### Administration

Register the intended account through the UI, promote it from the project root, and sign in again. Open **Administration** to manage the dictionary, disable candidate accounts, configure weights, or view aggregate counts. There is no default admin credential.

~~~sh
npm run promote-admin --prefix server -- admin@example.test
~~~

For Compose, run **docker compose --env-file server/.env exec api node server/seed/promoteAdmin.js admin@example.test**.

## Five-minute demo

1. Create a fresh account and open **Resume analyzer**. Upload **evaluation/fixtures/kai-sen-resume.pdf** or the DOCX version. **Load synthetic example** prefills the same profile and a demo role.
2. Open **Inspect evidence and field status** to see source lines and employment dates. If you uploaded the file, paste the backend description from **evaluation/fixtures/catalog.json**. Review requirements, save the description, and calculate compatibility.
3. Open Node.js under **Priority gaps**. Compare it with the related JavaScript backend passage and inspect component contributions. Open **Skill roadmap** to see an evidence-backed edit and a separate learn-first action.
4. In **Job explorer**, select Kai Sen and rank the catalog. Filter by location or source. In **Resume builder**, edit the summary, save, approve, and export. Download the private report from the match detail.
5. Run a second match for the frontend role. In **History**, compare the two and reload to demonstrate persistence. Delete the synthetic resume to check that its linked analyses are removed.

## Tests and evaluation

~~~sh
node evaluation/generate-fixtures.cjs
TEST_MONGO_URI=mongodb://127.0.0.1:27017 npm test --prefix server
.venv/bin/python -m unittest discover -s nlp_service/tests -v
npm run lint --prefix client
npm run build --prefix client
node evaluation/run.cjs
~~~

The API suite creates and removes a uniquely named test database. Without TEST_MONGO_URI it explicitly skips the integration test. The Python suite skips real inference if the model cache is missing. The evaluator records unverified methods when the requested NLP mode cannot run.

For the browser journey, run **cd client && npx playwright install chromium**, or supply an installed Chromium via CHROMIUM_PATH. Install Poppler's pdftotext to verify the actual downloads. Set **BROWSER_BASE_URL=http://127.0.0.1:5050** for the native app, then run **npm run test:browser --prefix client**. The script creates a synthetic account, captures screenshots, checks accessibility on selected surfaces, and deletes the documents and matches it creates. Set BROWSER_TEST_MONGO_URI to the running app’s local test database URI to exercise the legacy fixture in the browser.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Express refuses startup | Set a unique JWT_SECRET of at least 32 characters and check that MONGO_URI reaches MongoDB. |
| Health says embeddingReady is false | Run **.venv/bin/python -m nlp_service.prepare_model** and restart NLP. Set MODEL_DIR in both commands for a custom cache. |
| Analysis shows TF-IDF or keywords | Read the fallback reason in the result. Verify port 8009 and NLP_URL if the NLP service is unreachable. Re-run the analysis after recovery to save a new result. |
| Upload reports no selectable text | Run OCR locally and upload a searchable PDF, or upload a text-based DOCX. |
| Edits require a reload | Another edit changed the resume revision. Reload before saving. |
| Session cookie is absent | Serve the app and API on the same origin. Set COOKIE_SECURE to true for HTTPS. Match TRUST_PROXY to the actual proxy hops. |

## Documentation

- [Architecture and data lifecycle](docs/ARCHITECTURE.md)
- [REST contract and sample requests](docs/API.md)
- [Scoring and results](docs/SCORING_AND_EVALUATION.md)
- [Observed verification](docs/VERIFICATION.md)
- [Screenshots from the running app](docs/screenshots/)
- [Interview guide](INTERVIEW_GUIDE.md)
- [Project explanation](PROJECT_EXPLANATION.md)
- [Changelog](CHANGELOG.md)
