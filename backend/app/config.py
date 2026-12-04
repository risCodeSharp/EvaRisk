import os
from dotenv import load_dotenv

load_dotenv()

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "sqlite:///./dev.db"
)

# Folder for uploaded files (kept out of git)
UPLOAD_DIR = os.getenv("UPLOAD_DIR", "uploads")