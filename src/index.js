import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import briefModule from './brief';

const { buildBrief } = briefModule;

const resolver = new Resolver();

/**
 * Fetch everything the brief needs with a single Jira REST call
 * (summary/status/priority/dates/assignee plus the embedded subtask and
 * issue-link collections), then hand the payload to the deterministic
 * brief engine in ./brief.js.
 */
resolver.define('getIssueBrief', async (req) => {
  const issueKey = req.context.extension.issue.key;

  const response = await api
    .asUser()
    .requestJira(
      route`/rest/api/3/issue/${issueKey}?fields=summary,status,priority,duedate,assignee,updated,subtasks,issuelinks`,
      { headers: { Accept: 'application/json' } }
    );

  if (!response.ok) {
    const body = await response.text();
    throw new Error(
      `Could not load ${issueKey} from Jira (HTTP ${response.status}): ${body.slice(0, 200)}`
    );
  }

  const issue = await response.json();
  return buildBrief(issue, new Date());
});

export const handler = resolver.getDefinitions();
