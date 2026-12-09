import os

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from google import genai

app = FastAPI(title="NEXUS AI Backend")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://ilyha228k-star.github.io"
    ],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

MODEL = "gemini-3.8-flash"

class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=8000)

@app.get("/")
def home():
    return {"status": "online", "name": "NEXUS AI"}

@app.get("/health")
def health():
    return {"status": "healthy"}

@app.post("/chat")
def chat(data: ChatRequest):
    api_key = os.getenv("GEMINI_API_KEY")

    if not api_key:
        raise HTTPException(
            status_code=500,
            detail="Gemini API key is missing"
        )

    try:
        client = genai.Client(api_key=api_key)

        response = client.interactions.create(
            model=MODEL,
            input=data.message,
        )

        return {
            "success": True,
            "model": MODEL,
            "reply": response.output_text
        }

    except Exception as e:
        print("GEMINI ERROR:", repr(e))
        raise HTTPException(
            status_code=502,
            detail="Gemini request failed. Check Render logs."
        )
