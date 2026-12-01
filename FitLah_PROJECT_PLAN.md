# FitLah — Project Plan & Decision Log

**Competition:** ILMUcode: Jom Bina 2026  
**Team:** Hackathon Noobies  
**Planning started:** 1 December 2026  
**Status:** Planning in progress; implementation workflow not yet finalised.

## 1. Project objective

Build FitLah, a new conversational nutrition and fitness tracking product inspired by ClawFit. Aim for first place in the hackathon while creating a reliable product that remains useful for everyday personal use after the competition.

## 2. Agreed decisions

| Decision | Agreed direction |
| --- | --- |
| Product name | FitLah (formerly planned as ClawFit 2.0). |
| Product foundation | Use ClawFit as a proof of concept and a source of lessons, not as the implementation base. |
| Codebase | Create a fresh GitHub repository and rebuild from scratch. Do not fork, rework or copy the existing ClawFit codebase. |
| Primary development tool | Google Antigravity, chosen for familiarity, engineering workflows and debugging capabilities. |
| Planning workspace | Use this ChatGPT Project for planning, requirements, architectural decisions and competition strategy. |
| Development workspace | Create a dedicated Antigravity project with project instructions once the workflow and scope are agreed. |
| Product philosophy | Prioritise reliability, practical usefulness and long-term maintainability over feature count. |
| Competition goal | Aim for first place; prioritise the official judging criteria throughout development. |

## 3. Official judging criteria

| Criterion | Weight |
| --- | ---: |
| Working product | 40% |
| Real-world usefulness | 30% |
| Creativity | 20% |
| Demo and presentation | 10% |

Source: YTL AI Labs Discord judging announcement, 1 December 2026; competition T&Cs section 10 as referenced in that announcement.

The product must be live, functional and genuinely used. The first two criteria account for 70% of the score.

## 4. Submission requirements

Deadline: **8 December 2026, 12:00 PM Malaysia time (MYT).**

- Live link to the working product, accessible to judges for playtesting.
- GitHub repository with commits made between 1 and 7 December 2026.
- Two-minute demo video.
- One line identifying the real user, with genuine evidence of usage (screenshot, quote or photo, with permission).
- One submission per team.

Official competition page: https://hackathon.ilmu.ai/competitions/2

Judging: 9–14 December. Top 10 announced: 15 December. Finals: January 2027, exact date to be confirmed.

## 5. Existing ClawFit: lessons for FitLah

The original ClawFit and its interim engineering audit are references for requirements and known failure modes only. Do not reuse its implementation or present its prior user activity as evidence of FitLah usage.

- Avoid ambiguous household meal-recipient detection; make identity and intent explicit.
- Enforce predictable model-call limits and bounded retries.
- Align image validation and payload limits across all layers.
- Handle multiple photos and messaging events reliably.
- Propagate correlation IDs for end-to-end debugging.
- Handle timezones and date boundaries correctly.
- Keep documentation aligned with implementation and deployment.
- Use reliable, isolated automated tests and distinguish environment failures from application defects.

The original audit was interim, not a complete independent verification.

## 6. Proposed directions — not yet finalised

- Retain the core concept of conversational meal and workout logging, nutritional estimation, user confirmation/correction and a personal dashboard.
- Consider multi-user support, local cuisine recognition, confidence/uncertainty reporting and improved onboarding based on user needs and available time.
- Evaluate ILMU APIs for runtime AI calls, including vision and structured output, before selecting a provider. Check accuracy, latency, cost, limits and privacy. Do not assume coding tokens can be used for runtime inference.
- Consider Railway or another suitable hosting provider for a judge-accessible deployment.
- Validate actual user needs early and gather new usage evidence from FitLah during the competition.

## 7. Competition compliance — unresolved

The organisers say to build with ILMUcode. The materials reviewed so far do not establish whether exclusive use is required, whether Antigravity may be the primary coding assistant, whether runtime use of ILMU APIs satisfies the requirement, or whether rebuilding a previously developed concept is eligible. Confirm against the full T&Cs or obtain organiser clarification. A fresh repository alone does not establish eligibility. Disclose the original concept and tooling accurately; never misrepresent prior work or AI usage.

## 8. Workflow to agree next

1. Define the target user, pain point and measurable success criteria.
2. Agree on MVP scope and features to defer.
3. Choose architecture, technology stack, runtime AI provider and deployment plan.
4. Define ChatGPT and Antigravity responsibilities, project instructions, engineering standards and handoff process.
5. Agree on Git workflow, task breakdown, testing, security, release gates and teammate responsibilities.
6. Create the fresh repository and dedicated Antigravity workspace.
7. Build, deploy, test with real users, iterate and prepare submission evidence.

## 9. Open decisions

- Target user(s) and validated requirements.
- Exact MVP feature list and differentiating feature.
- Messaging platform/integration, frontend, backend, database and authentication.
- Runtime model/provider and fallback strategy.
- Hosting and ongoing operating costs.
- Engineering workflow, project instructions and division of work.
- Competition eligibility clarification.

Update this decision log as agreements are made. Keep proposed ideas separate from confirmed decisions.
