# Backend (Node.js + Express)

```bash
cp .env.example .env     # then add your GEMINI_API_KEY and a long JWT_SECRET
npm install
npm run dev              # http://localhost:4000/health
```

The database must
 be running first (see ../database).

## Try the idea without a server
```bash
npm run try -- path/to/file.pdf "What is this document about?"
```

## Measure quality
Edit `eval/questions.json`, upload the same PDF through the app, then:
```bash
npm run eval -- <documentId> <userId>
```

## Routes
| Method | Path | Purpose |
|---|---|---|
| POST | /auth/register, /auth/login | Create account / log in, returns a JWT |
| POST | /documents | Upload a PDF (multipart field `file`) |
| GET | /documents | List my documents |
| GET | /documents/:id | One document with its chat history |
| DELETE | /documents/:id | Delete a document |
| POST | /chat | Ask a question `{documentId, conversationId?, question}` |
| GET | /chat/usage | Today's usage and limits |
| POST | /chat/feedback | Thumbs `{messageId, value: 1 or -1}` |
