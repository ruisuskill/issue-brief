import api, { route } from '@forge/api';
import briefModule from './brief';

const { buildBrief, summariseBrief } = briefModule;

/**
 * Rovo MCP tool: "Get issue brief".
 *
 * Backs the `get-issue-brief` action exposed by the `rovo:mcp` module in
 * manifest.yml, so custom agents in Rovo Studio (and external MCP clients
 * a site admin enables) can ask for any ticket's readiness picture.
 *
 * It reuses exactly the panel's path: one Jira REST call as the invoking
 * user (scope read:jira-work, no new permissions) into the deterministic
 * brief engine. No LLM is called anywhere in this app.
 */
export async function getIssueBriefTool(payload) {
  const rawKey = payload && typeof payload.issueKey === 'string' ? payload.issueKey : '';
  const issueKey = rawKey.trim().toUpperCase();

  if (!/^[A-Z][A-Z0-9_]*-[0-9]+$/.test(issueKey)) {
    return {
      error:
        `"${rawKey}" does not look like a Jira issue key. ` +
        'Pass a key like DEMO-2.',
    };
  }

  const response = await api
    .asUser()
    .requestJira(
      route`/rest/api/3/issue/${issueKey}?fields=summary,status,priority,duedate,assignee,updated,subtasks,issuelinks`,
      { headers: { Accept: 'application/json' } }
    );

  if (!response.ok) {
    return {
      error:
        `Could not load ${issueKey} from Jira (HTTP ${response.status}). ` +
        'The issue may not exist, or the invoking user may not have access to it.',
    };
  }

  const issue = await response.json();
  return summariseBrief(buildBrief(issue, new Date()));
}
