import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Lock, Share2 } from "lucide-react";
import PageLoader from "../components/PageLoader";

const BASE = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");

const FRIENDLY_SECTION = {
  screening: "Quick check",
  current_solution: "How you solve this today",
  pain: "Problem strength",
  price: "Price check",
  commitment: "Early access",
  extra: "Feedback",
  interviews: "Quick background",
  survey: "Your opinion",
  waitlist: "Early access",
  price_test: "Price check",
};

function getDeviceId() {
  let id = localStorage.getItem("tester_device_id");
  if (!id) {
    id = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem("tester_device_id", id);
  }
  return id;
}

function fmtRupees(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return "";
  return `₹${Math.round(n).toLocaleString("en-IN")}`;
}

export default function PublicTest() {
  const { token } = useParams();
  const [searchParams] = useSearchParams();
  const sourceParam = searchParams.get("src") || "direct";
  const sideParam = searchParams.get("side") || "";

  const [formMeta, setFormMeta] = useState(null);
  const [step, setStep] = useState(-1); // -1 = intro offer card, 0..N-1 = questions, N = final friend + consent
  const [answers, setAnswers] = useState({});
  const [otherInputs, setOtherInputs] = useState({});
  const [multiSelections, setMultiSelections] = useState({});
  const [contactVal, setContactVal] = useState("");
  const [isFriend, setIsFriend] = useState(null); // null -> must pick Yes or No
  const [bookingRequested, setBookingRequested] = useState(false);
  const [bookingSlot, setBookingSlot] = useState("Weekend evening");
  const [consent, setConsent] = useState(true);
  const [trap, setTrap] = useState("");
  const [error, setError] = useState("");
  const [doneMsg, setDoneMsg] = useState("");
  const [screenedOutDone, setScreenedOutDone] = useState(false);
  const [copiedFriend, setCopiedFriend] = useState(false);
  const [busy, setBusy] = useState(false);
  const startedAtRef = useRef(0);

  useEffect(() => {
    startedAtRef.current = Date.now();
    const qs = sideParam ? `?side=${encodeURIComponent(sideParam)}` : "";
    let active = true;
    fetch(`${BASE}/api/public/tests/${token}${qs}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || "Test form not found");
        return data;
      })
      .then((data) => {
        if (!active) return;
        setFormMeta(data);
        const initial = {};
        (data.questions || []).forEach((q) => {
          initial[q.id] = "";
        });
        setAnswers(initial);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [token, sideParam]);

  const questions = useMemo(() => formMeta?.questions || [], [formMeta]);
  const totalScreens = questions.length + 1; // N questions + final "know founder & submit" screen
  const pctDone = step < 0 ? 0 : Math.min(100, Math.round(((step + 1) * 100) / Math.max(1, totalScreens)));

  const buildAnswerPayload = (overrideQid = null, overrideVal = null) => {
    return questions.map((q) => {
      if (overrideQid === q.id && overrideVal !== null) {
        return { question_id: q.id, answer_text: String(overrideVal) };
      }
      if (q.question_type === "multiple_choice") {
        const chosen = [...(multiSelections[q.id] || [])];
        if (otherInputs[q.id]?.trim()) chosen.push(`Other: ${otherInputs[q.id].trim()}`);
        return { question_id: q.id, answer_text: chosen.join(", ") };
      }
      let txt = String(answers[q.id] || "");
      if (txt === "__OTHER__" && otherInputs[q.id]?.trim()) {
        txt = `Other: ${otherInputs[q.id].trim()}`;
      } else if (txt === "__OTHER__") {
        txt = "";
      }
      if (q.question_type === "contact" && contactVal.trim()) {
        txt = contactVal.trim();
      }
      return { question_id: q.id, answer_text: txt };
    });
  };

  const submitForm = async (overrideQid = null, overrideVal = null) => {
    setError("");
    if (!consent) {
      setError("Please tick the consent box before submitting.");
      return;
    }
    setBusy(true);
    try {
      const durationSeconds = Math.max(1, Math.round((Date.now() - (startedAtRef.current || Date.now())) / 1000));
      const payload = {
        answers: buildAnswerPayload(overrideQid, overrideVal),
        consent,
        email: contactVal.includes("@") ? contactVal.trim() : null,
        contact: contactVal.trim() || null,
        is_friend: isFriend === true,
        source: sourceParam,
        duration_seconds: durationSeconds,
        booking_requested: bookingRequested,
        booking_slot: bookingRequested ? bookingSlot : null,
        trap,
      };
      const qs = sideParam ? `?side=${encodeURIComponent(sideParam)}` : "";
      const res = await fetch(`${BASE}/api/public/tests/${token}${qs}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Device-Id": getDeviceId(),
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Could not submit your answers");
      setScreenedOutDone(Boolean(data.screened_out));
      setDoneMsg(data.message || "Thank you! Your answers have been recorded.");
    } catch (e2) {
      setError(e2.message);
    } finally {
      setBusy(false);
    }
  };

  const handleNext = () => {
    setError("");
    if (step < 0) {
      setStep(0);
      return;
    }
    const q = questions[step];
    if (!q) return;

    // Validate required answer
    let val = answers[q.id] || "";
    if (q.question_type === "multiple_choice") {
      const sel = multiSelections[q.id] || [];
      val = sel.length > 0 || otherInputs[q.id]?.trim() ? "ok" : "";
    } else if (val === "__OTHER__") {
      val = otherInputs[q.id]?.trim() ? otherInputs[q.id].trim() : "";
    } else if (q.question_type === "contact") {
      val = contactVal.trim();
    }

    if (q.required && !String(val).trim()) {
      setError("Please answer this question before continuing.");
      return;
    }

    // Immediate gentle screen-out when screening question answered No
    if (q.screen_out && q.purpose === "screening" && String(answers[q.id] || "").toLowerCase() === "no") {
      submitForm(q.id, "No");
      return;
    }

    setStep(step + 1);
  };

  const shareWithFriend = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: formMeta?.title || "Quick survey", url });
        return;
      } catch {
        // fallback to copy
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopiedFriend(true);
      setTimeout(() => setCopiedFriend(false), 1800);
    } catch {
      // ignore
    }
  };

  if (error && !formMeta) {
    return (
      <div className="min-h-screen bg-[#FAFAFA] px-4 py-10">
        <div className="mx-auto max-w-md rounded-xl border border-[#FECACA] bg-[#FEE2E2] p-6">
          <p className="text-sm font-medium text-[#991B1B]">{error}</p>
        </div>
      </div>
    );
  }

  if (!formMeta) {
    return (
      <div className="min-h-screen bg-[var(--page)]">
        <PageLoader
          variant="compact"
          maxWidth="max-w-xl"
          title="Loading 1-minute customer survey"
          subtitle="Preparing quick questions tailored to this business idea..."
        />
      </div>
    );
  }

  if (doneMsg) {
    return (
      <div className="min-h-screen bg-[#FAFAFA] px-4 py-12">
        <div className="mx-auto max-w-md space-y-4 rounded-xl border border-[#BBF7D0] bg-[#DCFCE7] p-7 text-center shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <CheckCircle2 className="mx-auto h-10 w-10 text-[#16A34A]" />
          <h1 className="text-2xl font-bold tracking-tight text-[#171717]">
            {screenedOutDone ? "Thanks for your time!" : "Thank you!"}
          </h1>
          <p className="text-sm text-[#15803D]">{doneMsg}</p>
          {!screenedOutDone && (
            <button
              type="button"
              onClick={shareWithFriend}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#DC2626] px-4 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(220,38,38,0.2)] transition-colors hover:bg-[#991B1B]"
            >
              <Share2 className="h-4 w-4" />
              {copiedFriend ? "Link copied!" : "Share with a friend who has this problem"}
            </button>
          )}
        </div>
      </div>
    );
  }

  if (formMeta.is_closed) {
    return (
      <div className="min-h-screen bg-[#FAFAFA] px-4 py-12">
        <div className="mx-auto max-w-md rounded-xl border border-[#E5E5E5] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <h1 className="text-xl font-bold tracking-tight text-[#171717]">{formMeta.title}</h1>
          <p className="mt-2 text-sm text-[#737373]">This feedback survey has reached its goal or closed.</p>
        </div>
      </div>
    );
  }

  const currentQ = step >= 0 && step < questions.length ? questions[step] : null;
  const contactPlaceholder =
    formMeta.contact_mode === "whatsapp"
      ? "WhatsApp number (e.g. 9876543210)"
      : formMeta.contact_mode === "email"
        ? "Email address (you@example.com)"
        : "WhatsApp number or email (optional)";

  return (
    <div className="min-h-screen bg-[#FAFAFA] px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-md overflow-hidden rounded-2xl border border-[#E5E5E5] bg-white shadow-sm">
        <div className="h-1.5 w-full bg-[#DC2626]" />
        <div className="space-y-5 p-6">
          {/* Progress Header */}
          <div className="space-y-2.5 border-b border-[#E5E5E5] pb-4">
            <div className="flex items-center justify-between text-xs text-[#737373]">
              <span className="rounded-full bg-[#FEE2E2] px-3 py-0.5 font-semibold text-[#991B1B]">
                {formMeta.idea_title}
                {formMeta.side === "seller" ? " · Seller partner" : ""}
              </span>
              <span className="font-medium text-[#525252]">
                {step < 0 ? `${questions.length} quick questions` : `Step ${step + 1} of ${totalScreens}`}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#E5E5E5]">
              <div
                className="h-full rounded-full bg-[#DC2626] transition-all duration-300"
                style={{ width: `${pctDone}%` }}
              />
            </div>
          </div>

        {/* Screen -1: Offer card + Pitch */}
        {step < 0 && (
          <div className="space-y-4">
            <div className="space-y-1.5 rounded-xl border border-[#E5E5E5] bg-[#FAFAFA] p-4">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#DC2626]">
                {formMeta.offer_name || formMeta.idea_title}
              </p>
              <h1 className="text-xl font-bold tracking-tight text-[#171717]">{formMeta.title}</h1>
              {formMeta.offer_price && formMeta.offer_price > 0 && (
                <p className="text-sm font-bold text-[#16A34A]">
                  {fmtRupees(formMeta.offer_price)}
                  {formMeta.offer_billing ? ` · ${formMeta.offer_billing}` : ""}
                </p>
              )}
              {formMeta.offer_promise && <p className="text-xs text-[#525252]">{formMeta.offer_promise}</p>}
            </div>

            {formMeta.pitch_summary && (
              <p className="text-sm leading-relaxed text-[#525252]">{formMeta.pitch_summary}</p>
            )}

            <button
              type="button"
              onClick={handleNext}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#DC2626] px-4 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(220,38,38,0.2)] transition-colors hover:bg-[#991B1B]"
            >
              <span>Start (~{Math.max(30, questions.length * 10)}s)</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Screen 0..N-1: Individual Question */}
        {currentQ && (
          <div className="space-y-4">
            <span className="inline-block rounded-full bg-[#FEE2E2] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#991B1B]">
              {FRIENDLY_SECTION[currentQ.purpose] || FRIENDLY_SECTION[currentQ.test_type] || "Question"}
              {currentQ.required ? " *" : " (optional)"}
            </span>
            <h2 className="text-lg font-bold tracking-tight text-[#171717]">{currentQ.text}</h2>
            {currentQ.helper_text &&
              !currentQ.helper_text.includes("exclude them from the score") &&
              !currentQ.helper_text.startsWith("Founder note:") && (
                <p className="text-xs text-[#737373]">{currentQ.helper_text}</p>
            )}

            {currentQ.question_type === "yes_or_no" && (
              <div className="flex gap-3 pt-1">
                {["Yes", "No"].map((opt) => {
                  const sel = answers[currentQ.id] === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setAnswers((a) => ({ ...a, [currentQ.id]: opt }))}
                      className={`flex flex-1 items-center justify-center gap-2 rounded-lg border py-3 text-sm font-semibold transition-colors ${
                        sel
                          ? "border-[#DC2626] bg-[#FEE2E2] text-[#991B1B]"
                          : "border-[#E5E5E5] bg-white text-[#171717] hover:border-[#D4D4D4] hover:bg-[#FAFAFA]"
                      }`}
                    >
                      <span
                        className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                          sel ? "border-[#DC2626] bg-[#DC2626] text-white" : "border-[#D4D4D4] bg-white"
                        }`}
                      >
                        {sel && <Check className="h-2.5 w-2.5" />}
                      </span>
                      {opt}
                    </button>
                  );
                })}
              </div>
            )}

            {(currentQ.question_type === "single_choice" || currentQ.question_type === "choice") && (
              <div className="space-y-2">
                {currentQ.options.map((opt) => {
                  const sel = answers[currentQ.id] === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setAnswers((a) => ({ ...a, [currentQ.id]: opt }))}
                      className={`flex w-full items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors ${
                        sel
                          ? "border-[#DC2626] bg-[#FEE2E2] font-semibold text-[#991B1B]"
                          : "border-[#E5E5E5] bg-white text-[#171717] hover:border-[#D4D4D4] hover:bg-[#FAFAFA]"
                      }`}
                    >
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                          sel ? "border-[#DC2626] bg-[#DC2626] text-white" : "border-[#D4D4D4] bg-white"
                        }`}
                      >
                        {sel && <Check className="h-2.5 w-2.5" />}
                      </span>
                      <span>{opt}</span>
                    </button>
                  );
                })}
                {currentQ.allow_other && (
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => setAnswers((a) => ({ ...a, [currentQ.id]: "__OTHER__" }))}
                      className={`flex w-full items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors ${
                        answers[currentQ.id] === "__OTHER__"
                          ? "border-[#DC2626] bg-[#FEE2E2] font-semibold text-[#991B1B]"
                          : "border-[#E5E5E5] bg-white text-[#171717] hover:border-[#D4D4D4] hover:bg-[#FAFAFA]"
                      }`}
                    >
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                          answers[currentQ.id] === "__OTHER__" ? "border-[#DC2626] bg-[#DC2626] text-white" : "border-[#D4D4D4] bg-white"
                        }`}
                      >
                        {answers[currentQ.id] === "__OTHER__" && <Check className="h-2.5 w-2.5" />}
                      </span>
                      <span>Other (write yours)</span>
                    </button>
                    {answers[currentQ.id] === "__OTHER__" && (
                      <input
                        type="text"
                        className="h-10 w-full rounded-lg border border-[#DC2626] bg-white px-3 text-sm text-[#171717]"
                        placeholder="Type your answer..."
                        value={otherInputs[currentQ.id] || ""}
                        onChange={(e) => setOtherInputs((o) => ({ ...o, [currentQ.id]: e.target.value }))}
                      />
                    )}
                  </div>
                )}
              </div>
            )}

            {currentQ.question_type === "multiple_choice" && (
              <div className="space-y-2">
                {currentQ.options.map((opt) => {
                  const arr = multiSelections[currentQ.id] || [];
                  const active = arr.includes(opt);
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        const next = active ? arr.filter((x) => x !== opt) : [...arr, opt];
                        setMultiSelections((m) => ({ ...m, [currentQ.id]: next }));
                      }}
                      className={`flex w-full items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors ${
                        active
                          ? "border-[#DC2626] bg-[#FEE2E2] font-semibold text-[#991B1B]"
                          : "border-[#E5E5E5] bg-white text-[#171717] hover:border-[#D4D4D4] hover:bg-[#FAFAFA]"
                      }`}
                    >
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          active ? "border-[#DC2626] bg-[#DC2626] text-white" : "border-[#D4D4D4] bg-white"
                        }`}
                      >
                        {active && <Check className="h-2.5 w-2.5" />}
                      </span>
                      <span>{opt}</span>
                    </button>
                  );
                })}
                {currentQ.allow_other && (
                  <input
                    type="text"
                    className="h-10 w-full rounded-lg border border-[#D4D4D4] bg-white px-3 text-sm text-[#171717] focus:border-[#DC2626]"
                    placeholder="Other (optional)..."
                    value={otherInputs[currentQ.id] || ""}
                    onChange={(e) => setOtherInputs((o) => ({ ...o, [currentQ.id]: e.target.value }))}
                  />
                )}
              </div>
            )}

            {currentQ.question_type === "rating_1_5" && (
              <div className="grid grid-cols-5 gap-2 pt-1">
                {["1", "2", "3", "4", "5"].map((r) => {
                  const sel = answers[currentQ.id] === r;
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setAnswers((a) => ({ ...a, [currentQ.id]: r }))}
                      className={`rounded-lg border py-3 text-base font-bold transition-colors ${
                        sel
                          ? "border-[#DC2626] bg-[#FEE2E2] text-[#991B1B]"
                          : "border-[#E5E5E5] bg-white text-[#171717] hover:border-[#D4D4D4] hover:bg-[#FAFAFA]"
                      }`}
                    >
                      {r}
                    </button>
                  );
                })}
              </div>
            )}

            {currentQ.question_type === "short_text" && (
              <textarea
                rows={3}
                className="w-full rounded-lg border border-[#D4D4D4] bg-white p-3 text-sm text-[#171717] focus:border-[#DC2626]"
                placeholder="Share your honest thoughts..."
                value={answers[currentQ.id] || ""}
                onChange={(e) => setAnswers((a) => ({ ...a, [currentQ.id]: e.target.value }))}
              />
            )}

            {currentQ.question_type === "number_price" && (
              <div className="flex items-center gap-2">
                <span className="text-base font-bold text-[#171717]">₹</span>
                <input
                  type="number"
                  min={0}
                  className="h-10 w-full rounded-lg border border-[#D4D4D4] bg-white px-3 text-sm text-[#171717] focus:border-[#DC2626]"
                  placeholder="Enter amount in ₹"
                  value={answers[currentQ.id] || ""}
                  onChange={(e) => setAnswers((a) => ({ ...a, [currentQ.id]: e.target.value }))}
                />
              </div>
            )}

            {currentQ.question_type === "contact" && (
              <div className="space-y-2">
                <input
                  type="text"
                  className="h-10 w-full rounded-lg border border-[#D4D4D4] bg-white px-3 text-sm text-[#171717] focus:border-[#DC2626]"
                  placeholder={contactPlaceholder}
                  value={contactVal}
                  onChange={(e) => setContactVal(e.target.value)}
                />
                <p className="text-[11px] text-[#737373]">
                  I agree to be contacted about {formMeta.offer_name || formMeta.idea_title} only. Contact info is kept for up to 90 days.
                </p>
              </div>
            )}

            {error && <p className="rounded-lg border border-[#FECACA] bg-[#FEE2E2] p-2.5 text-xs font-medium text-[#991B1B]">{error}</p>}

            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setStep(step - 1);
                }}
                className="inline-flex h-10 items-center gap-1 rounded-lg border border-[#E5E5E5] bg-white px-4 text-sm font-medium text-[#525252] hover:bg-[#FAFAFA]"
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleNext}
                className="flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-[#DC2626] px-4 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(220,38,38,0.2)] transition-colors hover:bg-[#991B1B]"
              >
                <span>Next</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Final Screen: Built-in Founder Check + Contact Consent + Submit */}
        {step >= questions.length && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (isFriend === null) {
                setError("Please let us know whether you know the founder personally.");
                return;
              }
              submitForm();
            }}
            className="space-y-4"
          >
            <div className="space-y-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[#DC2626]">One last check *</span>
              <h2 className="text-base font-bold text-[#171717]">Do you know the founder personally?</h2>
              <p className="text-xs text-[#737373]">This helps separate unbiased customer feedback from friends &amp; family.</p>
              <div className="flex gap-3 pt-1">
                {[
                  { label: "No, stranger", val: false },
                  { label: "Yes, friend / family", val: true },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setIsFriend(opt.val)}
                    className={`flex-1 rounded-lg border py-2.5 text-xs font-semibold transition-colors ${
                      isFriend === opt.val
                        ? "border-[#DC2626] bg-[#FEE2E2] text-[#991B1B]"
                        : "border-[#E5E5E5] bg-white text-[#171717] hover:border-[#D4D4D4] hover:bg-[#FAFAFA]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {!questions.some((q) => q.question_type === "contact") && (
              <div className="space-y-1.5 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3.5">
                <label className="block text-xs font-medium text-[#171717]">
                  Leave WhatsApp or email for early access (optional)
                  <input
                    type="text"
                    className="mt-1.5 h-10 w-full rounded-lg border border-[#D4D4D4] bg-white px-3 text-sm text-[#171717] focus:border-[#DC2626]"
                    placeholder={contactPlaceholder}
                    value={contactVal}
                    onChange={(e) => setContactVal(e.target.value)}
                  />
                </label>
              </div>
            )}

            {/* Optional Launch Slot / Trial Reservation Card (zero money needed) */}
            {formMeta.booking_enabled && (
              <div className="space-y-2.5 rounded-lg border border-[#FECACA] bg-[#FEE2E2]/40 p-3.5 text-xs">
                <label className="flex items-center gap-2 font-semibold text-[#991B1B]">
                  <input
                    type="checkbox"
                    checked={bookingRequested}
                    onChange={(e) => setBookingRequested(e.target.checked)}
                    className="accent-[#DC2626]"
                  />
                  <span>
                    {formMeta.booking_label || "Reserve a priority launch slot / first trial"} (no payment needed)
                  </span>
                </label>
                {bookingRequested && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {["Weekday evening", "Weekend evening", "Morning", "Call me to schedule"].map((slot) => (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setBookingSlot(slot)}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          bookingSlot === slot
                            ? "border-[#DC2626] bg-[#DC2626] text-white"
                            : "border-[#E5E5E5] bg-white text-[#525252] hover:bg-[#FAFAFA]"
                        }`}
                      >
                        {slot}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Hidden anti-spam trap */}
            <div className="hidden" aria-hidden="true">
              <label>
                Leave empty
                <input type="text" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} />
              </label>
            </div>

            <label className="flex items-start gap-2.5 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3 text-xs text-[#525252]">
              <input
                type="checkbox"
                className="mt-0.5 accent-[#DC2626]"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />
              <span>
                I agree to be contacted about {formMeta.offer_name || formMeta.idea_title} only. {formMeta.consent_text}
              </span>
            </label>

            {error && <p className="rounded-lg border border-[#FECACA] bg-[#FEE2E2] p-2.5 text-xs font-medium text-[#991B1B]">{error}</p>}

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setStep(questions.length - 1);
                }}
                className="inline-flex h-10 items-center gap-1 rounded-lg border border-[#E5E5E5] bg-white px-4 text-sm font-medium text-[#171717] hover:bg-[#FAFAFA]"
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-[#DC2626] px-4 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(220,38,38,0.2)] transition-colors hover:bg-[#991B1B] disabled:opacity-60"
              >
                <Lock className="h-4 w-4 opacity-80" />
                {busy ? "Sending..." : "Submit feedback"}
              </button>
            </div>
          </form>
        )}
        </div>
      </div>
    </div>
  );
}
