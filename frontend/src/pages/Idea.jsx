import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, Check, Globe } from "lucide-react";
import { api, upload } from "../lib/api";
import {
  BUSINESS_TYPES, REVENUE_MODELS, AREA_TYPES, REACHES, REQUIRED,
  EXPERIENCE, TEAMS, BUDGET_BANDS, HOURS, STAGES,
  TEXT, SPEECH_LANG, EXAMPLES, SIMILAR, locationNotes,
} from "../lib/options";
import { clarity } from "../lib/clarity";
import {
  ALERT_DANGER,
  BTN_PRIMARY,
  BTN_SECONDARY,
  BTN_SECONDARY_XS,
  CHIP_SELECTED,
  CHIP_UNSELECTED,
} from "../lib/semanticTokens";
import StepBar from "../components/StepBar";
import StepError from "../components/StepError";
import PageLoader from "../components/PageLoader";
import { notifyStepProgress } from "../lib/stepAccess";

const FIELDS = [
  "title", "business_type", "idea_text", "who_for", "problem", "revenue_model",
  "product_description", "rough_price", "city", "state", "area_type", "reach",
  "experience", "team", "budget_band", "hours_band", "stage", "report_language",
];
const EMPTY = Object.fromEntries(FIELDS.map((f) => [f, ""]));
const MAX_FILE = 5 * 1024 * 1024;
const box = "mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] placeholder:text-[var(--muted)] transition-colors focus:border-[var(--brand)]";
const card = "rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 sm:p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]";
const CLARITY_COLOR = { Vague: "var(--danger)", Okay: "var(--warning)", Clear: "var(--brand)" };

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
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm transition-colors ${
              selected ? CHIP_SELECTED : CHIP_UNSELECTED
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
  const [ideaTextBackup, setIdeaTextBackup] = useState("");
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
      notifyStepProgress();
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
  const clearIdeaText = () => {
    if (!form?.idea_text) return;
    setIdeaTextBackup(form.idea_text);
    setForm((f) => ({ ...f, idea_text: "" }));
  };
  const undoIdeaText = () => {
    if (!ideaTextBackup) return;
    setForm((f) => ({ ...f, idea_text: ideaTextBackup }));
    setIdeaTextBackup("");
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
  if (!form) {
    return (
      <PageLoader
        stepId={id}
        currentStep={1}
        title="Loading Step 1 · Your idea"
        subtitle="Loading your saved concept, target audience, and uploaded notes..."
      />
    );
  }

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
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">{t.title}</h1>
            <p className="mt-1 text-sm text-[var(--muted)]">{t.subtitle}</p>
          </div>
        </div>

        <label className="block text-sm font-medium text-[var(--text)]">Idea name (optional)
          <input className={box} value={form.title} onChange={set("title")}
            maxLength={120} placeholder="Untitled idea" />
        </label>

        <div>
          <p className="mb-2 text-sm font-medium text-[var(--text)]">What kind of business is it?</p>
          <Chips options={BUSINESS_TYPES} value={form.business_type} onPick={pickType} />
          <button type="button" onClick={useExample} disabled={!form.business_type}
            className="mt-2.5 inline-flex items-center text-xs font-semibold text-[var(--brand)] hover:text-[var(--brand-hover)] hover:underline disabled:text-[var(--muted)] disabled:no-underline">
            {form.business_type ? "Use an example" : "Choose a type to use an example"}
          </button>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="idea" className="text-sm font-medium text-[var(--text)]">Your idea (15 to 1000 characters) *</label>
            <button type="button" onClick={toggleVoice}
              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors ${listening ? "border-[var(--brand)] bg-[var(--brand-tint)] text-[var(--brand)]" : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--brand)] hover:text-[var(--text)]"}`}>
              {listening ? "Stop listening" : "🎤 Speak"}
            </button>
          </div>
          <textarea id="idea" className={box} rows={3} maxLength={1000}
            placeholder="Describe what you sell, how often customers buy, and what makes it worth paying for..."
            value={form.idea_text} onChange={set("idea_text")} />
          <div className="mt-1 flex justify-between text-xs text-[var(--muted)]">
            <span className="text-[var(--warning)]">{voiceMsg}</span>
            <span>{form.idea_text.length} / 1000</span>
          </div>
        </div>

        <label className="block text-sm font-medium text-[var(--text)]">Who is it for? *
          <input className={box} value={form.who_for} onChange={set("who_for")}
            placeholder="e.g. clinic owners, college students, busy families" />
        </label>
        <label className="block text-sm font-medium text-[var(--text)]">What problem does it solve? *
          <textarea className={box} rows={2} value={form.problem} onChange={set("problem")}
            placeholder="e.g. Busy working professionals struggle to find fresh, healthy home-style lunches daily" />
        </label>

        <div>
          <p className="mb-2 text-sm font-medium text-[var(--text)]">How will you earn money? *</p>
          {revenueOptions.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">Choose a business type first.</p>
          ) : (
            <Chips options={revenueOptions} value={form.revenue_model} onPick={pick("revenue_model")} />
          )}
        </div>

        <div className={card + " space-y-4"}>
          <p className="text-sm font-semibold text-[var(--text)]">Where you sell & rough price</p>
          <div>
            <p className="mb-2 text-sm font-medium text-[var(--muted)]">Customer reach</p>
            <Chips options={REACHES} value={form.reach} onPick={pick("reach")} />
          </div>

          {isOnlineOnly ? (
            <div className="flex items-start gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--page)] px-3.5 py-2.5 text-xs text-[var(--text)]">
              <Globe className="mt-0.5 h-4 w-4 shrink-0 text-[var(--muted)]" aria-hidden="true" />
              <span>
                <b>Online anywhere selected</b> — no fixed city, state, or local area type is required.
              </span>
            </div>
          ) : isMultiCity ? (
            <div className="space-y-3">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium text-[var(--text)]">Cities / hubs *
                  <input
                    className={box}
                    value={form.city}
                    onChange={set("city")}
                    maxLength={80}
                    placeholder="e.g. Pune, Nashik, Kolhapur"
                  />
                </label>
                <label className="block text-sm font-medium text-[var(--text)]">Region or states (optional)
                  <input
                    className={box}
                    value={form.state}
                    onChange={set("state")}
                    maxLength={80}
                    placeholder="e.g. Maharashtra"
                  />
                </label>
              </div>
              <p className="text-xs text-[var(--muted)]">
                Serving multiple cities — list the starting cities you plan to cover (area type not needed).
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium text-[var(--text)]">City *
                <input
                  className={box}
                  value={form.city}
                  onChange={set("city")}
                  maxLength={80}
                  placeholder="e.g. Pune"
                />
              </label>
              <label className="block text-sm font-medium text-[var(--text)]">State
                <input
                  className={box}
                  value={form.state}
                  onChange={set("state")}
                  maxLength={80}
                  placeholder="e.g. Maharashtra"
                />
              </label>
              <div className="sm:col-span-2">
                <p className="mb-2 text-sm font-medium text-[var(--muted)]">Area type</p>
                <Chips options={AREA_TYPES} value={form.area_type} onPick={pick("area_type")} />
              </div>
            </div>
          )}

          <label className="block text-sm font-medium text-[var(--text)] sm:max-w-xs">Rough price per sale (₹)
            <input type="number" min="0" className={box}
              placeholder="e.g. 180 or 799"
              value={form.rough_price} onChange={set("rough_price")} />
          </label>
        </div>

        <div className={card + " space-y-4"}>
          <p className="text-sm font-semibold text-[var(--text)]">About you and your resources (optional)</p>
          <div>
            <p className="mb-2 text-sm font-medium text-[var(--muted)]">Experience in this field</p>
            <Chips options={EXPERIENCE} value={form.experience} onPick={pick("experience")} />
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-[var(--muted)]">Team</p>
            <Chips options={TEAMS} value={form.team} onPick={pick("team")} />
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-[var(--muted)]">Money you can put in (₹)</p>
            <Chips options={BUDGET_BANDS} value={form.budget_band} onPick={pick("budget_band")} />
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-[var(--muted)]">Hours per week</p>
            <Chips options={HOURS} value={form.hours_band} onPick={pick("hours_band")} />
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-[var(--muted)]">Where are you now?</p>
            <Chips options={STAGES} value={form.stage} onPick={pick("stage")} />
          </div>
        </div>

        <label className="block text-sm font-medium text-[var(--text)]">Product or service details (optional)
          <textarea className={box} rows={2} value={form.product_description}
            placeholder="e.g. Portion sizes, delivery schedule, key software features, or packages"
            onChange={set("product_description")} />
        </label>

        <div>
          <p className="mb-1.5 text-sm font-medium text-[var(--text)]">Photos or documents (optional, up to 5 MB each)</p>
          <input type="file" multiple onChange={addFiles}
            accept=".jpg,.jpeg,.png,.webp,.pdf,.doc,.docx,.txt" className="text-sm text-[var(--muted)] file:mr-3 file:rounded-lg file:border file:border-[var(--border-subtle)] file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[var(--text)] hover:file:bg-[var(--page)]" />
          {fileMsg && (
            <p className={`mt-1.5 text-xs font-medium ${ALERT_DANGER}`}>
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{fileMsg}</span>
            </p>
          )}
          {files.length > 0 && (
            <ul className="mt-2 space-y-1.5 text-sm">
              {files.map((f) => (
                <li key={f.id} className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2">
                  <span className="text-[var(--text)]">{f.file_name} <span className="text-[var(--muted)]">({kb(f.size_bytes)})</span></span>
                  <button className="text-xs font-medium text-[var(--muted)] hover:text-[var(--danger)] hover:underline" onClick={() => removeFile(f.id)}>Remove</button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {error && (
          <div className={`text-sm font-medium ${ALERT_DANGER}`}>
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={save} disabled={busy} className={BTN_SECONDARY}>
            {busy ? "Saving..." : "Save"}
          </button>
          <button type="button" onClick={saveDraft} className={BTN_SECONDARY}>Save draft</button>
          <button type="button" onClick={restoreDraft} disabled={!draftAt} className={BTN_SECONDARY}>Restore saved draft</button>
          <button type="button" onClick={clearForm} className={BTN_SECONDARY}>Clear form</button>
          <span className="text-sm font-medium text-[var(--success)]">{msg}</span>
          {clearedBackup && (
            <button type="button" onClick={undoClear} className="text-sm font-semibold text-[var(--success)] underline">
              Undo
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-subtle)] pt-5">
          <button onClick={() => nav("/ideas")} className={BTN_SECONDARY}>Back to ideas</button>
          <button onClick={next} disabled={!allFilled || busy} className={BTN_PRIMARY}>
            {t.next}
          </button>
          {!allFilled && <span className="text-sm text-[var(--muted)]">Fill the {requiredList.length} required details to continue.</span>}
        </div>
      </div>

      <aside className="h-fit space-y-4 md:sticky md:top-20">
        <div className={card}>
          <p className="mb-2 text-sm font-semibold text-[var(--text)]">Your idea so far</p>
          <p className="text-sm leading-relaxed text-[var(--muted)]">
            I want to start {/^[aeiou]/i.test(form.business_type || "") ? "an" : "a"} <b className="text-[var(--text)]">{form.business_type || "[business type]"}</b> business{" "}
            {isOnlineOnly ? <b className="text-[var(--text)]">online anywhere</b> : isMultiCity ? <>across <b className="text-[var(--text)]">{place || "[cities]"}</b></> : <>in <b className="text-[var(--text)]">{place || "[city]"}</b></>} for{" "}
            <b className="text-[var(--text)]">{form.who_for.trim() || "[who it is for]"}</b>, who struggle with{" "}
            <b className="text-[var(--text)]">{form.problem.trim().replace(/\.+$/, "") || "[a problem]"}</b>. I will earn money through{" "}
            <b className="text-[var(--text)]">{form.revenue_model ? form.revenue_model.toLowerCase() : "[how you earn]"}</b>
            {form.rough_price !== "" && <> at about <b className="text-[var(--text)]">₹{form.rough_price}</b></>}.
          </p>
        </div>

        <div className={card}>
          <div className="mb-2 flex items-center justify-between text-sm font-semibold">
            <span className="text-[var(--text)]">Required details</span>
            <span className={allFilled ? "rounded-md border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 text-xs font-semibold text-[#B91C1C]" : "text-[var(--muted)]"}>
              {filled} of {requiredList.length}
            </span>
          </div>
          <div className="h-2 rounded-full bg-[var(--track)]">
            <div className={`h-2 rounded-full transition-all ${allFilled ? "bg-[#EF4444]" : "bg-[var(--brand)]"}`}
              style={{ width: `${(filled / requiredList.length) * 100}%` }} />
          </div>
          <ul className="mt-3 space-y-1.5 text-sm">
            {status.map((s) => (
              <li
                key={s.key}
                className={
                  s.ok
                    ? "rounded-md border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1 font-medium text-[#B91C1C]"
                    : "px-1 text-[var(--muted)]"
                }
              >
                {s.ok ? "✓" : "○"} {s.label}
              </li>
            ))}
          </ul>
        </div>

        <div className={card}>
          <div className="mb-2.5 flex items-center justify-between gap-2 text-sm font-semibold">
            <div className="flex items-center gap-2">
              <span className="text-[var(--text)]">Idea clarity</span>
              {form.idea_text.trim() !== "" && (
                <span
                  className={
                    hints.level === "Clear"
                      ? "rounded-md border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 text-xs font-semibold text-[#B91C1C]"
                      : "text-xs font-semibold"
                  }
                  style={hints.level === "Clear" ? undefined : { color: CLARITY_COLOR[hints.level] }}
                >
                  {hints.level}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={clearIdeaText}
              disabled={form.idea_text.trim() === ""}
              className={BTN_SECONDARY_XS}
            >
              Clear
            </button>
          </div>
          {form.idea_text.trim() === "" ? (
            <div className="space-y-2">
              <p className="text-sm text-[var(--muted)]">Type your idea and we will check how clear it is.</p>
              {ideaTextBackup && (
                <button type="button" onClick={undoIdeaText} className={BTN_SECONDARY_XS}>
                  Undo clear
                </button>
              )}
            </div>
          ) : hints.missing.length === 0 ? (
            <p className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-sm font-medium text-[#B91C1C]">
              Your idea covers who, money, how often and detail.
            </p>
          ) : (
            <ul className="list-disc space-y-1 pl-5 text-sm text-[var(--muted)]">
              {hints.missing.map((m) => <li key={m.key}>{m.hint}</li>)}
            </ul>
          )}
        </div>

        <div className={card}>
          <p className="mb-2 text-sm font-semibold text-[var(--text)]">Similar businesses to look up</p>
          {similar ? (
            <ul className="list-disc space-y-1 pl-5 text-sm text-[var(--muted)]">
              {similar.map((s) => <li key={s}>{s}</li>)}
            </ul>
          ) : (
            <p className="text-sm text-[var(--muted)]">Choose a business type to see examples.</p>
          )}
        </div>

        <div className={card}>
          <p className="mb-2 text-sm font-semibold text-[var(--text)]">Location check</p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-[var(--muted)]">
            {notes.length ? notes.map((n) => <li key={n}>{n}</li>) : <li>Pick an area type and reach to see notes.</li>}
          </ul>
        </div>
      </aside>
    </div>
  );
}