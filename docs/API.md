# REST API

The browser uses the same-origin /api prefix. JSON requests use application/json. Resume uploads use multipart data. Success uses 200 or 201, partial CSV import uses 207, and successful deletion and logout use 204.

~~~json
{"error":{"code":"NOT_FOUND","message":"This record could not be found."}}
~~~

Requests return 400 for invalid input, 401 for expired or missing sessions, 403 for insufficient permissions or a disallowed origin, 404 for inaccessible resources, 409 for conflicts, 413 for size limits, 415 for invalid types, 422 for unreadable content, 429 for throttling, or 503 for service failure.

## Session and health

| Method and path | Contract |
| --- | --- |
| GET **/api/health** | Database, model and dictionary readiness. HTTP 503 when the database is unavailable. |
| POST **/api/auth/register** | {name,email,password} returns {user} and HttpOnly session cookie. Email is normalized. Password lengths are 8 characters minimum and 72 UTF-8 bytes maximum. |
| POST **/api/auth/login** | {email,password} returns the user and session cookie. |
| GET **/api/auth/me** | Current account identity and role from the database. |
| POST **/api/auth/logout** | Clears the browser cookie. JWTs expire after two hours. Disabling or promoting an account invalidates earlier session versions. |

## Resumes and descriptions

| Method and path | Contract |
| --- | --- |
| GET, POST **/api/resumes** | List up to 60 recent resumes. Create a blank draft with {} or the synthetic example with {demo:true}. |
| POST **/api/resumes/upload** | Form field **resume** with a PDF or DOCX. Returns source evidence, current draft, field statuses, and revision. |
| GET, PATCH, DELETE **/api/resumes/:id** | Read, correct or delete an owned resume. PATCH accepts {revision,name,email,phone,sections,layout}. Changed fields become user corrections. DELETE removes linked analyses. |
| POST **/api/resumes/:id/approve** | Approve a reviewed revision with {revision}. |
| GET **/api/resumes/:id/export** | PDF for the latest approved draft revision. |
| POST **/api/jds/analyze** | {text,title?,location?} extracts structured data without saving. Text length is 30–14,000 characters. |
| GET, POST **/api/jds** | List saved jobs or save a parsed JD with the same request. |
| GET, PATCH, DELETE **/api/jds/:id** | Read, replace or delete an owned JD. PATCH accepts the same text/title/location input. Historical analyses retain a JD evidence snapshot. |

Example draft correction

~~~json
{"revision":1,"sections":{"summary":"Built and tested accessible web forms."},"layout":"classic"}
~~~

## Matching and improvement

| Method and path | Contract |
| --- | --- |
| POST **/api/matches** | {resumeId,revision?,text,title?}, or use jdId or demoId in place of text. Returns the saved analysis ID and frozen result. |
| GET **/api/matches/:id** | Saved score, model, weights, component contributions, exact evidence and warnings. |
| GET **/api/matches/:id/recommendations** | Highlighted evidence, categorized gaps, weakly evidenced skills, related passages, learning steps, feedback and supported edits. |
| GET **/api/matches/:id/interview** | Five local rule-based questions with preparation topics. |
| GET **/api/matches/:id/report** | Private PDF from the saved snapshot. |
| GET **/api/history?page=1&limit=10** | {items,total,page,limit} sorted newest first with legacy scores included. Maximum page size is 30. |
| GET **/api/history/compare?ids=first,second** | Two owned snapshots. A score difference is available for compatible methods with present scores. |
| DELETE **/api/history/:id** | Delete an analysis and its report. |
| GET **/api/dashboard** | Owned counts, recent records, compatible trends, evidence-backed skills and demo job links. |
| GET **/api/demo** | Bundled synthetic resume input and backend example role. |

Example match input and abbreviated requirement

~~~json
{"resumeId":"67b25d76d8599061cc9c2c08","revision":1,"title":"Backend Engineer","text":"Required: Node.js or Java. Build reliable HTTP services."}
~~~

~~~json
{"id":"java|node.js","options":["java","node.js"],"priority":"required","status":"not-evidenced","matchedOptions":[],"jd":[{"text":"Node.js or Java.","line":1}],"resume":[]}
~~~

## Catalog and administration

| Method and path | Contract |
| --- | --- |
| GET **/api/catalog** | Synthetic demo listings plus the caller's manual and CSV listings. |
| POST **/api/catalog/manual** | {title,text,location?} creates a private listing. |
| POST **/api/catalog/import** | {csv} with title, description, and optional location columns. Up to 50 rows and 100,000 characters. Valid rows persist. Row errors identify the ending source line. |
| POST **/api/catalog/rank** | {resumeId,filters:{search?,location?,source?}}. Source can be demo or private. Ranks at most 32 filtered listings and returns total and ranked counts. |
| GET **/api/skills** | Public canonical dictionary. |
| POST **/api/skills** | Admin upsert with {name,synonyms,category}. Aliases are literal. |
| POST **/api/skills/refresh**, DELETE **/api/skills/:id** | Admin cache refresh and dictionary deletion. |
| GET **/api/admin/users?page=1** | Paginated account metadata. |
| PATCH **/api/admin/users/:id** | Candidate account access with {disabled:true/false}. |
| GET, PUT **/api/admin/configuration** | Read defaults/current settings or replace {weights}. Six integer weights must sum to 100. |
| GET **/api/admin/analytics** | Account and resume totals and analysis counts by mode. |

React callers now use the upgraded contracts. The aliases /parse-resume, /score-match, /suggest and /tailor-resume accept the upgraded inputs. Matching requires an owned resume ID, suggestions require a saved match ID, and resume export requires approval. Historical scores keep the Legacy keyword match label. Existing bearer-token clients need to sign in again. The environment-credential admin login path returns 410.
