// Single catalog driving "How you charge & make money": model families, picker cards,
// generic OfferCard fields, example presets (music, product, service), forecast mapping,
// monthly capacity checks, and sanity warnings.
//
// Existing IDs "tiers", "products", and "license" are kept unchanged for localStorage
// (`pricing_builder_<idea_id>`) and backend `preferred_kind` / `pricing_model` compatibility.

export const MODEL_FAMILIES = [
  { key: "recurring", label: "Customers pay every month", desc: "Predictable subscriptions and ongoing retainers" },
  { key: "once", label: "Customers pay once", desc: "Physical products, courses, or digital downloads" },
  { key: "per_use", label: "Customers pay per use", desc: "Time slots, prepaid credits, or rentals" },
  { key: "cut", label: "You take a cut", desc: "Two-sided marketplaces and booking platforms" },
];

const num = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const commonLossWarning = (offer, mapped) => {
  if (mapped.price > 0 && mapped.cost >= mapped.price) {
    return ["Unit cost meets or exceeds your revenue per sale — every sale loses money."];
  }
  return [];
};

export const PRICING_MODELS = {
  tiers: {
    id: "tiers",
    family: "recurring",
    label: "Tiers (Free / Pro)",
    bestFor: "Apps, SaaS, online clubs & memberships",
    noun: "tier",
    nouns: "tiers",
    namePlaceholder: "Plan name (e.g. Pro)",
    priceLabel: "Plan price (₹)",
    costLabel: "Cost per subscriber (₹)",
    unitLabel: "Billing cycle",
    unitType: "select",
    unitOptions: ["Monthly", "Quarterly", "Yearly", "7-day trial", "One-time"],
    growthMeans: "New paid subscribers added each month",
    startupHint: "Include app/platform build, initial marketing, domain & payment gateway setup.",
    maxOffers: 6,
    defaultExtras: {},
    extraFields: [],
    toForecast: (offer) => ({
      price: Math.max(0, num(offer.price)),
      cost: Math.max(0, num(offer.cost_per_unit)),
    }),
    capacity: () => null,
    warnings: (offer) => {
      const p = num(offer.price);
      const c = num(offer.cost_per_unit);
      if (p === 0) return [];
      return commonLossWarning(offer, { price: p, cost: c });
    },
    presets: [
      {
        label: "Music streaming clubs",
        fixedMonthlyCost: 22000,
        monthlyGrowth: 120,
        extras: {},
        startupItems: [
          { item: "Streaming app & audio CDN setup", amount: 55000, source: "Owner" },
          { item: "Music licensing legal & compliance", amount: 25000, source: "Owner" },
          { item: "Creator & college launch marketing", amount: 20000, source: "Owner" },
        ],
        offers: [
          { name: "Free Ad-Supported", price: "0", cost_per_unit: "12", billing: "Monthly", summary: "Shuffle playlists with audio ads." },
          { name: "Listener Pro", price: "149", cost_per_unit: "28", billing: "Monthly", summary: "Ad-free lossless audio & offline saves." },
          { name: "Studio Fan Club", price: "399", cost_per_unit: "65", billing: "Monthly", summary: "Lossless + artist stems & live jam rooms." },
        ],
      },
      {
        label: "Snack box subscription",
        fixedMonthlyCost: 28000,
        monthlyGrowth: 75,
        extras: {},
        startupItems: [
          { item: "Packaging dies & custom boxes", amount: 25000, source: "Owner" },
          { item: "FSSAI license & kitchen setup", amount: 30000, source: "Owner" },
          { item: "First batch dry-fruit & millet stock", amount: 35000, source: "Owner" },
        ],
        offers: [
          { name: "Starter Taster Box", price: "399", cost_per_unit: "190", billing: "Monthly", summary: "4 curated healthy snack packs/mo." },
          { name: "Family Crunch Plan", price: "799", cost_per_unit: "360", billing: "Monthly", summary: "10 packs/mo with free doorstep delivery." },
          { name: "Office Pantry Pass", price: "2499", cost_per_unit: "1100", billing: "Monthly", summary: "Weekly office snack refill crate." },
        ],
      },
      {
        label: "Home fitness & yoga club",
        fixedMonthlyCost: 18000,
        monthlyGrowth: 90,
        extras: {},
        startupItems: [
          { item: "Booking & live video setup", amount: 20000, source: "Owner" },
          { item: "Trainer onboarding & studio mic", amount: 25000, source: "Owner" },
          { item: "Instagram trial ads", amount: 15000, source: "Owner" },
        ],
        offers: [
          { name: "7-Day Trial", price: "0", cost_per_unit: "15", billing: "7-day trial", summary: "3 live morning sessions." },
          { name: "Daily Live Club", price: "499", cost_per_unit: "95", billing: "Monthly", summary: "Unlimited live group yoga & habit tracker." },
          { name: "Coach Plus", price: "1499", cost_per_unit: "420", billing: "Monthly", summary: "Daily club + bi-weekly 1-on-1 check-in." },
        ],
      },
    ],
  },

  projects: {
    id: "projects",
    family: "recurring",
    label: "Projects & retainers",
    bestFor: "Agencies, studios, B2B software & AMC contracts",
    noun: "engagement",
    nouns: "engagements",
    namePlaceholder: "Engagement type (e.g. Monthly Retainer)",
    priceLabel: "Project / retainer fee (₹)",
    costLabel: "Delivery & labour cost (₹)",
    unitLabel: "Contract billing",
    unitType: "select",
    unitOptions: ["Fixed project", "Monthly retainer", "Milestone", "Annual AMC"],
    growthMeans: "New projects or retainer months delivered each month",
    startupHint: "Include workstations, software tools, portfolio site & initial client outreach.",
    maxOffers: 6,
    defaultExtras: { concurrentProjects: "3", weeksPerProject: "3" },
    extraFields: [
      { key: "concurrentProjects", label: "Projects at once", min: 1, max: 100, step: 1 },
      { key: "weeksPerProject", label: "Avg weeks per project", min: 1, max: 52, step: 1 },
    ],
    toForecast: (offer) => ({
      price: Math.max(0, num(offer.price)),
      cost: Math.max(0, num(offer.cost_per_unit)),
    }),
    capacity: (extras = {}) => {
      const conc = Math.max(1, num(extras.concurrentProjects, 3));
      const weeks = Math.max(0.5, num(extras.weeksPerProject, 3));
      return Math.max(1, Math.floor((conc * 4.3) / weeks));
    },
    warnings: (offer, extras) => {
      const w = [...commonLossWarning(offer, { price: num(offer.price), cost: num(offer.cost_per_unit) })];
      if (num(extras?.concurrentProjects, 0) <= 0 || num(extras?.weeksPerProject, 0) <= 0) {
        w.push("Enter concurrent projects and weeks per project to estimate monthly capacity.");
      }
      return w;
    },
    presets: [
      {
        label: "Custom jingle & audio agency",
        fixedMonthlyCost: 35000,
        monthlyGrowth: 3,
        extras: { concurrentProjects: "3", weeksPerProject: "2" },
        startupItems: [
          { item: "Acoustic booth & DAW plugins", amount: 110000, source: "Owner" },
          { item: "Demo reel site & sound kit", amount: 20000, source: "Owner" },
        ],
        offers: [
          { name: "Ad Jingle Package", price: "25000", cost_per_unit: "7500", billing: "Fixed project", summary: "30-sec original brand jingle + stems." },
          { name: "Podcast Audio Retainer", price: "30000", cost_per_unit: "9000", billing: "Monthly retainer", summary: "Weekly editing, mastering & intro score." },
          { name: "Full Brand Sonic Identity", price: "85000", cost_per_unit: "24000", billing: "Milestone", summary: "Sound logo, UX chimes & ad suite." },
        ],
      },
      {
        label: "Modular kitchen design & fitout",
        fixedMonthlyCost: 55000,
        monthlyGrowth: 3,
        extras: { concurrentProjects: "4", weeksPerProject: "4" },
        startupItems: [
          { item: "3D CAD license & material sample kit", amount: 45000, source: "Owner" },
          { item: "Showroom corner deposit", amount: 120000, source: "Owner" },
        ],
        offers: [
          { name: "Compact Modular Kitchen", price: "145000", cost_per_unit: "98000", billing: "Fixed project", summary: "Plywood carcass, hardware & 5-yr warranty." },
          { name: "Full Home Wardrobe + Kitchen", price: "340000", cost_per_unit: "235000", billing: "Milestone", summary: "End-to-end design, carpentry & installation." },
          { name: "Commercial Office AMC", price: "48000", cost_per_unit: "18000", billing: "Annual AMC", summary: "Quarterly carpentry & hardware upkeep." },
        ],
      },
      {
        label: "D2C storefront & growth studio",
        fixedMonthlyCost: 40000,
        monthlyGrowth: 4,
        extras: { concurrentProjects: "4", weeksPerProject: "3" },
        startupItems: [
          { item: "Workstations, Figma & dev tools", amount: 60000, source: "Owner" },
          { item: "Agency case-study site", amount: 15000, source: "Owner" },
        ],
        offers: [
          { name: "Shopify Launch Sprint", price: "45000", cost_per_unit: "16000", billing: "Fixed project", summary: "Custom theme, UPI checkout & speed audit." },
          { name: "Performance Growth Retainer", price: "35000", cost_per_unit: "12000", billing: "Monthly retainer", summary: "Meta/Google ads + CRO experiments." },
          { name: "Annual Store Care AMC", price: "90000", cost_per_unit: "28000", billing: "Annual AMC", summary: "Priority bug fixes, seasonal drops & backups." },
        ],
      },
    ],
  },

  products: {
    id: "products",
    family: "once",
    label: "Main products",
    bestFor: "Retail, food, furniture, hardware & physical catalogs",
    noun: "product",
    nouns: "products",
    namePlaceholder: "Product name (e.g. Oak Dining Chair)",
    priceLabel: "Selling price (₹)",
    costLabel: "Make / buy cost (₹)",
    unitLabel: "Sold per",
    unitType: "select",
    unitOptions: ["per item", "per piece", "per pack", "per kg", "per box", "per kit", "per session"],
    growthMeans: "Additional units sold per month (grows each month)",
    startupHint: "Include equipment, molds/tools, initial inventory stock, packaging & compliance.",
    maxOffers: 5,
    defaultExtras: {},
    extraFields: [],
    toForecast: (offer) => ({
      price: Math.max(0, num(offer.price)),
      cost: Math.max(0, num(offer.cost_per_unit)),
    }),
    capacity: () => null,
    warnings: (offer) => commonLossWarning(offer, { price: num(offer.price), cost: num(offer.cost_per_unit) }),
    presets: [
      {
        label: "Pocket MIDI & USB audio gear",
        fixedMonthlyCost: 30000,
        monthlyGrowth: 35,
        extras: {},
        startupItems: [
          { item: "PCB prototypes & enclosure mold", amount: 95000, source: "Owner" },
          { item: "First 100-unit component batch", amount: 75000, source: "Owner" },
          { item: "Packaging & store setup", amount: 25000, source: "Owner" },
        ],
        offers: [
          { name: "USB-C Vocal Mic", price: "2499", cost_per_unit: "1050", billing: "per piece", summary: "Plug-and-play creator condenser mic." },
          { name: "Mini MIDI Beat Pad", price: "3999", cost_per_unit: "1650", billing: "per piece", summary: "16-pad portable beat controller." },
          { name: "2-In USB Audio Interface", price: "5499", cost_per_unit: "2400", billing: "per piece", summary: "Zero-latency studio preamp box." },
          { name: "Acoustic Foam 12-Pack", price: "1299", cost_per_unit: "480", billing: "per pack", summary: "Dense wedge panels for home booths." },
          { name: "Creator Starter Kit", price: "8999", cost_per_unit: "3800", billing: "per kit", summary: "Mic + interface + headphones bundle." },
        ],
      },
      {
        label: "Solid-wood home furniture",
        fixedMonthlyCost: 45000,
        monthlyGrowth: 15,
        extras: {},
        startupItems: [
          { item: "Woodworking machinery & tools", amount: 140000, source: "Owner" },
          { item: "Initial seasoned timber & fabric", amount: 85000, source: "Owner" },
          { item: "Catalog shoot & workshop deposit", amount: 45000, source: "Owner" },
        ],
        offers: [
          { name: "Sheesham Study Chair", price: "4999", cost_per_unit: "2400", billing: "per piece", summary: "Ergonomic curved-back solid wood chair." },
          { name: "Writing Study Desk", price: "11999", cost_per_unit: "5800", billing: "per piece", summary: "Compact work-from-home desk with drawer." },
          { name: "Round Coffee Table", price: "7999", cost_per_unit: "3900", billing: "per piece", summary: "Natural matte-finish living room table." },
          { name: "4-Seater Dining Set", price: "28999", cost_per_unit: "15200", billing: "per pack", summary: "Table + 4 cushioned dining chairs." },
          { name: "2-Door Wardrobe", price: "24999", cost_per_unit: "13500", billing: "per piece", summary: "Full-height teak-finish bedroom wardrobe." },
        ],
      },
      {
        label: "Artisan millet & spice pantry",
        fixedMonthlyCost: 24000,
        monthlyGrowth: 90,
        extras: {},
        startupItems: [
          { item: "Roaster, grinder & sealing unit", amount: 65000, source: "Owner" },
          { item: "Custom stand-up zip pouches", amount: 25000, source: "Owner" },
          { item: "FSSAI & lab shelf-life testing", amount: 15000, source: "Owner" },
        ],
        offers: [
          { name: "Ragi Millet Mix (500g)", price: "249", cost_per_unit: "105", billing: "per pack", summary: "Stone-ground sprouted ragi flour." },
          { name: "Cold-Pressed Mustard Oil (1L)", price: "360", cost_per_unit: "185", billing: "per item", summary: "Wood-pressed small-batch kachi ghani." },
          { name: "Roasted Spice Combo", price: "549", cost_per_unit: "230", billing: "per box", summary: "3 kitchen masala tins in gift box." },
          { name: "High-Protein Atta (5kg)", price: "499", cost_per_unit: "260", billing: "per kg", summary: "Chana + multigrain daily flour." },
        ],
      },
    ],
  },

  license: {
    id: "license",
    family: "once",
    label: "Digital downloads & copies",
    bestFor: "Courses, e-books, templates, songs & code kits",
    noun: "edition",
    nouns: "editions",
    namePlaceholder: "Edition / copy name (e.g. Self-Paced Course)",
    priceLabel: "Price per copy (₹)",
    costLabel: "Delivery & payment cost (₹)",
    unitLabel: "Access / edition",
    unitType: "select",
    unitOptions: ["Digital download", "Single seat", "Team pack", "Commercial use", "Unlimited access"],
    growthMeans: "Additional paid copies or enrollments sold per month",
    startupHint: "Put your one-time creation capital (filming course, building software, recording audio) in Start-up costs; per-copy cost is only CDN, hosting & payment fees (≤10%).",
    maxOffers: 6,
    defaultExtras: {},
    extraFields: [],
    toForecast: (offer) => ({
      price: Math.max(0, num(offer.price)),
      cost: Math.max(0, num(offer.cost_per_unit)),
    }),
    capacity: () => null,
    warnings: (offer) => {
      const p = num(offer.price);
      const c = num(offer.cost_per_unit);
      const w = [...commonLossWarning(offer, { price: p, cost: c })];
      if (p > 0 && c > p * 0.1) {
        w.push("Delivery & payment cost exceeds 10% of the copy price — check that creation cost is in Start-up costs instead.");
      }
      return w;
    },
    presets: [
      {
        label: "Original music track pack",
        fixedMonthlyCost: 8000,
        monthlyGrowth: 30,
        extras: {},
        startupItems: [
          { item: "Upfront song production, vocal & mastering", amount: 100000, source: "Owner" },
          { item: "Copyright registration & split sheets", amount: 12000, source: "Owner" },
          { item: "Cloud CDN & digital download checkout", amount: 10000, source: "Owner" },
        ],
        offers: [
          { name: "Creator YouTube Edition", price: "499", cost_per_unit: "18", billing: "Single seat", summary: "WAV + MP3 use on 1 monetized channel." },
          { name: "Commercial Ad Edition", price: "2499", cost_per_unit: "45", billing: "Commercial use", summary: "Paid social ads, films & client spots." },
          { name: "Full Stem Buyout Pack", price: "7999", cost_per_unit: "90", billing: "Unlimited access", summary: "Isolated stems + worldwide perpetual use." },
        ],
      },
      {
        label: "UI kit & SaaS starter codebase",
        fixedMonthlyCost: 9000,
        monthlyGrowth: 25,
        extras: {},
        startupItems: [
          { item: "3-month engineering & Figma build capital", amount: 120000, source: "Owner" },
          { item: "Docs site, demo hosting & payment gateway", amount: 15000, source: "Owner" },
        ],
        offers: [
          { name: "Solo Developer Edition", price: "1999", cost_per_unit: "45", billing: "Single seat", summary: "Full repo download for 1 developer." },
          { name: "Team 5-Seat Pack", price: "5999", cost_per_unit: "110", billing: "Team pack", summary: "5 team seats + unlimited client builds." },
          { name: "Agency Unlimited Edition", price: "14999", cost_per_unit: "220", billing: "Unlimited access", summary: "Unlimited commercial client builds." },
        ],
      },
      {
        label: "Recorded GST & accounting course",
        fixedMonthlyCost: 6000,
        monthlyGrowth: 55,
        extras: {},
        startupItems: [
          { item: "Studio camera, mic & 40-lesson filming", amount: 85000, source: "Owner" },
          { item: "Workbook PDFs & video hosting setup", amount: 15000, source: "Owner" },
        ],
        offers: [
          { name: "Self-Paced Digital Course", price: "799", cost_per_unit: "30", billing: "Digital download", summary: "HD video lessons + Excel templates." },
          { name: "Course + Practice Files", price: "1499", cost_per_unit: "50", billing: "Single seat", summary: "Includes mock GST filing workbooks." },
          { name: "CA Firm Office Pack", price: "4999", cost_per_unit: "95", billing: "Team pack", summary: "Training access for up to 10 staff." },
        ],
      },
    ],
  },

  services: {
    id: "services",
    family: "per_use",
    label: "Services & sessions",
    bestFor: "Tutoring, clinics, salons, home care & coaching",
    noun: "service",
    nouns: "services",
    namePlaceholder: "Service name (e.g. 1-on-1 Coaching)",
    priceLabel: "Price per service (₹)",
    costLabel: "Staff payout & consumables (₹)",
    unitLabel: "Charged per",
    unitType: "select",
    unitOptions: ["per session", "per hour", "per visit", "per package"],
    growthMeans: "Sessions, visits, or packages booked per month",
    startupHint: "Include clinic/kit setup, certification, booking page & initial local outreach.",
    maxOffers: 6,
    defaultExtras: { peopleCount: "2", sessionsPerWeek: "18" },
    extraFields: [
      { key: "peopleCount", label: "People delivering", min: 1, max: 500, step: 1 },
      { key: "sessionsPerWeek", label: "Sessions / person / week", min: 1, max: 80, step: 1 },
    ],
    toForecast: (offer) => ({
      price: Math.max(0, num(offer.price)),
      cost: Math.max(0, num(offer.cost_per_unit)),
    }),
    capacity: (extras = {}) => {
      const people = Math.max(1, num(extras.peopleCount, 2));
      const perWeek = Math.max(1, num(extras.sessionsPerWeek, 18));
      return Math.max(1, Math.floor(people * perWeek * 4.3));
    },
    warnings: (offer, extras) => {
      const w = [...commonLossWarning(offer, { price: num(offer.price), cost: num(offer.cost_per_unit) })];
      if (num(extras?.peopleCount, 0) <= 0 || num(extras?.sessionsPerWeek, 0) <= 0) {
        w.push("Enter team headcount and sessions per week to check your monthly capacity.");
      }
      return w;
    },
    presets: [
      {
        label: "Guitar & vocal coaching studio",
        fixedMonthlyCost: 22000,
        monthlyGrowth: 60,
        extras: { peopleCount: "2", sessionsPerWeek: "20" },
        startupItems: [
          { item: "Practice room soundproofing & amps", amount: 55000, source: "Owner" },
          { item: "Spares, mics & student chairs", amount: 25000, source: "Owner" },
        ],
        offers: [
          { name: "Single 60-Min Jam Session", price: "600", cost_per_unit: "220", billing: "per session", summary: "1-on-1 studio coaching hour." },
          { name: "Vocal Warmup Check", price: "450", cost_per_unit: "160", billing: "per hour", summary: "Pitch & breath technique diagnostic." },
          { name: "8-Session Monthly Pack", price: "3999", cost_per_unit: "1520", billing: "per package", summary: "8 scheduled sessions bundled (cost covers all 8)." },
        ],
      },
      {
        label: "Doorstep EV scooter care",
        fixedMonthlyCost: 26000,
        monthlyGrowth: 85,
        extras: { peopleCount: "3", sessionsPerWeek: "18" },
        startupItems: [
          { item: "Diagnostic tablets & cordless toolkits", amount: 65000, source: "Owner" },
          { item: "First spare pads & coolant stock", amount: 30000, source: "Owner" },
        ],
        offers: [
          { name: "Quick Home Inspection", price: "399", cost_per_unit: "150", billing: "per visit", summary: "Battery check, tyre pressure & brake tune." },
          { name: "Full Periodic Service", price: "999", cost_per_unit: "380", billing: "per visit", summary: "Deep wash, brake pads, firmware & lube." },
          { name: "3-Visit Annual Pack", price: "2499", cost_per_unit: "960", billing: "per package", summary: "Covers 3 doorstep visits in a year." },
        ],
      },
      {
        label: "Physiotherapy & posture clinic",
        fixedMonthlyCost: 38000,
        monthlyGrowth: 70,
        extras: { peopleCount: "2", sessionsPerWeek: "24" },
        startupItems: [
          { item: "Treatment tables, TENS & ultrasound", amount: 90000, source: "Owner" },
          { item: "Clinic interiors & deposit", amount: 75000, source: "Owner" },
        ],
        offers: [
          { name: "Clinic Assessment", price: "700", cost_per_unit: "240", billing: "per session", summary: "45-min pain assessment & mobility plan." },
          { name: "Home Physio Visit", price: "1100", cost_per_unit: "420", billing: "per visit", summary: "Therapist visits patient home with kit." },
          { name: "10-Session Rehab Pack", price: "5800", cost_per_unit: "2200", billing: "per package", summary: "10 guided recovery sessions." },
        ],
      },
    ],
  },

  usage: {
    id: "usage",
    family: "per_use",
    label: "Usage & credit packs",
    bestFor: "AI APIs, print/SMS credits, EV charging & laundromats",
    noun: "pack",
    nouns: "packs",
    namePlaceholder: "Pack name (e.g. 500 Credit Pack)",
    priceLabel: "Pack price (₹)",
    costLabel: "Cost per 1 credit/unit (₹)",
    unitLabel: "Pack label",
    unitType: "select",
    unitOptions: ["Prepaid pack", "Credit bundle", "Top-up pack"],
    unitsPerPackField: true,
    growthMeans: "Prepaid packs sold per month",
    startupHint: "Include metering/billing setup, servers or vending machines & initial balance.",
    maxOffers: 6,
    defaultExtras: { usagePct: "75" },
    extraFields: [
      { key: "usagePct", label: "% of credits customers actually use", min: 10, max: 100, step: 5 },
    ],
    toForecast: (offer, extras = {}) => {
      const units = Math.max(1, num(offer.units_per_pack, 100));
      const unitCost = Math.max(0, num(offer.cost_per_unit));
      const usedPct = Math.min(100, Math.max(1, num(extras.usagePct, 75))) / 100;
      return {
        price: Math.max(0, num(offer.price)),
        cost: Math.round(units * unitCost * usedPct * 100) / 100,
      };
    },
    capacity: () => null,
    warnings: (offer, extras) => {
      const used = num(extras?.usagePct, 75);
      const mapped = PRICING_MODELS.usage.toForecast(offer, extras);
      const w = [...commonLossWarning(offer, mapped)];
      if (used > 95) {
        w.push("Usage above 95% means almost no unused credits remain as breakage buffer — ensure margin stays healthy at 100% usage.");
      }
      return w;
    },
    presets: [
      {
        label: "AI stem splitter & mastering credits",
        fixedMonthlyCost: 24000,
        monthlyGrowth: 65,
        extras: { usagePct: "75" },
        startupItems: [
          { item: "GPU inference pipeline & meter API", amount: 75000, source: "Owner" },
          { item: "Audio upload storage & payment setup", amount: 20000, source: "Owner" },
        ],
        offers: [
          { name: "10 Song Mastering Pack", price: "499", cost_per_unit: "18", units_per_pack: "10", billing: "Prepaid pack", summary: "10 AI mastering credits (~₹50/track)." },
          { name: "50 Studio Credits", price: "1799", cost_per_unit: "16", units_per_pack: "50", billing: "Credit bundle", summary: "Better per-track rate for producers." },
          { name: "200 Label Credits", price: "5999", cost_per_unit: "14", units_per_pack: "200", billing: "Top-up pack", summary: "Bulk credits for music labels." },
        ],
      },
      {
        label: "Fast EV battery top-up wallet",
        fixedMonthlyCost: 35000,
        monthlyGrowth: 90,
        extras: { usagePct: "85" },
        startupItems: [
          { item: "2 DC fast chargers + civil work", amount: 220000, source: "Owner" },
          { item: "RFID metering app & grid connection", amount: 45000, source: "Owner" },
        ],
        offers: [
          { name: "20 kWh Commuter Pass", price: "440", cost_per_unit: "12", units_per_pack: "20", billing: "Prepaid pack", summary: "20 fast-charge units valid 30 days." },
          { name: "60 kWh Delivery Pack", price: "1200", cost_per_unit: "11", units_per_pack: "60", billing: "Credit bundle", summary: "Built for 2-wheeler & auto riders." },
          { name: "200 kWh Fleet Top-Up", price: "3600", cost_per_unit: "10", units_per_pack: "200", billing: "Top-up pack", summary: "Discounted bulk units for small fleets." },
        ],
      },
      {
        label: "Self-serve coin laundry & print pods",
        fixedMonthlyCost: 26000,
        monthlyGrowth: 80,
        extras: { usagePct: "80" },
        startupItems: [
          { item: "Commercial washers, dryers & QR kiosks", amount: 180000, source: "Owner" },
          { item: "Plumbing, water softener & signage", amount: 40000, source: "Owner" },
        ],
        offers: [
          { name: "5 Wash Credits", price: "500", cost_per_unit: "32", units_per_pack: "5", billing: "Prepaid pack", summary: "5 wash-and-dry cycles via QR." },
          { name: "15 Hostel Wash Bundle", price: "1350", cost_per_unit: "30", units_per_pack: "15", billing: "Credit bundle", summary: "Covers 1 semester of hostel laundry." },
          { name: "30 Family Credits", price: "2400", cost_per_unit: "28", units_per_pack: "30", billing: "Top-up pack", summary: "Shareable QR credits for families." },
        ],
      },
    ],
  },

  rental: {
    id: "rental",
    family: "per_use",
    label: "Rentals & equipment",
    bestFor: "Cameras, outfits, furniture, bikes & co-working gear",
    noun: "rental",
    nouns: "rentals",
    namePlaceholder: "Rental option (e.g. Weekend Camera Kit)",
    priceLabel: "Rent price per booking (₹)",
    costLabel: "Cleaning, wear & handling (₹)",
    unitLabel: "Rental period",
    unitType: "select",
    unitOptions: ["per day", "per weekend", "per hour", "per week"],
    growthMeans: "Bookings rented out per month (capped by inventory capacity)",
    startupHint: "Put the purchase cost of all items you own in Start-up costs — per-rental cost is only cleaning, maintenance & handling.",
    maxOffers: 6,
    defaultExtras: { itemsOwned: "12", rentalsPerItem: "8" },
    extraFields: [
      { key: "itemsOwned", label: "Items owned in fleet", min: 1, max: 1000, step: 1 },
      { key: "rentalsPerItem", label: "Rentals / item / month", min: 1, max: 60, step: 1 },
    ],
    toForecast: (offer) => ({
      price: Math.max(0, num(offer.price)),
      cost: Math.max(0, num(offer.cost_per_unit)),
    }),
    capacity: (extras = {}) => {
      const items = Math.max(1, num(extras.itemsOwned, 12));
      const turns = Math.max(1, num(extras.rentalsPerItem, 8));
      return Math.max(1, Math.floor(items * turns));
    },
    warnings: (offer, extras) => {
      const w = [...commonLossWarning(offer, { price: num(offer.price), cost: num(offer.cost_per_unit) })];
      if (num(extras?.itemsOwned, 0) <= 0 || num(extras?.rentalsPerItem, 0) <= 0) {
        w.push("Set items owned and rentals/item/month to verify fleet utilization capacity.");
      }
      return w;
    },
    presets: [
      {
        label: "Band PA, mixers & stage mic rental",
        fixedMonthlyCost: 22000,
        monthlyGrowth: 24,
        extras: { itemsOwned: "8", rentalsPerItem: "6" },
        startupItems: [
          { item: "Purchase 8 PA speakers, mixers & mics", amount: 180000, source: "Owner" },
          { item: "Flight cases, cables & pickup van rack", amount: 35000, source: "Owner" },
        ],
        offers: [
          { name: "Solo Gig Speaker + Mic", price: "1499", cost_per_unit: "260", billing: "per day", summary: "Portable PA + wireless mic for small events." },
          { name: "Live Band Mixer Kit", price: "3499", cost_per_unit: "580", billing: "per weekend", summary: "12-ch mixer + stage monitors + stands." },
          { name: "Jam Room Hourly Rig", price: "599", cost_per_unit: "120", billing: "per hour", summary: "Full drum/amp rig inside practice bay." },
        ],
      },
      {
        label: "Furnished WFH desk & chair rental",
        fixedMonthlyCost: 28000,
        monthlyGrowth: 35,
        extras: { itemsOwned: "25", rentalsPerItem: "3" },
        startupItems: [
          { item: "Buy 25 ergonomic chairs & standing desks", amount: 225000, source: "Owner" },
          { item: "Warehouse rack & sanitization kit", amount: 30000, source: "Owner" },
        ],
        offers: [
          { name: "Ergonomic Chair Plan", price: "799", cost_per_unit: "140", billing: "per week", summary: "Mesh office chair with free swap." },
          { name: "Desk + Chair WFH Bundle", price: "1499", cost_per_unit: "260", billing: "per week", summary: "Compact steel desk + ergonomic chair." },
          { name: "Weekend Shoot Prop Sofa", price: "2499", cost_per_unit: "450", billing: "per weekend", summary: "Designer sofa rental for staging & shoots." },
        ],
      },
      {
        label: "Camera & podcast kit rental",
        fixedMonthlyCost: 20000,
        monthlyGrowth: 30,
        extras: { itemsOwned: "10", rentalsPerItem: "8" },
        startupItems: [
          { item: "Buy 10 mirrorless bodies, lenses & gimbals", amount: 260000, source: "Owner" },
          { item: "Dry cabinets, hard cases & ID KYC flow", amount: 25000, source: "Owner" },
        ],
        offers: [
          { name: "Creator 4K Camera Body", price: "1200", cost_per_unit: "180", billing: "per day", summary: "Camera + 2 batteries + SD card." },
          { name: "Podcast 2-Mic Video Kit", price: "1999", cost_per_unit: "290", billing: "per weekend", summary: "2 dynamic mics + light + tripod." },
          { name: "Wedding Cinema Kit", price: "4500", cost_per_unit: "680", billing: "per day", summary: "Full-frame body + 24-70mm f/2.8 + gimbal." },
        ],
      },
    ],
  },

  commission: {
    id: "commission",
    family: "cut",
    label: "Marketplace & commission",
    bestFor: "Two-sided marketplaces, aggregators & booking platforms",
    noun: "order tier",
    nouns: "order tiers",
    namePlaceholder: "Order tier (e.g. Standard Booking)",
    priceLabel: "Avg order value (₹)",
    costLabel: "Payment fee + support/order (₹)",
    unitLabel: "Order type",
    unitType: "select",
    unitOptions: ["per order", "per booking", "per transaction"],
    takeRateField: true,
    growthMeans: "Monthly marketplace orders completed",
    startupHint: "Include marketplace platform build, seller onboarding, escrow/Razorpay Route setup & launch ads. Never include seller's cost of goods.",
    maxOffers: 3,
    defaultExtras: {},
    extraFields: [],
    toForecast: (offer) => {
      const aov = Math.max(0, num(offer.price));
      const rate = Math.max(0, num(offer.take_rate_pct, 15)) / 100;
      return {
        price: Math.round(aov * rate * 100) / 100,
        cost: Math.max(0, num(offer.cost_per_unit)),
      };
    },
    capacity: () => null,
    warnings: (offer) => {
      const rate = num(offer.take_rate_pct, 15);
      const cut = (Math.max(0, num(offer.price)) * rate) / 100;
      const cost = num(offer.cost_per_unit);
      const w = [];
      if (rate < 5 || rate > 30) {
        w.push("Commission take rate is outside typical 5%–30% marketplace norms (too low starves platform; too high pushes sellers off-platform).");
      }
      if (cut > 0 && cost >= cut) {
        w.push(`Your platform cut (₹${Math.round(cut)}) does not cover payment fee + support (₹${Math.round(cost)}).`);
      }
      return w;
    },
    presets: [
      {
        label: "Session musicians booking marketplace",
        fixedMonthlyCost: 26000,
        monthlyGrowth: 90,
        extras: {},
        startupItems: [
          { item: "Artist profiles & escrow booking web app", amount: 75000, source: "Owner" },
          { item: "Payment split integration & verification", amount: 20000, source: "Owner" },
          { item: "Indies & studio onboarding push", amount: 25000, source: "Owner" },
        ],
        offers: [
          { name: "Quick Vocal Track Booking", price: "2500", take_rate_pct: "18", cost_per_unit: "75", billing: "per booking", summary: "Remote session singer booked through platform." },
          { name: "Live Event Acoustic Duo", price: "9000", take_rate_pct: "15", cost_per_unit: "220", billing: "per booking", summary: "House party & cafe gig escrow booking." },
          { name: "Full Mix & Master Order", price: "5000", take_rate_pct: "16", cost_per_unit: "130", billing: "per order", summary: "Freelance sound engineer milestone order." },
        ],
      },
      {
        label: "Local handicraft & artisan store",
        fixedMonthlyCost: 30000,
        monthlyGrowth: 150,
        extras: {},
        startupItems: [
          { item: "Multi-vendor catalog & seller app", amount: 85000, source: "Owner" },
          { item: "Shipping aggregator & GST split setup", amount: 25000, source: "Owner" },
        ],
        offers: [
          { name: "Decor & Pottery Order", price: "1200", take_rate_pct: "20", cost_per_unit: "55", billing: "per order", summary: "Average small home-craft basket." },
          { name: "Handloom Saree / Apparel", price: "3200", take_rate_pct: "18", cost_per_unit: "95", billing: "per order", summary: "Direct-from-weaver fashion checkout." },
          { name: "Corporate Diwali Hamper", price: "8500", take_rate_pct: "15", cost_per_unit: "210", billing: "per transaction", summary: "Bulk marketplace artisan gift order." },
        ],
      },
      {
        label: "Trusted home tutor & repair hub",
        fixedMonthlyCost: 24000,
        monthlyGrowth: 110,
        extras: {},
        startupItems: [
          { item: "Verified pro listing & wallet app", amount: 65000, source: "Owner" },
          { item: "Police KYC checks & launch ads", amount: 30000, source: "Owner" },
        ],
        offers: [
          { name: "Appliance Repair Visit", price: "800", take_rate_pct: "22", cost_per_unit: "40", billing: "per booking", summary: "AC/washing machine technician dispatch." },
          { name: "Home Tutor Monthly Match", price: "4000", take_rate_pct: "15", cost_per_unit: "110", billing: "per booking", summary: "First-month tuition matching commission." },
          { name: "Deep Home Cleaning Order", price: "2800", take_rate_pct: "20", cost_per_unit: "85", billing: "per order", summary: "Partner cleaning crew marketplace booking." },
        ],
      },
    ],
  },
};

export const MODEL_LIST = Object.values(PRICING_MODELS);

export function getModelConfig(kind) {
  return PRICING_MODELS[kind] || PRICING_MODELS.tiers;
}
