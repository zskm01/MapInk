from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / ".env", extra="ignore")

    amap_web_service_key: SecretStr = SecretStr("")
    amap_web_js_key: SecretStr = SecretStr("")
    amap_web_js_security_code: SecretStr = SecretStr("")
