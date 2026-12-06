// Frontend mirror of backend/app/services/standout.py (sections 19, 20.5).
import { formatInr } from "./format";
export { formatInr };

export const STANDOUT_RULES = {
  pointsCap: 15,
  scoreFactor: 0.5,
  scoreCap: 95,
  uniquenessBase: 35,
  uniquenessPerPoint: 4,
  hardToCopyBonus: 2,
  defaultOneTimeBudget: 30000,
  defaultMonthlyBudget: 5000,
};

export const GOALS = ["All", "Quality", "Convenience", "Price", "Trust", "Growth"];

export function evaluateStandout(
  items,
  currentScore = 76,
  oneTimeBudget = STANDOUT_RULES.defaultOneTimeBudget,
  monthlyBudget = STANDOUT_RULES.defaultMonthlyBudget,
) {
  const R = STANDOUT_RULES;
  const libraryItems = items.filter((it) => !it.is_custom);

  const rawPoints = libraryItems.reduce(
    (sum, it) => sum + (!it.needs_proof || it.proven ? it.points : 0),
    0,
  );
  const pointsCounted = Math.min(R.pointsCap, rawPoints);

  const boost = Math.floor(pointsCounted * R.scoreFactor + 0.5);
  const newScore = Math.min(R.scoreCap, currentScore + boost);

  const countedHardToCopy = libraryItems.filter(
    (it) => it.hard_to_copy && (!it.needs_proof || it.proven),
  ).length;
  const uniqueness = Math.min(
    R.scoreCap,
    R.uniquenessBase + R.uniquenessPerPoint * pointsCounted + R.hardToCopyBonus * countedHardToCopy,
  );

  const oneTimeCost = items.reduce((s, it) => s + (Number(it.one_time_cost) || 0), 0);
  const monthlyCost = items.reduce((s, it) => s + (Number(it.monthly_cost) || 0), 0);

  const warnings = [];
  if (items.length === 0) {
    warnings.push({
      code: "NOTHING_PICKED",
      message: "Nothing picked yet. Add at least one way to stand out.",
    });
  }
  if (items.length > 4) {
    warnings.push({
      code: "TOO_MANY_IDEAS",
      message: "More than 4 ideas chosen. Pick your top three first so your plan stays focused.",
    });
  }
  if (oneTimeBudget !== null && oneTimeBudget !== "" && oneTimeCost > Number(oneTimeBudget)) {
    warnings.push({
      code: "OVER_ONE_TIME_BUDGET",
      message: `Over one-time budget by ₹${formatInr(oneTimeCost - Number(oneTimeBudget))}.`,
    });
  }
  if (monthlyBudget !== null && monthlyBudget !== "" && monthlyCost > Number(monthlyBudget)) {
    warnings.push({
      code: "OVER_MONTHLY_BUDGET",
      message: `Over monthly budget by ₹${formatInr(monthlyCost - Number(monthlyBudget))}.`,
    });
  }
  if (libraryItems.some((it) => it.needs_proof && !it.proven)) {
    warnings.push({
      code: "UNPROVEN_PROMISES",
      message: 'Some promises are not proven yet. Tick "I can prove this" or they add no points.',
    });
  }
  if (libraryItems.length > 0 && !libraryItems.some((it) => it.hard_to_copy)) {
    warnings.push({
      code: "NO_HARD_TO_COPY",
      message: "None of your chosen ideas is hard to copy.",
    });
  }

  return {
    pointsCounted,
    currentScore,
    newScore,
    uniqueness,
    oneTimeCost,
    monthlyCost,
    warnings,
  };
}

