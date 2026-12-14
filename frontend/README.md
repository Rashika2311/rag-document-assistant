# Frontend (React + Vite)

```bash
npm install
npm run dev        # http://localhost:3000
```

The backend must be running on http://localhost:4000 (see ../backend).
To point at a different backend, copy `.env.example` to `.env` and edit `VITE_API_URL`.

## Structure
| File | Purpose |
|---|---|
| `src/api.js` | One `api()` helper: adds the login token, parses JSON, turns errors into messages |
| `src/auth.jsx` | Stores the login token and exposes `login()` / `logout()` |
| `src/App.jsx` | Routes: `/login`, `/` (documents), `/documents/:id` (chat) |
| `src/pages/Login.jsx` | Log in / register |
| `src/pages/Documents.jsx` | Upload, status polling, delete, daily upload meter |
| `src/pages/Chat.jsx` | Chat, history, question meter, thumbs feedback |
| `src/components/Message.jsx` | Answer with clickable page chips and highlighted source excerpts |
| `src/styles.css` | All styling. Colours are CSS variables at the top; dark mode is automatic |

## Notes
- The login token is kept in localStorage. That is fine for a portfolio project; a production app would use httpOnly cookies.
- Change the app name in one place: `APP_NAME` in `src/App.jsx` (and the `Login.jsx` heading).
