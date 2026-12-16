# AI Document Assistant (RAG)

Upload a PDF, ask questions in plain English, and get answers that **cite the exact pages** they came from, with the source passages highlighted so you can verify them.

<!-- TODO: replace with your own screenshots (put images in docs/screenshots/) -->
<!-- ![Chat with page citations](docs/screenshots/chat.png) -->
<!-- Demo video: https://... -->

Most "chat with your PDF" demos just call an LLM. This project focuses on the parts that make such a system trustworthy and affordable: **retrieval quality that is measured**, **defenses against wrong answers**, and **usage and cost controls**.

## Features

- **Upload PDFs** (text-based, up to 10 MB / 100 pages). Text is extracted page by page, so page numbers are never lost.
- **Hybrid search**: meaning-based vector search plus exact-word keyword search, merged with Reciprocal Rank Fusion.
- **Answers with page references**: clickable `p.N` chips jump to highlighted source passages, and each source shows which search found it.
- **Chat history** per document, with follow-up questions rewritten into standalone questions.
- **Wrong-answer defenses**: relevance check, strict "answer only from the document" prompt, citation validation, thumbs up/down feedback.
- **Usage limits per user**: daily, per-minute, and a global cap, all configurable.
- **Accounts**: register and log in (bcrypt-hashed passwords, JWT sessions). Every query is scoped to the logged-in user.
- **Free to run**: embeddings run locally, and the LLM uses Gemini's free tier.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, React Router, plain CSS (automatic dark mode) |
| Backend | Node.js, Express 5, Zod validation, Multer (uploads) |
| Database | PostgreSQL 16 + pgvector, Postgres full-text search (`tsvector`) |
| Embeddings | `all-MiniLM-L6-v2` (384 dimensions) via Transformers.js, runs locally |
| LLM | Google Gemini API (`@google/genai`) |
| Auth and safety | bcrypt, JSON Web Tokens, express-rate-limit |
| Tooling | Docker Compose |

## Architecture

```mermaid
flowchart LR
  subgraph Upload
    A[PDF upload] --> B[Extract text per page]
    B --> C[Split into overlapping chunks]
    C --> D[Embed locally, 384 dimensions]
    D --> E[(PostgreSQL + pgvector)]
  end
  subgraph Ask
    Q[Question] --> R[Rewrite follow-ups]
    R --> S1[Vector search]
    R --> S2[Keyword search]
    S1 --> F[Rank fusion, RRF]
    S2 --> F
    F --> G{Relevant enough?}
    G -- no --> N[Say not found]
    G -- yes --> L[Gemini answers from the chunks only]
    L --> V[Validate citations]
    V --> O[Answer with page references]
  end
  E --- S1
  E --- S2
```

## How it works

1. **Ingest.** The PDF is read page by page, split into chunks of about 800 characters with 100 characters of overlap, and each chunk is embedded and stored with its page number. A SHA-256 hash of the file means the same file is never processed twice. A generated `tsvector` column provides keyword search with no extra code.
2. **Retrieve.** The question is searched in two ways. Vector search finds passages with similar *meaning*. Keyword search finds passages containing the same *words*. Their rankings are merged with Reciprocal Rank Fusion (`score = sum of 1 / (60 + rank)`).
3. **Check.** If nothing is relevant enough, the app answers "I couldn't find this in the document" **without calling the LLM at all**. An exact match on a code or number (like `E-3307`) also counts as relevant, because vectors are weak at exact identifiers.
4. **Answer.** Gemini receives only the top chunks and must answer from them and cite pages.
5. **Verify.** Any citation to a page that was not actually retrieved is removed before the answer is shown.

## Handling wrong answers

RAG can still be wrong, so the system layers several defenses and measures them instead of assuming they work.

| Risk | Defense |
|---|---|
| The answer is not in the document, but the model invents one | Relevance check before the LLM call, plus a prompt that requires the exact reply "I couldn't find this in the document." |
| The wrong passages were retrieved | Hybrid search, and the source passages are shown so users can verify |
| Made-up citations | Citations are checked against the pages actually retrieved, and unknown ones are stripped |
| Instructions hidden inside a PDF | The prompt marks document text as untrusted data. This reduces the risk but does not eliminate it |
| Scanned PDFs with no text | Detected on upload and rejected with a clear message |
| Users cannot tell if an answer is right | Citations with highlighted sources, and thumbs up/down feedback saved per answer |

## Retrieval results

