# Verification record

The native application ran on December 10, 2026, in a Linux x64 Cloud workspace with Node.js 24.22.3, Python 3.12.14, MongoDB 8.0.16, and headless Chromium. The app used a local Python service with the pinned ONNX model. No optional provider key was used.

## Executed checks

| Check | Observed outcome |
| --- | --- |
| Client lint and production build | Passed. React bundle served through Express on the same origin as /api. |
| Node tests against real MongoDB | 8 passed in hybrid mode, 8 in TF-IDF fallback with MiniLM disabled, and 8 in canonical fallback with the NLP service unreachable. Includes dictionary, extraction, dates, contribution math, auth, resource ownership, admin operations, uploads, and deletion. |
| Python tests | 4 passed, including real CPU inference, normalization, long-input windows, TF-IDF ranking, and cache eviction. Local model files matched the two pinned SHA-256 checksums. |
| Browser journey | Passed with a new synthetic account. Registered, uploaded and inspected PDF and DOCX resumes, parsed a JD, inspected an evidenced score and Node.js gap, used the roadmap and interview view, ranked/filtered jobs, imported and removed private listings, edited/approved a resume, downloaded both PDFs, reloaded and compared analyses, and deleted owned data. |
| Export inspection | Poppler extracted the updated summary and name from the candidate PDF. It contained no private recommendation headings or missing-skill coaching. The private PDF contained the scoring details, Node.js gap and improvement advice. |
| Browser responsive and accessibility checks | Desktop at 1440×1040 and narrow analyzer at 390×844. Three axe scans passed across the fresh dashboard, match detail, and narrow analyzer. No uncaught browser errors or HTTP 5xx were seen in the journey. |
| Legacy history | A synthetic legacy record appeared with its original 72% score and “Legacy keyword match” label. Opened and deleted it through the UI. |
| Admin and data isolation | A real API test exercised candidate/admin separation, alias propagation after edits, score configuration validation, session revocation, and private cross-account read/update/delete/export/rank boundaries. |
| Production npm dependency audits | Client and server both reported zero known production dependency vulnerabilities in the audit run. |
| Evaluation | Executed canonical keyword, TF-IDF cosine and hybrid methods over 28 synthetic judgments and saved the results. See [evaluation methodology and numbers](SCORING_AND_EVALUATION.md). |

## Screenshots

| Screen | Capture |
| --- | --- |
| Dashboard with real synthetic-account history | [Dashboard](screenshots/dashboard.png) |
| Hybrid compatibility score and priority evidence | [Match detail](screenshots/match-detail.png) |
| Synthetic listings ranked against the sample resume | [Job explorer](screenshots/job-explorer.png) |
| Editor with approved resume preview | [Resume builder](screenshots/resume-builder.png) |
| Narrow layout | [Mobile analyzer](screenshots/analyzer-mobile.png) |

## Container startup

Compose configuration validation passed for both the base and trusted-CA override. A build using the trusted CA produced API, client and NLP images. The executor reached its disk quota while Docker's VFS storage driver created the containers, before the stack could run. The project includes the Compose files and non-root model mount setup. Verify full container startup on a Docker host with space for the four images and writable layers by running **docker compose --env-file server/.env up --build -d**, then checking **http://localhost:3000/api/health**.

The failed test stack and its images were removed. MongoDB restarted using its existing native data directory. The preview again reported both database and embedding readiness. The Vite development proxy also returned the live health response through port 5173.
