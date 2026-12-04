import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";

const BASE = "http://127.0.0.1:8000";

function getDeviceId() {
  let id = localStorage.getItem("tester_device_id");
  if (!id) {
    id = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem("tester_device_id", id);
  }
  return id;
}

export default function PublicTest() {
  const { token } = useParams();
  const [formMeta, setFormMeta] = useState(null);
  const [answers, setAnswers] = useState({});
  const [consent, setConsent] = useState(false);
  const [email, setEmail] = useState("");
  const [trap, setTrap] = useState("");
  const [error, setError] = useState("");
  const [doneMsg, setDoneMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${BASE}/api/public/tests/${token}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || "Test form not found");
        setFormMeta(data);
        const initial = {};
        data.questions.forEach((q) => {
          initial[q.id] = "";
        });
        setAnswers(initial);
      } catch (e) {
        setError(e.message);
      }
    })();
  }, [token]);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (!consent) {
      setError("Please tick the consent box before submitting.");
      return;
    }
    setBusy(true);
    try {
      const payload = {
        answers: Object.entries(answers).map(([qid, txt]) => ({
          question_id: Number(qid),
          answer_text: String(txt || ""),
        })),
        consent,
        email: email.trim() || null,
        trap,
      };
      const res = await fetch(`${BASE}/api/public/tests/${token}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Device-Id": getDeviceId(),
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Could not submit your answers");
      setDoneMsg(data.message || "Thank you! Your answers have been recorded.");
    } catch (e2) {
      setError(e2.message);
    } finally {
      setBusy(false);
    }
  };

  if (error && !formMeta) {
    return (
      <div className="mx-auto max-w-md p-6">
        <div className="rounded-xl border border-[#E3E1D8] bg-white p-6">
          <p className="text-sm text-[#C0463A]">{error}</p>
        </div>
      </div>
    );
  }

  if (!formMeta) return <p className="p-6 text-center">Loading...</p>;

  if (doneMsg) {
    return (
      <div className="mx-auto max-w-md p-6">
        <div className="rounded-xl border border-[#2F6F5E] bg-[#E6F0EC] p-6 text-center">
          <h1 className="text-xl font-semibold text-[#2F6F5E]">Thank you!</h1>
          <p className="mt-2 text-sm text-[#1B1D1A]">{doneMsg}</p>
        </div>
      </div>
    );
  }

  if (formMeta.is_closed) {
    return (
      <div className="mx-auto max-w-md p-6">
        <div className="rounded-xl border border-[#E3E1D8] bg-white p-6">
          <h1 className="text-xl font-semibold">{formMeta.title}</h1>
          <p className="mt-2 text-sm text-[#5F625B]">This feedback form is now closed.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg p-4 sm:p-6">
      <div className="rounded-xl border border-[#E3E1D8] bg-white p-5 space-y-4">
        <div>
          <p className="text-xs text-[#5F625B]">{formMeta.idea_title} · 1-minute feedback</p>
          <h1 className="text-xl font-semibold">{formMeta.title}</h1>
        </div>

        <form onSubmit={submit} className="space-y-4">
          {formMeta.questions.map((q) => (
            <div key={q.id} className="space-y-1.5">
              <p className="text-sm font-medium">{q.position}. {q.text}</p>

              {q.question_type === "yes_or_no" && (
                <div className="flex gap-2">
                  {["Yes", "No"].map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setAnswers((a) => ({ ...a, [q.id]: opt }))}
                      className={`rounded-[20px] border px-4 py-1.5 text-sm ${
                        answers[q.id] === opt
                          ? "border-[#2F6F5E] bg-[#2F6F5E] text-white"
                          : "border-[#CFCDC2] bg-white"
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}

              {q.question_type === "choice" && (
                <div className="flex flex-wrap gap-2">
                  {q.options.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setAnswers((a) => ({ ...a, [q.id]: opt }))}
                      className={`rounded-[20px] border px-3 py-1.5 text-sm ${
                        answers[q.id] === opt
                          ? "border-[#2F6F5E] bg-[#2F6F5E] text-white"
                          : "border-[#CFCDC2] bg-white"
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}

              {q.question_type === "short_text" && (
                <textarea
                  rows={2}
                  className="w-full rounded-lg border border-[#CFCDC2] p-2 text-sm"
                  placeholder="Your short answer..."
                  value={answers[q.id] || ""}
                  onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                />
              )}
            </div>
          ))}

          <label className="block text-sm">
            Email (optional, only if you want updates or to join the waitlist)
            <input
              type="email"
              className="mt-1 w-full rounded-lg border border-[#CFCDC2] p-2 text-sm"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>

          {/* Hidden anti-spam trap field (section 5.10) */}
          <div className="hidden" aria-hidden="true">
            <label>Leave this field empty
              <input type="text" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} />
            </label>
          </div>

          <label className="flex items-start gap-2 rounded-lg bg-[#F6F5F0] p-3 text-xs text-[#1B1D1A]">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            <span>{formMeta.consent_text}</span>
          </label>

          {error && <p className="text-sm text-[#C0463A]">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-[#2F6F5E] px-4 py-2.5 font-medium text-white"
          >
            {busy ? "Sending..." : "Submit feedback"}
          </button>
        </form>
      </div>
    </div>
  );
}
