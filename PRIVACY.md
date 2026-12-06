# Privacy Policy — Issue Brief for Jira

_Last updated: 2026-12-06_

Issue Brief is a Forge app that shows a readiness score and a plain-language
brief for the Jira issue you are currently viewing.

## What data the app accesses

When you open the Issue Brief panel, the app reads the currently displayed
issue — its status, priority, assignee, due date, subtasks and linked
issues — through the Jira REST API, using the single read-only scope
`read:jira-work`.

## What data the app stores

**None.** The app has no database and no storage of any kind. Issue data is
fetched at the moment you open the panel, processed in memory to compute the
score and brief, and then discarded. Nothing is written to disk, sent to any
external server, or shared with any third party. The app contains no
analytics, no tracking and no advertising.

## Personal data

Because the app stores nothing, it does not store personal data. Issue
fields that may contain personal data (such as an assignee's display name)
are only read transiently, as described above, to render the panel.

## Contact

Questions about this policy: ruisuskill@gmail.com
