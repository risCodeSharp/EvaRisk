// Step 1 options (requirements sections 5.3, 5.4 and 20.4).
// Revenue chips, examples and similar businesses are proposals: edit freely.
export const BUSINESS_TYPES = [
  "Food and grocery", "Services", "Retail and shops", "Education",
  "App or software", "Health and wellness", "Travel and tourism",
  "Fashion and clothing", "Other",
];

export const REVENUE_MODELS = {
  "Food and grocery": ["Weekly subscription", "Sell per item", "Delivery fee", "Wholesale to shops"],
  "Services": ["Fee per job", "Monthly retainer", "Hourly rate", "Commission"],
  "Retail and shops": ["Sell per item", "Wholesale", "Membership", "Online orders"],
  "Education": ["Course fee", "Monthly subscription", "Fee per session", "Certificate fee"],
  "App or software": ["Subscription", "One-time purchase", "Free with ads", "Fee per transaction"],
  "Health and wellness": ["Fee per session", "Monthly membership", "Package plans", "Product sales"],
  "Travel and tourism": ["Package price", "Booking commission", "Fee per person", "Guide fee"],
  "Fashion and clothing": ["Sell per item", "Made to order", "Rental", "Wholesale"],
  "Other": ["Sell per item", "Subscription", "Service fee", "Commission", "Advertising"],
};

export const AREA_TYPES = ["City", "Town", "Village"];
export const REACHES = ["One city or town", "A few cities", "Online anywhere"];
export const EXPERIENCE = ["None", "Some", "Strong"];
export const TEAMS = ["Alone", "With a partner", "Small team"];
export const BUDGET_BANDS = ["Under 50,000", "50,000 to 5 lakh", "5 to 25 lakh", "Above 25 lakh"];
export const HOURS = ["Under 10", "10 to 20", "20 to 40", "Full time"];
export const STAGES = ["Just an idea", "Planning", "Already selling"];
export const LANGUAGES = ["English", "Hindi", "Marathi"];

// The five details the Next button waits for (section 20.4): [label, field, minimum length]
export const REQUIRED = [
  ["Your idea", "idea_text", 15],
  ["Who it is for", "who_for", 3],
  ["The problem", "problem", 10],
  ["City", "city", 2],
  ["How you earn", "revenue_model", 1],
];

// Page text per language. Hindi and Marathi need a native-speaker check (section 16).
export const TEXT = {
  English: {
    title: "Tell us about your idea",
    subtitle: "Write a few lines. You can change everything later.",
    next: "Next: check the potential",
  },
  Hindi: {
    title: "अपने आइडिया के बारे में बताएं",
    subtitle: "कुछ पंक्तियाँ लिखें। आप बाद में सब कुछ बदल सकते हैं।",
    next: "आगे: संभावना जाँचें",
  },
  Marathi: {
    title: "तुमच्या कल्पनेबद्दल सांगा",
    subtitle: "काही ओळी लिहा. तुम्ही नंतर सर्व काही बदलू शकता.",
    next: "पुढे: शक्यता तपासा",
  },
};
export const SPEECH_LANG = { English: "en-IN", Hindi: "hi-IN", Marathi: "mr-IN" };

