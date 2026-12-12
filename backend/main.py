import json
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from models import PatchRequest, VoiceBriefRequest, PipelineEvent
from agent_pipeline import VeriPatchOrchestrator

load_dotenv()

app = FastAPI(title="VeriPatch Engine", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

orchestrator = VeriPatchOrchestrator()


@app.get("/health")
def health():
    return {"status": "ok", "engine": "VeriPatch"}


@app.post("/api/patch/stream")
async def stream_patch_pipeline(req: PatchRequest):
    async def event_generator():
        async for event in orchestrator.run(req):
            yield f"data: {json.dumps(event.model_dump())}\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")


@app.post("/api/voice/stream")
async def stream_voice_pipeline(req: VoiceBriefRequest):
    async def event_generator():
        yield f"data: {json.dumps(PipelineEvent(stage='PARSING_VOICE', message='Parsing Wispr Flow dictation into structured intent...').model_dump())}\n\n"
        try:
            patch_req = orchestrator.parse_wispr_dictation(
                req.raw_transcript, req.default_repo_url
            )
        except Exception as exc:
            yield f"data: {json.dumps(PipelineEvent(stage='FAILED', message=f'Voice intent parsing failed: {exc}').model_dump())}\n\n"
            return

        async for event in orchestrator.run(patch_req):
            yield f"data: {json.dumps(event.model_dump())}\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")

from pathlib import Path as _Path
from fastapi.staticfiles import StaticFiles as _StaticFiles

_dist_dir = (_Path(__file__).resolve().parent.parent / "frontend" / "dist")
if _dist_dir.exists():
    app.mount("/", _StaticFiles(directory=str(_dist_dir), html=True), name="frontend")
