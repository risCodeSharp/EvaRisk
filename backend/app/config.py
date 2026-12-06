import os
from dotenv import load_dotenv

load_dotenv()

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "sqlite:///./dev.db"
)
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql://", 1)

# Folder for uploaded files (kept out of git)
UPLOAD_DIR = os.getenv("UPLOAD_DIR", "uploads")

# Web page reading (competitor_reader). Keep False in real use: it blocks
# addresses on private networks. Tests switch it on to read a local test page.
ALLOW_PRIVATE_URLS = os.getenv("ALLOW_PRIVATE_URLS", "").lower() in ("1", "true", "yes")

# Optional Gemini API settings for advisory input range suggestions (Step 2)
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-flash-lite-latest").strip() or "gemini-flash-lite-latest"

# AI Business Validation Report settings (Phases 4, 8, 12, 16)
REPORT_FLASH_MODEL = os.getenv("REPORT_FLASH_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite"
REPORT_PRO_MODEL = os.getenv("REPORT_PRO_MODEL", "gemini-3.5-flash").strip() or "gemini-3.5-flash"
USD_TO_INR_RATE = float(os.getenv("USD_TO_INR_RATE", "93.0"))
MAX_AI_REPORTS_PER_USER_DAY = int(os.getenv("MAX_AI_REPORTS_PER_USER_DAY", "15"))
MAX_AI_DAILY_COST_INR = float(os.getenv("MAX_AI_DAILY_COST_INR", "500.0"))
AI_REPORT_BUDGET_ALERT_INR = float(os.getenv("AI_REPORT_BUDGET_ALERT_INR", "350.0"))
ENABLE_REPORT_GROUNDING = os.getenv("ENABLE_REPORT_GROUNDING", "").lower() in ("1", "true", "yes")