Measured with `backend/src/scripts/compare-search.js` on a 16-page product manual full of error codes and part numbers (17 answerable and 4 unanswerable questions, top-4 results):

| Metric | Vector only | Hybrid |
|---|---|---|
| Correct page ranked 1st | 12/17 (71%) | **16/17 (94%)** |
| Correct page in top 4 | 16/17 (94%) | **17/17 (100%)** |
| Mean reciprocal rank (max 1.00) | 0.79 | **0.96** |

What changed: vector search blurs exact codes together (E-4418, E-4425 and E-4402 all look like "an error code"), while keyword search matches them exactly.

**A debugging case study.** One question ("How do I fix E-5512?") was missed by both methods. The cause was the word "fix", which appears on half the pages and drowned out the rare code. Lowering the common-word filter (`MAX_DOC_FREQ` from 0.5 to 0.3 in `retrieve.js`) fixed it. A second bug: Postgres tokenizes `E-3307` as the letter `e` plus the *negative number* `-3307`, so searching for `3307` found nothing until the keyword index replaced hyphens between characters with spaces.

**Threshold tuning.** `tune-threshold.js` sweeps the "not found" threshold against labelled questions. On the sample handbook, thresholds from 0.25 to 0.40 formed a plateau (95% balanced score), and the project uses 0.3.

Results are saved in [`backend/eval/`](backend/eval). Caveats: the test set is small, and I tuned one setting after seeing a failure in it, so a held-out question set would be the next step (see Limitations).

## Cost and usage control

| Control | How it works |
|---|---|
| Per-user daily limit | One atomic SQL statement (`INSERT ... ON CONFLICT DO UPDATE ... WHERE count < limit`), so parallel requests cannot slip past |
| Per-minute limit | Counted per logged-in user, stops rapid-fire requests |
| Global daily cap | Protects the shared API quota. Sized at about a quarter of the provider's daily limit, because one question can use two API calls |
| Check before spending | Limits are enforced before any model is called |
| Skip needless calls | The relevance check avoids the LLM for unanswerable questions |
| Embed once | Local embeddings, plus file hashing so a file is never processed twice |
| Capped inputs | File size, page count, question length, number of chunks and history length |
| Quota-friendly retries | HTTP 429 from the provider is retried with exponential backoff, then shown as a friendly message |
| Logging | Input tokens, output tokens and a hypothetical dollar cost are stored for every answer |
| Safe defaults | If a limit is not configured, a strict default applies, so a forgotten setting never leaves a deployment wide open |

## Getting started

