from fastapi import FastAPI

app = FastAPI(
    title="Voquora API",
    description="Feedback Intelligence and Experience Management Platform",
    version="0.1.0"
)

@app.get("/")
def root():
    return {"message": "Welcome to Voquora API"}

@app.get("/health")
def health():
    return {"status": "healthy"}