// "Use an example" fills idea, customer, problem, product, price and revenue model
export const EXAMPLES = {
  "Food and grocery": {
    idea_text: "Deliver a weekly box of fresh vegetables from local farms to apartment families.",
    who_for: "Working families in apartments",
    problem: "No time to shop and cannot find fresh local produce",
    product_description: "A weekly box of 8 to 10 local vegetables",
    rough_price: "250", revenue_model: "Weekly subscription",
  },
  "Services": {
    idea_text: "Book trusted home cleaners by the hour using a simple phone call or message.",
    who_for: "Busy families and working couples",
    problem: "Hard to find reliable cleaners at short notice",
    product_description: "Two-hour cleaning visits with trained staff",
    rough_price: "400", revenue_model: "Hourly rate",
  },
  "Retail and shops": {
    idea_text: "A small neighbourhood store selling handmade gifts and festival decorations from local artists.",
    who_for: "Families and office workers nearby",
    problem: "Good gifts are hard to find without travelling to big markets",
    product_description: "Handmade gifts and decor from 100 to 1500 rupees",
    rough_price: "500", revenue_model: "Sell per item",
  },
  "Education": {
    idea_text: "Weekend maths coaching in small groups for school students who are weak in the basics.",
    who_for: "Parents of class 6 to 8 students",
    problem: "Students fall behind because school classes move too fast",
    product_description: "Two weekend sessions each week in groups of ten",
    rough_price: "1200", revenue_model: "Monthly subscription",
  },
  "App or software": {
    idea_text: "A mobile app that helps small shop owners track daily sales and unpaid customer dues.",
    who_for: "Small shop owners",
    problem: "Paper notebooks get lost and dues are forgotten",
    product_description: "A simple app with daily sales records and reminders",
    rough_price: "199", revenue_model: "Subscription",
  },
  "Health and wellness": {
    idea_text: "Morning yoga classes in the local park for working adults, with a monthly pass.",
    who_for: "Working adults aged 25 to 45",
    problem: "No time or place for regular exercise and stress is high",
    product_description: "Five morning sessions each week with a trained instructor",
    rough_price: "800", revenue_model: "Monthly membership",
  },
  "Travel and tourism": {
    idea_text: "Weekend village stay trips near the city with local food and guided walks.",
    who_for: "City families and friend groups",
    problem: "Hard to plan short trips that feel local and affordable",
    product_description: "Two-day trip with stay, meals and a local guide",
    rough_price: "3500", revenue_model: "Package price",
  },
  "Fashion and clothing": {
    idea_text: "Custom stitched kurtas made to order from local fabric with home measurement visits.",
    who_for: "Women who find ready-made sizes uncomfortable",
    problem: "Ready-made clothes do not fit well and tailors are slow",
    product_description: "Made-to-measure kurtas delivered within one week",
    rough_price: "1200", revenue_model: "Made to order",
  },
  "Other": {
    idea_text: "A pickup service that collects old newspapers each month and sells them to recyclers.",
    who_for: "Apartment residents",
    problem: "Old paper piles up and nobody wants to carry it out",
    product_description: "Monthly pickup at home with payment per kilo",
    rough_price: "10", revenue_model: "Service fee",
  },
};

// Examples of the kind of business to look up near you (not real shop names)
export const SIMILAR = {
  "Food and grocery": ["Farm-to-home vegetable boxes", "Neighbourhood kirana with home delivery", "Organic produce stores"],
  "Services": ["Home cleaning and repair apps", "Local maid and cook agencies", "Freelance helpers on message groups"],
  "Retail and shops": ["Neighbourhood gift and craft shops", "Weekend craft markets", "Online marketplace sellers"],
  "Education": ["Local coaching classes", "Online tutoring platforms", "Neighbourhood home tutors"],
  "App or software": ["Shop billing and ledger apps", "Small business accounting tools", "Free apps that sell upgrades"],
  "Health and wellness": ["Park yoga and fitness groups", "Local gyms and studios", "Online fitness classes"],
  "Travel and tourism": ["Weekend trip organisers", "Homestay booking sites", "Local tour guides"],
  "Fashion and clothing": ["Neighbourhood tailors", "Boutiques with custom orders", "Online made-to-measure sellers"],
  "Other": ["Search for 3 businesses that solve the same problem", "Look at online listings in your city", "Ask people what they use today"],
};

// Location checks that change with business type, area type and reach
export function locationNotes({ city, area_type, reach, business_type }) {
  const notes = [];
  if (!city.trim()) notes.push("Add a city so we can check your location.");
  if (area_type === "Village") notes.push("Villages have fewer customers nearby. Think about weekly markets and the nearest town.");
  if (area_type === "Town") notes.push("Towns have steady local demand. Count how many similar shops are already there.");
  if (area_type === "City") notes.push("Cities have many customers and many competitors. One neighbourhood is a good place to start.");
  if (reach === "One city or town") notes.push("Selling in one place lets you test quickly, face to face.");
  if (reach === "A few cities") notes.push("Several cities need delivery or branches. Start with one and grow later.");
  if (reach === "Online anywhere") notes.push("Online customers need delivery or digital payment. Check shipping cost before you set a price.");
  if (area_type === "Village" && reach === "Online anywhere") notes.push("Check internet and courier access in your village.");
  if (business_type === "Food and grocery" && reach === "Online anywhere") notes.push("Fresh food rarely travels well. Consider local delivery instead.");
  if (business_type === "Travel and tourism" && reach === "One city or town") notes.push("Visitors often come from outside. Think about where your customers live.");
  return notes;
}