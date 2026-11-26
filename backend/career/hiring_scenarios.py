"""Role-aware practice scenarios reviewed against 2026 hiring research.

These are original practice scenarios. The target job description and available
company sources determine relevance and take priority over market examples.
"""

import re

REVIEWED_ON = "2026-11-26"
CODERPAD = "https://coderpad.io/survey-reports/coderpad-state-of-tech-hiring-2026/"
HACKERRANK = "https://embed.hackerrank.com/release/fall-2026"
LINKEDIN = "https://news.linkedin.com/2026/linkedin-data-shows-where-opportunity-is-emerging-as-work-changes"

ROLE_SCENARIOS = (
    (
        r"\b(front[ -]?end|back[ -]?end|full[ -]?stack|software|developer|platform|devops|sre|qa)\b",
        "Software engineering",
        (("technical", "Any level", HACKERRANK), ("technical", "Mid to senior", CODERPAD), ("system_design", "Mid to senior", CODERPAD)),
        (
            "Review an AI-assisted change in an existing codebase. Explain what you verify yourself, "
            "which edge cases you test, and what evidence you need before shipping.",
            "A service gets slower after a release while error rates stay flat. Walk through diagnosis, "
            "rollback criteria, and how you would verify recovery.",
            "Design a feature under a latency or cost budget. Defend one trade-off and describe how "
            "you would test the design under changing load.",
        ),
    ),
    (
        r"\b(data|analytics|analyst|ml|llm|machine learning|ai engineer|applied ai|scientist)\b",
        "Data and AI",
        (("system_design", "Mid to senior", LINKEDIN), ("technical", "Any level", CODERPAD)),
        (
            "An AI or analytics feature looks good on average but fails for a small user segment. "
            "Describe how you would find and measure the gap, set a launch threshold, and monitor it.",
            "A dashboard metric changes after a pipeline update. Explain how you would distinguish "
            "a real behavior change from delayed data, a definition change, or duplicate events.",
        ),
    ),
    (
        r"\b(product|design|marketing|project|operations|customer success)\b",
        "Product and operations",
        (("hiring_manager", "Mid to senior", LINKEDIN), ("behavioral", "Any level", LINKEDIN)),
        (
            "A team wants an AI assistant to speed up a workflow. Identify the user problem, propose "
            "a small pilot, choose one success metric and one quality guardrail, and explain when you would stop.",
            "Two stakeholders disagree on what to ship before a deadline. Explain the evidence you "
            "would gather, the trade-off you would make, and how you would communicate it.",
        ),
    ),
)

GENERAL_SCENARIO = (
    "Describe a decision you made with incomplete information. What did you own, how did you "
    "check the assumptions, and what result changed your approach?"
)


def hiring_scenarios(role_context: str) -> list[dict[str, str]]:
    scenarios = [
        {
            "question": question, "role": role, "round": round_type, "level": level,
            "source": source, "reviewed_on": REVIEWED_ON,
        }
        for pattern, role, metadata, examples in ROLE_SCENARIOS
        if re.search(pattern, role_context, re.IGNORECASE)
        for (round_type, level, source), question in zip(metadata, examples, strict=True)
    ]
    return scenarios + [{
        "question": GENERAL_SCENARIO, "role": "Cross-role", "round": "behavioral",
        "level": "Any level", "source": LINKEDIN, "reviewed_on": REVIEWED_ON,
    }]


def hiring_scenario_guidance(role_context: str) -> str:
    scenarios = hiring_scenarios(role_context)
    return (
        "2026 market practice scenarios (original examples, not employer-specific hiring claims). "
        "Use one or two only when they fit the job description and seniority. Keep the rest grounded "
        "in the role and resume. Ask for reasoning, observable evidence, and one specific follow-up. "
        "Never imply the employer asks these questions or permits AI in its real interviews.\n"
        + "\n".join(f"- [{scenario['round']}, {scenario['level']}] {scenario['question']}" for scenario in scenarios)
        + "\n"
    )
