'use strict';

/**
 * Issue Brief — deterministic brief engine.
 *
 * Pure functions only: given a Jira issue payload (the subset of fields the
 * resolver requests) and the current time, compute
 *   - an explainable readiness score (0-100) with an itemised deduction list,
 *   - the unresolved blocker list,
 *   - linked-work groups with status counts,
 *   - subtask progress,
 *   - plain-language brief lines.
 *
 * No network, no LLM, no randomness: the same input always yields the same
 * brief, and every deducted point names its reason. This module is unit
 * tested with node's built-in test runner (see test/brief.test.cjs).
 */

const PRIORITY_RANK = { Highest: 0, High: 1, Medium: 2, Low: 3, Lowest: 4 };
const UNKNOWN_PRIORITY_RANK = 5;

const DAY_MS = 24 * 60 * 60 * 1000;

function priorityRank(name) {
  return Object.prototype.hasOwnProperty.call(PRIORITY_RANK, name)
    ? PRIORITY_RANK[name]
    : UNKNOWN_PRIORITY_RANK;
}

function isDone(fieldsHolder) {
  const status = fieldsHolder && fieldsHolder.fields && fieldsHolder.fields.status;
  const category = status && status.statusCategory;
  return Boolean(category && category.key === 'done');
}

function summariseLinkedIssue(issue) {
  const fields = issue.fields || {};
  return {
    key: issue.key,
    summary: fields.summary || '',
    statusName: fields.status ? fields.status.name : 'Unknown',
    done: isDone(issue),
    priorityName: fields.priority ? fields.priority.name : null,
    priorityRank: priorityRank(fields.priority && fields.priority.name),
  };
}

