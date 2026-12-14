import { useRef, useState } from "react";
import { ThumbDown, ThumbUp } from "./Icons.jsx";

// Turns "... 24 days [p.2]" into text plus a clickable "p.2" chip.
function Answer({ text, onCite }) {
  const parts = [];
  const re = /\[p\.(\d+)\]/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const page = Number(m[1]);
    parts.push(
      <button key={m.index} className="cite" onClick={() => onCite(page)} title={`Show the source on page ${page}`}>
        p.{page}
      </button>
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <p className="answer">{parts}</p>;
}

export default function Message({ msg, onRate }) {
  const cards = useRef({});
  const [flash, setFlash] = useState(null);

  if (msg.role === "user") {
    return <div className="msg user"><div className="bubble">{msg.content}</div></div>;
  }

  const sources = msg.sources || [];
  const notFound = msg.content.startsWith("I couldn't find this");

  function jump(page) {
    const el = cards.current[page];
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    setFlash(page);
    setTimeout(() => setFlash(null), 1400);
  }

  return (
    <div className="msg assistant">
      <div className={"reply" + (notFound ? " notfound" : "")}>
        <Answer text={msg.content} onCite={jump} />

        {sources.length > 0 && (
          <div className="sources">
            <div className="sources-title">Sources</div>
            {sources.map((s, i) => (
              <div key={i} ref={(el) => { if (el && !cards.current[s.page]) cards.current[s.page] = el; }}
                   className={"source" + (flash === s.page ? " flash" : "")}>
                <span className="pagetab">p.{s.page}</span>
                <p className="snippet"><span>{s.snippet}{s.snippet?.length >= 240 ? "..." : ""}</span></p>
                <div className="source-meta">
                  {s.foundBy?.length > 0 && <span>Found by {s.foundBy.join(" + ")}</span>}
                  {s.similarity != null && <span title="Cosine similarity between your question and this passage">match {s.similarity}</span>}
                </div>
              </div>
            ))}
          </div>
        )}

        {typeof msg.id === "number" && (
          <div className="rate" aria-label="Rate this answer">
            <button className={msg.feedback === 1 ? "on" : ""} onClick={() => onRate(msg.id, 1)} aria-label="Good answer"><ThumbUp filled={msg.feedback === 1} /></button>
            <button className={msg.feedback === -1 ? "on bad" : ""} onClick={() => onRate(msg.id, -1)} aria-label="Bad answer"><ThumbDown filled={msg.feedback === -1} /></button>
          </div>
        )}
      </div>
    </div>
  );
}
