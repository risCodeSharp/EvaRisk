import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Check, Globe } from "lucide-react";
import { api, upload } from "../lib/api";
import {
  BUSINESS_TYPES, REVENUE_MODELS, AREA_TYPES, REACHES, REQUIRED,
  EXPERIENCE, TEAMS, BUDGET_BANDS, HOURS, STAGES,
  TEXT, SPEECH_LANG, EXAMPLES, SIMILAR, locationNotes,
} from "../lib/options";
import { clarity } from "../lib/clarity";
import StepBar from "../components/StepBar";
import StepError from "../components/StepError";

const FIELDS = [
  "title", "business_type", "idea_text", "who_for", "problem", "revenue_model",
  "product_description", "rough_price", "city", "state", "area_type", "reach",
  "experience", "team", "budget_band", "hours_band", "stage", "report_language",
];
const EMPTY = Object.fromEntries(FIELDS.map((f) => [f, ""]));
const MAX_FILE = 5 * 1024 * 1024;
const box = "mt-1.5 w-full rounded-lg border border-[#D4D4D4] bg-white px-3 py-2 text-sm text-[#171717] placeholder:text-[#A3A3A3] transition-colors focus:border-[#DC2626]";
const card = "rounded-xl border border-[#E5E5E5] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]";
const CLARITY_COLOR = { Vague: "#DC2626", Okay: "#D97706", Clear: "#16A34A" };

