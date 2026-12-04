import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, upload } from "../lib/api";
import {
  BUSINESS_TYPES, REVENUE_MODELS, AREA_TYPES, REACHES, LANGUAGES, REQUIRED,
  EXPERIENCE, TEAMS, BUDGET_BANDS, HOURS, STAGES,
  TEXT, SPEECH_LANG, EXAMPLES, SIMILAR, locationNotes,
} from "../lib/options";
import { clarity } from "../lib/clarity";
import StepBar from "../components/StepBar";

const FIELDS = [
  "title", "business_type", "idea_text", "who_for", "problem", "revenue_model",
  "product_description", "rough_price", "city", "state", "area_type", "reach",
  "experience", "team", "budget_band", "hours_band", "stage", "report_language",
];
const EMPTY = Object.fromEntries(FIELDS.map((f) => [f, ""]));
const MAX_FILE = 5 * 1024 * 1024;
const box = "mt-1 w-full rounded-lg border border-[#CFCDC2] p-2";
const card = "rounded-xl border border-[#E3E1D8] bg-white p-4";
const CLARITY_COLOR = { Vague: "#C0463A", Okay: "#B7791F", Clear: "#2F6F5E" };

function Chips({ options, value, onPick }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button key={o} type="button" onClick={() => onPick(o)}
          className={`rounded-[20px] border px-3 py-1.5 text-sm ${
            value === o
              ? "border-[#2F6F5E] bg-[#2F6F5E] text-white"
              : "border-[#CFCDC2] bg-white"}`}>
          {o}
        </button>
      ))}
    </div>
  );
}