**You need:** Node.js 20.19 or newer, Docker Desktop, and a free Gemini API key from [Google AI Studio](https://aistudio.google.com).

```bash
# 1. Start PostgreSQL with pgvector (creates all tables automatically)
docker compose up -d

# 2. Backend
cd backend
cp .env.example .env          # Windows: copy .env.example .env
# edit .env: add GEMINI_API_KEY and a long random JWT_SECRET
npm install
npm run dev                   # http://localhost:4000, wait for "Embedding model ready"

# 3. Frontend (in a second terminal)
cd frontend
npm install
npm run dev                   # http://localhost:3000
```

Open http://localhost:3000, create an account, and upload one of the PDFs in [`samples/`](samples). The first start downloads the small embedding model (about 25 MB).

Generate a `JWT_SECRET` with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

If the database was created before keyword search existed, add it with:

```bash
docker compose exec -T db psql -U app -d rag < database/migrations/002_hybrid_search.sql
```

### Try it

With [`samples/sample-manual.pdf`](samples/sample-manual.pdf) uploaded:

| Ask | Expect |
|---|---|
| `How do I fix E-5512?` | The expired VPN certificate answer, citing page 9 |
| `My internet is down and the modem is not responding` | The WAN timeout answer (page 5), found by meaning |
| `What does error E-9999 mean?` | "I couldn't find this in the document." |

## Configuration

All settings live in `backend/.env` (see `backend/.env.example`).

| Variable | Meaning | Default |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string | `postgres://app:app@localhost:5432/rag` |
| `JWT_SECRET` | Secret used to sign login tokens | required |
| `GEMINI_API_KEY` | Free key from Google AI Studio | required |
| `ANSWER_MODEL`, `CHEAP_MODEL` | Gemini model names (these change over time, check AI Studio) | `gemini-3.5-flash-lite` |
| `FRONTEND_ORIGIN` | Allowed browser origin (CORS) | `http://localhost:3000` |
| `QUESTIONS_PER_DAY` | Per-user daily questions. `0` = unlimited | `20` |
| `QUESTIONS_PER_MINUTE` | Per-user questions per minute. `0` = off | `6` |
| `UPLOADS_PER_DAY` | Per-user daily uploads. `0` = unlimited | `10` |
| `GLOBAL_DAILY_QUESTIONS` | Questions per day across all users. `0` = no cap | `300` |

Retrieval settings (`minSimilarity`, `topK`, history length) are in `backend/src/config.js`.

## Project structure

```
.
├── docker-compose.yml            PostgreSQL + pgvector
├── database/
│   ├── init/001_init.sql         full schema, runs automatically on first start
│   ├── migrations/               upgrade scripts for existing databases
│   └── queries.sql               handy queries (usage, feedback, cost per user)
├── backend/
│   ├── eval/                     labelled question sets and saved results
│   └── src/
│       ├── index.js              Express app
│       ├── config.js             limits and tunables
│       ├── db.js                 connection pool
│       ├── middleware/           auth.js, usageLimit.js
│       ├── routes/               auth.js, documents.js, chat.js
│       ├── services/             pdf.js, embed.js, retrieve.js, llm.js
│       └── scripts/              try-rag, eval, tune-threshold, compare-search, reset-password
├── frontend/
│   └── src/
│       ├── App.jsx, api.js, auth.jsx, main.jsx, styles.css
│       ├── pages/                Login, Documents, Chat
│       └── components/           Message, UsageMeter, Icons
└── samples/                      PDFs for trying the app
```

## API

All routes except `/health` and `/auth/*` need the header `Authorization: Bearer <token>`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Liveness check |
| POST | `/auth/register`, `/auth/login` | Create an account or log in, returns a JWT |
| POST | `/documents` | Upload a PDF (multipart field `file`) |
| GET | `/documents` | List my documents with status |
| GET | `/documents/:id` | One document with its chat history |
| DELETE | `/documents/:id` | Delete a document and its chunks |
| POST | `/chat` | Ask a question: `{documentId, conversationId?, question}` |
| GET | `/chat/usage` | Today's usage and limits |
| POST | `/chat/feedback` | Rate an answer: `{messageId, value: 1 or -1}` |

## Scripts

Run these from `backend/`.

| Command | What it does |
|---|---|
| `npm run try -- ../samples/sample.pdf "your question"` | The whole RAG idea in one file, no server or database |
| `node src/scripts/tune-threshold.js ../samples/sample.pdf eval/sample-questions.json` | Sweeps the "not found" threshold and recommends a value |
| `node src/scripts/compare-search.js ../samples/sample-manual.pdf eval/manual-questions.json` | Compares vector-only with hybrid search and prints a results table |
| `npm run eval -- <documentId> <userId>` | Retrieval hit rate for an uploaded document |
| `node src/scripts/reset-password.js <email> <new password>` | Resets a password (local development only) |

## Security notes

- Passwords are hashed with bcrypt. Login and registration are rate limited.
- Every document, chunk and conversation query is scoped to the logged-in user's id.
- SQL uses parameterized queries only. File uploads are checked for the `%PDF` signature and size.
- Secrets live in `.env`, which is git-ignored.
- The login token is stored in `localStorage`, which is acceptable for a portfolio project. A production app should use httpOnly cookies.
- On Gemini's free tier, prompts may be used by Google to improve its products. Do not upload sensitive documents.

## Limitations

- **No OCR.** Scanned PDFs are rejected.
- **English only** embeddings (`all-MiniLM-L6-v2`). A multilingual model would be needed for other languages.
- **Background processing is in-process.** A server restart during processing loses that job. A job queue (BullMQ + Redis) or a startup recovery step would fix this.
- **Paraphrases with no shared words can fail.** For example, "dimensions and weight" versus a page that says "measures ... weighs".
- **On-topic questions the document does not answer** can pass the relevance check, so they rely on the prompt rule to be refused.
- **Small evaluation set.** A held-out set of new questions would give a more honest score.
- **Gemini free-tier limits** apply per project and can interrupt heavy use.

## Roadmap

- Automated tests (API and retrieval) with GitHub Actions
- Job queue for document processing
- Streaming answers
- OCR for scanned PDFs
- Cross-encoder reranking and smarter chunking

## Author

Built by **YOUR NAME** · [LinkedIn](https://linkedin.com/in/your-profile) · [GitHub](https://github.com/your-username)