export const UNIQUE_FEATURES_BY_TYPE = {
  Education: [
    {
      title: "AI Hinglish & regional mistake explainer",
      goal: "Quality",
      what_to_do: "Translate grammar/fluency errors into regional-language hints instead of generic red flags",
      one_time_cost: 8000,
      monthly_cost: 2000,
      hard_to_copy: true,
    },
    {
      title: "4-learner peer interview streak pods",
      goal: "Growth",
      what_to_do: "Match same-level learners for 15-minute daily speaking rooms with streak rewards",
      one_time_cost: 4000,
      monthly_cost: 1000,
      hard_to_copy: true,
    },
    {
      title: "WhatsApp 60-sec voice warmups",
      goal: "Convenience",
      what_to_do: "Send daily speaking prompts directly on WhatsApp without forcing an app login",
      one_time_cost: 3000,
      monthly_cost: 800,
      hard_to_copy: true,
    },
    {
      title: "Company-specific HR interview simulator",
      goal: "Quality",
      what_to_do: "Practice real TCS, Infosys, and banking HR questions with AI pacing feedback",
      one_time_cost: 6000,
      monthly_cost: 1500,
      hard_to_copy: false,
    },
    {
      title: "Verified QR resume fluency scorecard",
      goal: "Trust",
      what_to_do: "Give students a shareable fluency badge and audio scorecard to attach to resumes",
      one_time_cost: 3500,
      monthly_cost: 500,
      hard_to_copy: false,
    },
    {
      title: "Low-data offline audio practice pack",
      goal: "Convenience",
      what_to_do: "Let Tier-2 learners download bite-sized drills so patchy networks never drop sessions",
      one_time_cost: 5000,
      monthly_cost: 500,
      hard_to_copy: true,
    },
  ],
  "App or software": [
    {
      title: "Zero-login WhatsApp customer bot",
      goal: "Convenience",
      what_to_do: "Let end users book, track status, or pay inside WhatsApp without installing an app",
      one_time_cost: 6000,
      monthly_cost: 1200,
      hard_to_copy: true,
    },
    {
      title: "Offline-first sync mode",
      goal: "Quality",
      what_to_do: "Keep queues, bills, and records working offline and sync automatically when internet returns",
      one_time_cost: 8000,
      monthly_cost: 500,
      hard_to_copy: true,
    },
    {
      title: "Regional voice-to-bill notes",
      goal: "Quality",
      what_to_do: "Dictate line items or follow-up notes in Hindi/English speech instead of manual typing",
      one_time_cost: 10000,
      monthly_cost: 2000,
      hard_to_copy: true,
    },
    {
      title: "1-tap UPI split bill & GST receipt",
      goal: "Convenience",
      what_to_do: "Generate UPI QR links and auto-reconcile receipts directly inside customer chat",
      one_time_cost: 4000,
      monthly_cost: 500,
      hard_to_copy: false,
    },
    {
      title: "Live queue ETA wall & SMS alerts",
      goal: "Trust",
      what_to_do: "Display live turn estimates so visitors see exact wait times in real time",
      one_time_cost: 5000,
      monthly_cost: 800,
      hard_to_copy: false,
    },
    {
      title: "60-second Excel & contact importer",
      goal: "Growth",
      what_to_do: "Import existing customer sheets in one upload with zero manual data entry",
      one_time_cost: 3500,
      monthly_cost: 0,
      hard_to_copy: false,
    },
  ],
  Services: [
    {
      title: "Zero-wait WhatsApp slot & station booking",
      goal: "Convenience",
      what_to_do: "Let buyers lock in exact seats, booths, or slots in 2 taps on WhatsApp before walking in",
      one_time_cost: 4000,
      monthly_cost: 800,
      hard_to_copy: true,
    },
    {
      title: "Prepaid multi-hour & member pass",
      goal: "Price",
      what_to_do: "Offer rollover monthly/weekly hour packs at 15–20% off single walk-in rates",
      one_time_cost: 2000,
      monthly_cost: 500,
      hard_to_copy: false,
    },
    {
      title: "Transparent quality & gear scorecard",
      goal: "Quality",
      what_to_do: "Publish clear service standards, specs, and sanitized setup proof before every session",
      one_time_cost: 3000,
      monthly_cost: 500,
      hard_to_copy: true,
    },
    {
      title: "Campus, club & local group tie-up",
      goal: "Growth",
      what_to_do: "Run group bookings and recurring passes for college clubs and local communities",
      one_time_cost: 2000,
      monthly_cost: 1000,
      hard_to_copy: true,
    },
    {
      title: "First-visit satisfaction guarantee",
      goal: "Trust",
      what_to_do: "Offer an instant credit or re-do if a first-time visitor hits any setup or service hiccup",
      one_time_cost: 0,
      monthly_cost: 1200,
      hard_to_copy: false,
    },
  ],
  "Retail and shops": [
    {
      title: "Batch transparency QR label",
      goal: "Trust",
      what_to_do: "Scan box QR to verify batch bake date, lab check, and clean ingredients",
      one_time_cost: 5000,
      monthly_cost: 500,
      hard_to_copy: true,
    },
    {
      title: "1-tap WhatsApp auto-reorder cadence",
      goal: "Convenience",
      what_to_do: "Remind buyers right before their pack finishes with a 1-tap UPI reorder link",
      one_time_cost: 4000,
      monthly_cost: 800,
      hard_to_copy: true,
    },
    {
      title: "₹99 starter trial pouch",
      goal: "Price",
      what_to_do: "Small risk-free trial pack that converts skeptical first-time buyers",
      one_time_cost: 4000,
      monthly_cost: 1500,
      hard_to_copy: false,
    },
    {
      title: "Personalized usage/size matcher",
      goal: "Quality",
      what_to_do: "3-question web quiz recommending the exact pack or variant before checkout",
      one_time_cost: 3500,
      monthly_cost: 0,
      hard_to_copy: false,
    },
    {
      title: "Local specialty counter display",
      goal: "Growth",
      what_to_do: "Co-brand compact shelves inside 10 neighborhood specialty stores",
      one_time_cost: 8000,
      monthly_cost: 1500,
      hard_to_copy: true,
    },
  ],
  "Food and grocery": [
    {
      title: "Scan-to-farm harvest traceability QR",
      goal: "Trust",
      what_to_do: "Show farm photo, harvest hour, and pesticide-free check per batch",
      one_time_cost: 4000,
      monthly_cost: 500,
      hard_to_copy: true,
    },
    {
      title: "2-tap WhatsApp skip or swap week",
      goal: "Convenience",
      what_to_do: "Let subscribers pause or swap 2 items effortlessly before cut-off",
      one_time_cost: 3500,
      monthly_cost: 600,
      hard_to_copy: false,
    },
    {
      title: "Deposit-return insulated crates",
      goal: "Quality",
      what_to_do: "Zero-plastic returnable crates swapped cleanly at the doorstep",
      one_time_cost: 12000,
      monthly_cost: 500,
      hard_to_copy: true,
    },
    {
      title: "Society bulk drop discount",
      goal: "Growth",
      what_to_do: "Lower cost when 10+ flats in one apartment order for the same slot",
      one_time_cost: 1000,
      monthly_cost: 1000,
      hard_to_copy: true,
    },
    {
      title: "Instant freshness credit guarantee",
      goal: "Trust",
      what_to_do: "Photo upload triggers automatic credit toward next box in under 5 minutes",
      one_time_cost: 2000,
      monthly_cost: 1500,
      hard_to_copy: false,
    },
  ],
  "Health and wellness": [
    {
      title: "Weekly personal progress dashboard",
      goal: "Quality",
      what_to_do: "Track stamina, consistency, and coach notes visually every Sunday",
      one_time_cost: 5000,
      monthly_cost: 800,
      hard_to_copy: true,
    },
    {
      title: "Hybrid offline + instant online replay",
      goal: "Convenience",
      what_to_do: "Switch seamlessly between in-person groups and live online backup slots",
      one_time_cost: 3000,
      monthly_cost: 600,
      hard_to_copy: false,
    },
    {
      title: "Certified trainer verification card",
      goal: "Trust",
      what_to_do: "Display coach certifications and member safety protocols upfront",
      one_time_cost: 1500,
      monthly_cost: 0,
      hard_to_copy: false,
    },
    {
      title: "Saturday bring-a-buddy pass",
      goal: "Growth",
      what_to_do: "Every paid member gets 2 free buddy passes per month",
      one_time_cost: 0,
      monthly_cost: 1000,
      hard_to_copy: true,
    },
  ],
  "Travel and tourism": [
    {
      title: "Single-link WhatsApp live trip pass",
      goal: "Convenience",
      what_to_do: "Store pickup pins, timings, host contacts, and SOS card in one mobile pass",
      one_time_cost: 3500,
      monthly_cost: 500,
      hard_to_copy: false,
    },
    {
      title: "Trained local storyteller network",
      goal: "Quality",
      what_to_do: "Curate vetted village/heritage hosts exclusive to your weekend routes",
      one_time_cost: 7000,
      monthly_cost: 1500,
      hard_to_copy: true,
    },
    {
      title: "48-hr zero-fee reschedule promise",
      goal: "Trust",
      what_to_do: "Guaranteed free date shift or weather credit up to 48 hours before departure",
      one_time_cost: 0,
      monthly_cost: 1000,
      hard_to_copy: false,
    },
  ],
  "Fashion and clothing": [
    {
      title: "Try-two-sizes doorstep exchange",
      goal: "Convenience",
      what_to_do: "Send two sizes on delivery and return the spare immediately to eliminate size returns",
      one_time_cost: 3000,
      monthly_cost: 1500,
      hard_to_copy: true,
    },
    {
      title: "Smart 3-step fit & height recommender",
      goal: "Quality",
      what_to_do: "Predict best size from height, weight, and fit preference before adding to cart",
      one_time_cost: 5000,
      monthly_cost: 500,
      hard_to_copy: false,
    },
    {
      title: "Free 7-day local tailoring adjustment",
      goal: "Trust",
      what_to_do: "Cover minor sleeve/hem tweaks so every garment fits like custom-made",
      one_time_cost: 2000,
      monthly_cost: 1500,
      hard_to_copy: true,
    },
  ],
  Other: [
    {
      title: "Zero-install WhatsApp booking & updates",
      goal: "Convenience",
      what_to_do: "Handle bookings, updates, and repeat orders right inside WhatsApp",
      one_time_cost: 4000,
      monthly_cost: 800,
      hard_to_copy: true,
    },
    {
      title: "Transparent live status / tracker page",
      goal: "Trust",
      what_to_do: "Give every customer a shareable status link from order to completion",
      one_time_cost: 4500,
      monthly_cost: 500,
      hard_to_copy: false,
    },
    {
      title: "Automated 5-star review & referral loop",
      goal: "Growth",
      what_to_do: "Reward happy customers with instant credit when they invite a friend",
      one_time_cost: 2500,
      monthly_cost: 1000,
      hard_to_copy: true,
    },
    {
      title: "7-day risk-free satisfaction guarantee",
      goal: "Trust",
      what_to_do: "Redo or refund any first order that fails the agreed quality bar",
      one_time_cost: 0,
      monthly_cost: 1500,
      hard_to_copy: false,
    },
    {
      title: "Prepaid starter bundle discount",
      goal: "Price",
      what_to_do: "Bundle first 3 sessions/orders at 15% off to boost retention",
      one_time_cost: 0,
      monthly_cost: 1000,
      hard_to_copy: false,
    },
  ],
};