function Chips({ options, value, onPick }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => {
        const selected = value === o;
        return (
          <button
            key={o}
            type="button"
            aria-pressed={selected}
            onClick={() => onPick(o)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626]/40 focus-visible:ring-offset-2 ${
              selected
                ? "border-[#DC2626] bg-[#DC2626] font-semibold text-white"
                : "border-[#D1D5DB] bg-white text-[#374151] hover:border-[#9CA3AF] hover:bg-[#F9FAFB]"
            }`}
          >
            {selected && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
            <span>{o}</span>
          </button>
        );
      })}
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
  const [clearedBackup, setClearedBackup] = useState(null);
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
  const isOnlineOnly = form?.reach === "Online anywhere";
  const isMultiCity = form?.reach === "A few cities";
  const requiredList = isOnlineOnly
    ? REQUIRED.filter(([, key]) => key !== "city")
    : REQUIRED.map(([label, key, min]) => [
        key === "city" && isMultiCity ? "Cities / hubs" : label,
        key,
        min,
      ]);
  const status = requiredList.map(([label, key, min]) => ({
    label, key, ok: String(form?.[key] ?? "").trim().length >= min,
  }));
  const filled = status.filter((s) => s.ok).length;
  const allFilled = filled === requiredList.length;
  const lang = form?.report_language || "English";
  const t = TEXT[lang];

  const toBody = () => {
    const body = {};
    FIELDS.forEach((f) => {
      const v = typeof form[f] === "string" ? form[f].trim() : form[f];
      if (f === "rough_price") body[f] = v === "" ? null : Number(v);
      else body[f] = v === "" ? null : v;
    });
    if (body.reach === "Online anywhere") {
      body.city = null;
      body.state = null;
      body.area_type = null;
    } else if (body.reach === "A few cities") {
      body.area_type = null;
    }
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
    setClearedBackup(form);
    setForm({ ...EMPTY, report_language: form.report_language });
    setError("");
    setMsg("Form cleared.");
  };
  const undoClear = () => {
    if (!clearedBackup) return;
    setForm(clearedBackup);
    setClearedBackup(null);
    setMsg("Restored cleared fields.");
  };
  const restoreDraft = async () => {
    setError(""); setMsg("");
    try {
      const d = await api(`/api/ideas/${id}/draft`);
      setForm({ ...EMPTY, ...d.snapshot });
      setClearedBackup(null);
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

  if (error && !form) return <StepError id={id} current={1} error={error} />;
  if (!form) return <p className="p-6 text-sm text-[#737373]">Loading...</p>;

  const revenueOptions = REVENUE_MODELS[form.business_type] || [];
  const hints = clarity(form);
  const similar = SIMILAR[form.business_type];
  const notes = locationNotes(form);
  const place = [form.city, form.state].filter((x) => x.trim()).join(", ");

  return (
    <div className="mx-auto grid max-w-[1120px] gap-6 px-4 py-6 sm:px-6 sm:py-8 md:grid-cols-[1.3fr_1fr]">
      <div className="space-y-6">
        <StepBar id={id} current={1} />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#171717]">{t.title}</h1>
            <p className="mt-1 text-sm text-[#737373]">{t.subtitle}</p>
          </div>
        </div>

        <label className="block text-sm font-medium text-[#171717]">Idea name (optional)
          <input className={box} value={form.title} onChange={set("title")}
            maxLength={120} placeholder="Untitled idea" />
        </label>

        <div>
          <p className="mb-2 text-sm font-medium text-[#171717]">What kind of business is it?</p>
          <Chips options={BUSINESS_TYPES} value={form.business_type} onPick={pickType} />
          <button type="button" onClick={useExample} disabled={!form.business_type}
            className="mt-2.5 inline-flex items-center text-xs font-semibold text-[#DC2626] hover:text-[#991B1B] hover:underline disabled:text-[#A3A3A3] disabled:no-underline">
            {form.business_type ? "Use an example" : "Choose a type to use an example"}
          </button>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="idea" className="text-sm font-medium text-[#171717]">Your idea (15 to 1000 characters) *</label>
            <button type="button" onClick={toggleVoice}
              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors ${listening ? "border-[#DC2626] bg-[#FEE2E2] text-[#991B1B]" : "border-[#E5E5E5] bg-white text-[#525252] hover:bg-[#FAFAFA]"}`}>
              {listening ? "Stop listening" : "🎤 Speak"}
            </button>
          </div>
          <textarea id="idea" className={box} rows={3} maxLength={1000}
            placeholder="Describe what you sell, how often customers buy, and what makes it worth paying for..."
            value={form.idea_text} onChange={set("idea_text")} />
          <div className="mt-1 flex justify-between text-xs text-[#737373]">
            <span className="text-[#D97706]">{voiceMsg}</span>
            <span>{form.idea_text.length} / 1000</span>
          </div>
        </div>

        <label className="block text-sm font-medium text-[#171717]">Who is it for? *
          <input className={box} value={form.who_for} onChange={set("who_for")}
            placeholder="e.g. clinic owners, college students, busy families" />
        </label>
        <label className="block text-sm font-medium text-[#171717]">What problem does it solve? *
          <textarea className={box} rows={2} value={form.problem} onChange={set("problem")}
            placeholder="e.g. Busy working professionals struggle to find fresh, healthy home-style lunches daily" />
        </label>

        <div>
          <p className="mb-2 text-sm font-medium text-[#171717]">How will you earn money? *</p>
          {revenueOptions.length === 0 ? (
            <p className="text-sm text-[#737373]">Choose a business type first.</p>
          ) : (
            <Chips options={revenueOptions} value={form.revenue_model} onPick={pick("revenue_model")} />
          )}
        </div>

        <div className={card + " space-y-4"}>
          <p className="text-sm font-semibold text-[#171717]">Where you sell & rough price</p>
          <div>
            <p className="mb-2 text-sm font-medium text-[#525252]">Customer reach</p>
            <Chips options={REACHES} value={form.reach} onPick={pick("reach")} />
          </div>

          {isOnlineOnly ? (
            <div className="flex items-start gap-2.5 rounded-lg border border-[#FECACA] bg-[#FEE2E2]/60 px-3.5 py-2.5 text-xs text-[#991B1B]">
              <Globe className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
              <span>
                <b>Online anywhere selected</b> — no fixed city, state, or local area type is required.
              </span>
            </div>
          ) : isMultiCity ? (
            <div className="space-y-3">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium text-[#171717]">Cities / hubs *
                  <input
                    className={box}
                    value={form.city}
                    onChange={set("city")}
                    maxLength={80}
                    placeholder="e.g. Pune, Nashik, Kolhapur"
                  />
                </label>
                <label className="block text-sm font-medium text-[#171717]">Region or states (optional)
                  <input
                    className={box}
                    value={form.state}
                    onChange={set("state")}
                    maxLength={80}
                    placeholder="e.g. Maharashtra"
                  />
                </label>
              </div>
              <p className="text-xs text-[#737373]">
                Serving multiple cities — list the starting cities you plan to cover (area type not needed).
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium text-[#171717]">City *
                <input
                  className={box}
                  value={form.city}
                  onChange={set("city")}
                  maxLength={80}
                  placeholder="e.g. Pune"
                />
              </label>
              <label className="block text-sm font-medium text-[#171717]">State
                <input
                  className={box}
                  value={form.state}
                  onChange={set("state")}
                  maxLength={80}
                  placeholder="e.g. Maharashtra"
                />
              </label>
              <div className="sm:col-span-2">
                <p className="mb-2 text-sm font-medium text-[#525252]">Area type</p>
                <Chips options={AREA_TYPES} value={form.area_type} onPick={pick("area_type")} />
              </div>
            </div>
          )}

          <label className="block text-sm font-medium text-[#171717] sm:max-w-xs">Rough price per sale (₹)
            <input type="number" min="0" className={box}
              placeholder="e.g. 180 or 799"
              value={form.rough_price} onChange={set("rough_price")} />
          </label>
        </div>

        <div className={card + " space-y-4"}>
          <p className="text-sm font-semibold text-[#171717]">About you and your resources (optional)</p>
          <div>
            <p className="mb-2 text-sm font-medium text-[#525252]">Experience in this field</p>
            <Chips options={EXPERIENCE} value={form.experience} onPick={pick("experience")} />
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-[#525252]">Team</p>
            <Chips options={TEAMS} value={form.team} onPick={pick("team")} />
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-[#525252]">Money you can put in (₹)</p>
            <Chips options={BUDGET_BANDS} value={form.budget_band} onPick={pick("budget_band")} />
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-[#525252]">Hours per week</p>
            <Chips options={HOURS} value={form.hours_band} onPick={pick("hours_band")} />
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-[#525252]">Where are you now?</p>
            <Chips options={STAGES} value={form.stage} onPick={pick("stage")} />
          </div>
        </div>

        <label className="block text-sm font-medium text-[#171717]">Product or service details (optional)
          <textarea className={box} rows={2} value={form.product_description}
            placeholder="e.g. Portion sizes, delivery schedule, key software features, or packages"
            onChange={set("product_description")} />
        </label>

        <div>
          <p className="mb-1.5 text-sm font-medium text-[#171717]">Photos or documents (optional, up to 5 MB each)</p>
          <input type="file" multiple onChange={addFiles}
            accept=".jpg,.jpeg,.png,.webp,.pdf,.doc,.docx,.txt" className="text-sm text-[#525252] file:mr-3 file:rounded-lg file:border file:border-[#E5E5E5] file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#171717] hover:file:bg-[#FAFAFA]" />
          {fileMsg && <p className="mt-1.5 text-sm text-[#DC2626]">{fileMsg}</p>}
          {files.length > 0 && (
            <ul className="mt-2 space-y-1.5 text-sm">
              {files.map((f) => (
                <li key={f.id} className="flex items-center justify-between rounded-lg border border-[#E5E5E5] bg-white px-3 py-2">
                  <span className="text-[#171717]">{f.file_name} <span className="text-[#737373]">({kb(f.size_bytes)})</span></span>
                  <button className="text-xs font-semibold text-[#DC2626] hover:underline" onClick={() => removeFile(f.id)}>Remove</button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {error && <p className="text-sm font-medium text-[#DC2626]">{error}</p>}

        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={save} disabled={busy}
            className="inline-flex h-10 items-center justify-center rounded-lg border border-[#DC2626] bg-white px-4 text-sm font-semibold text-[#DC2626] transition-colors hover:bg-[#FEE2E2]/50 disabled:opacity-50">
            {busy ? "Saving..." : "Save"}
          </button>
          <button type="button" onClick={saveDraft} className="inline-flex h-10 items-center justify-center rounded-lg border border-[#E5E5E5] bg-white px-4 text-sm font-medium text-[#171717] hover:bg-[#FAFAFA]">Save draft</button>
          <button type="button" onClick={restoreDraft} disabled={!draftAt}
            className="inline-flex h-10 items-center justify-center rounded-lg border border-[#E5E5E5] bg-white px-4 text-sm font-medium text-[#171717] hover:bg-[#FAFAFA] disabled:text-[#A3A3A3]">Restore saved draft</button>
          <button type="button" onClick={clearForm} className="inline-flex h-10 items-center justify-center rounded-lg border border-[#E5E5E5] bg-white px-4 text-sm font-medium text-[#171717] hover:bg-[#FAFAFA]">Clear form</button>
          <span className="text-sm font-medium text-[#16A34A]">{msg}</span>
          {clearedBackup && (
            <button type="button" onClick={undoClear} className="text-sm font-semibold text-[#16A34A] underline">
              Undo
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-[#E5E5E5] pt-5">
          <button onClick={() => nav("/ideas")} className="inline-flex h-10 items-center justify-center rounded-lg border border-[#E5E5E5] bg-white px-4 text-sm font-medium text-[#171717] hover:bg-[#FAFAFA]">Back to ideas</button>
          <button onClick={next} disabled={!allFilled || busy}
            className="inline-flex h-10 items-center justify-center rounded-lg bg-[#DC2626] px-5 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(220,38,38,0.2)] transition-colors hover:bg-[#991B1B] disabled:cursor-not-allowed disabled:bg-[#E5E5E5] disabled:text-[#A3A3A3] disabled:shadow-none">
            {t.next}
          </button>
          {!allFilled && <span className="text-sm text-[#737373]">Fill the {requiredList.length} required details to continue.</span>}
        </div>
      </div>

      <aside className="h-fit space-y-4 md:sticky md:top-20">
        <div className={card}>
          <p className="mb-2 text-sm font-semibold text-[#171717]">Your idea so far</p>
          <p className="text-sm leading-relaxed text-[#525252]">
            I want to start {/^[aeiou]/i.test(form.business_type || "") ? "an" : "a"} <b className="text-[#171717]">{form.business_type || "[business type]"}</b> business{" "}
            {isOnlineOnly ? <b className="text-[#171717]">online anywhere</b> : isMultiCity ? <>across <b className="text-[#171717]">{place || "[cities]"}</b></> : <>in <b className="text-[#171717]">{place || "[city]"}</b></>} for{" "}
            <b className="text-[#171717]">{form.who_for.trim() || "[who it is for]"}</b>, who struggle with{" "}
            <b className="text-[#171717]">{form.problem.trim().replace(/\.+$/, "") || "[a problem]"}</b>. I will earn money through{" "}
            <b className="text-[#171717]">{form.revenue_model ? form.revenue_model.toLowerCase() : "[how you earn]"}</b>
            {form.rough_price !== "" && <> at about <b className="text-[#171717]">₹{form.rough_price}</b></>}.
          </p>
        </div>

        <div className={card}>
          <div className="mb-2 flex justify-between text-sm font-semibold">
            <span className="text-[#171717]">Required details</span>
            <span className={allFilled ? "text-[#16A34A]" : "text-[#737373]"}>{filled} of {requiredList.length}</span>
          </div>
          <div className="h-2 rounded-full bg-[#E5E5E5]">
            <div className={`h-2 rounded-full transition-all ${allFilled ? "bg-[#16A34A]" : "bg-[#DC2626]"}`}
              style={{ width: `${(filled / requiredList.length) * 100}%` }} />
          </div>
          <ul className="mt-3 space-y-1.5 text-sm">
            {status.map((s) => (
              <li key={s.key} className={s.ok ? "font-medium text-[#16A34A]" : "text-[#737373]"}>
                {s.ok ? "✓" : "○"} {s.label}
              </li>
            ))}
          </ul>
        </div>

        <div className={card}>
          <div className="mb-2 flex justify-between text-sm font-semibold">
            <span className="text-[#171717]">Idea clarity</span>
            <span style={{ color: CLARITY_COLOR[hints.level] }}>{hints.level}</span>
          </div>
          {form.idea_text.trim() === "" ? (
            <p className="text-sm text-[#737373]">Type your idea and we will check how clear it is.</p>
          ) : hints.missing.length === 0 ? (
            <p className="text-sm font-medium text-[#16A34A]">Your idea covers who, money, how often and detail.</p>
          ) : (
            <ul className="list-disc space-y-1 pl-5 text-sm text-[#737373]">
              {hints.missing.map((m) => <li key={m.key}>{m.hint}</li>)}
            </ul>
          )}
        </div>

        <div className={card}>
          <p className="mb-2 text-sm font-semibold text-[#171717]">Similar businesses to look up</p>
          {similar ? (
            <ul className="list-disc space-y-1 pl-5 text-sm text-[#737373]">
              {similar.map((s) => <li key={s}>{s}</li>)}
            </ul>
          ) : (
            <p className="text-sm text-[#737373]">Choose a business type to see examples.</p>
          )}
        </div>

        <div className={card}>
          <p className="mb-2 text-sm font-semibold text-[#171717]">Location check</p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-[#737373]">
            {notes.length ? notes.map((n) => <li key={n}>{n}</li>) : <li>Pick an area type and reach to see notes.</li>}
          </ul>
        </div>
      </aside>
    </div>
  );
}