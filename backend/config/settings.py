import os
import sys
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
TESTING = sys.argv[1:2] == ["test"] or os.getenv("UPSC_TEST_WORKSPACE") == "1"
if not TESTING and os.getenv("PYTHON_DOTENV_DISABLED") != "1":
    load_dotenv(BASE_DIR / ".env")

SECRET_KEY = os.getenv("DJANGO_SECRET_KEY", "dev-only-secret-key")
DEBUG = os.getenv("DEBUG", "true").lower() == "true"
ALLOWED_HOSTS = [h.strip() for h in os.getenv("ALLOWED_HOSTS", "localhost,127.0.0.1").split(",") if h.strip()]

INSTALLED_APPS = [
    "apps.notifications",  # overrides staticfiles runserver for local mail only
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "corsheaders",
    "apps.accounts",
    "apps.syllabus",
    "apps.questions",
    "apps.agents",
    "apps.study",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": BASE_DIR / "db.sqlite3",
        "OPTIONS": {"transaction_mode": "IMMEDIATE", "timeout": 10},
    }
}

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 15}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "Asia/Kolkata"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
BILLING_DOCUMENT_ROOT = BASE_DIR / "private-billing"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_SECURE = CSRF_COOKIE_SECURE = not DEBUG
CSRF_COOKIE_HTTPONLY = True
SESSION_COOKIE_AGE = 7 * 86400
SESSION_ABSOLUTE_AGE = 30 * 86400
CSRF_TRUSTED_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173"] if DEBUG else []
if not DEBUG and not TESTING:
    SECURE_SSL_REDIRECT = True
    # A short initial policy, scoped to this host only. Extend after verifying TLS.
    SECURE_HSTS_SECONDS = int(os.getenv("DJANGO_HSTS_SECONDS", "300"))
    if os.getenv("DJANGO_TRUST_PROXY_HTTPS", "").lower() == "true":
        SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# Tests never open a real transport. Production mail goes exclusively via HTTPS.
EMAIL_BACKEND = ("django.core.mail.backends.locmem.EmailBackend" if TESTING else
                 "django.core.mail.backends.smtp.EmailBackend" if DEBUG else
                 "django.core.mail.backends.dummy.EmailBackend")
EMAIL_HOST = "smtp.gmail.com"
EMAIL_PORT = 587
EMAIL_USE_TLS = True
EMAIL_HOST_USER = os.getenv("UPSC_MAIL_GMAIL_ADDRESS", "").strip() if DEBUG else ""
EMAIL_HOST_PASSWORD = "".join(os.getenv("UPSC_MAIL_GMAIL_APP_PASSWORD", "").split()) if DEBUG else ""
EMAIL_TIMEOUT = int(os.getenv("UPSC_MAIL_TIMEOUT_SECONDS", "10"))
MAIL_MAX_ATTEMPTS = int(os.getenv("UPSC_MAIL_MAX_ATTEMPTS", "5"))
MAIL_RETENTION = int(os.getenv("UPSC_MAIL_LOG_RETENTION_DAYS", "30"))
MAIL_SENDER_NAME = os.getenv("UPSC_MAIL_SENDER_NAME", "UPSC Prep").strip()
MAIL_ENABLED = os.getenv("UPSC_MAIL_PRODUCTION_ENABLED", "").lower() == "true"
MAIL_ORIGIN = (os.getenv("UPSC_MAIL_DEV_APP_URL", "http://localhost:5173") if DEBUG
               else os.getenv("UPSC_MAIL_PRODUCTION_APP_URL", "")).strip().rstrip("/")
BREVO_API_KEY = os.getenv("UPSC_MAIL_BREVO_API_KEY", "").strip()
BREVO_WEBHOOK_TOKEN = os.getenv("UPSC_MAIL_BREVO_WEBHOOK_TOKEN", "").strip()
DEFAULT_FROM_EMAIL = EMAIL_HOST_USER if DEBUG else os.getenv("UPSC_MAIL_BREVO_FROM_ADDRESS", "").strip()
MAIL_REPLY_TO = EMAIL_HOST_USER if DEBUG else os.getenv("UPSC_MAIL_BREVO_REPLY_TO", "").strip()
MAIL_SUPPORT = os.getenv("UPSC_MAIL_SUPPORT_ADDRESS", "").strip() or MAIL_REPLY_TO or DEFAULT_FROM_EMAIL
if TESTING:
    DEFAULT_FROM_EMAIL = MAIL_REPLY_TO = MAIL_SUPPORT = "test@example.org"
    MAIL_ORIGIN = "http://localhost:5173"

CORS_ALLOWED_ORIGINS = [
    o.strip() for o in os.getenv("CORS_ALLOWED_ORIGINS", "http://localhost:5173").split(",") if o.strip()
]

LLM_API_KEY = os.getenv("LLM_API_KEY", "")
LLM_BASE_URL = os.getenv("LLM_BASE_URL", "https://api.openai.com/v1").rstrip("/")
LLM_MODEL = os.getenv("LLM_MODEL", "gpt-4o-mini")
EMBEDDING_MODEL = os.getenv("EMBEDDING_MODEL", "text-embedding-3-small")
EMBEDDING_DIM = 1536
OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434").rstrip("/")
GLM_OCR_MODEL = os.getenv("GLM_OCR_MODEL", "glm-ocr")
