# Issue Brief for Jira

**Know the state of any ticket at a glance.** Issue Brief adds a panel to the
Jira issue view that aggregates everything you normally have to hunt for —
blockers, linked work, subtask progress — and turns it into an explainable
readiness score and a short, deterministic brief: what is stuck, why, and
what to do first.

Built on Atlassian Forge (UI Kit + a resolver function). No LLMs, no external
services, no data leaves Jira: the brief is computed from transparent rules,
so the same ticket always produces the same brief — and every point deducted
from the score names its reason.

## What the panel shows

- **Readiness score (0–100) with an itemised deduction list.** Rules:
  −12 per unresolved blocker (capped at −36); up to −20 proportional to open
  subtasks; −15 if overdue (−6 if due within 2 days); −8 if untouched for
  14+ days; −5 if unassigned. Bands: 80+ "On track", 50–79 "Needs attention",
  below 50 "At risk".
- **The brief** — plain-language lines generated from the same facts, e.g.
  "Blocked by 2 unresolved issues. Start with PROJ-123, High priority —
  clearing it unblocks this issue."
- **Blockers** — unresolved "is blocked by" issues, sorted by priority.
- **Subtask progress** — progress bar plus the remaining subtasks.
- **Linked work** — every issue link grouped by relationship ("blocks",
  "is blocked by", "relates to", …) with done/total counts.

The panel refreshes automatically when the issue changes
(`JIRA_ISSUE_CHANGED` event).

## How it works

- `manifest.yml` — declares a single `jira:issuePanel` module (UI Kit,
  `render: native`) backed by one Forge `function` resolver, and the single
  permission scope the app needs: `read:jira-work`.
- `src/index.js` — the resolver. One `asUser().requestJira` call fetches the
  issue with its subtasks and issue links embedded.
- `src/brief.js` — the brief engine. Pure functions, fully unit tested
  (`npm test`, node:test, no extra dependencies).
- `src/frontend/index.jsx` — the UI Kit panel (@forge/react).

## Develop

```bash
npm install
npm test          # unit tests for the brief engine
forge lint        # manifest + code validation
forge tunnel      # live-reload against your developer site (requires login)
```

Deployment and installation-link sharing follow the standard Forge flow
(`forge deploy --environment production`, then enable Sharing in the
Developer Console).
