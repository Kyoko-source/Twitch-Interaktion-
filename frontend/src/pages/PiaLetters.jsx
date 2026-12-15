import React, { useEffect, useState } from "react";
import { ArrowLeft, Mail, MailOpen, Send, Trash2 } from "lucide-react";
import { api } from "../api";

const MAX = 1000;

function when(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("de-DE", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

// Publisher only: letters that land in the mailbox of "Mein Haus" in StudyBloom.
export function PiaLetters({ onBack }) {
  const [letters, setLetters] = useState([]);
  const [text, setText] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const next = await api("/api/studybloom/letters");
        if (alive) { setLetters(next); setNotice(""); }
      } catch (err) {
        if (alive) setNotice(err.message);
      } finally {
        if (alive) setLoading(false);
      }
    }
    load();
    const interval = window.setInterval(load, 20000);
    return () => { alive = false; window.clearInterval(interval); };
  }, []);

  async function send(event) {
    event.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const letter = await api("/api/studybloom/letters", { method: "POST", body: JSON.stringify({ text: body }) });
      setLetters((current) => [...current.filter((item) => item.id !== letter.id), letter]);
      setText("");
      setNotice("");
    } catch (err) {
      setNotice(err.message);
    } finally {
      setSending(false);
    }
  }

  async function remove(letter) {
    if (!window.confirm("Diese Nachricht löschen? Sie verschwindet dann auch aus Pias Briefkasten.")) return;
    try {
      await api(`/api/studybloom/letters/${letter.id}`, { method: "DELETE" });
      setLetters((current) => current.filter((item) => item.id !== letter.id));
    } catch (err) {
      setNotice(err.message);
    }
  }

  return (
    <div className="cMain" data-testid="pia-letters">
      <header className="cHead">
        <button type="button" className="cBack" onClick={onBack} aria-label="Zur Übersicht"><ArrowLeft size={18} /></button>
        <span className="cConvIcon"><Mail size={18} /></span>
        <div className="cHeadText"><strong>Schreibe Pia eine Nachricht</strong><small>Landet im Briefkasten an ihrem Haus in StudyBloom</small></div>
      </header>
      {notice && <div className="cNotice" role="alert">{notice}</div>}
      <div className="cMessages">
        {loading && <div className="cEmpty">Lade Briefe …</div>}
        {!loading && !letters.length && !notice && <div className="cEmpty"><Mail size={34} /><p>Noch keine Post für Pia. Schreib den ersten Brief.</p></div>}
        {[...letters].reverse().map((letter) => (
          <article className="cLetter" key={letter.id}>
            <p>{letter.text}</p>
            <footer>
              <span className={letter.read_at ? "read" : ""}>{letter.read_at ? <MailOpen size={14} /> : <Mail size={14} />}{letter.read_at ? `Gelesen ${when(letter.read_at)}` : "Liegt im Briefkasten"}</span>
              <small>{letter.author} · {when(letter.sent_at)}</small>
              <button type="button" onClick={() => remove(letter)} aria-label="Nachricht löschen" title="Nachricht löschen"><Trash2 size={15} /></button>
            </footer>
          </article>
        ))}
      </div>
      <form className="cComposer" onSubmit={send}>
        <textarea rows={3} value={text} onChange={(event) => setText(event.target.value)} placeholder="Liebe Pia …" maxLength={MAX} aria-label="Nachricht an Pia" />
        {text.length > MAX - 200 && <small className="cCount">{MAX - text.length}</small>}
        <button type="submit" className="cSend" disabled={!text.trim() || sending} aria-label="In den Briefkasten werfen"><Send size={18} /></button>
      </form>
    </div>
  );
}
