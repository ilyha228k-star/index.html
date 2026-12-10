
import os
import time
from typing import Literal
from functools import lru_cache

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from google import genai

app = FastAPI(title="NEXUS AI Backend")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["https://ilyha228k-star.github.io"],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

MODEL = "gemini-3.8-flash"

class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=8000)
    thinking_level: Literal["low", "medium", "high"] = "medium"


@lru_cache(maxsize=1)
def get_client():
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("Gemini API key is missing")
    return genai.Client(api_key=api_key)


@app.get("/")
def home():
    return {"status": "online", "name": "NEXUS AI"}


@app.get("/health")
def health():
    return {"status": "healthy"}



@app.post("/chat")
def chat(data: ChatRequest):
    try:
        print("CHAT REQUEST RECEIVED", flush=True)
        print("SENDING REQUEST TO GEMINI", flush=True)

                start_time = time.perf_counter()

        response = get_client().interactions.create(
            model=MODEL,
            input=data.message,
            generation_config={
                "thinking_level": data.thinking_level
            },
        )

        print("GEMINI RESPONSE RECEIVED", flush=True)
                elapsed = time.perf_counter() - start_time
        print(f"GEMINI TIME: {elapsed:.2f} seconds", flush=True)

        return {
            "success": True,
            "model": MODEL,
            "reply": response.output_text
        }

    except Exception as e:
        print("GEMINI ERROR:", repr(e), flush=True)
        raise HTTPException(
            status_code=502,
            detail="Gemini request failed. Check Render logs."
        )
        
