"""Opening prompts and assessment criteria for mock interview rounds."""

from typing import Literal

InterviewRound = Literal["mixed", "recruiter", "behavioral", "technical", "system_design", "hiring_manager"]

ROUNDS: dict[InterviewRound, tuple[str, str]] = {
    "mixed": ("Tell me about yourself.", "Balance role fit, project depth, and communication."),
    "recruiter": (
        "Give me a brief overview of your background and why this role interests you.",
        "Cover motivation and role fit early. Probe relevant experience, career trajectory, "
        "and how clearly the candidate explains their work. Do not request protected personal information.",
    ),
    "behavioral": (
        "Tell me about a time you had to deliver an important result with incomplete information.",
        "Spend time on one story before switching topics. Probe the candidate's own actions, "
        "stakeholder trade-offs, measurable results, and reflection.",
    ),
    "technical": (
        "Walk me through a technically challenging project you worked on and what you personally built.",
        "Start from the candidate's implementation. Probe technical correctness, edge cases, "
        "debugging and verification, then move to a role-relevant practical problem.",
    ),
    "system_design": (
        "Pick a system relevant to this role. What would you clarify before proposing a design?",
        "Progress through requirements, architecture, and a trade-off or failure mode. Probe "
        "assumptions, reliability, and observability. Keep the scope appropriate to seniority.",
    ),
    "hiring_manager": (
        "Which piece of work best shows the impact you could have in this role?",
        "Probe ownership, measurable impact, prioritization, and collaboration. Ask how the "
        "candidate adapts decisions when evidence changes.",
    ),
}

ROUND_SCORE_AREAS: dict[InterviewRound, str] = {
    "mixed": "communication, structure, depth, behavioral_star, technical_accuracy, confidence",
    "recruiter": "communication, role_fit, motivation, relevant_experience",
    "behavioral": "structure, ownership, stakeholder_judgment, measurable_outcome, reflection",
    "technical": "technical_accuracy, debugging, verification, depth, communication",
    "system_design": "requirements, architecture, trade_offs, reliability, observability",
    "hiring_manager": "ownership, prioritization, collaboration, measurable_impact, judgment",
}