const NICHE_UNIQUE_PACKS = [
  {
    match: /\b(gaming|gamer|esports|pc cafe|cyber cafe|playstation|ps5|ps4|xbox|console|valorant|lan)\b/i,
    items: [
      {
        title: "Cross-device prepaid hour vault (PC + PS5/Xbox)",
        goal: "Convenience",
        what_to_do: "Let students buy 10–30 hours upfront that work flexibly across PC rigs, PS5, and Xbox booths",
        one_time_cost: 5000,
        monthly_cost: 800,
        hard_to_copy: true,
      },
      {
        title: "Sound-isolated 5v5 squad bootcamp booth",
        goal: "Quality",
        what_to_do: "Pre-bookable private team rooms with zero background noise, Discord setup, and team callouts",
        one_time_cost: 18000,
        monthly_cost: 1500,
        hard_to_copy: true,
      },
      {
        title: "College ID off-peak & late-night pass",
        goal: "Price",
        what_to_do: "Discounted weekday afternoon and hostel late-night packs to fill empty seats",
        one_time_cost: 2000,
        monthly_cost: 1000,
        hard_to_copy: false,
      },
      {
        title: "Weekend city leaderboard & mini-tournaments",
        goal: "Growth",
        what_to_do: "Host ₹50–₹100 entry weekend Valorant/FIFA brackets with store credit prizes",
        one_time_cost: 3000,
        monthly_cost: 2000,
        hard_to_copy: true,
      },
      {
        title: "BYO gear locker + saved cloud rig profiles",
        goal: "Trust",
        what_to_do: "Store regular players' mouse/DPI/keybinds and headphones securely on-site",
        one_time_cost: 6000,
        monthly_cost: 500,
        hard_to_copy: true,
      },
    ],
  },
  {
    match: /\b(doorstep|technician|plumber|electrician|car wash|bike wash|cleaning|pest|repair|mechanic|appliance)\b/i,
    items: [
      {
        title: "Live technician GPS & 30-min arrival ETA",
        goal: "Convenience",
        what_to_do: "Share live WhatsApp tracking link before technician arrives at doorstep",
        one_time_cost: 5000,
        monthly_cost: 1000,
        hard_to_copy: false,
      },
      {
        title: "Digital before/after diagnostic card",
        goal: "Trust",
        what_to_do: "Send time-stamped photos and health checklist automatically after every job",
        one_time_cost: 3000,
        monthly_cost: 500,
        hard_to_copy: true,
      },
      {
        title: "Society & tech-park recurring pass",
        goal: "Growth",
        what_to_do: "Group neighbors/commuters into fixed-day basement visits for faster routes",
        one_time_cost: 2000,
        monthly_cost: 1000,
        hard_to_copy: true,
      },
      {
        title: "Standardized 12-point pro service kit",
        goal: "Quality",
        what_to_do: "Consistent non-damaging supplies and checklist for every home/vehicle visit",
        one_time_cost: 8000,
        monthly_cost: 1500,
        hard_to_copy: true,
      },
      {
        title: "24-hour re-service guarantee",
        goal: "Trust",
        what_to_do: "Free touch-up visit within 24 hours if the customer flags any issue",
        one_time_cost: 0,
        monthly_cost: 1500,
        hard_to_copy: false,
      },
    ],
  },
  {
    match: /\b(salon|spa|barber|grooming|haircut|beauty|parlour)\b/i,
    items: [
      {
        title: "Guaranteed zero-wait WhatsApp chair booking",
        goal: "Convenience",
        what_to_do: "Reserve exact stylist and time slot in 2 taps with live delay alerts",
        one_time_cost: 3500,
        monthly_cost: 800,
        hard_to_copy: false,
      },
      {
        title: "Personal style & formula history card",
        goal: "Quality",
        what_to_do: "Save guard sizes, hair color ratios, and skin notes so any visit feels consistent",
        one_time_cost: 3000,
        monthly_cost: 500,
        hard_to_copy: true,
      },
      {
        title: "Hospital-grade sterile tool seal",
        goal: "Trust",
        what_to_do: "Unseal sterilized combs and blades in front of every customer",
        one_time_cost: 4000,
        monthly_cost: 1500,
        hard_to_copy: true,
      },
      {
        title: "Monthly grooming & buddy pass",
        goal: "Price",
        what_to_do: "Flat monthly pack covering 2 visits + discounted friend invite",
        one_time_cost: 0,
        monthly_cost: 1200,
        hard_to_copy: false,
      },
      {
        title: "College & office Friday express combo",
        goal: "Growth",
        what_to_do: "25-minute quick trim + wash bundle promoted to nearby hostels and offices",
        one_time_cost: 1500,
        monthly_cost: 800,
        hard_to_copy: false,
      },
    ],
  },
];

export function getUniqueFeaturesFor(businessType, ideaContext = null) {
  if (ideaContext) {
    const compText = (ideaContext.competitors || [])
      .map((c) => `${c.name || ""} ${(c.features || []).join(" ")} ${c.notes || ""}`)
      .join(" ");
    const haystack = [
      ideaContext.title,
      ideaContext.ideaText,
      ideaContext.whoFor,
      ideaContext.problem,
      compText,
    ]
      .filter(Boolean)
      .join(" ");
    if (haystack.trim()) {
      const pack = NICHE_UNIQUE_PACKS.find((p) => p.match.test(haystack));
      if (pack) return pack.items;
    }
  }
  return UNIQUE_FEATURES_BY_TYPE[businessType] || UNIQUE_FEATURES_BY_TYPE.Other;
}
