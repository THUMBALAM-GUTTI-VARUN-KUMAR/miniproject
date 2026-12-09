import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")
load_dotenv(BASE_DIR.parent / ".env")


class Settings:
    APP_NAME: str = "RoadSync – Road Excavation Management System"
    APP_VERSION: str = "1.0.0-prototype"
    APP_ENV: str = os.getenv("APP_ENV", "development")

    SUPABASE_URL: str = os.getenv("SUPABASE_URL", "").strip()
    SUPABASE_ANON_KEY: str = os.getenv("SUPABASE_ANON_KEY", "").strip()
    SUPABASE_SERVICE_ROLE_KEY: str = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    SUPABASE_JWT_SECRET: str = os.getenv("SUPABASE_JWT_SECRET", "").strip()

    JWT_SECRET: str = os.getenv("JWT_SECRET", "roadsync-local-demo-secret-key-change-in-prod")
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRY_HOURS: int = 24

    CORS_ORIGINS: list[str] = [
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173",
        ).split(",")
        if origin.strip()
    ]

    UPLOAD_DIR: Path = BASE_DIR / "uploads"
    DEMO_DB_PATH: Path = BASE_DIR / "roadsync_demo.db"

    @property
    def is_demo_mode(self) -> bool:
        explicit = os.getenv("DEMO_MODE", "").lower()
        if explicit == "true":
            return True
        return not (self.SUPABASE_URL and self.SUPABASE_SERVICE_ROLE_KEY)


settings = Settings()
settings.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
