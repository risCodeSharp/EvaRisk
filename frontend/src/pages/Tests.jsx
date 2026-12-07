import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import QRCode from "qrcode";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Flag,
  GripVertical,
  IndianRupee,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Share2,
  SkipForward,
  Smartphone,
  Sparkles,
  Trash2,
  Undo2,
  Users,
  Wand2,
  Wrench,
  X,
} from "lucide-react";
import StepBar from "../components/StepBar";
import PriceThreadBanner from "../components/PriceThreadBanner";
import PageLoader from "../components/PageLoader";
import { notifyStepProgress } from "../lib/stepAccess";
import { api, getToken } from "../lib/api";
import { evaluateEvidence } from "../lib/evidence";
import {
  BTN_PRIMARY,
  BTN_PRIMARY_SM,
  BTN_SECONDARY_SM,
  CARD_SELECTED,
  CARD_UNSELECTED,
  CHIP_SELECTED,
  CHIP_UNSELECTED,
} from "../lib/semanticTokens";

const BASE = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
const ALL_TYPES = ["interviews", "survey", "waitlist", "price_test"];
const LANGUAGES = ["English", "Hindi", "Hinglish"];
const SOURCE_CHANNELS = ["direct", "whatsapp", "instagram", "college", "facebook"];

const ONLINE_METHODS = [
  {
    key: "pain_price_survey",
    title: "Pain and price survey",
    desc: "Covers pain, price and current solutions.",
  },
  {
    key: "waitlist_form",
    title: "Waitlist signup form",
    desc: "Leaving contact details shows real interest.",
  },
  {
    key: "slot_booking",
    title: "Launch slot / trial booking",
    desc: "Booking a real trial slot or first-batch spot proves strong intent with zero payment friction.",
  },
];

const MANUAL_METHODS = [
  {
    key: "interview_calls",
    title: "Customer interview calls",
    desc: "Shows why the problem hurts and what people use now.",
  },
  {
    key: "trial_delivery",
    title: "Trial, beta, or sample run",
    desc: "Shows whether early users try it and come back.",
  },
  {
    key: "paid_pilot",
    title: "Small paid pilot",
    desc: "Ten real customers pay for the real thing.",
  },
];

const DEFAULT_ENABLED_METHODS = [
  "pain_price_survey",
  "waitlist_form",
  "slot_booking",
  "interview_calls",
  "trial_delivery",
  "paid_pilot",
];

const PURPOSES = [
  { value: "screening", label: "Screening", badge: "bg-[#FAFAFA] text-[#525252] border-[#E5E5E5]", dot: "bg-[#D97706]", core: true },
  { value: "current_solution", label: "Current solution", badge: "bg-[#FAFAFA] text-[#525252] border-[#E5E5E5]", dot: "bg-[#737373]", core: true },
  { value: "pain", label: "Pain", badge: "bg-[#FAFAFA] text-[#525252] border-[#E5E5E5]", dot: "bg-[#16A34A]", core: true },
  { value: "price", label: "Price", badge: "bg-[#FAFAFA] text-[#525252] border-[#E5E5E5]", dot: "bg-[#DC2626]", core: true },
  { value: "commitment", label: "Commitment", badge: "bg-[#FAFAFA] text-[#525252] border-[#E5E5E5]", dot: "bg-[#991B1B]", core: true },
  { value: "extra", label: "Extra (not scored)", badge: "bg-[#FAFAFA] text-[#737373] border-[#E5E5E5]", dot: "bg-[#A3A3A3]", core: false },
];

const QUESTION_TYPES = [
  { value: "yes_or_no", label: "Yes / No" },
  { value: "single_choice", label: "Single choice" },
  { value: "multiple_choice", label: "Multiple choice" },
  { value: "rating_1_5", label: "Rating 1–5" },
  { value: "short_text", label: "Short answer" },
  { value: "number_price", label: "Number (₹ price)" },
  { value: "contact", label: "Contact" },
];

const LIFECYCLE_STEPS = [
  { key: "draft", label: "1. Draft" },
  { key: "published", label: "2. Published" },
  { key: "collecting", label: "3. Collecting" },
  { key: "closed", label: "4. Closed" },
  { key: "saved", label: "5. Saved" },
];

const CARD_TABS = [
  { key: "build", label: "Build & Questions", Icon: Wrench },
  { key: "share", label: "Online Share Link", Icon: Share2 },
  { key: "results", label: "Online Results", Icon: BarChart3 },
  { key: "offline", label: "Offline Collect (Fill & Skip)", Icon: ClipboardList },
];

function purposeMeta(p) {
  return PURPOSES.find((x) => x.value === p) || PURPOSES[5];
}

function purposeToTestType(purpose) {
  if (purpose === "screening" || purpose === "current_solution") return "interviews";
  if (purpose === "price") return "price_test";
  if (purpose === "commitment") return "waitlist";
  return "survey";
}

function fmtRupees(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return "";
  return `₹${Math.round(n).toLocaleString("en-IN")}`;
}

function buildOfflineStarterQuestions({ offerName, offerPrice, offerBilling, whoFor, contactMode }) {
  const unit = offerBilling ? `/${offerBilling.replace(/^per\s+/i, "")}` : "";
  const pInt = offerPrice && Number(offerPrice) > 0 ? Math.round(Number(offerPrice)) : null;
  const contactLabel =
    contactMode === "whatsapp"
      ? "WhatsApp number"
      : contactMode === "email"
        ? "email address"
        : "WhatsApp number or email";

  const trimmedWho = (whoFor || "").trim();
  const whoNatural =
    trimmedWho && !/^(I|US|UK|HR|IT|AI|B2B|B2C)\b/.test(trimmedWho)
      ? trimmedWho.charAt(0).toLowerCase() + trimmedWho.slice(1)
      : trimmedWho;

  const qs = [
    {
      localId: `q-${Date.now()}-1`,
      id: null,
      text: `Are you part of ${whoNatural || "this customer group"} who dealt with this problem recently?`.slice(0, 140),
      question_type: "yes_or_no",
      options: ["Yes", "No"],
      purpose: "screening",
      test_type: "interviews",
      positive_options: ["Yes"],
      required: true,
      screen_out: true,
      allow_other: false,
      helper_text: "Founder note: Answering No thanks the respondent and filters them out from the score.",
    },
    {
      localId: `q-${Date.now()}-2`,
      id: null,
      text: "How are you handling this today?",
      question_type: "single_choice",
      options: ["Local option / provider", "Do it myself", "Using a free tool", "Haven't solved it yet"],
      purpose: "current_solution",
      test_type: "interviews",
      positive_options: ["Local option / provider", "Do it myself"],
      required: true,
      screen_out: false,
      allow_other: true,
      helper_text: "",
    },
    {
      localId: `q-${Date.now()}-3`,
      id: null,
      text: "How frustrating is this problem for you right now?",
      question_type: "rating_1_5",
      options: ["1", "2", "3", "4", "5"],
      purpose: "pain",
      test_type: "survey",
      positive_options: ["4", "5"],
      required: true,
      screen_out: false,
      allow_other: false,
      helper_text: "1 = minor annoyance, 5 = urgent problem every week",
    },
  ];

  if (pInt) {
    const firstOpt = `Yes, ₹${pInt}${unit} feels fair`;
    qs.push({
      localId: `q-${Date.now()}-4`,
      id: null,
      text: `If ${offerName || "this offer"} cost ₹${pInt}${unit}, would you pay that price?`.slice(0, 140),
      question_type: "single_choice",
      options: [
        firstOpt,
        `Maybe at ₹${Math.max(1, Math.round(pInt * 0.7))}${unit}`,
        "Too expensive right now",
        "Not interested",
      ],
      purpose: "price",
      test_type: "price_test",
      positive_options: [firstOpt],
      required: true,
      screen_out: false,
      allow_other: false,
      helper_text: "Be honest — this guides our launch price.",
    });
  }

  qs.push({
    localId: `q-${Date.now()}-5`,
    id: null,
    text: `Want early pilot access? Drop your ${contactLabel} (optional).`.slice(0, 140),
    question_type: "contact",
    options: [],
    purpose: "commitment",
    test_type: "waitlist",
    positive_options: [],
    required: false,
    screen_out: false,
    allow_other: false,
    helper_text: `Only used to message you about ${offerName || "this launch"}. Kept up to 90 days.`,
  });

  return qs;
}

