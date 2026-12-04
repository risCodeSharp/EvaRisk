import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import QRCode from "qrcode";
import StepBar from "../components/StepBar";
import { api } from "../lib/api";
import { TEST_LABELS, evaluateEvidence } from "../lib/evidence";

const ALL_TYPES = ["interviews", "survey", "waitlist", "price_test"];
const card = "rounded-xl border border-[#E3E1D8] bg-white p-4";
const box = "mt-1 w-full rounded-lg border border-[#CFCDC2] bg-white p-2 text-sm";

const DEFAULT_QUESTIONS = [
  { text: "Would you pay for this offer?", question_type: "yes_or_no", optionsText: "" },
  { text: "How often would you buy or use it?", question_type: "choice", optionsText: "Every week, Every month, Once in a while, Not interested" },
  { text: "What is the main thing you would want improved?", question_type: "short_text", optionsText: "" },
];

const SCENARIOS = {
  "Friends only": {
    testTypes: ["interviews", "survey", "price_test"],
    interviewsPeople: "5",
    interviewsYes: "5",
    surveyAnswers: "12",
    surveyWouldPay: "12",
    waitlistSignups: "",
    waitlistTarget: "20",
    priceTestAcceptedPercent: "90",
  },
  "Realistic": {
    testTypes: ["interviews", "survey", "waitlist", "price_test"],
    interviewsPeople: "10",
    interviewsYes: "8",
    surveyAnswers: "34",
    surveyWouldPay: "16",
    waitlistSignups: "9",
    waitlistTarget: "20",
    priceTestAcceptedPercent: "47",
  },
  "Strong proof": {
    testTypes: ["interviews", "survey", "waitlist", "price_test"],
    interviewsPeople: "15",
    interviewsYes: "12",
    surveyAnswers: "45",
    surveyWouldPay: "25",
    waitlistSignups: "24",
    waitlistTarget: "20",
    priceTestAcceptedPercent: "55",
  },
  "Clear all": {
    testTypes: ["interviews", "survey", "waitlist", "price_test"],
    interviewsPeople: "",
    interviewsYes: "",
    surveyAnswers: "",
    surveyWouldPay: "",
    waitlistSignups: "",
    waitlistTarget: "20",
    priceTestAcceptedPercent: "",
  },
};

const toStr = (v) => (v === null || v === undefined ? "" : String(v));
const toIntOrNull = (s) => (s === "" ? null : Math.max(0, Math.trunc(Number(s) || 0)));
const toNumOrNull = (s) => (s === "" ? null : Number(s));

function PassPill({ status }) {
  if (!status || !status.hasResults) {
    return <span className="rounded-full bg-[#F6F5F0] px-2.5 py-0.5 text-xs text-[#5F625B]">No results yet</span>;
  }
  return status.passed ? (
    <span className="rounded-full bg-[#E6F0EC] px-2.5 py-0.5 text-xs font-medium text-[#2F6F5E]">Passed</span>
  ) : (
    <span className="rounded-full bg-[#F7ECD9] px-2.5 py-0.5 text-xs font-medium text-[#B7791F]">Not yet</span>
  );
}

