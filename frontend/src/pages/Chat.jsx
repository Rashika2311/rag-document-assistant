import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api.js";
import Message from "../components/Message.jsx";
import UsageMeter from "../components/UsageMeter.jsx";
import { BackIcon, SendIcon } from "../components/Icons.jsx";

const MAX_Q = 500;

export default function Chat() {
  const { id } = useParams();
  const [doc, setDoc] = useState(null);
  const [conversationId, setConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [usage, setUsage] = useState(null);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const bottom = useRef(null);

  // Load the document and its saved chat history
  useEffect(() => {
    let cancelled = false;
    setDoc(null); setMessages([]); setConversationId(null); setLoadError(""); setError("");
    (async () => {
      try {
        const [d, u] = await Promise.all([api(`/documents/${id}`), api("/chat/usage")]);
        if (cancelled) return;
        setDoc(d.document);
        setConversationId(d.conversationId);
        setMessages(d.messages);
        setUsage(u);
      } catch (e) {
        if (!cancelled) setLoadError(e.message);
      }
    })();
    return () => { cancelled = true; };
  }, [id]);

  // Keep the newest message in view
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages.length, sending]);

  async function send() {
    const question = input.trim();
    if (question.length < 2 || sending) return;
    setError(""); setSending(true); setInput("");
    setMessages((m) => [...m, { id: `tmp-${Date.now()}`, role: "user", content: question }]);
    try {
      const res = await api("/chat", { method: "POST", body: { documentId: Number(id), conversationId, question } });
      setConversationId(res.conversationId);
      setMessages((m) => [...m, { id: res.messageId, role: "assistant", content: res.answer, sources: res.sources, feedback: null }]);
      setUsage(res.usage);
    } catch (e) {
      setError(e.message);
      setInput(question);                    // give the text back so nothing is lost
      setMessages((m) => m.slice(0, -1));    // the server did not save this question
      api("/chat/usage").then(setUsage).catch(() => {});
    } finally {
      setSending(false);
    }
  }

  async function rate(messageId, value) {
    setMessages((m) => m.map((x) => (x.id === messageId ? { ...x, feedback: value } : x)));
    try { await api("/chat/feedback", { method: "POST", body: { messageId, value } }); } catch { /* not critical */ }
  }

  if (loadError) {
    return (
      <div className="stack">
        <Link to="/" className="back"><BackIcon /> All documents</Link>
        <div className="alert error" role="alert">{loadError}</div>
      </div>
    );
  }
  if (!doc) return <p className="muted">Loading...</p>;

  const outOfQuestions = usage?.questionLimit && usage.questions >= usage.questionLimit;
  return (
    <div className="chat">
      <div className="chat-head">
        <Link to="/" className="back"><BackIcon /> All documents</Link>
        <div className="chat-title">
          <h1>{doc.filename}</h1>
          <span className="muted">{doc.page_count} pages</span>
        </div>
        <UsageMeter used={usage?.questions} limit={usage?.questionLimit} noun="questions" />
      </div>

      {doc.status !== "ready" ? (
        <div className="alert info">This document is still being processed. Go back and wait for the status to say Ready.</div>
      ) : (
        <>
          <div className="messages" aria-live="polite">
            {messages.length === 0 && (
              <div className="hint">
                <strong>Ask anything about this document.</strong>
                <p>Answers only use the document's own text and cite their pages. If the answer isn't in the document, you'll be told so.</p>
              </div>
            )}
            {messages.map((m) => <Message key={m.id} msg={m} onRate={rate} />)}
            {sending && <div className="msg assistant"><div className="reply typing"><i className="spinner" /> Searching the document...</div></div>}
            <div ref={bottom} />
          </div>

          <div className="composer">
            {error && <div className="alert error" role="alert">{error}</div>}
            {outOfQuestions && !error && <div className="alert info">You've used all of today's questions. They reset tomorrow.</div>}
            <div className="composer-row">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value.slice(0, MAX_Q))}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
                placeholder="Ask a question about this document..."
                rows={2}
                aria-label="Your question"
              />
              <button className="btn primary send" onClick={send} disabled={sending || input.trim().length < 2} aria-label="Send question"><SendIcon /></button>
            </div>
            <div className="composer-foot"><span>Enter to send, Shift+Enter for a new line</span><span>{input.length}/{MAX_Q}</span></div>
          </div>
        </>
      )}
    </div>
  );
}