const kb = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export default function Idea() {
  const { id } = useParams();
  const nav = useNavigate();
  const [form, setForm] = useState(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState([]);
  const [fileMsg, setFileMsg] = useState("");
  const [draftAt, setDraftAt] = useState(null);
  const [listening, setListening] = useState(false);
  const [voiceMsg, setVoiceMsg] = useState("");
  const rec = useRef(null);

  // Load the idea, its files and whether a saved draft exists
  useEffect(() => {
    api(`/api/ideas/${id}`)
      .then((idea) => {
        const d = { ...EMPTY };
        FIELDS.forEach((f) => { d[f] = idea[f] ?? ""; });
        if (d.title === "Untitled idea") d.title = "";
        setForm(d);
      })
      .catch((e) => setError(e.message));
    api(`/api/ideas/${id}/files`).then(setFiles).catch(() => {});
    api(`/api/ideas/${id}/draft`).then((d) => setDraftAt(d?.saved_at || true)).catch(() => {});
  }, [id]);

  const set = (k) => (e) => {
    const v = e.target.value; // read before the state update runs
    setForm((f) => ({ ...f, [k]: v }));
  };
  const pick = (k) => (v) => setForm((f) => ({ ...f, [k]: f[k] === v ? "" : v }));

  const pickType = (t) =>
    setForm((f) => {
      const next = f.business_type === t ? "" : t;
      const allowed = REVENUE_MODELS[next] || [];
      return {
        ...f, business_type: next,
        revenue_model: allowed.includes(f.revenue_model) ? f.revenue_model : "",
      };
    });

  // ---- 4.3 required details and Next ----
  const status = REQUIRED.map(([label, key, min]) => ({
    label, key, ok: String(form?.[key] ?? "").trim().length >= min,
  }));
  const filled = status.filter((s) => s.ok).length;
  const allFilled = filled === REQUIRED.length;
  const lang = form?.report_language || "English";
  const t = TEXT[lang];

  const toBody = () => {
    const body = {};
    FIELDS.forEach((f) => {
      const v = typeof form[f] === "string" ? form[f].trim() : form[f];
      if (f === "rough_price") body[f] = v === "" ? null : Number(v);
      else body[f] = v === "" ? null : v;
    });
    return body;
  };

  const save = async () => {
    setError(""); setMsg(""); setBusy(true);
    try {
      await api(`/api/ideas/${id}`, { method: "PUT", body: toBody() });
      setMsg("Saved");
      return true;
    } catch (e) { setError(e.message); return false; }
    finally { setBusy(false); }
  };

  const next = async () => { if (await save()) nav(`/ideas/${id}/potential`); };

  // ---- 4.5 example ----
  const useExample = () => {
    const ex = EXAMPLES[form.business_type];
    if (ex) setForm((f) => ({ ...f, ...ex }));
  };

  // ---- 4.6 drafts ----
  const saveDraft = async () => {
    setError(""); setMsg("");
    try {
      await api(`/api/ideas/${id}/draft`, { method: "PUT", body: { snapshot: form } });
      setDraftAt(new Date().toISOString());
      setMsg("Draft saved");
    } catch (e) { setError(e.message); }
  };
  const clearForm = () => {
    if (!window.confirm("Clear everything on this page? Your saved draft stays.")) return;
    setForm({ ...EMPTY, report_language: form.report_language });
    setError(""); setMsg("Form cleared");
  };
  const restoreDraft = async () => {
    setError(""); setMsg("");
    try {
      const d = await api(`/api/ideas/${id}/draft`);
      setForm({ ...EMPTY, ...d.snapshot });
      setMsg("Draft restored");
    } catch (e) { setError(e.message === "No saved draft" ? "There is no saved draft yet." : e.message); }
  };

  // ---- 4.9 voice input ----
  const toggleVoice = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { setVoiceMsg("Voice input is not available in this browser. Try Chrome or Edge."); return; }
    if (listening) { rec.current?.stop(); return; }
    setVoiceMsg("");
    const r = new SR();
    r.lang = SPEECH_LANG[lang];
    r.interimResults = false;
    r.onresult = (e) => {
      const text = Array.from(e.results).map((x) => x[0].transcript).join(" ");
      setForm((f) => ({ ...f, idea_text: `${f.idea_text} ${text}`.trim().slice(0, 1000) }));
    };
    r.onerror = () => { setVoiceMsg("Could not hear you. Check the microphone permission."); setListening(false); };
    r.onend = () => setListening(false);
    rec.current = r;
    r.start();
    setListening(true);
  };

  // ---- 4.10 files ----
  const addFiles = async (e) => {
    const chosen = Array.from(e.target.files || []);
    e.target.value = "";
    setFileMsg("");
    for (const file of chosen) {
      if (file.size > MAX_FILE) { setFileMsg(`${file.name} is over 5 MB.`); continue; }
      try {
        const row = await upload(`/api/ideas/${id}/files`, file);
        setFiles((list) => [...list, row]);
      } catch (err) { setFileMsg(`${file.name}: ${err.message}`); }
    }
  };
  const removeFile = async (fid) => {
    try {
      await api(`/api/ideas/${id}/files/${fid}`, { method: "DELETE" });
      setFiles((list) => list.filter((f) => f.id !== fid));
    } catch (err) { setFileMsg(err.message); }
  };

  if (error && !form) return <p className="p-6 text-[#C0463A]">{error}</p>;
  if (!form) return <p className="p-6">Loading...</p>;

  const revenueOptions = REVENUE_MODELS[form.business_type] || [];
  const hints = clarity(form.idea_text);
  const similar = SIMILAR[form.business_type];
  const notes = locationNotes(form);
  const place = [form.city, form.state].filter((x) => x.trim()).join(", ");

  return (
    <div className="mx-auto grid max-w-[1120px] gap-6 p-6 md:grid-cols-[1.3fr_1fr]">
      <div className="space-y-5">
        <StepBar id={id} current={1} />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">{t.title}</h1>
            <p className="text-sm text-[#5F625B]">{t.subtitle}</p>
          </div>
          <Chips options={LANGUAGES} value={lang} onPick={(v) => setForm((f) => ({ ...f, report_language: v }))} />
        </div>

        <label className="block text-sm">Idea name (optional)
          <input className={box} value={form.title} onChange={set("title")}
            maxLength={120} placeholder="Untitled idea" />
        </label>

        <div>
          <p className="mb-2 text-sm">What kind of business is it?</p>
          <Chips options={BUSINESS_TYPES} value={form.business_type} onPick={pickType} />
          <button type="button" onClick={useExample} disabled={!form.business_type}
            className="mt-2 text-sm text-[#2F6F5E] underline disabled:text-gray-400 disabled:no-underline">
            {form.business_type ? "Use an example" : "Choose a type to use an example"}
          </button>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="idea" className="text-sm">Your idea (15 to 1000 characters) *</label>
            <button type="button" onClick={toggleVoice}
              className={`rounded-lg border px-2 py-1 text-sm ${listening ? "border-[#C0463A] text-[#C0463A]" : "border-[#CFCDC2]"}`}>
              {listening ? "Stop listening" : "🎤 Speak"}
            </button>
          </div>
          <textarea id="idea" className={box} rows={3} maxLength={1000}
            value={form.idea_text} onChange={set("idea_text")} />
          <div className="flex justify-between text-xs text-[#5F625B]">
            <span className="text-[#B7791F]">{voiceMsg}</span>
            <span>{form.idea_text.length} / 1000</span>
          </div>
        </div>

        <label className="block text-sm">Who is it for? *
          <input className={box} value={form.who_for} onChange={set("who_for")}
            placeholder="e.g. working families in apartments" />
        </label>
        <label className="block text-sm">What problem does it solve? *
          <textarea className={box} rows={2} value={form.problem} onChange={set("problem")} />
        </label>

        <div>
          <p className="mb-2 text-sm">How will you earn money? *</p>
          {revenueOptions.length === 0 ? (
            <p className="text-sm text-[#5F625B]">Choose a business type first.</p>
          ) : (
            <Chips options={revenueOptions} value={form.revenue_model} onPick={pick("revenue_model")} />
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm">City *
            <input className={box} value={form.city} onChange={set("city")} maxLength={80} />
          </label>
          <label className="block text-sm">State
            <input className={box} value={form.state} onChange={set("state")} maxLength={80} />
          </label>
          <div>
            <p className="mb-2 text-sm">Area type</p>
            <Chips options={AREA_TYPES} value={form.area_type} onPick={pick("area_type")} />
          </div>
          <div>
            <p className="mb-2 text-sm">Customer reach</p>
            <Chips options={REACHES} value={form.reach} onPick={pick("reach")} />
          </div>
          <label className="block text-sm">Rough price per sale (₹)
            <input type="number" min="0" className={box}
              value={form.rough_price} onChange={set("rough_price")} />
          </label>
        </div>

        <div className="space-y-4 rounded-xl border border-[#E3E1D8] bg-white p-4">
          <p className="text-sm font-medium">About you and your resources (optional)</p>
          <div>
            <p className="mb-2 text-sm">Experience in this field</p>
            <Chips options={EXPERIENCE} value={form.experience} onPick={pick("experience")} />
          </div>
          <div>
            <p className="mb-2 text-sm">Team</p>
            <Chips options={TEAMS} value={form.team} onPick={pick("team")} />
          </div>
          <div>
            <p className="mb-2 text-sm">Money you can put in (₹)</p>
            <Chips options={BUDGET_BANDS} value={form.budget_band} onPick={pick("budget_band")} />
          </div>
          <div>
            <p className="mb-2 text-sm">Hours per week</p>
            <Chips options={HOURS} value={form.hours_band} onPick={pick("hours_band")} />
          </div>
          <div>
            <p className="mb-2 text-sm">Where are you now?</p>
            <Chips options={STAGES} value={form.stage} onPick={pick("stage")} />
          </div>
        </div>

        <label className="block text-sm">Product or service details (optional)
          <textarea className={box} rows={2} value={form.product_description}
            onChange={set("product_description")} />
        </label>

        <div>
          <p className="mb-1 text-sm">Photos or documents (optional, up to 5 MB each)</p>
          <input type="file" multiple onChange={addFiles}
            accept=".jpg,.jpeg,.png,.webp,.pdf,.doc,.docx,.txt" className="text-sm" />
          {fileMsg && <p className="mt-1 text-sm text-[#C0463A]">{fileMsg}</p>}
          {files.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm">
              {files.map((f) => (
                <li key={f.id} className="flex items-center justify-between rounded-lg border border-[#E3E1D8] bg-white px-3 py-1.5">
                  <span>{f.file_name} <span className="text-[#5F625B]">({kb(f.size_bytes)})</span></span>
                  <button className="text-[#C0463A] underline" onClick={() => removeFile(f.id)}>Remove</button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {error && <p className="text-sm text-[#C0463A]">{error}</p>}

        <div className="flex flex-wrap items-center gap-3">
          <button onClick={save} disabled={busy}
            className="rounded-lg border border-[#2F6F5E] px-4 py-2 font-medium text-[#2F6F5E] disabled:opacity-50">
            {busy ? "Saving..." : "Save"}
          </button>
          <button onClick={saveDraft} className="rounded-lg border border-[#CFCDC2] px-4 py-2">Save draft</button>
          <button onClick={restoreDraft} disabled={!draftAt}
            className="rounded-lg border border-[#CFCDC2] px-4 py-2 disabled:text-gray-400">Restore saved draft</button>
          <button onClick={clearForm} className="rounded-lg border border-[#CFCDC2] px-4 py-2">Clear form</button>
          <span className="text-sm text-[#2F6F5E]">{msg}</span>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-[#E3E1D8] pt-4">
          <button onClick={() => nav("/ideas")} className="rounded-lg border border-[#CFCDC2] px-4 py-2">Back to ideas</button>
          <button onClick={next} disabled={!allFilled || busy}
            className="rounded-lg bg-[#2F6F5E] px-5 py-2 font-medium text-white disabled:bg-gray-300 disabled:text-gray-500">
            {t.next}
          </button>
          {!allFilled && <span className="text-sm text-[#5F625B]">Fill the {REQUIRED.length} required details to continue.</span>}
        </div>
      </div>

      <aside className="h-fit space-y-4 md:sticky md:top-6">
        <div className={card}>
          <p className="mb-2 text-sm font-medium">Your idea so far</p>
          <p className="text-sm leading-relaxed">
            I want to start a <b>{form.business_type || "[business type]"}</b> business in{" "}
            <b>{place || "[city]"}</b> for <b>{form.who_for.trim() || "[who it is for]"}</b>, who struggle with{" "}
            <b>{form.problem.trim() || "[a problem]"}</b>. I will earn money through{" "}
            <b>{form.revenue_model ? form.revenue_model.toLowerCase() : "[how you earn]"}</b>
            {form.rough_price !== "" && <> at about <b>₹{form.rough_price}</b></>}.
          </p>
        </div>

        <div className={card}>
          <div className="mb-2 flex justify-between text-sm font-medium">
            <span>Required details</span><span>{filled} of {REQUIRED.length}</span>
          </div>
          <div className="h-2 rounded-full bg-[#E3E1D8]">
            <div className="h-2 rounded-full bg-[#2F6F5E] transition-all"
              style={{ width: `${(filled / REQUIRED.length) * 100}%` }} />
          </div>
          <ul className="mt-3 space-y-1 text-sm">
            {status.map((s) => (
              <li key={s.key} className={s.ok ? "text-[#2F6F5E]" : "text-[#5F625B]"}>
                {s.ok ? "✓" : "○"} {s.label}
              </li>
            ))}
          </ul>
        </div>

        <div className={card}>
          <div className="mb-2 flex justify-between text-sm font-medium">
            <span>Idea clarity</span>
            <span style={{ color: CLARITY_COLOR[hints.level] }}>{hints.level}</span>
          </div>
          {form.idea_text.trim() === "" ? (
            <p className="text-sm text-[#5F625B]">Type your idea and we will check how clear it is.</p>
          ) : hints.missing.length === 0 ? (
            <p className="text-sm text-[#2F6F5E]">Your idea covers who, money, how often and detail.</p>
          ) : (
            <ul className="list-disc space-y-1 pl-5 text-sm text-[#5F625B]">
              {hints.missing.map((m) => <li key={m.key}>{m.hint}</li>)}
            </ul>
          )}
        </div>

        <div className={card}>
          <p className="mb-2 text-sm font-medium">Similar businesses to look up</p>
          {similar ? (
            <ul className="list-disc space-y-1 pl-5 text-sm text-[#5F625B]">
              {similar.map((s) => <li key={s}>{s}</li>)}
            </ul>
          ) : (
            <p className="text-sm text-[#5F625B]">Choose a business type to see examples.</p>
          )}
        </div>

        <div className={card}>
          <p className="mb-2 text-sm font-medium">Location check</p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-[#5F625B]">
            {notes.length ? notes.map((n) => <li key={n}>{n}</li>) : <li>Pick an area type and reach to see notes.</li>}
          </ul>
        </div>
      </aside>
    </div>
  );
}