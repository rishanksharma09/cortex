import os
from langchain_google_genai import ChatGoogleGenerativeAI


def get_llm(temperature: float = 0.1) -> ChatGoogleGenerativeAI:
    """
    Returns a configured instance of the Gemini model.
    Ensure GOOGLE_API_KEY is set in your environment variables.
    """
    model_name = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
    return ChatGoogleGenerativeAI(
        model=model_name, 
        temperature=temperature
    )
