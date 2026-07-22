from fastapi import FastAPI
import uvicorn
app = FastAPI(title="AI Review Service")

@app.get("/health")
async def health_check():
    return {"status": "ok", "service": "ai-review-service"}


if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8007, reload=True)
