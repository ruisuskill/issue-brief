'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildBrief } = require('../src/brief');

function status(name, categoryKey) {
  return { name, statusCategory: { key: categoryKey } };
}

function linkedIssue(key, summary, statusName, categoryKey, priorityName) {
  return {
    key,
    fields: {
      summary,
      status: status(statusName, categoryKey),
      priority: priorityName ? { name: priorityName } : undefined,
    },
  };
}

const NOW = new Date('2026-12-06T12:00:00Z');

test('blocked, overdue, stale, unassigned issue scores 53 with itemised deductions', () => {
  const issue = {
    key: 'PROJ-10',
    fields: {
      summary: 'Ship the thing',
      status: status('In Progress', 'indeterminate'),
      priority: { name: 'High' },
      duedate: '2026-12-05', // yesterday relative to NOW
      assignee: null,
      updated: '2026-11-16T12:00:00.000+0000', // 20 days before NOW
      subtasks: [
        linkedIssue('PROJ-11', 'Sub A', 'Done', 'done', 'Medium'),
        linkedIssue('PROJ-12', 'Sub B', 'Done', 'done', 'Medium'),
        linkedIssue('PROJ-13', 'Sub C', 'To Do', 'new', 'High'),
      ],
      issuelinks: [
        {
          type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
          inwardIssue: linkedIssue('PROJ-1', 'Blocker open', 'In Progress', 'indeterminate', 'High'),
        },
        {
          type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
          inwardIssue: linkedIssue('PROJ-2', 'Blocker done', 'Done', 'done', 'Highest'),
        },
        {
          type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
          outwardIssue: linkedIssue('PROJ-20', 'Thing I block', 'To Do', 'new', 'Low'),
        },
      ],
    },
  };

  const brief = buildBrief(issue, NOW);

  // Only PROJ-1 is an unresolved blocker.
  assert.equal(brief.blockers.length, 1);
  assert.equal(brief.blockers[0].key, 'PROJ-1');

  // Score: 100 - 12 (1 blocker) - 7 (1/3 subtasks open, rounded) - 15 (overdue)
  //        - 8 (stale 20d) - 5 (no assignee) = 53.
  assert.equal(brief.score, 53);
  assert.equal(brief.band, 'Needs attention');
  assert.deepEqual(
    brief.deductions.map((d) => d.points),
    [12, 7, 15, 8, 5]
  );

  // Linked work grouped by relation, done counts correct.
  const blockedBy = brief.linkGroups.find((g) => g.relation === 'is blocked by');
  assert.equal(blockedBy.total, 2);
  assert.equal(blockedBy.done, 1);
  const blocks = brief.linkGroups.find((g) => g.relation === 'blocks');
  assert.equal(blocks.total, 1);

  // Subtask roll-up.
  assert.equal(brief.subtasks.total, 3);
  assert.equal(brief.subtasks.done, 2);
  assert.equal(brief.subtasks.remaining[0].key, 'PROJ-13');

  // Brief lines lead with the blocker and name the issue to start with.
  assert.match(brief.brief[0], /Blocked by 1 unresolved issue/);
  assert.match(brief.brief[0], /PROJ-1/);
  assert.ok(brief.brief.some((line) => /overdue by 1 day/.test(line)));
});

test('clean issue scores 100 and gets the all-clear line', () => {
  const issue = {
    key: 'PROJ-99',
    fields: {
      summary: 'Tidy task',
      status: status('In Progress', 'indeterminate'),
      priority: { name: 'Medium' },
      duedate: null,
      assignee: { displayName: 'Ada' },
      updated: '2026-12-06T08:00:00.000+0000',
      subtasks: [],
      issuelinks: [],
    },
  };

  const brief = buildBrief(issue, NOW);
  assert.equal(brief.score, 100);
  assert.equal(brief.band, 'On track');
  assert.equal(brief.deductions.length, 0);
  assert.equal(brief.brief.length, 1);
  assert.match(brief.brief[0], /All clear/);
});

test('blocker deduction is capped at 36 points', () => {
  const blockers = Array.from({ length: 5 }, (_, i) => ({
    type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
    inwardIssue: linkedIssue(`PROJ-${i + 1}`, `Blocker ${i}`, 'To Do', 'new', 'Medium'),
  }));
  const issue = {
    key: 'PROJ-50',
    fields: {
      summary: 'Very blocked',
      status: status('To Do', 'new'),
      priority: { name: 'Medium' },
      duedate: null,
      assignee: { displayName: 'Bo' },
      updated: '2026-12-06T08:00:00.000+0000',
      subtasks: [],
      issuelinks: blockers,
    },
  };

  const brief = buildBrief(issue, NOW);
  assert.equal(brief.blockers.length, 5);
  assert.equal(brief.deductions[0].points, 36);
  assert.equal(brief.score, 64);
});

test('blockers are ordered by priority, then key', () => {
  const issue = {
    key: 'PROJ-60',
    fields: {
      summary: 'Ordering check',
      status: status('To Do', 'new'),
      priority: { name: 'Low' },
      duedate: null,
      assignee: { displayName: 'Cy' },
      updated: '2026-12-06T08:00:00.000+0000',
      subtasks: [],
      issuelinks: [
        {
          type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
          inwardIssue: linkedIssue('PROJ-9', 'Low one', 'To Do', 'new', 'Low'),
        },
        {
          type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
          inwardIssue: linkedIssue('PROJ-8', 'High one', 'To Do', 'new', 'High'),
        },
      ],
    },
  };

  const brief = buildBrief(issue, NOW);
  assert.deepEqual(
    brief.blockers.map((b) => b.key),
    ['PROJ-8', 'PROJ-9']
  );
  assert.match(brief.brief[0], /PROJ-8/);
});

const { summariseBrief } = require('../src/brief');

test('summariseBrief shapes the MCP tool result with a relayable summary', () => {
  const issue = {
    key: 'PROJ-10',
    fields: {
      summary: 'Ship the thing',
      status: status('In Progress', 'indeterminate'),
      priority: { name: 'High' },
      duedate: '2026-12-05',
      assignee: null,
      updated: '2026-12-06T08:00:00.000+0000',
      subtasks: [linkedIssue('PROJ-13', 'Sub C', 'To Do', 'new', 'High')],
      issuelinks: [
        {
          type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
          inwardIssue: linkedIssue('PROJ-1', 'Blocker open', 'In Progress', 'indeterminate', 'High'),
        },
      ],
    },
  };

  const result = summariseBrief(buildBrief(issue, NOW));

  assert.equal(result.issueKey, 'PROJ-10');
  assert.equal(result.unresolvedBlockers.length, 1);
  assert.equal(result.unresolvedBlockers[0].key, 'PROJ-1');
  assert.deepEqual(result.subtasks, { total: 1, done: 0, remaining: ['PROJ-13'] });
  assert.match(result.summaryText, /PROJ-10 "Ship the thing" is In Progress\./);
  assert.match(result.summaryText, /Readiness \d+\/100/);
  assert.match(result.summaryText, /Start with PROJ-1/);
});
