import os
from contextlib import asynccontextmanager

import cv2
import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from vision_engine import PythonVisionEngine

engine = PythonVisionEngine(lazy_download=False)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    engine.initialize_models()
    yield


app = FastAPI(
    title="NAVIGUIDE AI — Python Computer Vision Service",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


class ObstacleFrameRequest(BaseModel):
    image_base64: str = Field(min_length=32, max_length=2_400_000)
    specialized_scan: bool = True


class HandFrameRequest(BaseModel):
    image_base64: str = Field(min_length=32, max_length=2_400_000)
    motion_span_x: float = Field(default=0.0, ge=0.0, le=2.0)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "engine": "python-opencv-mediapipe",
        "opencvVersion": cv2.__version__,
        "mediapipeVersion": "onnx-cv2-dnn",
        "models": {
            "objectDetectorReady": engine.yolox_net is not None,
            "handLandmarkerReady": engine.palm_net is not None and engine.handpose_net is not None,
        },
    }


@app.post("/vision/obstacles")
def detect_obstacles(payload: ObstacleFrameRequest):
    try:
        return engine.detect_obstacles(
            payload.image_base64,
            specialized_scan=payload.specialized_scan,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/vision/hands")
def detect_hands(payload: HandFrameRequest):
    try:
        return engine.detect_hands(
            payload.image_base64,
            motion_span_x=payload.motion_span_x,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


if __name__ == "__main__":
    port = int(os.environ.get("PYTHON_VISION_PORT", "8001"))
    uvicorn.run(app, host="0.0.0.0", port=port)
