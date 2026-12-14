import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import UsageMeter from "../components/UsageMeter.jsx";
import { FileIcon, TrashIcon, UploadIcon } from "../components/Icons.jsx";

const MAX_MB = 10;

function Status({ doc }) {
  if (doc.status === "processing") return <span className="badge warn"><i className="spinner" /> Processing</span>;
  if (doc.status === "ready") return <span className="badge ok">Ready</span>;
  return <span className="badge bad">Failed</span>;
}

export default function Documents() {
  const [docs, setDocs] = useState(null);
  const [usage, setUsage] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [confirmId, setConfirmId] = useState(null);
  const fileInput = useRef(null);

  const load = useCallback(async () => {
    try {
      const [d, u] = await Promise.all([api("/documents"), api("/chat/usage")]);
      setDocs(d);
      setUsage(u);
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // While any document is still processing, check again every 3 seconds.
  const processing = docs?.some((d) => d.status === "processing");
  useEffect(() => {
    if (!processing) return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [processing, load]);

  async function upload(file) {
    setError(""); setNotice("");
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf")) return setError("Please choose a PDF file.");
    if (file.size > MAX_MB * 1024 * 1024) return setError(`That file is larger than ${MAX_MB} MB.`);

    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await api("/documents", { method: "POST", body: form });
      if (res.duplicate) setNotice("You already uploaded this file, so the existing copy is used.");
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function remove(id) {
    if (confirmId !== id) { setConfirmId(id); return; } // first click asks, second click deletes
    setConfirmId(null);
    try { await api(`/documents/${id}`, { method: "DELETE" }); await load(); }
    catch (e) { setError(e.message); }
  }

  return (
    <div className="stack-lg">
      <div className="page-head">
        <div>
          <h1>Your documents</h1>
          <p className="muted">Upload a text-based PDF (up to {MAX_MB} MB), then ask it questions.</p>
        </div>
        <UsageMeter used={usage?.uploads} limit={usage?.uploadLimit} noun="uploads" />
      </div>

      <div
        className={"dropzone" + (dragging ? " drag" : "")}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); upload(e.dataTransfer.files?.[0]); }}
      >
        <UploadIcon />
        <p><strong>{uploading ? "Uploading..." : "Drop a PDF here"}</strong></p>
        <button className="btn primary" disabled={uploading} onClick={() => fileInput.current?.click()}>Choose a file</button>
        <input ref={fileInput} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => upload(e.target.files?.[0])} />
      </div>

      {error && <div className="alert error" role="alert">{error}</div>}
      {notice && <div className="alert info" role="status">{notice}</div>}

      {docs === null && !error && <p className="muted">Loading...</p>}
      {docs?.length === 0 && <p className="empty">No documents yet. Upload your first PDF above.</p>}

      <ul className="doclist">
        {docs?.map((d) => (
          <li key={d.id} className="doc">
            <span className="doc-icon"><FileIcon /></span>
            <div className="doc-main">
              <div className="doc-name">{d.filename}</div>
              <div className="doc-meta">
                <Status doc={d} />
                {d.page_count ? <span>{d.page_count} pages</span> : null}
                <span>{new Date(d.created_at).toLocaleDateString()}</span>
              </div>
              {d.status === "failed" && d.error && <div className="doc-error">{d.error}</div>}
            </div>
            <div className="doc-actions">
              {d.status === "ready" && <Link className="btn primary" to={`/documents/${d.id}`}>Ask questions</Link>}
              <button className={"btn " + (confirmId === d.id ? "danger" : "ghost")} onClick={() => remove(d.id)}
                      onBlur={() => setConfirmId(null)} aria-label={`Delete ${d.filename}`}>
                {confirmId === d.id ? "Confirm delete" : <TrashIcon />}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
