from pydantic import BaseModel, Field
from typing import List, Optional, Literal


class PatchRequest(BaseModel):
    repo_url: str = Field(..., description="Public or token-accessible GitHub HTTPS URL")
    base_branch: str = Field(default="main")
    bug_report: str = Field(..., description="Voice-dictated or pasted issue description")
    test_command: str = Field(default="pytest", description="Command executed inside Docker sandbox")
    auto_create_pr: bool = Field(default=False)


class VoiceBriefRequest(BaseModel):
    raw_transcript: str = Field(..., description="Raw issue brief submitted by user")
    default_repo_url: str = Field(default="", description="Fallback repo URL if not spoken")


class ParsedVoiceIntent(BaseModel):
    repo_url: str
    base_branch: str
    bug_report: str
    test_command: str
    auto_create_pr: bool


class SymbolNode(BaseModel):
    name: str
    kind: Literal["function", "class"]
    file_path: str
    start_line: int
    end_line: int
    signature: str


class ReproTestPlan(BaseModel):
    target_files: List[str]
    test_file_path: str
    test_code: str
    reasoning: str


class FilePatch(BaseModel):
    target_file: str
    updated_file_content: str = ""


class FixPatchPlan(BaseModel):
    patches: List[FilePatch]
    commit_message: str
    pr_title: str
    pr_body: str


class PipelineEvent(BaseModel):
    stage: Literal[
        "PARSING_VOICE",
        "CLONING",
        "INDEXING_AST",
        "GENERATING_REPRO_TEST",
        "VERIFYING_FAIL",
        "GENERATING_FIX",
        "VERIFYING_PASS",
        "OPENING_PR",
        "COMPLETED",
        "FAILED",
    ]
    message: str
    log_output: Optional[str] = None
    diff: Optional[str] = None
    pr_url: Optional[str] = None
    meta: Optional[dict] = None


class PreviewLoadRequest(BaseModel):
    repo_url: str = Field(..., description="GitHub repository URL")
    base_branch: str = Field(default="main")


class PreviewSimulateRequest(BaseModel):
    session_id: str
    instruction: str = Field(..., description="Natural-language UI or code change request")


class PreviewPushRequest(BaseModel):
    session_id: str
    push_mode: Literal["branch_pr", "main"] = Field(default="branch_pr")
    github_token: Optional[str] = Field(default=None)


class WhatIfPatchPlan(BaseModel):
    patches: List[FilePatch]
    commit_message: str
    pr_title: str
    pr_body: str
    verdict: Literal["SAFE", "WARNING", "BREAKING"]
    summary: str
    risk_notes: List[str]
