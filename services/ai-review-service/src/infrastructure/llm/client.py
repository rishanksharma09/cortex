from langchain_google_genai import ChatGoogleGenerativeAI


def get_llm(temperature: float = 0.1) -> ChatGoogleGenerativeAI:
    """
    Returns a configured instance of the Gemini model.
    Ensure GOOGLE_API_KEY is set in your environment variables.
    """
    return ChatGoogleGenerativeAI(
        model="gemini-1.5-flash", 
        temperature=temperature
    )