export default function Tests() {
  const { id } = useParams();
  const navigate = useNavigate();

  // Unified card tab
  const [activeTab, setActiveTab] = useState("build");

  // Backend state
  const [stateData, setStateData] = useState(null);
  const [loading, setLoading] = useState(true);

  // 6 validation methods + slot booking label
  const [enabledMethods, setEnabledMethods] = useState(DEFAULT_ENABLED_METHODS);
  const [bookingLabel, setBookingLabel] = useState("Priority launch slot / 15-min trial");

  // Builder fields
  const [title, setTitle] = useState("Quick customer validation survey");
  const [pitchSummary, setPitchSummary] = useState("");
  const [language, setLanguage] = useState("English");
  const [customLanguage, setCustomLanguage] = useState("");
  const [targetResponses, setTargetResponses] = useState("30");
  const [closesAt, setClosesAt] = useState("");
  const [contactMode, setContactMode] = useState("either");
  const [learningFocus, setLearningFocus] = useState("");
  const [questions, setQuestions] = useState([]);
  const [editingQId, setEditingQId] = useState(null);
  const [editedSinceAi, setEditedSinceAi] = useState(false);

  // Offline structured fill & skip state (3 manual methods)
  const [skippedOffline, setSkippedOffline] = useState({});
  const [interviewsPeople, setInterviewsPeople] = useState("");
  const [interviewsYes, setInterviewsYes] = useState("");
  const [offlineSurprise, setOfflineSurprise] = useState("");
  const [trialGiven, setTrialGiven] = useState("");
  const [trialReturned, setTrialReturned] = useState("");
  const [trialNotes, setTrialNotes] = useState("");
  const [pilotTarget, setPilotTarget] = useState("10");
  const [pilotPaid, setPilotPaid] = useState("");
  const [pilotPrice, setPilotPrice] = useState("");
  const [pilotNotes, setPilotNotes] = useState("");

  // Evidence values
  const [surveyAnswers, setSurveyAnswers] = useState("");
  const [surveyWouldPay, setSurveyWouldPay] = useState("");
  const [waitlistSignups, setWaitlistSignups] = useState("");
  const [pricePct, setPricePct] = useState("");
  const [oldProofScore, setOldProofScore] = useState(30);

  // Filters & sharing
  const [sourceFilter, setSourceFilter] = useState("all");
  const [excludeFriends, setExcludeFriends] = useState(false);
  const [shareChannel, setShareChannel] = useState("whatsapp");
  const [copiedKey, setCopiedKey] = useState("");
  const [qrBuyer, setQrBuyer] = useState("");
  const [qrSeller, setQrSeller] = useState("");
  const [showGuide, setShowGuide] = useState(false);
  const [showResponsesList, setShowResponsesList] = useState(false);

  // AI states
  const [aiBusy, setAiBusy] = useState(false);
  const [aiChoiceModal, setAiChoiceModal] = useState(false);
  const [regenIndex, setRegenIndex] = useState(null);
  const [regenInstruction, setRegenInstruction] = useState("");
  const [regenBusy, setRegenBusy] = useState(false);
  const [openSummary, setOpenSummary] = useState(null);
  const [summaryBusy, setSummaryBusy] = useState(false);

  // Undo & drag
  const [undoItem, setUndoItem] = useState(null);
  const undoTimerRef = useRef(null);
  const [dragIdx, setDragIdx] = useState(null);

  // Preview phone modal
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewStep, setPreviewStep] = useState(-1);
  const [previewAnswers, setPreviewAnswers] = useState({});
  const [previewScreenedOut, setPreviewScreenedOut] = useState(false);

  // UI feedback
  const [busy, setBusy] = useState(false);
  const [autosaving, setAutosaving] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const hasHydratedRef = useRef(false);

  const hydrate = useCallback((d, resetEdited = true) => {
    setStateData(d);
    setTitle(d.title || `Quick feedback on ${d.idea_title || "offer"}`);
    setPitchSummary(d.pitch_summary || "");
    const lang = d.language || "English";
    if (LANGUAGES.includes(lang)) {
      setLanguage(lang);
      setCustomLanguage("");
    } else {
      setLanguage("Other");
      setCustomLanguage(lang);
    }
    setTargetResponses(String(d.target_responses || 30));
    setClosesAt(d.closes_at || "");
    setContactMode(d.contact_mode || "either");
    setLearningFocus(d.learning_focus || "");
    setEnabledMethods(d.enabled_methods?.length ? d.enabled_methods : DEFAULT_ENABLED_METHODS);
    setBookingLabel(d.booking_label || "Priority launch slot / 15-min trial");

    const ol = d.offline_logs || {};
    setSkippedOffline(ol.skipped_map || {});
    setTrialGiven(ol.trial_delivery?.given ?? "");
    setTrialReturned(ol.trial_delivery?.returned ?? "");
    setTrialNotes(ol.trial_delivery?.notes || "");
    setPilotTarget(String(ol.paid_pilot?.target ?? 10));
    setPilotPaid(ol.paid_pilot?.paid_count ?? "");
    setPilotPrice(ol.paid_pilot?.price_paid ?? (d.offer_price ? String(Math.round(Number(d.offer_price))) : ""));
    setPilotNotes(ol.paid_pilot?.notes || "");

    if (d.questions?.length) {
      setQuestions(
        d.questions.map((q, idx) => ({
          localId: `srv-${q.id || idx}-${idx}`,
          id: q.id || null,
          text: q.text,
          question_type: q.question_type === "choice" ? "single_choice" : q.question_type,
          options: q.options || [],
          purpose: q.purpose || "survey",
          test_type: q.test_type || purposeToTestType(q.purpose || "survey"),
          positive_options: q.positive_options?.length
            ? q.positive_options
            : q.positive_option
              ? [q.positive_option]
              : [],
          required: q.required !== undefined ? q.required : true,
          screen_out: Boolean(q.screen_out),
          allow_other: Boolean(q.allow_other),
          helper_text: q.helper_text || "",
        })),
      );
    } else {
      setQuestions(
        buildOfflineStarterQuestions({
          offerName: d.offer_name,
          offerPrice: d.offer_price,
          offerBilling: d.offer_billing,
          whoFor: d.who_for,
          contactMode: d.contact_mode || "either",
        }),
      );
    }

    setInterviewsPeople(d.interviews_people ?? "");
    setInterviewsYes(d.interviews_yes ?? "");
    setOfflineSurprise(d.offline_surprise || "");
    setSurveyAnswers(d.survey_answers ?? "");
    setSurveyWouldPay(d.survey_would_pay ?? "");
    setWaitlistSignups(d.waitlist_signups ?? "");
    setPricePct(d.price_test_accepted_percent ?? "");
    setOldProofScore(d.old_validation_score ?? 30);
    if (resetEdited) setEditedSinceAi(false);
    hasHydratedRef.current = true;
  }, []);

  const loadState = useCallback(
    async (src = sourceFilter, exFriends = excludeFriends) => {
      const qs = new URLSearchParams({
        source: src || "all",
        exclude_friends: exFriends ? "true" : "false",
      });
      const d = await api(`/api/ideas/${id}/tests/results?${qs.toString()}`);
      hydrate(d, true);
    },
    [id, sourceFilter, excludeFriends, hydrate],
  );

  useEffect(() => {
    let active = true;
    api(`/api/ideas/${id}/tests/results`)
      .then((d) => {
        if (active) hydrate(d, true);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, hydrate]);

  const effectiveLang = language === "Other" ? customLanguage.trim() || "English" : language;
  const lifecycle = stateData?.lifecycle_state || "draft";
  const isLocked = lifecycle === "published" || lifecycle === "collecting";
  const isClosed = lifecycle === "closed";

  const buyerBaseUrl = stateData?.share_token ? `${window.location.origin}/t/${stateData.share_token}` : "";
  const sellerBaseUrl = stateData?.seller_token ? `${window.location.origin}/t/${stateData.seller_token}` : "";
  const buyerShareUrl = buyerBaseUrl ? `${buyerBaseUrl}?src=${encodeURIComponent(shareChannel)}` : "";
  const sellerShareUrl = sellerBaseUrl ? `${sellerBaseUrl}?src=${encodeURIComponent(shareChannel)}&side=seller` : "";

  useEffect(() => {
    if (!buyerShareUrl) return;
    let active = true;
    QRCode.toDataURL(buyerShareUrl, { width: 160, margin: 1 })
      .then((u) => {
        if (active) setQrBuyer(u);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [buyerShareUrl]);

  useEffect(() => {
    if (!sellerShareUrl) return;
    let active = true;
    QRCode.toDataURL(sellerShareUrl, { width: 160, margin: 1 })
      .then((u) => {
        if (active) setQrSeller(u);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [sellerShareUrl]);

  const serializeQuestions = (list) =>
    list
      .filter((q) => (q.text || "").trim().length >= 2)
      .map((q, idx) => ({
        id: q.id || null,
        position: idx + 1,
        text: q.text.trim().slice(0, 140),
        question_type: q.question_type,
        options:
          q.question_type === "yes_or_no"
            ? ["Yes", "No"]
            : q.question_type === "rating_1_5"
              ? ["1", "2", "3", "4", "5"]
              : q.question_type === "single_choice" || q.question_type === "multiple_choice" || q.question_type === "choice"
                ? (q.options || []).map((o) => o.trim()).filter(Boolean).slice(0, 6)
                : [],
        test_type: q.test_type || purposeToTestType(q.purpose || "survey"),
        purpose: q.purpose || "extra",
        positive_option: q.positive_options?.[0] || null,
        positive_options: q.positive_options || [],
        required: Boolean(q.required),
        screen_out: q.purpose === "screening" && q.question_type === "yes_or_no" ? Boolean(q.screen_out) : false,
        allow_other: Boolean(q.allow_other),
        helper_text: (q.helper_text || "").trim() || null,
      }));

  const buildPayload = (action = "draft") => ({
    test_types: ALL_TYPES,
    title: (title || "Quick customer survey").trim().slice(0, 80) || "Quick customer survey",
    pitch_summary: pitchSummary.trim() || null,
    language: effectiveLang,
    target_responses: Math.max(1, Number(targetResponses) || 30),
    contact_mode: contactMode,
    learning_focus: learningFocus.trim() || null,
    closes_at: closesAt || null,
    action,
    enabled_methods: enabledMethods,
    booking_label: bookingLabel.trim() || null,
    offline_logs: {
      skipped_map: skippedOffline,
      trial_delivery: {
        given: trialGiven === "" ? null : Number(trialGiven),
        returned: trialReturned === "" ? null : Number(trialReturned),
        notes: trialNotes.trim(),
      },
      paid_pilot: {
        target: Math.max(1, Number(pilotTarget) || 10),
        paid_count: pilotPaid === "" ? null : Number(pilotPaid),
        price_paid: pilotPrice === "" ? null : Number(pilotPrice),
        notes: pilotNotes.trim(),
      },
    },
    questions: serializeQuestions(questions),
    interviews_people: skippedOffline.interview_calls ? null : interviewsPeople === "" ? null : Number(interviewsPeople),
    interviews_yes: skippedOffline.interview_calls ? null : interviewsYes === "" ? null : Number(interviewsYes),
    survey_answers: surveyAnswers === "" ? null : Number(surveyAnswers),
    survey_would_pay: surveyWouldPay === "" ? null : Number(surveyWouldPay),
    waitlist_signups: waitlistSignups === "" ? null : Number(waitlistSignups),
    waitlist_target: Number(stateData?.waitlist_target || 20),
    price_test_accepted_percent: pricePct === "" ? null : Number(pricePct),
    offline_surprise: offlineSurprise.trim() || null,
  });

  // Autosave when in Draft
  useEffect(() => {
    if (!hasHydratedRef.current || loading || lifecycle !== "draft") return;
    if (questions.length < 1 || !title.trim()) return;
    const t = setTimeout(async () => {
      setAutosaving(true);
      try {
        await api(`/api/ideas/${id}/tests`, { method: "POST", body: buildPayload("draft") });
      } catch {
        // silent
      } finally {
        setAutosaving(false);
      }
    }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, pitchSummary, language, customLanguage, targetResponses, closesAt, contactMode, learningFocus, questions, enabledMethods, bookingLabel, lifecycle]);

  const saveWithAction = async (action, successMessage) => {
    setError("");
    setMsg("");
    setBusy(true);
    try {
      const res = await api(`/api/ideas/${id}/tests`, { method: "POST", body: buildPayload(action) });
      hydrate(res, true);
      notifyStepProgress();
      if (successMessage) setMsg(successMessage);
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const toggleMethod = (key) => {
    setEnabledMethods((prev) =>
      prev.includes(key) ? (prev.length > 1 ? prev.filter((k) => k !== key) : prev) : [...prev, key],
    );
  };

  const hasPriceInStep5 = Boolean(stateData?.has_pricing_plan && Number(stateData?.offer_price || 0) > 0);
  const step5PriceStr = hasPriceInStep5 ? String(Math.round(Number(stateData.offer_price))) : "";
  const purposesPresent = useMemo(() => new Set(questions.map((q) => q.purpose)), [questions]);
  const hasAnyCoreSignal = useMemo(
    () => ["screening", "current_solution", "pain", "price", "commitment"].some((p) => purposesPresent.has(p)),
    [purposesPresent],
  );
  const priceQuestionOk = useMemo(() => {
    const pq = questions.find((q) => q.purpose === "price");
    if (!hasPriceInStep5) return !pq;
    if (!pq) return true;
    const combined = `${pq.text} ${(pq.options || []).join(" ")}`;
    return combined.includes(step5PriceStr);
  }, [questions, hasPriceInStep5, step5PriceStr]);

  const publishChecklist = useMemo(
    () => [
      { key: "pitch", label: "Buyer pitch filled in", ok: pitchSummary.trim().length >= 10 },
      { key: "minq", label: "At least 4 questions (4–10)", ok: questions.length >= 4 && questions.length <= 10 },
      { key: "contact", label: "One commitment / contact question", ok: questions.some((q) => q.question_type === "contact" || q.purpose === "commitment") },
      {
        key: "price",
        label: hasPriceInStep5 ? `Price question mentions ₹${step5PriceStr}` : "Finish Step 5 price before adding a price question",
        ok: priceQuestionOk,
      },
      { key: "core", label: "At least one scored core signal question", ok: hasAnyCoreSignal },
    ],
    [pitchSummary, questions, hasPriceInStep5, step5PriceStr, priceQuestionOk, hasAnyCoreSignal],
  );
  const canPublish = publishChecklist.every((c) => c.ok);
  const estimatedSeconds = questions.length * 10;
  const overTimeLimit = estimatedSeconds > 120;

  const markEdited = () => setEditedSinceAi(true);
  const updateQ = (idx, patch) => {
    markEdited();
    setQuestions((qs) => qs.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const addBlankQuestion = () => {
    if (questions.length >= 10) return;
    markEdited();
    const newId = `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setQuestions((qs) => [
      ...qs,
      {
        localId: newId,
        id: null,
        text: "",
        question_type: "single_choice",
        options: ["Yes, definitely", "Sometimes", "Not for me"],
        purpose: "extra",
        test_type: "survey",
        positive_options: ["Yes, definitely"],
        required: true,
        screen_out: false,
        allow_other: true,
        helper_text: "",
      },
    ]);
    setEditingQId(newId);
  };

  const duplicateQ = (idx) => {
    if (questions.length >= 10) return;
    markEdited();
    setQuestions((qs) => {
      const t = qs[idx];
      const copy = { ...t, localId: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, id: null, options: [...(t.options || [])], positive_options: [...(t.positive_options || [])] };
      const out = [...qs];
      out.splice(idx + 1, 0, copy);
      return out;
    });
  };

  const deleteQ = (idx) => {
    if (questions.length <= 1) return;
    markEdited();
    const removed = questions[idx];
    setQuestions((qs) => qs.filter((_, i) => i !== idx));
    const stillHas = questions.some((q, i) => i !== idx && q.purpose === removed.purpose);
    const pInfo = purposeMeta(removed.purpose);
    const coreWarning = pInfo.core && !stillHas ? `This removes the ${pInfo.label} signal from your score.` : "";
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoItem({ item: removed, index: idx, warning: coreWarning });
    undoTimerRef.current = setTimeout(() => setUndoItem(null), 10000);
  };

  const handleUndoDelete = () => {
    if (!undoItem) return;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setQuestions((qs) => {
      const c = [...qs];
      c.splice(Math.min(undoItem.index, c.length), 0, undoItem.item);
      return c;
    });
    setUndoItem(null);
  };

  const moveQ = (fromIdx, toIdx) => {
    if (toIdx < 0 || toIdx >= questions.length || fromIdx === toIdx) return;
    markEdited();
    setQuestions((qs) => {
      const c = [...qs];
      const [item] = c.splice(fromIdx, 1);
      c.splice(toIdx, 0, item);
      return c;
    });
  };

  const runAiGenerate = async (replaceMode) => {
    setAiChoiceModal(false);
    setAiBusy(true);
    setError("");
    setMsg("");
    try {
      const mode = replaceMode === "add" ? "suggest_more" : "full";
      const res = await api(`/api/ideas/${id}/tests/ai-questions`, {
        method: "POST",
        body: {
          test_types: ALL_TYPES,
          language: effectiveLang,
          learning_focus: learningFocus.trim() || null,
          mode,
          existing_questions: questions.map((q) => q.text),
        },
      });
      if (!res.available || !res.questions?.length) {
        const starter = buildOfflineStarterQuestions({
          offerName: stateData?.offer_name,
          offerPrice: stateData?.offer_price,
          offerBilling: stateData?.offer_billing,
          whoFor: stateData?.who_for,
          contactMode,
        });
        if (replaceMode !== "add") setQuestions(starter);
        setError(`${res.message || "AI unavailable."} Loaded starter pack instead.`);
        return;
      }
      const incoming = res.questions.map((q, idx) => ({
        localId: `ai-${Date.now()}-${idx}`,
        id: null,
        text: q.text.slice(0, 140),
        question_type: q.question_type,
        options: q.options || [],
        purpose: q.purpose || "extra",
        test_type: q.test_type || purposeToTestType(q.purpose || "survey"),
        positive_options: q.positive_options?.length ? q.positive_options : q.positive_option ? [q.positive_option] : [],
        required: q.required !== undefined ? q.required : true,
        screen_out: Boolean(q.screen_out),
        allow_other: Boolean(q.allow_other),
        helper_text: q.helper_text || "",
      }));
      if (replaceMode === "add") {
        const room = Math.max(0, 10 - questions.length);
        setQuestions((qs) => [...qs, ...incoming.slice(0, room)]);
        setMsg(`Added ${Math.min(room, incoming.length)} complementary AI questions.`);
      } else {
        if (res.suggested_title) setTitle(res.suggested_title.slice(0, 80));
        if (res.pitch_summary) setPitchSummary(res.pitch_summary);
        setQuestions(incoming);
        setEditedSinceAi(false);
        setMsg(`AI generated ${incoming.length} tailored questions in ${effectiveLang}.`);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setAiBusy(false);
    }
  };

  const handleGenerateClick = (mode = "full") => {
    if (mode === "suggest_more") return runAiGenerate("add");
    if (editedSinceAi && questions.length > 0) setAiChoiceModal(true);
    else runAiGenerate("replace");
  };

  const regenerateOne = async (idx, preset = null) => {
    const q = questions[idx];
    if (!q) return;
    setRegenBusy(true);
    setError("");
    try {
      const res = await api(`/api/ideas/${id}/tests/ai-regenerate-question`, {
        method: "POST",
        body: {
          text: q.text || "Question",
          question_type: q.question_type,
          purpose: q.purpose,
          options: q.options || [],
          instruction: preset !== null ? preset : regenInstruction,
          language: effectiveLang,
        },
      });
      if (!res.available || !res.question) {
        setError(res.message || "Could not rewrite question.");
        return;
      }
      updateQ(idx, {
        text: res.question.text.slice(0, 140),
        options: res.question.options || q.options,
        positive_options: res.question.positive_options || q.positive_options,
        helper_text: res.question.helper_text || q.helper_text,
      });
      setRegenIndex(null);
      setRegenInstruction("");
      setMsg(`Updated question ${idx + 1}.`);
    } catch (e) {
      setError(e.message);
    } finally {
      setRegenBusy(false);
    }
  };

  const resetStarterPack = () => {
    if (!window.confirm("Reset questions to the 5 core starter questions built from Steps 1, 4 & 5?")) return;
    setQuestions(
      buildOfflineStarterQuestions({
        offerName: stateData?.offer_name,
        offerPrice: stateData?.offer_price,
        offerBilling: stateData?.offer_billing,
        whoFor: stateData?.who_for,
        contactMode,
      }),
    );
    setEditedSinceAi(false);
    setMsg("Reset to starter pack.");
  };

  const summarizeOpenAnswers = async () => {
    setSummaryBusy(true);
    setError("");
    try {
      const res = await api(`/api/ideas/${id}/tests/ai-summarize`, { method: "POST" });
      setOpenSummary(res);
    } catch (e) {
      setError(e.message);
    } finally {
      setSummaryBusy(false);
    }
  };

  const downloadCsv = async () => {
    try {
      const res = await fetch(
        `${BASE}/api/ideas/${id}/tests/export.csv?exclude_friends=${excludeFriends ? "true" : "false"}`,
        { headers: { Authorization: `Bearer ${getToken()}` } },
      );
      if (!res.ok) throw new Error("Could not export CSV");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `idea-${id}-test-responses.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e.message);
    }
  };

  const copyText = async (txt, key) => {
    try {
      await navigator.clipboard.writeText(txt);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(""), 1800);
    } catch {
      setMsg("Copy manually from the box.");
    }
  };

  const applyOnlineResults = () => {
    const d = stateData?.public_derived;
    if (!d) return;
    if (d.interviews_people > 0 && !skippedOffline.interview_calls) {
      setInterviewsPeople(String(d.interviews_people));
      setInterviewsYes(String(d.interviews_yes));
    }
    if (d.survey_answers > 0) {
      setSurveyAnswers(String(d.survey_answers));
      setSurveyWouldPay(String(d.survey_would_pay));
    }
    const totalWait = (d.waitlist_signups || 0) + (Number(pilotPaid) || 0);
    if (totalWait > 0) setWaitlistSignups(String(totalWait));
    if (d.price_test_accepted_percent !== null && d.price_test_accepted_percent !== undefined) {
      setPricePct(String(d.price_test_accepted_percent));
    }
    setMsg("Merged online answers into your proof score — click Save proof score on the right.");
  };

  const applyOfflineAndSave = async () => {
    // Combine offline logs cleanly into score fields if not skipped
    const ok = await saveWithAction(
      lifecycle === "draft" ? "draft" : "save_proof",
      "Saved your offline collection logs and updated your score.",
    );
    return ok;
  };

  const toggleSkipOffline = (methodKey) => {
    setSkippedOffline((prev) => {
      const nextVal = !prev[methodKey];
      return { ...prev, [methodKey]: nextVal };
    });
  };

  const ev = useMemo(
    () =>
      evaluateEvidence(
        {
          selectedTypes: ALL_TYPES,
          interviewsPeople: skippedOffline.interview_calls ? "" : interviewsPeople,
          interviewsYes: skippedOffline.interview_calls ? "" : interviewsYes,
          surveyAnswers,
          surveyWouldPay,
          waitlistSignups,
          waitlistTarget: stateData?.waitlist_target || 20,
          priceTestAcceptedPercent: pricePct,
        },
        oldProofScore,
      ),
    [skippedOffline.interview_calls, interviewsPeople, interviewsYes, surveyAnswers, surveyWouldPay, waitlistSignups, stateData?.waitlist_target, pricePct, oldProofScore],
  );

  const extraWarnings = useMemo(() => {
    const out = [...ev.flags];
    const validN = stateData?.valid_responses_count || 0;
    const friendsN = stateData?.friends_count || 0;
    if (validN > 0 && validN < 30 && !out.some((f) => f.code === "SMALL_SAMPLE")) {
      out.push({ code: "BELOW_30", message: `Only ${validN} valid answers so far (target 30+ for stronger confidence).` });
    }
    if (validN >= 3 && friendsN / Math.max(1, validN) > 0.35) {
      out.push({ code: "TOO_MANY_FRIENDS", message: `${friendsN} of ${validN} respondents know you personally.` });
    }
    if (
      stateData?.would_pay_rate_percent !== null &&
      stateData?.would_pay_rate_percent >= 50 &&
      (stateData?.public_waitlist_count || 0) === 0 &&
      validN >= 5
    ) {
      out.push({ code: "NO_CONTACT_COMMITMENT", message: "Many said yes, yet 0 left contact details — commitment is unproven." });
    }
    return out;
  }, [ev.flags, stateData]);

  if (loading) {
    return (
      <PageLoader
        stepId={id}
        currentStep={7}
        title="Loading Step 7 · Validation studio"
        subtitle="Loading customer survey questions, QR links, and Bayesian evidence score..."
      />
    );
  }

  const isMarketplace = stateData?.pricing_model === "commission";
  const inviteMsg = `I'm testing a new idea for ${stateData?.who_for || "people like you"}. It takes 1 minute and your honest answers help me decide whether to build it: ${buyerShareUrl || "[your test link]"}`;

  return (
    <div className="mx-auto max-w-[1120px] px-4 py-6 sm:px-6 sm:py-8">
      <StepBar id={id} current={7} />
      <PriceThreadBanner ideaId={id} currentStep={7} activePrice={stateData?.offer_price} />

      {/* Compact Top Bar: Lifecycle & Global Controls */}
      <div className="mb-6 rounded-xl border border-[#E5E5E5] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--page)] px-2.5 py-0.5 text-xs font-semibold text-[var(--text)]">
                <ClipboardCheck className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
                Step 7 · Test &amp; Collect Proof
              </span>
              {stateData?.has_test && (
                <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--page)] px-2.5 py-0.5 text-xs font-semibold text-[var(--muted)]">
                  v{stateData.version || 1}
                </span>
              )}
              {autosaving && <span className="text-xs text-[var(--muted)]">Autosaving...</span>}
            </div>
            <h1 className="mt-1.5 text-xl font-bold tracking-tight text-[#171717] sm:text-2xl">
              Online survey, launch slot bookings &amp; offline proof in one workspace
            </h1>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setPreviewStep(-1);
                setPreviewAnswers({});
                setPreviewScreenedOut(false);
                setPreviewOpen(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-white px-3 text-xs font-semibold text-[#171717] transition-colors hover:bg-[#FAFAFA]"
            >
              <Smartphone className="h-3.5 w-3.5 text-[#DC2626]" />
              Preview phone view
            </button>
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-white px-3 text-xs font-semibold text-[#171717] transition-colors hover:bg-[#FAFAFA]"
            >
              <BookOpen className="h-3.5 w-3.5 text-[#16A34A]" />
              5–7 day guide
            </button>
          </div>
        </div>

        {/* 5 Lifecycle Pills */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {LIFECYCLE_STEPS.map((st) => {
            const active = st.key === lifecycle;
            return (
              <span
                key={st.key}
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                  active
                    ? st.key === "saved" || st.key === "collecting"
                      ? "border-[#16A34A] bg-[#DCFCE7] text-[#15803D]"
                      : "border-[#DC2626] bg-[#DC2626] text-white"
                    : "border-[#E5E5E5] bg-[#FAFAFA] text-[#737373]"
                }`}
              >
                {st.label}
              </span>
            );
          })}
        </div>
      </div>

      {/* Expandable 6-step Guide */}
      {showGuide && (
        <div className="mb-5 rounded-xl border border-[#BBF7D0] bg-[#DCFCE7]/50 p-4 text-xs">
          <div className="mb-2.5 flex items-center justify-between">
            <strong className="text-sm text-[#171717]">How to run your 5–7 day validation test</strong>
            <button type="button" onClick={() => setShowGuide(false)} className="font-medium text-[#525252] underline">Hide</button>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-3">
            <div className="rounded-lg border border-[#E5E5E5] bg-white p-3 text-[#171717]"><strong>1. Who:</strong> 30+ real target buyers, not close friends.</div>
            <div className="rounded-lg border border-[#E5E5E5] bg-white p-3 text-[#171717]"><strong>2. Where:</strong> WhatsApp groups, college clubs, IG stories, local communities.</div>
            <div className="rounded-lg border border-[#E5E5E5] bg-white p-3 text-[#171717]"><strong>3. Stop when:</strong> Target answers hit or close date passes (5–7 days).</div>
          </div>
        </div>
      )}

      {/* Edge-case Alerts */}
      {!hasPriceInStep5 && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FECACA] bg-[#FEE2E2] p-3.5 text-xs text-[#991B1B]">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#DC2626]" />
            <strong>No Step 5 price set:</strong> Price questions are blocked until you set your selling price in Step 5.
          </span>
          <Link to={`/ideas/${id}/pricing`} className="rounded-lg bg-[#DC2626] px-3 py-1.5 font-semibold text-white hover:bg-[#991B1B]">Finish Step 5</Link>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* ONE MAIN UNIFIED CARD WITH TABS */}
        <div className="lg:col-span-2">
          <div className="overflow-hidden rounded-xl border border-[#E5E5E5] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            {/* Clean Underline Tab Bar */}
            <div className="flex flex-wrap border-b border-[#E5E5E5] bg-[#FAFAFA] px-5">
              {CARD_TABS.map(({ key, label, Icon }) => {
                const active = activeTab === key;
                const badgeCount =
                  key === "results"
                    ? stateData?.valid_responses_count || 0
                    : key === "build"
                      ? questions.length
                      : null;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveTab(key)}
                    className={`mr-5 flex items-center gap-1.5 border-b-2 py-3.5 text-xs font-semibold transition-colors ${
                      active
                        ? "border-[#DC2626] text-[#DC2626]"
                        : "border-transparent text-[#737373] hover:text-[#171717]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                    {badgeCount !== null && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          active ? "bg-[var(--brand)] text-white" : "bg-[var(--track)] text-[var(--muted)]"
                        }`}
                      >
                        {badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* TAB 1: BUILD & TESTS */}
            {activeTab === "build" && (
              <div className="space-y-6 p-5 sm:p-6">
                {/* Online vs Manual 6-Method Chooser */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--page)] p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wide text-[var(--text)]">
                        Online (one shared link)
                      </span>
                      <span className="text-[11px] font-medium text-[var(--muted)]">Auto-collected</span>
                    </div>
                    {ONLINE_METHODS.map((m) => {
                      const on = enabledMethods.includes(m.key);
                      return (
                        <label
                          key={m.key}
                          className={`relative flex cursor-pointer items-start gap-2.5 rounded-lg p-2.5 text-xs transition-colors ${
                            on ? CARD_SELECTED : `${CARD_UNSELECTED} opacity-90`
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={on}
                            onChange={() => toggleMethod(m.key)}
                            className="mt-0.5 accent-[var(--brand)]"
                          />
                          <div>
                            <p className="font-semibold text-[var(--text)]">{m.title}</p>
                            <p className="text-[11px] text-[var(--muted)]">{m.desc}</p>
                          </div>
                        </label>
                      );
                    })}
                  </div>

                  <div className="space-y-2.5 rounded-xl border border-[#E5E5E5] bg-[#FAFAFA] p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wide text-[#16A34A]">
                        Manual (offline)
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab("offline")}
                        className="text-[11px] font-semibold text-[#16A34A] hover:underline"
                      >
                        Fill or skip &rarr;
                      </button>
                    </div>
                    {MANUAL_METHODS.map((m) => {
                      const on = enabledMethods.includes(m.key);
                      const isSkipped = Boolean(skippedOffline[m.key]);
                      return (
                        <label
                          key={m.key}
                          className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-xs transition-colors ${
                            on && !isSkipped ? "border-[#16A34A] bg-[#DCFCE7]/40" : "border-[#E5E5E5] bg-white opacity-80"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={on}
                            onChange={() => toggleMethod(m.key)}
                            className="mt-0.5 accent-[#16A34A]"
                          />
                          <div className="flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <p className="font-semibold text-[#171717]">{m.title}</p>
                              {isSkipped && <span className="rounded bg-[#F5F5F5] px-1.5 py-0.5 text-[10px] text-[#737373]">Skipped</span>}
                            </div>
                            <p className="text-[11px] text-[#737373]">{m.desc}</p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Read-only Offer Strip */}
                <div className="grid gap-3 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3.5 text-xs sm:grid-cols-3">
                  <div>
                    <p className="text-[11px] text-[#737373]">Offer tested (<Link to={`/ideas/${id}/idea`} className="font-semibold text-[#DC2626] hover:underline">Edit</Link>)</p>
                    <p className="mt-0.5 font-semibold text-[#171717]">{stateData?.offer_name || stateData?.idea_title}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#737373]">Promise</p>
                    <p className="mt-0.5 line-clamp-2 text-[#525252]">{stateData?.offer_promise || "Set in Steps 1 & 4"}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#737373]">Step 5 Price (<Link to={`/ideas/${id}/pricing`} className="font-semibold text-[#DC2626] hover:underline">Edit</Link>)</p>
                    <p className="mt-0.5 font-bold text-[#16A34A]">
                      {hasPriceInStep5 ? `${fmtRupees(stateData.offer_price)}${stateData.offer_billing ? ` · ${stateData.offer_billing}` : ""}` : "Not set yet"}
                    </p>
                  </div>
                </div>

                {/* Settings + Slot booking config */}
                <div className="space-y-3 border-t border-[#E5E5E5] pt-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-xs font-medium text-[#525252]">
                      Test title ({title.length}/80)
                      <input
                        type="text"
                        maxLength={80}
                        disabled={isClosed}
                        className="mt-1.5 h-10 w-full rounded-lg border border-[#D4D4D4] bg-white px-3 text-sm text-[#171717] focus:border-[#DC2626]"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="block text-xs font-medium text-[#525252]">
                        Language
                        <select
                          disabled={isLocked || isClosed}
                          className="mt-1.5 h-10 w-full rounded-lg border border-[#D4D4D4] bg-white px-2.5 text-sm text-[#171717] focus:border-[#DC2626]"
                          value={language}
                          onChange={(e) => setLanguage(e.target.value)}
                        >
                          {LANGUAGES.map((l) => <option key={l} value={l}>{l}</option>)}
                          <option value="Other">Other</option>
                        </select>
                      </label>
                      {language === "Other" ? (
                        <label className="block text-xs font-medium text-[#525252]">
                          Custom language
                          <input
                            type="text"
                            disabled={isLocked || isClosed}
                            className="mt-1.5 h-10 w-full rounded-lg border border-[#D4D4D4] bg-white px-2.5 text-sm text-[#171717] focus:border-[#DC2626]"
                            value={customLanguage}
                            onChange={(e) => setCustomLanguage(e.target.value)}
                          />
                        </label>
                      ) : (
                        <label className="block text-xs font-medium text-[#525252]">
                          Target answers
                          <input
                            type="number"
                            min={1}
                            max={10000}
                            disabled={isClosed}
                            className="mt-1.5 h-10 w-full rounded-lg border border-[#D4D4D4] bg-white px-2.5 text-sm text-[#171717] focus:border-[#DC2626]"
                            value={targetResponses}
                            onChange={(e) => setTargetResponses(e.target.value)}
                          />
                        </label>
                      )}
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="block text-xs font-medium text-[#525252] sm:col-span-2">
                      Buyer pitch (shown at top of public page)
                      <textarea
                        rows={2}
                        disabled={isClosed}
                        className="mt-1.5 w-full rounded-lg border border-[#D4D4D4] bg-white px-3 py-2 text-sm text-[#171717] focus:border-[#DC2626]"
                        value={pitchSummary}
                        onChange={(e) => setPitchSummary(e.target.value)}
                        placeholder="Describe who this helps, what they get, and why their 1-minute answer helps..."
                      />
                    </label>
                    <div className="space-y-2.5">
                      <label className="block text-xs font-medium text-[#525252]">
                        Contact mode
                        <select
                          disabled={isLocked || isClosed}
                          className="mt-1.5 h-10 w-full rounded-lg border border-[#D4D4D4] bg-white px-2.5 text-sm text-[#171717] focus:border-[#DC2626]"
                          value={contactMode}
                          onChange={(e) => setContactMode(e.target.value)}
                        >
                          <option value="whatsapp">WhatsApp number</option>
                          <option value="email">Email address</option>
                          <option value="either">Either WhatsApp or email</option>
                        </select>
                      </label>
                      <label className="block text-xs font-medium text-[#525252]">
                        Close date (optional)
                        <input
                          type="date"
                          disabled={isClosed}
                          className="mt-1.5 h-10 w-full rounded-lg border border-[#D4D4D4] bg-white px-2.5 text-xs text-[#171717] focus:border-[#DC2626]"
                          value={closesAt || ""}
                          onChange={(e) => setClosesAt(e.target.value)}
                        />
                      </label>
                    </div>
                  </div>

                  {enabledMethods.includes("slot_booking") && (
                    <div className="rounded-lg border border-[#BBF7D0] bg-[#DCFCE7]/50 p-3 text-xs">
                      <label className="block font-semibold text-[#15803D]">
                        Slot / trial reservation offer shown at the end of your public survey
                        <input
                          type="text"
                          disabled={isClosed}
                          className="mt-1.5 h-9 w-full rounded-lg border border-[#BBF7D0] bg-white px-3 text-xs text-[#171717] focus:border-[#16A34A]"
                          value={bookingLabel}
                          onChange={(e) => setBookingLabel(e.target.value)}
                          placeholder="e.g. Weekend launch slot / 15-min free demo"
                        />
                      </label>
                    </div>
                  )}

                  <label className="block text-xs font-medium text-[#525252]">
                    What do you most want to learn? (optional — guides AI generation)
                    <input
                      type="text"
                      disabled={isLocked || isClosed}
                      className="mt-1.5 h-10 w-full rounded-lg border border-[#D4D4D4] bg-white px-3 text-sm text-[#171717] focus:border-[#DC2626]"
                      value={learningFocus}
                      onChange={(e) => setLearningFocus(e.target.value)}
                      placeholder="e.g. Do students prefer late-night slots or prepaid weekend packs?"
                    />
                  </label>
                </div>

                {/* Question Builder Toolbar & Cards */}
                <div className="space-y-4 border-t border-[#E5E5E5] pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-[#171717]">Survey questions ({questions.length}/10)</h3>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          overTimeLimit ? "bg-[#FEE2E2] text-[#991B1B]" : "bg-[#DCFCE7] text-[#15803D]"
                        }`}
                      >
                        <Clock className="h-3 w-3" /> ~{estimatedSeconds}s
                      </span>
                    </div>
                    {!isLocked && !isClosed && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleGenerateClick("full")}
                          disabled={aiBusy}
                          className={BTN_PRIMARY_SM}
                        >
                          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                          {aiBusy ? "Generating..." : "Generate with AI"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleGenerateClick("suggest_more")}
                          disabled={aiBusy || questions.length >= 10}
                          className={BTN_SECONDARY_SM}
                        >
                          +3 AI questions
                        </button>
                        <button
                          type="button"
                          onClick={resetStarterPack}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E5E5] bg-white px-2.5 text-xs font-medium text-[#525252] hover:bg-[#FAFAFA]"
                        >
                          <RotateCcw className="h-3 w-3" /> Reset
                        </button>
                      </div>
                    )}
                  </div>

                  {isLocked && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#FECACA] bg-[#FEE2E2]/60 p-3 text-xs text-[#991B1B]">
                      <span className="flex items-center gap-1.5">
                        <Lock className="h-4 w-4 text-[#DC2626]" />
                        Live test locked: fix typos or start v{(stateData?.version || 1) + 1}.
                      </span>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => saveWithAction("typo_fix", "Saved typo edits.")} className="rounded-md border border-[#DC2626] bg-white px-2.5 py-1 font-semibold text-[#DC2626]">
                          Save typo fix
                        </button>
                        <button type="button" onClick={() => saveWithAction("new_version", "Started new version.")} className="rounded-md bg-[#DC2626] px-2.5 py-1 font-semibold text-white">
                          New version
                        </button>
                      </div>
                    </div>
                  )}

                  {aiChoiceModal && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#DC2626] bg-[#FEE2E2] p-3 text-xs">
                      <span className="font-medium text-[#171717]">Replace all questions with AI, or only add new ones?</span>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => runAiGenerate("add")} className="rounded-md bg-[#16A34A] px-2.5 py-1 font-semibold text-white">Only add new</button>
                        <button type="button" onClick={() => runAiGenerate("replace")} className="rounded-md bg-[#DC2626] px-2.5 py-1 font-semibold text-white">Replace all</button>
                        <button type="button" onClick={() => setAiChoiceModal(false)} className="px-2 py-1 text-[#525252]">Cancel</button>
                      </div>
                    </div>
                  )}

                  {undoItem && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#FECACA] bg-[#FEE2E2]/70 px-3.5 py-2.5 text-xs text-[#991B1B]">
                      <span>Question deleted. {undoItem.warning}</span>
                      <button type="button" onClick={handleUndoDelete} className="inline-flex items-center gap-1 rounded-md bg-[#DC2626] px-2.5 py-1 font-semibold text-white">
                        <Undo2 className="h-3 w-3" /> Undo
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 py-2 text-[11px]">
                    <span className="font-semibold text-[#737373]">Core signals:</span>
                    {PURPOSES.filter((p) => p.core).map((p) => {
                      const present = purposesPresent.has(p.value);
                      return (
                        <span
                          key={p.value}
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-semibold ${
                            present
                              ? "border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]"
                              : "border-dashed border-[#FECACA] bg-[#FEE2E2] text-[#991B1B]"
                          }`}
                        >
                          {present ? <Check className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                          {p.label}
                        </span>
                      );
                    })}
                  </div>

                  <div className="space-y-3">
                    {questions.map((q, idx) => {
                      const pMeta = purposeMeta(q.purpose);
                      const typeLabel = QUESTION_TYPES.find((qt) => qt.value === q.question_type)?.label || q.question_type;
                      const isChoice = q.question_type === "single_choice" || q.question_type === "multiple_choice" || q.question_type === "choice";
                      const isRating = q.question_type === "rating_1_5";
                      const posSet = new Set(q.positive_options || []);
                      const isEditing = editingQId === q.localId || !(q.text || "").trim();

                      return (
                        <div
                          key={q.localId}
                          draggable={!isLocked && !isClosed}
                          onDragStart={() => setDragIdx(idx)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => {
                            if (dragIdx !== null) moveQ(dragIdx, idx);
                            setDragIdx(null);
                          }}
                          className={`rounded-xl p-4 transition-colors ${
                            isEditing
                              ? `${CARD_SELECTED} shadow-xs`
                              : CARD_UNSELECTED
                          }`}
                        >
                          {/* Clean Preview Header */}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              {!isLocked && !isClosed && (
                                <GripVertical className="hidden h-4 w-4 cursor-grab text-[#A3A3A3] sm:block" />
                              )}
                              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#F5F5F5] text-xs font-bold text-[#171717]">
                                {idx + 1}
                              </span>
                              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${pMeta.badge}`}>
                                <span className={`h-1.5 w-1.5 rounded-full ${pMeta.dot}`} />
                                {pMeta.label}
                              </span>
                              <span className="text-[11px] text-[#737373]">
                                {typeLabel}{q.required ? " · Required" : " · Optional"}
                              </span>
                            </div>

                            {!isClosed && (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setEditingQId(isEditing ? null : q.localId)}
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                    isEditing
                                      ? "border-[#DC2626]/65 bg-[#FEE2E2] text-[#991B1B]"
                                      : "border-[#E5E5E5] bg-[#FAFAFA] text-[#171717] hover:border-[#DC2626]"
                                  }`}
                                >
                                  {isEditing ? <Check className="h-3 w-3" /> : <Pencil className="h-3 w-3" />}
                                  {isEditing ? "Done" : "Edit"}
                                </button>
                                {!isLocked && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => setRegenIndex(regenIndex === idx ? null : idx)}
                                      title="Rewrite with AI"
                                      className="inline-flex items-center gap-1 rounded-lg border border-[#FECACA] bg-[#FEE2E2]/70 px-2 py-1 text-[11px] font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
                                    >
                                      <Wand2 className="h-3 w-3" /> Rewrite
                                    </button>
                                    <button type="button" onClick={() => duplicateQ(idx)} disabled={questions.length >= 10} title="Duplicate" className="rounded-lg p-1 text-[#737373] hover:bg-[#FAFAFA] hover:text-[#171717] disabled:opacity-30"><Copy className="h-3.5 w-3.5" /></button>
                                    <button type="button" onClick={() => moveQ(idx, idx - 1)} disabled={idx === 0} title="Move up" className="rounded-lg p-1 text-[#737373] hover:bg-[#FAFAFA] hover:text-[#171717] disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" /></button>
                                    <button type="button" onClick={() => moveQ(idx, idx + 1)} disabled={idx === questions.length - 1} title="Move down" className="rounded-lg p-1 text-[#737373] hover:bg-[#FAFAFA] hover:text-[#171717] disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" /></button>
                                    <button type="button" onClick={() => deleteQ(idx)} title="Delete" className="rounded-lg p-1 text-[#737373] hover:bg-[#FEE2E2] hover:text-[#DC2626]"><Trash2 className="h-3.5 w-3.5" /></button>
                                  </>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Readable Typeform-style Card Body (always clean & scannable) */}
                          {!isEditing && (
                            <div className="mt-3 space-y-2.5 pl-0 sm:pl-6">
                              <p className="text-[15px] font-semibold leading-snug text-[#171717]">
                                {q.text || <span className="italic text-[#A3A3A3]">Untitled question — click Edit</span>}
                              </p>
                              {q.helper_text && (
                                <p className="text-xs text-[#737373]">{q.helper_text}</p>
                              )}

                              {(isChoice || q.question_type === "yes_or_no") && (
                                <div className="flex flex-wrap gap-1.5 pt-0.5">
                                  {(q.options || (q.question_type === "yes_or_no" ? ["Yes", "No"] : [])).map((opt) => {
                                    const isPos = posSet.has(opt);
                                    return (
                                      <span
                                        key={opt}
                                        className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs ${
                                          isPos
                                            ? "border-[#BBF7D0] bg-[#DCFCE7] font-semibold text-[#15803D]"
                                            : "border-[#E5E5E5] bg-[#FAFAFA] text-[#525252]"
                                        }`}
                                      >
                                        {isPos && <Check className="h-3 w-3" />}
                                        {opt}
                                      </span>
                                    );
                                  })}
                                  {q.allow_other && (
                                    <span className="rounded-full border border-dashed border-[#D4D4D4] bg-white px-3 py-1 text-xs text-[#737373]">
                                      Other...
                                    </span>
                                  )}
                                </div>
                              )}

                              {isRating && (
                                <div className="flex items-center gap-1.5 pt-0.5">
                                  {["1", "2", "3", "4", "5"].map((r) => {
                                    const isPos = posSet.has(r);
                                    return (
                                      <span
                                        key={r}
                                        className={`flex h-7 w-7 items-center justify-center rounded-lg border text-xs font-semibold ${
                                          isPos
                                            ? "border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]"
                                            : "border-[#E5E5E5] bg-[#FAFAFA] text-[#525252]"
                                        }`}
                                      >
                                        {r}
                                      </span>
                                    );
                                  })}
                                  <span className="ml-2 text-[11px] text-[#737373]">Green = counts toward score</span>
                                </div>
                              )}

                              {q.question_type === "contact" && (
                                <div className="inline-flex items-center gap-2 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 py-1.5 text-xs text-[#525252]">
                                  Collects {contactMode === "whatsapp" ? "WhatsApp number" : contactMode === "email" ? "Email address" : "WhatsApp or Email"} (with permission note)
                                </div>
                              )}

                              {q.question_type === "short_text" && (
                                <div className="rounded-lg border border-dashed border-[#D4D4D4] bg-[#FAFAFA] px-3 py-2 text-xs text-[#A3A3A3]">
                                  Short typed response box
                                </div>
                              )}

                              {q.question_type === "number_price" && (
                                <div className="inline-flex items-center gap-1 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-3 py-1.5 text-xs text-[#525252]">
                                  ₹ Price input box
                                </div>
                              )}
                            </div>
                          )}

                          {/* AI Rewrite Drawer */}
                          {regenIndex === idx && !isLocked && (
                            <div className="mt-3 space-y-2 rounded-lg border border-[#FECACA] bg-[#FEE2E2]/40 p-3 text-xs">
                              <div className="flex flex-wrap gap-1.5">
                                {["Shorter", "Simpler", "Hindi", "Different angle"].map((preset) => (
                                  <button key={preset} type="button" disabled={regenBusy} onClick={() => regenerateOne(idx, preset)} className="rounded-md border border-[#E5E5E5] bg-white px-2.5 py-1 font-medium text-[#171717] hover:bg-[#FAFAFA]">{preset}</button>
                                ))}
                              </div>
                              <div className="flex gap-2">
                                <input type="text" className="h-8 flex-1 rounded-lg border border-[#D4D4D4] bg-white px-2.5 text-xs focus:border-[#DC2626]" value={regenInstruction} onChange={(e) => setRegenInstruction(e.target.value)} placeholder="Custom instruction..." />
                                <button type="button" disabled={regenBusy} onClick={() => regenerateOne(idx)} className="h-8 rounded-lg bg-[#DC2626] px-3 font-semibold text-white hover:bg-[#991B1B]">Apply</button>
                              </div>
                            </div>
                          )}

                          {/* Clean Expanded Editor Drawer */}
                          {isEditing && (
                            <div className="mt-3 space-y-3 border-t border-[#E5E5E5] pt-3">
                              <div className="grid gap-2.5 sm:grid-cols-3">
                                <label className="block text-[11px] font-medium text-[#525252]">
                                  Purpose signal
                                  <select
                                    disabled={isLocked || isClosed}
                                    value={q.purpose}
                                    onChange={(e) => {
                                      const np = e.target.value;
                                      if (np === "price" && !hasPriceInStep5) {
                                        setError("Finish Step 5 pricing first before adding a Price question.");
                                        return;
                                      }
                                      updateQ(idx, { purpose: np, test_type: purposeToTestType(np), screen_out: np === "screening" && q.question_type === "yes_or_no" ? q.screen_out : false });
                                    }}
                                    className="mt-1 h-9 w-full rounded-lg border border-[#D4D4D4] bg-white px-2.5 text-xs font-medium text-[#171717] focus:border-[#DC2626]"
                                  >
                                    {PURPOSES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                                  </select>
                                </label>
                                <label className="block text-[11px] font-medium text-[#525252]">
                                  Answer format
                                  <select
                                    disabled={isLocked || isClosed}
                                    value={q.question_type}
                                    onChange={(e) => {
                                      const qt = e.target.value;
                                      let opts = q.options || [];
                                      let pos;
                                      if (qt === "yes_or_no") {
                                        opts = ["Yes", "No"];
                                        pos = ["Yes"];
                                      } else if (qt === "rating_1_5") {
                                        opts = ["1", "2", "3", "4", "5"];
                                        pos = ["4", "5"];
                                      } else if (qt === "single_choice" || qt === "multiple_choice") {
                                        opts = opts.length >= 2 ? opts : ["Option 1", "Option 2", "Option 3"];
                                        pos = [opts[0]];
                                      } else {
                                        opts = [];
                                        pos = [];
                                      }
                                      updateQ(idx, { question_type: qt, options: opts, positive_options: pos });
                                    }}
                                    className="mt-1 h-9 w-full rounded-lg border border-[#D4D4D4] bg-white px-2.5 text-xs font-medium text-[#171717] focus:border-[#DC2626]"
                                  >
                                    {QUESTION_TYPES.map((qt) => <option key={qt.value} value={qt.value}>{qt.label}</option>)}
                                  </select>
                                </label>
                                <div className="flex items-end pb-0.5">
                                  <label className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#E5E5E5] bg-white px-3 text-xs font-medium text-[#171717]">
                                    <input type="checkbox" disabled={isLocked || isClosed} checked={Boolean(q.required)} onChange={(e) => updateQ(idx, { required: e.target.checked })} className="accent-[#DC2626]" />
                                    Required answer
                                  </label>
                                </div>
                              </div>

                              <div>
                                <div className="flex items-center justify-between text-[11px] font-medium text-[#525252]">
                                  <span>Question text</span>
                                  <span>{(q.text || "").length}/140</span>
                                </div>
                                <input
                                  type="text"
                                  maxLength={140}
                                  disabled={isClosed}
                                  className="mt-1 h-10 w-full rounded-lg border border-[#D4D4D4] bg-white px-3 text-sm text-[#171717] focus:border-[#DC2626] focus:outline-none"
                                  value={q.text}
                                  onChange={(e) => updateQ(idx, { text: e.target.value })}
                                  placeholder="Ask one neutral question in plain words..."
                                />
                              </div>

                              <label className="block text-[11px] font-medium text-[#525252]">
                                Helper note (optional)
                                <input
                                  type="text"
                                  maxLength={180}
                                  disabled={isClosed}
                                  className="mt-1 h-9 w-full rounded-lg border border-[#D4D4D4] bg-white px-3 text-xs text-[#525252] focus:border-[#DC2626]"
                                  value={q.helper_text || ""}
                                  onChange={(e) => updateQ(idx, { helper_text: e.target.value })}
                                  placeholder="Small clarifying note below the question..."
                                />
                              </label>

                              {q.purpose === "screening" && q.question_type === "yes_or_no" && (
                                <label className="flex items-center gap-2 rounded-lg border border-[#FECACA] bg-[#FEE2E2]/50 px-3 py-2 text-xs text-[#991B1B]">
                                  <input type="checkbox" disabled={isLocked || isClosed} checked={Boolean(q.screen_out)} onChange={(e) => updateQ(idx, { screen_out: e.target.checked })} className="accent-[#DC2626]" />
                                  <span><strong>Screen-out:</strong> People answering No are thanked gently and excluded from your score.</span>
                                </label>
                              )}

                              {isChoice && (
                                <div className="space-y-2 rounded-lg border border-[#E5E5E5] bg-white p-3">
                                  <div className="flex items-center justify-between text-[11px] font-medium text-[#525252]">
                                    <span>Answer options (tick box if positive for score)</span>
                                    <label className="inline-flex items-center gap-1.5 text-[#171717]">
                                      <input type="checkbox" disabled={isLocked || isClosed} checked={Boolean(q.allow_other)} onChange={(e) => updateQ(idx, { allow_other: e.target.checked })} className="accent-[#DC2626]" />
                                      Include &ldquo;Other&rdquo;
                                    </label>
                                  </div>
                                  {(q.options || []).map((opt, oi) => (
                                    <div key={oi} className="flex items-center gap-2">
                                      <input
                                        type="checkbox"
                                        title="Counts as positive"
                                        disabled={isLocked || isClosed}
                                        checked={posSet.has(opt)}
                                        onChange={(e) => {
                                          const n = new Set(q.positive_options || []);
                                          if (e.target.checked) n.add(opt); else n.delete(opt);
                                          updateQ(idx, { positive_options: [...n] });
                                        }}
                                        className="accent-[#16A34A]"
                                      />
                                      <input
                                        type="text"
                                        disabled={isClosed}
                                        className="h-8 flex-1 rounded-lg border border-[#D4D4D4] px-2.5 text-xs text-[#171717] focus:border-[#DC2626]"
                                        value={opt}
                                        onChange={(e) => {
                                          const oVal = opt;
                                          const nVal = e.target.value;
                                          const nextOpts = [...(q.options || [])];
                                          nextOpts[oi] = nVal;
                                          const nextPos = (q.positive_options || []).map((p) => (p === oVal ? nVal : p));
                                          updateQ(idx, { options: nextOpts, positive_options: nextPos });
                                        }}
                                      />
                                      {!isLocked && (q.options || []).length > 2 && (
                                        <button type="button" onClick={() => updateQ(idx, { options: (q.options || []).filter((_, k) => k !== oi), positive_options: (q.positive_options || []).filter((p) => p !== opt) })} className="text-[#737373] hover:text-[#DC2626]">
                                          <X className="h-3.5 w-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  ))}
                                  {!isLocked && (q.options || []).length < 6 && (
                                    <button type="button" onClick={() => updateQ(idx, { options: [...(q.options || []), `Option ${(q.options || []).length + 1}`] })} className="text-xs font-semibold text-[#DC2626] hover:underline">
                                      + Add option
                                    </button>
                                  )}
                                </div>
                              )}

                              {isRating && (
                                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#E5E5E5] bg-white px-3 py-2 text-xs text-[#525252]">
                                  <span>Count as positive:</span>
                                  {["1", "2", "3", "4", "5"].map((r) => (
                                    <label key={r} className="inline-flex items-center gap-1 font-semibold text-[#171717]">
                                      <input
                                        type="checkbox"
                                        disabled={isLocked || isClosed}
                                        checked={posSet.has(r)}
                                        onChange={(e) => {
                                          const n = new Set(q.positive_options || []);
                                          if (e.target.checked) n.add(r); else n.delete(r);
                                          updateQ(idx, { positive_options: [...n] });
                                        }}
                                        className="accent-[#16A34A]"
                                      />
                                      {r}
                                    </label>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {!isLocked && !isClosed && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={addBlankQuestion}
                        disabled={questions.length >= 10}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-dashed border-[#DC2626] bg-[#FEE2E2]/30 px-3.5 text-xs font-semibold text-[#DC2626] hover:bg-[#FEE2E2]/60 disabled:opacity-50"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add blank question
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab("share")}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#DC2626] px-4 text-xs font-semibold text-white shadow-[0_1px_2px_rgba(220,38,38,0.2)] hover:bg-[#991B1B]"
                      >
                        Next: Publish &amp; Share Link <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: SHARE & INVITE */}
            {activeTab === "share" && (
              <div className="space-y-5 bg-[#FAFAFA] p-5 sm:p-6">
                {/* Status Banner */}
                <div
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 ${
                    lifecycle === "draft"
                      ? "border-[#FECACA] bg-[#FEE2E2]/50"
                      : "border-[#BBF7D0] bg-[#DCFCE7]"
                  }`}
                >
                  <div>
                    <p
                      className={`text-[11px] font-bold uppercase tracking-wide ${
                        lifecycle === "draft" ? "text-[#991B1B]" : "text-[#15803D]"
                      }`}
                    >
                      {lifecycle === "draft" ? "Ready to publish · v" + (stateData?.version || 1) : `Live & active · v${stateData?.version || 1}`}
                    </p>
                    <h3 className="text-sm font-bold text-[#171717]">
                      {lifecycle === "draft"
                        ? "Check the 5 quick items below, then publish your shared link"
                        : "One link collects Pain & Price Survey, Waitlist Leads & Slot Bookings"}
                    </h3>
                  </div>

                  {stateData?.has_test && (
                    <div className="flex flex-wrap gap-2">
                      {lifecycle !== "closed" && lifecycle !== "draft" && (
                        <button type="button" onClick={async () => { const d = await api(`/api/ideas/${id}/tests/close`, { method: "POST" }); hydrate(d, true); setMsg("Test closed."); }} className="h-8 rounded-lg border border-[#E5E5E5] bg-white px-3 text-xs font-medium text-[#525252] hover:border-[#DC2626]">Close test</button>
                      )}
                      <button type="button" onClick={async () => { const d = await api(`/api/ideas/${id}/tests/duplicate`, { method: "POST" }); hydrate(d, true); setActiveTab("build"); setMsg("Duplicated into a fresh editable draft."); }} className="h-8 rounded-lg border border-[#E5E5E5] bg-white px-3 text-xs font-medium text-[#525252] hover:border-[#171717]">Duplicate</button>
                      <button type="button" onClick={async () => { if (!window.confirm("Delete active test and responses?")) return; await api(`/api/ideas/${id}/tests`, { method: "DELETE" }); await loadState(); setMsg("Deleted active test."); }} className="h-8 rounded-lg border border-[#FECACA] bg-[#FEE2E2] px-3 text-xs font-semibold text-[#991B1B]">Delete</button>
                    </div>
                  )}
                </div>

                {lifecycle === "draft" ? (
                  <div className="space-y-4 rounded-xl border border-[#E5E5E5] bg-white p-4">
                    <p className="text-xs font-semibold text-[#525252]">Pre-publish checklist</p>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {publishChecklist.map((c) => (
                        <div key={c.key} className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium ${c.ok ? "border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]" : "border-[#FECACA] bg-[#FEE2E2] text-[#991B1B]"}`}>
                          {c.ok ? <Check className="h-3.5 w-3.5 shrink-0" /> : <AlertTriangle className="h-3.5 w-3.5 shrink-0" />}
                          <span>{c.label}</span>
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2.5 pt-1">
                      <button type="button" disabled={!canPublish || busy} onClick={() => saveWithAction("publish", "Published! Share your single link below.")} className="h-9 rounded-lg bg-[#DC2626] px-4 text-xs font-semibold text-white shadow-[0_1px_2px_rgba(220,38,38,0.2)] hover:bg-[#991B1B] disabled:opacity-50">
                        {busy ? "Publishing..." : "Publish & get one shared link"}
                      </button>
                      <button type="button" disabled={busy} onClick={() => saveWithAction("draft", "Saved draft.")} className="h-9 rounded-lg border border-[#E5E5E5] bg-white px-4 text-xs font-medium text-[#171717] hover:bg-[#FAFAFA]">
                        Save draft
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="space-y-2.5 rounded-xl border border-[#E5E5E5] bg-white p-4">
                      <span className="text-xs font-semibold text-[#525252]">Pick channel tag (tracks where replies come from):</span>
                      <div className="flex flex-wrap gap-2">
                        {SOURCE_CHANNELS.map((ch) => (
                          <button
                            key={ch}
                            type="button"
                            onClick={() => setShareChannel(ch)}
                            className={`rounded-full border px-3 py-1 text-xs font-semibold capitalize transition-colors ${
                              shareChannel === ch
                                ? "border-[#DC2626] bg-[#FEE2E2] text-[#991B1B]"
                                : "border-[#E5E5E5] bg-[#FAFAFA] text-[#525252] hover:border-[#D4D4D4]"
                            }`}
                          >
                            {ch}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E5E5E5] bg-white p-4">
                      <div className="min-w-0 flex-1 space-y-2">
                        <p className="text-xs font-semibold text-[#171717]">
                          {isMarketplace ? "Buyer link (survey + waitlist + slot booking)" : "One shared online link (survey + waitlist + slot booking)"} &middot; <span className="capitalize text-[#DC2626]">{shareChannel}</span>
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <input readOnly value={buyerShareUrl} className="h-9 min-w-[200px] flex-1 rounded-lg border border-[#D4D4D4] bg-[#FAFAFA] px-3 text-xs text-[#171717]" />
                          <button type="button" onClick={() => copyText(buyerShareUrl, "buyer")} className={BTN_PRIMARY_SM}>
                            <Copy className="h-3.5 w-3.5" /> {copiedKey === "buyer" ? "Copied!" : "Copy link"}
                          </button>
                          <a href={buyerShareUrl} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#E5E5E5] bg-white px-3 text-xs font-semibold text-[#171717] hover:bg-[#FAFAFA]">
                            <ExternalLink className="h-3.5 w-3.5 text-[#DC2626]" /> Preview live
                          </a>
                        </div>
                      </div>
                      {qrBuyer && <img src={qrBuyer} alt="QR code" className="h-24 w-24 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-1.5" />}
                    </div>

                    {isMarketplace && sellerShareUrl && (
                      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#BBF7D0] bg-white p-4">
                        <div className="min-w-0 flex-1 space-y-2">
                          <p className="text-xs font-bold text-[#15803D]">Seller / supply partner link (Marketplace dual mode)</p>
                          <div className="flex flex-wrap gap-2">
                            <input readOnly value={sellerShareUrl} className="h-9 min-w-[200px] flex-1 rounded-lg border border-[#D4D4D4] bg-[#FAFAFA] px-3 text-xs" />
                            <button type="button" onClick={() => copyText(sellerShareUrl, "seller")} className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#16A34A] px-3.5 text-xs font-semibold text-white hover:bg-[#15803D]">
                              <Copy className="h-3.5 w-3.5" /> {copiedKey === "seller" ? "Copied!" : "Copy"}
                            </button>
                            <a href={sellerShareUrl} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#E5E5E5] bg-white px-3 text-xs font-semibold text-[#171717] hover:bg-[#FAFAFA]">
                              <ExternalLink className="h-3.5 w-3.5" /> Open
                            </a>
                          </div>
                        </div>
                        {qrSeller && <img src={qrSeller} alt="Seller QR code" className="h-24 w-24 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-1.5" />}
                      </div>
                    )}

                    <div className="space-y-2 rounded-xl border border-[#E5E5E5] bg-white p-4 text-xs">
                      <div className="flex items-center justify-between">
                        <strong className="text-[#171717]">Ready-to-send WhatsApp / DM message</strong>
                        <button type="button" onClick={() => copyText(inviteMsg, "invite")} className="rounded-md border border-[#DC2626] bg-white px-2.5 py-1 font-semibold text-[#DC2626] hover:bg-[#FEE2E2]/50">
                          {copiedKey === "invite" ? "Copied!" : "Copy message"}
                        </button>
                      </div>
                      <p className="rounded-lg bg-[#FAFAFA] p-3 italic text-[#525252]">&ldquo;{inviteMsg}&rdquo;</p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: ONLINE RESULTS */}
            {activeTab === "results" && (
              <div className="space-y-5 p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E5E5] pb-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <select
                      value={sourceFilter}
                      onChange={async (e) => { setSourceFilter(e.target.value); await loadState(e.target.value, excludeFriends); }}
                      className="h-8 rounded-lg border border-[#D4D4D4] bg-white px-2.5"
                    >
                      <option value="all">All channels</option>
                      {Object.keys(stateData?.sources_breakdown || {}).map((s) => (
                        <option key={s} value={s}>{s} ({stateData.sources_breakdown[s]})</option>
                      ))}
                    </select>
                    <label className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-2.5">
                      <input type="checkbox" checked={excludeFriends} onChange={async (e) => { setExcludeFriends(e.target.checked); await loadState(sourceFilter, e.target.checked); }} className="accent-[#DC2626]" />
                      Exclude friends
                    </label>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => loadState()} className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E5E5] bg-white px-2.5 text-xs hover:bg-[#FAFAFA]">
                      <RefreshCw className="h-3.5 w-3.5" /> Refresh
                    </button>
                    {(stateData?.public_responses_count || 0) > 0 && (
                      <button type="button" onClick={downloadCsv} className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E5E5] bg-white px-2.5 text-xs hover:bg-[#FAFAFA]">
                        <Download className="h-3.5 w-3.5" /> CSV
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3">
                    <p className="text-[11px] text-[#737373]">Responses vs target</p>
                    <p className="mt-0.5 text-lg font-bold text-[#171717]">{stateData?.valid_responses_count || 0} / {stateData?.target_responses || 30}</p>
                  </div>
                  <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3">
                    <p className="text-[11px] text-[#737373]">Positive / Would-pay</p>
                    <p className="mt-0.5 text-lg font-bold text-[#16A34A]">
                      {stateData?.positive_rate_percent ?? "—"}% / {stateData?.would_pay_rate_percent ?? "—"}%
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3">
                    <p className="text-[11px] text-[#737373]">Waitlist &amp; Slot bookings</p>
                    <p className="mt-0.5 text-lg font-bold text-[#DC2626]">
                      {stateData?.public_waitlist_count || 0} leads · {stateData?.slot_bookings_count || 0} slots
                    </p>
                  </div>
                </div>

                {(stateData?.valid_responses_count || 0) > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#BBF7D0] bg-[#DCFCE7] px-3.5 py-2.5 text-xs">
                    <span className="font-medium text-[#15803D]">Use filtered online answers in your Proof Score?</span>
                    <button type="button" onClick={applyOnlineResults} className="rounded-md bg-[#16A34A] px-3 py-1 font-semibold text-white hover:bg-[#15803D]">Apply to score</button>
                  </div>
                )}

                {(stateData?.question_stats || []).length > 0 && (stateData?.valid_responses_count || 0) > 0 ? (
                  <div className="space-y-3">
                    <div className="flex justify-end">
                      <button type="button" onClick={summarizeOpenAnswers} disabled={summaryBusy} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEE2E2]/70 px-3 text-xs font-semibold text-[#991B1B] hover:bg-[#FEE2E2]">
                        <Sparkles className="h-3.5 w-3.5 text-[#DC2626]" />
                        {summaryBusy ? "Summarising..." : "Summarise open answers with AI"}
                      </button>
                    </div>
                    {(openSummary?.themes?.length > 0 || stateData?.text_clusters?.length > 0) && (
                      <div className="space-y-1.5 rounded-lg border border-[#FECACA] bg-[#FEE2E2]/40 p-3.5 text-xs">
                        <strong className="text-[#991B1B]">
                          {openSummary?.themes?.length > 0
                            ? `Top themes across ${openSummary.total_answers} answers`
                            : "Auto-clustered feedback themes"}
                        </strong>
                        {(openSummary?.themes?.length > 0 ? openSummary.themes : stateData.text_clusters).map((th, i) => (
                          <div key={i} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-white px-2.5 py-1.5">
                            <div>
                              <strong>{th.theme}</strong> ({th.count}) — <span className="italic text-[#525252]">&ldquo;{th.example_quote}&rdquo;</span>
                            </div>
                            {th.sentiment && th.sentiment !== "Neutral" && (
                              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${th.sentiment === "Positive" ? "bg-[#DCFCE7] text-[#15803D]" : "bg-[#FEE2E2] text-[#991B1B]"}`}>
                                {th.sentiment}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    {stateData.question_stats.map((qs) => (
                      <div key={qs.question_id} className="rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[#171717]">{qs.text}</span>
                          <span className="text-xs text-[#737373]">
                            {qs.rating_average != null ? `Avg ${qs.rating_average}/5 (${qs.response_count})` : `${qs.response_count} replies`}
                          </span>
                        </div>
                        {qs.option_counts?.length > 0 && (
                          <div className="mt-2 space-y-1.5">
                            {qs.option_counts.map((oc) => (
                              <div key={oc.option} className="text-xs">
                                <div className="flex justify-between"><span>{oc.option}</span><span>{oc.count} ({oc.percent}%)</span></div>
                                <div className="mt-1 h-1.5 rounded-full bg-[#E5E5E5]">
                                  <div className="h-full rounded-full bg-[#DC2626]" style={{ width: `${oc.percent}%` }} />
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                        {qs.text_answers?.length > 0 && (
                          <ul className="mt-2 space-y-1">
                            {qs.text_answers.map((t, ti) => <li key={ti} className="rounded-md bg-white px-2.5 py-1 text-xs">&ldquo;{t}&rdquo;</li>)}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-lg bg-[#FAFAFA] p-5 text-center text-xs text-[#737373]">
                    No online answers yet. Publish &amp; share your link from Tab 2, or record manual interviews in Tab 4.
                  </p>
                )}

                {(stateData?.responses || []).length > 0 && (
                  <div className="border-t border-[#E5E5E5] pt-3">
                    <button type="button" onClick={() => setShowResponsesList((v) => !v)} className="text-xs font-semibold text-[#DC2626] underline">
                      {showResponsesList ? "Hide individual responses" : `Inspect individual responses (${stateData.responses.length})`}
                    </button>
                    {showResponsesList && (
                      <div className="mt-2 max-h-72 space-y-2 overflow-y-auto">
                        {stateData.responses.map((r) => (
                          <div key={r.id} className="space-y-1 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3 text-xs">
                            <div className="flex items-center justify-between">
                              <span>#{r.id} · {r.source} {r.is_friend ? "· friend" : ""} {r.screened_out ? "· screened out" : ""} {r.is_spam ? "· SPAM" : ""}</span>
                              <div className="flex gap-2">
                                <button type="button" onClick={async () => hydrate(await api(`/api/ideas/${id}/tests/responses/${r.id}/spam`, { method: "PATCH" }), false)} className="inline-flex items-center gap-1 text-[#D97706]">
                                  <Flag className="h-3 w-3" /> {r.is_spam ? "Unspam" : "Spam"}
                                </button>
                                <button type="button" onClick={async () => hydrate(await api(`/api/ideas/${id}/tests/responses/${r.id}`, { method: "DELETE" }), false)} className="inline-flex items-center gap-1 text-[#DC2626]">
                                  <Trash2 className="h-3 w-3" /> Delete
                                </button>
                              </div>
                            </div>
                            {r.answers.map((a, ai) => <p key={ai} className="text-[11px] text-[#525252]"><strong>{a.question_text}:</strong> {a.answer_text || "—"}</p>)}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: OFFLINE COLLECT (FILL & SKIP) */}
            {activeTab === "offline" && (
              <div className="space-y-4 p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E5E5] pb-3">
                  <div>
                    <h2 className="text-sm font-bold text-[#171717]">Manual offline tests — fill results or skip each test</h2>
                    <p className="text-xs text-[#737373]">Fill what you collected offline. Skip any test you aren&apos;t running right now.</p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={applyOfflineAndSave}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#16A34A] px-3.5 text-xs font-semibold text-white hover:bg-[#15803D]"
                  >
                    <Save className="h-3.5 w-3.5" /> Save offline results
                  </button>
                </div>

                {/* 1. Customer Interview Calls */}
                <div className={`space-y-3 rounded-xl border p-4 ${skippedOffline.interview_calls ? "border-[#E5E5E5] bg-[#FAFAFA] opacity-75" : "border-[#E5E5E5] bg-white"}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Users className="h-4 w-4 text-[#DC2626]" />
                      <div>
                        <h3 className="text-sm font-bold text-[#171717]">1. Customer interview calls</h3>
                        <p className="text-xs text-[#737373]">Shows why the problem hurts and what people use now.</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleSkipOffline("interview_calls")}
                      className={`rounded-lg border px-3 py-1 text-xs font-semibold ${
                        skippedOffline.interview_calls
                          ? "border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]"
                          : "border-[#E5E5E5] bg-[#FAFAFA] text-[#525252]"
                      }`}
                    >
                      {skippedOffline.interview_calls ? "Skipped — Fill instead" : "Skip this test"}
                    </button>
                  </div>

                  {!skippedOffline.interview_calls && (
                    <div className="grid gap-3 sm:grid-cols-3 text-xs">
                      <label className="flex flex-col justify-between gap-1 text-[#525252]">
                        <span>Calls completed (target 10+)</span>
                        <input type="number" min={0} placeholder="e.g. 10" className="h-9 w-full rounded-lg border border-[#D4D4D4] px-3 text-sm text-[#171717] focus:border-[#DC2626]" value={interviewsPeople} onChange={(e) => setInterviewsPeople(e.target.value)} />
                      </label>
                      <label className="flex flex-col justify-between gap-1 text-[#525252]">
                        <span>Confirmed pain &amp; workarounds (70%+)</span>
                        <input type="number" min={0} placeholder="e.g. 8" className="h-9 w-full rounded-lg border border-[#D4D4D4] px-3 text-sm text-[#171717] focus:border-[#DC2626]" value={interviewsYes} onChange={(e) => setInterviewsYes(e.target.value)} />
                      </label>
                      <label className="flex flex-col justify-between gap-1 text-[#525252]">
                        <span>What they use now / one surprise</span>
                        <input type="text" className="h-9 w-full rounded-lg border border-[#D4D4D4] px-3 text-sm text-[#171717] focus:border-[#DC2626]" value={offlineSurprise} onChange={(e) => setOfflineSurprise(e.target.value)} placeholder="e.g. They use local alternatives today" />
                      </label>
                    </div>
                  )}
                </div>

                {/* 2. Trial or Sample Delivery */}
                <div className={`space-y-3 rounded-xl border p-4 ${skippedOffline.trial_delivery ? "border-[#E5E5E5] bg-[#FAFAFA] opacity-75" : "border-[#E5E5E5] bg-white"}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ClipboardCheck className="h-4 w-4 text-[#16A34A]" />
                      <div>
                        <h3 className="text-sm font-bold text-[#171717]">2. Trial, beta, or sample run</h3>
                        <p className="text-xs text-[#737373]">Shows whether early users try it and come back.</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleSkipOffline("trial_delivery")}
                      className={`rounded-lg border px-3 py-1 text-xs font-semibold ${
                        skippedOffline.trial_delivery
                          ? "border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]"
                          : "border-[#E5E5E5] bg-[#FAFAFA] text-[#525252]"
                      }`}
                    >
                      {skippedOffline.trial_delivery ? "Skipped — Fill instead" : "Skip this test"}
                    </button>
                  </div>

                  {!skippedOffline.trial_delivery && (
                    <div className="grid gap-3 sm:grid-cols-3 text-xs">
                      <label className="text-[#525252]">
                        Trials / samples given
                        <input type="number" min={0} placeholder="e.g. 15" className="mt-1 h-9 w-full rounded-lg border border-[#D4D4D4] px-3 text-sm text-[#171717] focus:border-[#DC2626]" value={trialGiven} onChange={(e) => setTrialGiven(e.target.value)} />
                      </label>
                      <label className="text-[#525252]">
                        Came back / loved it
                        <input type="number" min={0} placeholder="e.g. 10" className="mt-1 h-9 w-full rounded-lg border border-[#D4D4D4] px-3 text-sm text-[#171717] focus:border-[#DC2626]" value={trialReturned} onChange={(e) => setTrialReturned(e.target.value)} />
                      </label>
                      <label className="text-[#525252]">
                        Key sample feedback
                        <input type="text" className="mt-1 h-9 w-full rounded-lg border border-[#D4D4D4] px-3 text-sm text-[#171717] focus:border-[#DC2626]" value={trialNotes} onChange={(e) => setTrialNotes(e.target.value)} placeholder="What brought people back?" />
                      </label>
                    </div>
                  )}
                </div>

                {/* 3. Small Paid Pilot */}
                <div className={`space-y-3 rounded-xl border p-4 ${skippedOffline.paid_pilot ? "border-[#E5E5E5] bg-[#FAFAFA] opacity-75" : "border-[#E5E5E5] bg-white"}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <IndianRupee className="h-4 w-4 text-[#DC2626]" />
                      <div>
                        <h3 className="text-sm font-bold text-[#171717]">3. Small paid pilot</h3>
                        <p className="text-xs text-[#737373]">Ten real customers pay for the real thing.</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleSkipOffline("paid_pilot")}
                      className={`rounded-lg border px-3 py-1 text-xs font-semibold ${
                        skippedOffline.paid_pilot
                          ? "border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]"
                          : "border-[#E5E5E5] bg-[#FAFAFA] text-[#525252]"
                      }`}
                    >
                      {skippedOffline.paid_pilot ? "Skipped — Fill instead" : "Skip this test"}
                    </button>
                  </div>

                  {!skippedOffline.paid_pilot && (
                    <div className="grid gap-3 sm:grid-cols-3 text-xs">
                      <label className="text-[#525252]">
                        Paying pilot customers (goal {pilotTarget})
                        <input
                          type="number"
                          min={0}
                          placeholder="e.g. 10"
                          className="mt-1 h-9 w-full rounded-lg border border-[#D4D4D4] px-3 text-sm text-[#171717] focus:border-[#DC2626]"
                          value={pilotPaid}
                          onChange={(e) => {
                            const v = e.target.value;
                            setPilotPaid(v);
                            if (v !== "") setWaitlistSignups(String(Math.max(Number(waitlistSignups) || 0, Number(v) || 0)));
                          }}
                        />
                      </label>
                      <label className="text-[#525252]">
                        Actual price paid (₹)
                        <input type="number" min={0} placeholder="e.g. 199" className="mt-1 h-9 w-full rounded-lg border border-[#D4D4D4] px-3 text-sm text-[#171717] focus:border-[#DC2626]" value={pilotPrice} onChange={(e) => setPilotPrice(e.target.value)} />
                      </label>
                      <label className="text-[#525252]">
                        What happened / repeat orders
                        <input type="text" className="mt-1 h-9 w-full rounded-lg border border-[#D4D4D4] px-3 text-sm text-[#171717] focus:border-[#DC2626]" value={pilotNotes} onChange={(e) => setPilotNotes(e.target.value)} placeholder="e.g. 6 of 10 booked a second weekend slot" />
                      </label>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Sticky Right Rail */}
        <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <div className="rounded-xl border border-[#E5E5E5] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#737373]">Customer Proof Score</p>
            <div className="mt-2 flex items-baseline justify-between">
              <div className="flex items-baseline gap-1.5">
                <span className="text-4xl font-bold text-[#171717]">{ev.hasResults ? ev.evidenceScore : "—"}</span>
                {ev.hasResults && <span className="text-sm text-[#737373]">/ 100</span>}
              </div>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${ev.confidence === "High" ? "bg-[#DCFCE7] text-[#15803D]" : ev.confidence === "Medium" ? "bg-[#FEF3C7] text-[#B45309]" : "bg-[#FEE2E2] text-[#991B1B]"}`}>
                {ev.confidence} confidence
              </span>
            </div>
            <p className="mt-1 text-sm font-medium text-[#171717]">{ev.hasResults ? ev.band : "Not enough answers yet"}</p>

            {/* Quick Summary of Online & Offline Signals */}
            <div className="mt-3 space-y-1.5 text-xs">
              {ev.statuses.map((st) => (
                <div key={st.testType} className="flex items-center justify-between rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-2.5 py-1.5">
                  <span className="font-medium capitalize text-[#525252]">{st.testType.replace("_", " ")}</span>
                  <span className={st.passed === true ? "font-semibold text-[#16A34A]" : st.hasResults ? "font-semibold text-[#DC2626]" : "text-[#737373]"}>
                    {st.summary}
                  </span>
                </div>
              ))}
              {enabledMethods.includes("slot_booking") && (
                <div className="flex items-center justify-between rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] px-2.5 py-1.5">
                  <span className="font-medium text-[#525252]">Launch slot bookings</span>
                  <span className="font-semibold text-[#DC2626]">{stateData?.slot_bookings_count || 0}</span>
                </div>
              )}
            </div>

            <div className="mt-4 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3.5 text-sm">
              <p className="text-xs text-[#737373]">Before vs after proof</p>
              <div className="mt-1.5 flex items-center justify-between font-semibold">
                <span className="text-[#525252]">{ev.oldValidationScore}</span>
                <span className="text-[#737373]">&rarr;</span>
                <span className="text-[#171717]">{ev.newValidationScore}</span>
                <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${ev.validationChange >= 0 ? "bg-[#DCFCE7] text-[#15803D]" : "bg-[#FEE2E2] text-[#991B1B]"}`}>
                  {ev.validationChange >= 0 ? "+" : ""}{ev.validationChange}
                </span>
              </div>
            </div>

            {stateData?.bayesian_proof && stateData.bayesian_proof.effective_sample > 0 && (
              <div className="mt-3 rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#171717]">Bayesian Proof Estimate</span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[#525252] border border-[#E5E5E5]">
                    {stateData.bayesian_proof.certainty_label}
                  </span>
                </div>
                <p className="mt-1 text-[#525252]">
                  Posterior willingness:{" "}
                  <strong className="text-[#171717]">{stateData.bayesian_proof.posterior_mean_pct}%</strong>{" "}
                  (95% CI: {stateData.bayesian_proof.ci_low_pct}%–{stateData.bayesian_proof.ci_high_pct}%)
                </p>
                <p className="mt-0.5 text-[11px] text-[#737373]">
                  Effective unbiased n={stateData.bayesian_proof.effective_sample} (discounts friend bias)
                </p>
              </div>
            )}

            <div className="mt-4">
              <p className="text-xs font-semibold text-[#171717]">Reality checks</p>
              {extraWarnings.length === 0 ? (
                <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-[#BBF7D0] bg-[#DCFCE7] px-3 py-2 text-xs text-[#15803D]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{ev.hasResults ? "Signals look clean." : "Collect answers to verify signals."}</span>
                </div>
              ) : (
                <ul className="mt-1.5 space-y-1.5">
                  {extraWarnings.map((f) => (
                    <li key={f.code} className="flex items-start gap-2 rounded-lg border border-[#FECACA] bg-[#FEE2E2] px-3 py-2 text-xs text-[#991B1B]">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#DC2626]" />
                      <span>{f.message}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {error && <div className="mt-3 rounded-lg border border-[#FECACA] bg-[#FEE2E2] p-2.5 text-xs font-medium text-[#991B1B]">{error}</div>}
            {msg && <div className="mt-3 rounded-lg border border-[#BBF7D0] bg-[#DCFCE7] p-2.5 text-xs font-medium text-[#15803D]">{msg}</div>}

            <div className="mt-5 space-y-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => saveWithAction("save_proof", "Saved proof score to your startup!")}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-[#DC2626]/65 bg-[#FEE2E2] px-4 text-sm font-semibold text-[#991B1B] transition-colors hover:border-[#B91C1C] hover:bg-[#FECACA] disabled:opacity-50"
              >
                <Save className="h-4 w-4" /> {busy ? "Saving..." : "Save proof score"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const ok = await saveWithAction("save_proof");
                  if (ok) navigate(`/ideas/${id}/summary`);
                }}
                className={`${BTN_PRIMARY} w-full`}
              >
                <span>{busy ? "Saving..." : "Next: Final summary"}</span> <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await api(`/api/ideas/${id}/tests/skip`, { method: "POST" });
                    navigate(`/ideas/${id}/summary`);
                  } catch (e) {
                    setError(e.message || "Could not skip tests right now.");
                  } finally {
                    setBusy(false);
                  }
                }}
                className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-[#E5E5E5] bg-white px-4 text-xs font-medium text-[#525252] hover:bg-[#FAFAFA]"
              >
                <SkipForward className="h-3.5 w-3.5" /> Skip for now (Summary says &ldquo;Not tested&rdquo;)
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Clean Red-System Stranger Phone Preview Modal */}
      {previewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#171717]/35 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-[390px] overflow-hidden rounded-[24px] border border-[#E5E5E5] bg-[#FAFAFA] shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] bg-white px-4 py-2.5 text-xs text-[#171717]">
              <span className="flex items-center gap-1.5 font-semibold"><Eye className="h-3.5 w-3.5 text-[#DC2626]" /> Stranger phone preview</span>
              <button type="button" onClick={() => setPreviewOpen(false)} className="rounded-md border border-[#E5E5E5] bg-[#FAFAFA] px-2.5 py-0.5 font-medium text-[#525252]">Close</button>
            </div>
            <div className="max-h-[75vh] space-y-4 overflow-y-auto p-5">
              {previewScreenedOut ? (
                <div className="space-y-2 rounded-xl border border-[#BBF7D0] bg-[#DCFCE7] p-5 text-center">
                  <CheckCircle2 className="mx-auto h-8 w-8 text-[#16A34A]" />
                  <h3 className="font-bold text-[#171717]">Thanks for your time!</h3>
                  <p className="text-xs text-[#15803D]">Screened out gently — excluded from score.</p>
                </div>
              ) : previewStep === -1 ? (
                <div className="space-y-3">
                  <div className="space-y-1 rounded-xl border border-[#E5E5E5] bg-white p-4">
                    <p className="text-[11px] font-bold uppercase text-[#DC2626]">{stateData?.offer_name}</p>
                    <p className="text-sm font-bold text-[#171717]">{title}</p>
                    {hasPriceInStep5 && <p className="text-xs font-bold text-[#16A34A]">{fmtRupees(stateData.offer_price)} {stateData.offer_billing || ""}</p>}
                  </div>
                  <p className="text-sm text-[#171717]">{pitchSummary || "Quick 1-minute customer survey."}</p>
                  <button type="button" onClick={() => setPreviewStep(0)} className="h-10 w-full rounded-lg bg-[#DC2626] text-sm font-semibold text-white hover:bg-[#991B1B]">
                    Start ({questions.length} quick questions)
                  </button>
                </div>
              ) : previewStep < questions.length ? (
                (() => {
                  const pq = questions[previewStep];
                  return (
                    <div className="space-y-4 rounded-xl border border-[#E5E5E5] bg-white p-4">
                      <p className="text-xs font-semibold text-[#DC2626]">Question {previewStep + 1} of {questions.length}</p>
                      <p className="text-base font-bold text-[#171717]">{pq.text}</p>
                      {pq.question_type === "yes_or_no" && (
                        <div className="flex gap-2">
                          {["Yes", "No"].map((opt) => (
                            <button key={opt} type="button" aria-pressed={previewAnswers[previewStep] === opt} onClick={() => setPreviewAnswers((a) => ({ ...a, [previewStep]: opt }))} className={`flex-1 rounded-lg border py-2.5 text-sm font-semibold transition-colors ${previewAnswers[previewStep] === opt ? CHIP_SELECTED : CHIP_UNSELECTED}`}>{opt}</button>
                          ))}
                        </div>
                      )}
                      {(pq.question_type === "single_choice" || pq.question_type === "multiple_choice" || pq.question_type === "rating_1_5") && (
                        <div className={pq.question_type === "rating_1_5" ? "flex gap-2" : "space-y-2"}>
                          {(pq.options || []).map((opt) => (
                            <button key={opt} type="button" aria-pressed={previewAnswers[previewStep] === opt} onClick={() => setPreviewAnswers((a) => ({ ...a, [previewStep]: opt }))} className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition-colors ${previewAnswers[previewStep] === opt ? CHIP_SELECTED : CHIP_UNSELECTED}`}>{opt}</button>
                          ))}
                        </div>
                      )}
                      {pq.question_type === "short_text" && <textarea rows={2} className="w-full rounded-lg border border-[#D4D4D4] bg-white p-2 text-xs" placeholder="Answer..." />}
                      {pq.question_type === "contact" && <input type="text" className="h-9 w-full rounded-lg border border-[#D4D4D4] bg-white px-2.5 text-xs" placeholder="WhatsApp or email..." />}
                      <div className="flex gap-2 pt-2">
                        <button type="button" onClick={() => setPreviewStep(previewStep - 1)} className="h-9 rounded-lg border border-[#E5E5E5] bg-white px-4 text-xs font-medium text-[#525252]">Back</button>
                        <button type="button" onClick={() => { if (pq.screen_out && previewAnswers[previewStep] === "No") setPreviewScreenedOut(true); else setPreviewStep(previewStep + 1); }} className="h-9 flex-1 rounded-lg bg-[#DC2626] text-xs font-semibold text-white hover:bg-[#991B1B]">Next</button>
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div className="space-y-2 rounded-xl border border-[#BBF7D0] bg-[#DCFCE7] p-5 text-center">
                  <CheckCircle2 className="mx-auto h-8 w-8 text-[#16A34A]" />
                  <h3 className="font-bold text-[#171717]">Thank you!</h3>
                  {enabledMethods.includes("slot_booking") && (
                    <p className="text-xs font-semibold text-[#15803D]">Includes optional slot reservation step</p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
