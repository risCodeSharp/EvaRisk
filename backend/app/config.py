import os
from dotenv import load_dotenv

load_dotenv()

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "sqlite:///./dev.db"
)

# Folder for uploaded files (kept out of git)
UPLOAD_DIR = os.getenv("UPLOAD_DIR", "uploads")

# Web page reading (competitor_reader). Keep False in real use: it blocks
# addresses on private networks. Tests switch it on to read a local test page.
ALLOW_PRIVATE_URLS = os.getenv("ALLOW_PRIVATE_URLS", "").lower() in ("1", "true", "yes")