function byPriorityThenKey(a, b) {
  if (a.priorityRank !== b.priorityRank) return a.priorityRank - b.priorityRank;
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

/** Parse an issue link list into per-relation groups plus the blocker list. */
function analyseLinks(issuelinks) {
  const groupsByRelation = new Map();
  const blockers = [];

  for (const link of issuelinks || []) {
    if (!link || !link.type) continue;
    const outward = Boolean(link.outwardIssue);
    const other = link.outwardIssue || link.inwardIssue;
    if (!other) continue;
    // For an outward link the type's "outward" text describes this issue's
    // relation to the other one (e.g. "blocks"); for an inward link the
    // "inward" text does (e.g. "is blocked by").
    const relation = outward ? link.type.outward : link.type.inward;
    const item = summariseLinkedIssue(other);

    if (!groupsByRelation.has(relation)) {
      groupsByRelation.set(relation, { relation, total: 0, done: 0, open: 0, items: [] });
    }
    const group = groupsByRelation.get(relation);
    group.total += 1;
    group.done += item.done ? 1 : 0;
    group.open += item.done ? 0 : 1;
    group.items.push(item);

    if (relation === 'is blocked by' && !item.done) {
      blockers.push(item);
    }
  }

  const linkGroups = Array.from(groupsByRelation.values())
    .map((group) => ({ ...group, items: group.items.sort(byPriorityThenKey) }))
    .sort((a, b) => (a.relation < b.relation ? -1 : a.relation > b.relation ? 1 : 0));

  blockers.sort(byPriorityThenKey);
  return { linkGroups, blockers };
}

function analyseSubtasks(subtasks) {
  const items = (subtasks || []).map((sub) => {
    const item = summariseLinkedIssue(sub);
    return item;
  });
  const done = items.filter((item) => item.done).length;
  const remaining = items.filter((item) => !item.done).sort(byPriorityThenKey);
  return { total: items.length, done, remaining };
}

function startOfUtcDay(date) {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/** Whole days from `now` until the due date; negative when overdue. */
function dueInDays(dueDateString, now) {
  if (!dueDateString) return null;
  const due = Date.parse(`${dueDateString}T00:00:00Z`);
  if (Number.isNaN(due)) return null;
  return Math.round((due - startOfUtcDay(now)) / DAY_MS);
}

function daysSince(isoString, now) {
  if (!isoString) return null;
  const then = Date.parse(isoString);
  if (Number.isNaN(then)) return null;
  return Math.max(0, Math.floor((now.getTime() - then) / DAY_MS));
}

function plural(n, noun) {
  return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

/**
 * Build the full brief for one Jira issue.
 * @param {object} issue  Jira REST issue payload with the fields the resolver requests.
 * @param {Date}   now    Current time (injected for testability).
 */
function buildBrief(issue, now) {
  const fields = (issue && issue.fields) || {};
  const { linkGroups, blockers } = analyseLinks(fields.issuelinks);
  const subtasks = analyseSubtasks(fields.subtasks);

  const due = dueInDays(fields.duedate, now);
  const overdueDays = due !== null && due < 0 ? -due : 0;
  const staleDays = daysSince(fields.updated, now);

  // --- Explainable readiness score -------------------------------------
  const deductions = [];

  if (blockers.length > 0) {
    deductions.push({
      points: Math.min(36, 12 * blockers.length),
      reason: `${plural(blockers.length, 'unresolved blocker')}`,
    });
  }
  if (subtasks.total > 0 && subtasks.remaining.length > 0) {
    deductions.push({
      points: Math.round((20 * subtasks.remaining.length) / subtasks.total),
      reason: `${subtasks.remaining.length} of ${subtasks.total} subtasks still open`,
    });
  }
  if (overdueDays > 0) {
    deductions.push({ points: 15, reason: `Overdue by ${plural(overdueDays, 'day')}` });
  } else if (due !== null && due <= 2) {
    deductions.push({ points: 6, reason: due === 0 ? 'Due today' : `Due in ${plural(due, 'day')}` });
  }
  if (staleDays !== null && staleDays >= 14) {
    deductions.push({ points: 8, reason: `No updates for ${plural(staleDays, 'day')}` });
  }
  if (!fields.assignee) {
    deductions.push({ points: 5, reason: 'No assignee' });
  }

  const totalDeducted = deductions.reduce((sum, d) => sum + d.points, 0);
  const score = Math.max(0, Math.min(100, 100 - totalDeducted));
  const band = score >= 80 ? 'On track' : score >= 50 ? 'Needs attention' : 'At risk';

  // --- Deterministic brief lines ---------------------------------------
  const brief = [];

  if (blockers.length > 0) {
    const first = blockers[0];
    const priorityText = first.priorityName ? `, ${first.priorityName} priority` : '';
    brief.push(
      `Blocked by ${plural(blockers.length, 'unresolved issue')}. ` +
        `Start with ${first.key}${priorityText} — clearing it unblocks this issue.`
    );
  }
  if (overdueDays > 0) {
    brief.push(`This issue is overdue by ${plural(overdueDays, 'day')} (due ${fields.duedate}).`);
  } else if (due !== null && due <= 2) {
    brief.push(
      due === 0
        ? `This issue is due today (${fields.duedate}).`
        : `Due in ${plural(due, 'day')} (${fields.duedate}) — plan the finish now.`
    );
  }
  if (subtasks.total > 0 && subtasks.remaining.length > 0) {
    brief.push(
      `${subtasks.remaining.length} of ${subtasks.total} subtasks are still open; ` +
        `${subtasks.remaining[0].key} is the highest-priority one remaining.`
    );
  }
  if (staleDays !== null && staleDays >= 14) {
    brief.push(`No updates for ${plural(staleDays, 'day')} — worth a status check-in.`);
  }
  if (!fields.assignee) {
    brief.push('Nobody is assigned to this issue.');
  }
  if (brief.length === 0) {
    brief.push(
      'All clear: no unresolved blockers, nothing overdue, and subtasks are complete. ' +
        'This issue is ready to move forward.'
    );
  }

  return {
    issueKey: issue.key,
    summary: fields.summary || '',
    statusName: fields.status ? fields.status.name : 'Unknown',
    priorityName: fields.priority ? fields.priority.name : null,
    assigneeName: fields.assignee ? fields.assignee.displayName : null,
    dueDate: fields.duedate || null,
    overdueDays,
    dueInDays: due,
    daysSinceUpdate: staleDays,
    score,
    band,
    deductions,
    blockers,
    linkGroups,
    subtasks,
    brief,
  };
}


/**
 * Shape a brief for the Rovo MCP tool result: the same facts the panel
 * shows, as a compact JSON-friendly object plus a plain-language summary
 * an agent can relay verbatim. Pure and deterministic, like buildBrief.
 */
function summariseBrief(brief) {
  const deductionText = brief.deductions.length
    ? brief.deductions.map((d) => `-${d.points} ${d.reason}`).join('; ')
    : 'no deductions';
  const summaryText =
    `${brief.issueKey} "${brief.summary}" is ${brief.statusName}. ` +
    `Readiness ${brief.score}/100 (${brief.band}; ${deductionText}). ` +
    brief.brief.join(' ');
  return {
    issueKey: brief.issueKey,
    summary: brief.summary,
    status: brief.statusName,
    priority: brief.priorityName,
    assignee: brief.assigneeName,
    dueDate: brief.dueDate,
    readinessScore: brief.score,
    band: brief.band,
    deductions: brief.deductions,
    unresolvedBlockers: brief.blockers.map((b) => ({
      key: b.key,
      summary: b.summary,
      status: b.statusName,
      priority: b.priorityName,
    })),
    subtasks: {
      total: brief.subtasks.total,
      done: brief.subtasks.done,
      remaining: brief.subtasks.remaining.map((s) => s.key),
    },
    brief: brief.brief,
    summaryText,
  };
}

module.exports = { buildBrief, summariseBrief, analyseLinks, analyseSubtasks, priorityRank };
