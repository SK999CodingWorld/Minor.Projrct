from typing import List, Optional, Literal
from pydantic import BaseModel, Field

class NoteSection(BaseModel):
    heading: str
    points: List[str]

class ActionItem(BaseModel):
    task: str
    owner: Optional[str] = None
    deadline: Optional[str] = None
    priority: Optional[Literal["high", "medium", "low"]] = None

class KeyTerm(BaseModel):
    term: str
    definition: str

class SummaryOutput(BaseModel):
    title: str
    mode: Literal["meeting", "class"]
    summary: str
    notes: List[NoteSection] = Field(default_factory=list)
    action_items: List[ActionItem] = Field(default_factory=list)
    decisions: List[str] = Field(default_factory=list)
    open_questions: List[str] = Field(default_factory=list)
    key_terms: List[KeyTerm] = Field(default_factory=list)
    revision_questions: List[str] = Field(default_factory=list)

# NEW: Schema for the final reduce step
class ReduceOutput(BaseModel):
    title: str
    summary: str

# NEW: Schema for the mode detection step
class ModeDetectionOutput(BaseModel):
    mode: Literal["meeting", "class"]


class QuizQuestion(BaseModel):
    question: str = Field(min_length=1)
    options: List[str] = Field(min_length=4, max_length=4)
    correct_index: int = Field(ge=0, le=3, strict=True)
    explanation: str = Field(min_length=1)
    option_explanations: List[str] = Field(min_length=4, max_length=4)


class QuizOutput(BaseModel):
    title: str = Field(min_length=1)
    questions: List[QuizQuestion] = Field(min_length=1, max_length=10)
