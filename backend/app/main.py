import json
import logging
import time
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.routers.api import router

logging.basicConfig(level=logging.INFO, format="%(message)s")
logger = logging.getLogger("frs2")

settings = get_settings()

app = FastAPI(
    title=settings.app_name,
    version="2.0.0",
    description="Enterprise Biometric Attendance & Face Recognition API (OpenCV + ArcFace + Firebase)",
)

origins = [o.strip() for o in settings.allowed_origins.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def structured_logging_middleware(request: Request, call_next):
    start = time.perf_counter()
    response = await call_next(request)
    ms = round((time.perf_counter() - start) * 1000, 2)
    logger.info(
        json.dumps(
            {
                "method": request.method,
                "path": request.url.path,
                "status": response.status_code,
                "latency_ms": ms,
            }
        )
    )
    return response


@app.exception_handler(Exception)
async def global_exception_handler(_request: Request, exc: Exception):
    logger.error(json.dumps({"error": str(exc)}))
    return JSONResponse(status_code=500, content={"error": "Internal server error"})


app.include_router(router)
