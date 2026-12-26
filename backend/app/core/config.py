from functools import lru_cache
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    app_name: str = "Face Recognition System 2.0 API"
    firebase_project_id: str = "face-recognition-f6d6f"
    firebase_service_account_json: str = ""
    admin_uids: str = "8E9MCiPH3uQQiuIKyECsG6wd67q2"
    super_admin_emails: str = "ashutoshs123445@gmail.com"
    biometric_hmac_secret: str = ""
    allowed_origins: str = "https://ashutoshs123445-code.github.io,http://localhost:3000"
    arcface_cosine_threshold: float = 0.42
    ambiguity_margin: float = 0.05
    min_laplacian_sharpness: float = 45.0
    min_brightness: float = 45.0
    max_brightness: float = 220.0

    class Config:
        env_file = ".env"
        extra = "ignore"


@lru_cache
def get_settings() -> Settings:
    return Settings()
