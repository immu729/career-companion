# Architecture and data lifecycle

## What changed

| Area | Original source inspection | Upgrade |
| --- | --- | --- |
| Application shape | React/Vite client and Express/Mongoose backend. Startup connected to MongoDB before exposing routes. | Same main stack, reusable Express factory, independent startup, same-origin client and API, separate internal Python process. |
| Documents | Multer wrote to a relative path. The parser flattened text and returned contact details and skills. | Bounded in-memory uploads and worker isolation. PDF.js reads PDF text. Saxes and yauzl read bounded DOCX package content. Both retain text positions. PDFKit still produces PDFs. |
| Scoring | Weighted repeated dictionary mentions and trusted client-supplied parsed fields and skills. | Express re-derives evidence from an owned resume revision. Alternatives and priorities feed independent components. Results retain their model and config. |
| Auth | Candidate and admin tokens were kept separately in client storage. Admin sign-in compared environment credentials. | HttpOnly session cookie, expiring issuer/audience-scoped JWT, live database-backed roles and session versions. Account promotion is a local operator command. |
| History and exports | The latest ten analyses and a PDF that could include recommendations. | Paginated legacy and new history, frozen snapshots, comparable results, and separate candidate-approved resume and private analysis PDFs. |

The original column is based on source and manifest inspection. The uploaded archive contained 34 files and omitted Git metadata, .env files, and historical uploads. See the running upgrade checks in [Verification](VERIFICATION.md).

## Components

~~~mermaid
flowchart LR
    UI[React and Vite client] -->|Same-origin REST and session cookie| API[Express API]
    API -->|Owned records and indexes| DB[(MongoDB via Mongoose)]
    API -->|Bounded document buffer| Doc[PDF and DOCX parser worker]
    Doc -->|Text, sections and locations| API
    API -->|Minimized passages and cache keys| NLP[Internal FastAPI service]
    NLP -->|TF-IDF or CPU inference| Model[MiniLM ONNX and tokenizer on disk]
    NLP -->|Versioned similarity and passage indices| API
    API -->|Selectable resume and private report PDFs| UI
~~~

~~~mermaid
flowchart TD
    A[PDF or DOCX] --> B[Validate format and limits]
    B --> C[Extract lines and section evidence]
    C --> D[Owner reviews saved resume revision]
    E[Pasted JD, demo role or private job] --> F[Extract requirements, alternatives and priority]
    D --> G[Canonical evidence coverage]
    F --> G
    D --> H[Select deduplicated passages and remove identity cues]
    F --> H
    H --> I[MiniLM or TF-IDF similarities]
    G --> J[Apply criterion-specific weights]
    I --> J
    J --> K[Save results, provenance, gaps and recommendations]
~~~

The API owns candidate documents, accounts, permissions, exact skill evidence, exports, and result storage. Python receives bounded, filtered candidate and job passages and has no database credentials. Model preparation downloads pinned public artifacts. Runtime inference reads the cached files locally.

## Collections and ownership

| Model | Fields and lifecycle | Important indexes |
| --- | --- | --- |
| User | Normalized email, password hash excluded by default, role, disabled flag, session version and creation timestamp. Old records acquire candidate defaults. | Unique normalized email |
| Skill | Existing canonical Mongo ID and name, aliases, category, and historical literal guards. The cache refreshes on administrator mutations. | Unique canonical name |
| Resume | Owner, filename, original section lines, outline, field states, warnings, editable draft, revision and approved revision. | Owner and update time |
| JobDescription | Owner, source kind, title, location, source text and extracted requirements. Demo jobs live outside the collection. | Owner, source and creation time |
| History | Owner, optional resume and JD IDs, resume revision, creation time, exact and rounded score, mode, model revision, weights, evidence, gaps and next actions. Original legacy fields are retained. | Owner, creation and ID. Owner and resume ID. |
| Configuration | Single scoring-weight configuration. New analyses embed a copy. | Fixed ID |

MongoDB stores text and source evidence. Binary uploads are held in bounded memory and released after worker termination. A signed-in user who supplies another owner's resource ID receives 404. Admin routes publish account metadata and aggregate counts and have no candidate document endpoint.

## Retention and deletion

Records persist until their owner deletes them. Deleting an analysis removes its report. Deleting a resume removes the draft, original extraction and analyses linked by resume ID. Legacy records lack this linkage and remain individually deletable. A resume deletion marks the record first and hides it during cleanup. A request can retry cleanup while the marked record exists. A match in flight checks that its resume still exists before returning.

Deleting a saved JD removes its record and evicts in-process target vectors. Saved analyses keep their own JD evidence snapshots. Users can delete those snapshots in History. Job text changes produce a different cache hash. Private persisted jobs and demo jobs may use the target cache for 15 minutes. Candidate vectors and one-off pasted text are not cached. The process discards cache contents on restart.

Legacy analyses remain readable without migration. New results store their mode, model revision and weights. Trends and score differences require the same version, mode, model revision and weights. Admin edits and subsequent seeds leave saved results intact.

## Operational boundaries

The API limits uploads to 5 MB, PDFs to 20 pages, extracted text to 35,000 characters, and DOCX package expansion and entry counts. Login and analysis use per-process rate limits. Parser workers time out after eight seconds with at most three concurrent workers. The API bounds NLP calls to nine seconds and Python allows two simultaneous comparisons.

Scoring removes contact details and detectable protected-characteristic clauses. Rule-based filtering cannot catch every identity reference in free text. Resume exports use single-column selectable PDF text and standard Latin-script fonts. Multilingual font embedding, multi-column reconstruction, OCR, and independent relevance labeling are future work.