export default function Tests() {
  const { id } = useParams();
  const nav = useNavigate();

  const [title, setTitle] = useState("");
  const [form, setForm] = useState(null);
  const [testTitle, setTestTitle] = useState("");
  const [closesAt, setClosesAt] = useState("");
  const [questions, setQuestions] = useState(DEFAULT_QUESTIONS);
  const [shareToken, setShareToken] = useState(null);
  const [qrUrl, setQrUrl] = useState("");
  const [pubCounts, setPubCounts] = useState({ total: 0, pay: 0, wait: 0 });
  const [oldProofScore, setOldProofScore] = useState(30);

  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const applyState = useCallback((ideaTitle, st) => {
    setTitle(ideaTitle);
    setTestTitle(st.title || `Feedback on ${ideaTitle}`);
    setClosesAt(st.closes_at || "");
    setShareToken(st.share_token || null);
    setOldProofScore(st.old_validation_score ?? 30);
    setPubCounts({
      total: st.public_responses_count || 0,
      pay: st.public_would_pay_count || 0,
      wait: st.public_waitlist_count || 0,
    });
    if (st.questions && st.questions.length > 0) {
      setQuestions(
        st.questions.map((q) => ({
          text: q.text,
          question_type: q.question_type,
          optionsText: (q.options || []).join(", "),
        })),
      );
    } else {
      setQuestions(DEFAULT_QUESTIONS);
    }
    setForm({
      testTypes: st.test_types && st.test_types.length > 0 ? st.test_types : ALL_TYPES,
      interviewsPeople: toStr(st.interviews_people),
      interviewsYes: toStr(st.interviews_yes),
      surveyAnswers: toStr(st.survey_answers),
      surveyWouldPay: toStr(st.survey_would_pay),
      waitlistSignups: toStr(st.waitlist_signups),
      waitlistTarget: toStr(st.waitlist_target ?? 20),
      priceTestAcceptedPercent: toStr(st.price_test_accepted_percent),
    });
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [idea, st] = await Promise.all([
          api(`/api/ideas/${id}`),
          api(`/api/ideas/${id}/tests/results`),
        ]);
        if (active) applyState(idea.title, st);
      } catch (e) {
        if (active) setError(e.message);
      }
    })();
    return () => { active = false; };
  }, [id, applyState]);

  const shareLink = shareToken ? `${window.location.origin}/t/${shareToken}` : "";

  useEffect(() => {
    if (!shareLink) return;
    let active = true;
    QRCode.toDataURL(shareLink, { width: 160, margin: 1 })
      .then((url) => { if (active) setQrUrl(url); })
      .catch(() => { if (active) setQrUrl(""); });
    return () => { active = false; };
  }, [shareLink]);

  const ev = useMemo(() => {
    if (!form) return null;
    return evaluateEvidence(
      {
        selectedTypes: form.testTypes,
        interviewsPeople: form.interviewsPeople,
        interviewsYes: form.interviewsYes,
        surveyAnswers: form.surveyAnswers,
        surveyWouldPay: form.surveyWouldPay,
        waitlistSignups: form.waitlistSignups,
        waitlistTarget: form.waitlistTarget,
        priceTestAcceptedPercent: form.priceTestAcceptedPercent,
      },
      oldProofScore,
    );
  }, [form, oldProofScore]);

  const statusByType = useMemo(() => {
    const map = {};
    if (ev) ev.statuses.forEach((s) => { map[s.testType] = s; });
    return map;
  }, [ev]);

  const toggleType = (t) => {
    setForm((f) => {
      const has = f.testTypes.includes(t);
      const next = has ? f.testTypes.filter((x) => x !== t) : [...f.testTypes, t];
      return { ...f, testTypes: next };
    });
  };

  const applyScenario = (name) => {
    setMsg("");
    setError("");
    setForm({ ...SCENARIOS[name] });
  };

  const updateQuestion = (idx, key, val) => {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, [key]: val } : q)));
  };

  const addQuestion = () => {
    setQuestions((prev) => [...prev, { text: "", question_type: "short_text", optionsText: "" }]);
  };

  const removeQuestion = (idx) => {
    setQuestions((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const save = async () => {
    setError("");
    setMsg("");
    const cleanQuestions = questions
      .filter((q) => q.text.trim().length >= 2)
      .map((q, idx) => ({
        position: idx + 1,
        text: q.text.trim(),
        question_type: q.question_type,
        options:
          q.question_type === "yes_or_no"
            ? ["Yes", "No"]
            : q.question_type === "choice"
              ? q.optionsText.split(",").map((s) => s.trim()).filter(Boolean)
              : [],
      }));

    setBusy(true);
    try {
      const saved = await api(`/api/ideas/${id}/tests`, {
        method: "POST",
        body: {
          test_types: form.testTypes,
          title: testTitle.trim() || "Quick customer test",
          closes_at: closesAt || null,
          questions: cleanQuestions,
          interviews_people: toIntOrNull(form.interviewsPeople),
          interviews_yes: toIntOrNull(form.interviewsYes),
          survey_answers: toIntOrNull(form.surveyAnswers),
          survey_would_pay: toIntOrNull(form.surveyWouldPay),
          waitlist_signups: toIntOrNull(form.waitlistSignups),
          waitlist_target: Math.max(1, Number(form.waitlistTarget) || 20),
          price_test_accepted_percent: toNumOrNull(form.priceTestAcceptedPercent),
        },
      });
      applyState(title, saved);
      setMsg(saved.has_results ? `Saved. Evidence score ${saved.evidence_score}.` : "Saved test link and settings.");
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const refreshCounts = async () => {
    setError("");
    try {
      const st = await api(`/api/ideas/${id}/tests/results`);
      applyState(title, st);
      setMsg(`Refreshed. ${st.public_responses_count} public response(s) recorded.`);
    } catch (e) {
      setError(e.message);
    }
  };

  const next = async () => {
    if (await save()) nav(`/ideas/${id}/summary`);
  };

  if (error && !form) return <p className="p-6 text-[#C0463A]">{error}</p>;
  if (!form) return <p className="p-6">Loading...</p>;

  return (
    <div className="mx-auto max-w-[1120px] p-6">
      <StepBar id={id} current={5} />
      <p className="text-sm text-[#5F625B]">{title}</p>
      <h1 className="mb-4 text-2xl font-semibold">Test with real people</h1>

      <div className="grid gap-6 md:grid-cols-[1.3fr_1fr]">
        <div className="space-y-4">
          <div className={card}>
            <p className="mb-2 text-sm font-medium">Try a scenario</p>
            <div className="flex flex-wrap gap-2">
              {Object.keys(SCENARIOS).map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => applyScenario(name)}
                  className="rounded-lg border border-[#CFCDC2] px-3 py-1.5 text-sm"
                >
                  {name}
                </button>
              ))}
            </div>
          </div>

          <div className={card}>
            <p className="mb-2 text-sm font-medium">Choose which tests to include</p>
            <div className="flex flex-wrap gap-2">
              {ALL_TYPES.map((t) => {
                const active = form.testTypes.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => toggleType(t)}
                    className={`rounded-[20px] border px-3 py-1.5 text-sm ${
                      active ? "border-[#2F6F5E] bg-[#2F6F5E] text-white" : "border-[#CFCDC2] bg-white"
                    }`}
                  >
                    {TEST_LABELS[t]}
                  </button>
                );
              })}
            </div>
          </div>

          {form.testTypes.includes("interviews") && (
            <div className={card}>
              <div className="mb-2 flex items-center justify-between">
                <div>
                  <h2 className="font-semibold">1. Interviews (manual entry)</h2>
                  <p className="text-xs text-[#5F625B]">Pass rule: at least 10 people and 70% yes.</p>
                </div>
                <PassPill status={statusByType.interviews} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm">People interviewed
                  <input
                    type="number"
                    min="0"
                    className={box}
                    value={form.interviewsPeople}
                    onChange={(e) => setForm((f) => ({ ...f, interviewsPeople: e.target.value }))}
                  />
                </label>
                <label className="text-sm">People who said yes
                  <input
                    type="number"
                    min="0"
                    className={box}
                    value={form.interviewsYes}
                    onChange={(e) => setForm((f) => ({ ...f, interviewsYes: e.target.value }))}
                  />
                </label>
              </div>
            </div>
          )}

          {form.testTypes.includes("survey") && (
            <div className={card}>
              <div className="mb-2 flex items-center justify-between">
                <div>
                  <h2 className="font-semibold">2. Survey</h2>
                  <p className="text-xs text-[#5F625B]">
                    Pass rule: at least 30 answers and 40% would pay. Public form answers update this automatically.
                  </p>
                </div>
                <PassPill status={statusByType.survey} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm">Total survey answers
                  <input
                    type="number"
                    min="0"
                    className={box}
                    value={form.surveyAnswers}
                    onChange={(e) => setForm((f) => ({ ...f, surveyAnswers: e.target.value }))}
                  />
                </label>
                <label className="text-sm">Answers that would pay
                  <input
                    type="number"
                    min="0"
                    className={box}
                    value={form.surveyWouldPay}
                    onChange={(e) => setForm((f) => ({ ...f, surveyWouldPay: e.target.value }))}
                  />
                </label>
              </div>
              {pubCounts.total > 0 && (
                <p className="mt-2 text-xs text-[#2F6F5E]">
                  Includes {pubCounts.total} public form response(s) ({pubCounts.pay} would pay).
                </p>
              )}
            </div>
          )}

          {form.testTypes.includes("waitlist") && (
            <div className={card}>
              <div className="mb-2 flex items-center justify-between">
                <div>
                  <h2 className="font-semibold">3. Waitlist</h2>
                  <p className="text-xs text-[#5F625B]">Pass rule: signups meet or exceed your target.</p>
                </div>
                <PassPill status={statusByType.waitlist} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm">Waitlist signups
                  <input
                    type="number"
                    min="0"
                    className={box}
                    value={form.waitlistSignups}
                    onChange={(e) => setForm((f) => ({ ...f, waitlistSignups: e.target.value }))}
                  />
                </label>
                <label className="text-sm">Target signups
                  <input
                    type="number"
                    min="1"
                    className={box}
                    value={form.waitlistTarget}
                    onChange={(e) => setForm((f) => ({ ...f, waitlistTarget: e.target.value }))}
                  />
                </label>
              </div>
              {pubCounts.wait > 0 && (
                <p className="mt-2 text-xs text-[#2F6F5E]">
                  Includes {pubCounts.wait} email signup(s) from the public form.
                </p>
              )}
            </div>
          )}

          {form.testTypes.includes("price_test") && (
            <div className={card}>
              <div className="mb-2 flex items-center justify-between">
                <div>
                  <h2 className="font-semibold">4. Price test</h2>
                  <p className="text-xs text-[#5F625B]">Pass rule: between 30% and 80% accepted the tested price.</p>
                </div>
                <PassPill status={statusByType.price_test} />
              </div>
              <label className="block text-sm">Accepted price (%)
                <input
                  type="number"
                  min="0"
                  max="100"
                  className={box}
                  value={form.priceTestAcceptedPercent}
                  onChange={(e) => setForm((f) => ({ ...f, priceTestAcceptedPercent: e.target.value }))}
                />
              </label>
            </div>
          )}

          <div className={`${card} space-y-3`}>
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Public test form & share link</h2>
              {shareToken && (
                <button
                  type="button"
                  onClick={refreshCounts}
                  className="rounded-lg border border-[#2F6F5E] px-3 py-1 text-xs text-[#2F6F5E]"
                >
                  Refresh counts
                </button>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">Form title (shown to testers)
                <input
                  type="text"
                  className={box}
                  value={testTitle}
                  onChange={(e) => setTestTitle(e.target.value)}
                />
              </label>
              <label className="text-sm">Closing date (optional)
                <input
                  type="date"
                  className={box}
                  value={closesAt}
                  onChange={(e) => setClosesAt(e.target.value)}
                />
              </label>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-[#5F625B]">Questions on the public form</p>
                <button type="button" onClick={addQuestion} className="text-xs text-[#2F6F5E] underline">
                  Add question
                </button>
              </div>
              {questions.map((q, idx) => (
                <div key={idx} className="rounded-lg border border-[#E3E1D8] bg-[#F6F5F0] p-2.5 space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      className="w-full rounded-lg border border-[#CFCDC2] bg-white p-1.5 text-sm"
                      placeholder={`Question ${idx + 1}`}
                      value={q.text}
                      onChange={(e) => updateQuestion(idx, "text", e.target.value)}
                    />
                    <select
                      className="rounded-lg border border-[#CFCDC2] bg-white p-1.5 text-xs"
                      value={q.question_type}
                      onChange={(e) => updateQuestion(idx, "question_type", e.target.value)}
                    >
                      <option value="yes_or_no">Yes / No</option>
                      <option value="choice">Choice</option>
                      <option value="short_text">Short text</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => removeQuestion(idx)}
                      className="text-xs text-[#C0463A] underline"
                    >
                      Remove
                    </button>
                  </div>
                  {q.question_type === "choice" && (
                    <input
                      type="text"
                      className="w-full rounded-lg border border-[#CFCDC2] bg-white p-1.5 text-xs"
                      placeholder="Comma-separated options (e.g. Weekly, Monthly)"
                      value={q.optionsText}
                      onChange={(e) => updateQuestion(idx, "optionsText", e.target.value)}
                    />
                  )}
                </div>
              ))}
            </div>

            {shareLink ? (
              <div className="flex flex-wrap items-center gap-4 rounded-lg border border-[#E3E1D8] bg-[#F6F5F0] p-3">
                {qrUrl && <img src={qrUrl} alt="QR code for public test form" className="h-28 w-28 rounded border bg-white p-1" />}
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs font-medium text-[#5F625B]">Share this link with testers (no login required):</p>
                  <a
                    href={`/t/${shareToken}`}
                    target="_blank"
                    rel="noreferrer"
                    className="block break-all text-sm font-medium text-[#2F6F5E] underline"
                  >
                    {shareLink}
                  </a>
                  <p className="text-xs text-[#5F625B]">
                    Public responses received: <b>{pubCounts.total}</b>
                  </p>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={save}
                disabled={busy}
                className="rounded-lg border border-[#2F6F5E] px-3 py-1.5 text-sm font-medium text-[#2F6F5E]"
              >
                Create share link and QR code
              </button>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className={card}>
            <div className="flex items-end justify-between">
              <div>
                <p className="text-sm text-[#5F625B]">Evidence score</p>
                <p className="text-5xl font-semibold text-[#2F6F5E]" aria-label="Evidence score">
                  {ev.hasResults ? ev.evidenceScore : "-"}
                </p>
              </div>
              <span className="rounded-full bg-[#E6F0EC] px-3 py-1 text-sm font-medium text-[#2F6F5E]">
                {ev.hasResults ? ev.band : "No results yet"}
              </span>
            </div>
            <p className="mt-3 text-sm text-[#5F625B]">
              Confidence: <span className="font-medium text-[#1B1D1A]">{ev.confidence}</span>
            </p>
            {ev.unreliable && (
              <p className="mt-2 rounded-lg bg-[#F4E2DF] p-2.5 text-sm font-medium text-[#C0463A]">
                Results look unreliable — two or more reality checks fired.
              </p>
            )}
          </div>

          <div className={card}>
            <h2 className="mb-2 font-semibold">Change in validation score</h2>
            <div className="flex items-baseline gap-3">
              <span className="text-sm text-[#5F625B]">Step 2 proof: {ev.oldValidationScore}</span>
              <span>→</span>
              <span className="text-2xl font-semibold text-[#1B1D1A]" aria-label="New validation score">
                {ev.newValidationScore}
              </span>
              <span className={`text-sm font-medium ${ev.validationChange >= 0 ? "text-[#2F6F5E]" : "text-[#C0463A]"}`}>
                ({ev.validationChange >= 0 ? `+${ev.validationChange}` : ev.validationChange})
              </span>
            </div>
            <p className="mt-1 text-xs text-[#5F625B]">
              40% of your Step 2 proof score + 60% of your real evidence score.
            </p>
          </div>

          <div className={card}>
            <h2 className="mb-2 font-semibold">Reality check</h2>
            {ev.flags.length === 0 ? (
              <p className="text-sm text-[#2F6F5E]">No warnings triggered.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {ev.flags.map((f) => (
                  <li key={f.code} className="rounded-lg bg-[#F4E2DF] p-2.5 text-[#C0463A]">
                    {f.message}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {error && <p className="text-sm text-[#C0463A]">{error}</p>}
          {msg && <p className="text-sm text-[#2F6F5E]">{msg}</p>}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={save}
              disabled={busy}
              className="rounded-lg border border-[#2F6F5E] px-4 py-2 font-medium text-[#2F6F5E]"
            >
              {busy ? "Saving..." : "Save"}
            </button>
            <button
              type="button"
              onClick={next}
              disabled={busy}
              className="rounded-lg bg-[#2F6F5E] px-4 py-2 font-medium text-white"
            >
              Next: final summary
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
