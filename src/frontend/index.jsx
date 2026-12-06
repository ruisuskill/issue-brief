import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Heading,
  Inline,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Spinner,
  Stack,
  Strong,
  Text,
} from '@forge/react';
import { events, invoke } from '@forge/bridge';

const MAX_ITEMS_PER_GROUP = 10;

function bandAppearance(band) {
  if (band === 'On track') return 'success';
  if (band === 'Needs attention') return 'moved';
  return 'removed';
}

function statusAppearance(item) {
  return item.done ? 'success' : 'inprogress';
}

function IssueLine({ item }) {
  return (
    <Inline space="space.100" alignBlock="center">
      <Lozenge appearance={statusAppearance(item)}>{item.statusName}</Lozenge>
      <Text>
        {item.key} — {item.summary}
        {item.priorityName ? ` (${item.priorityName})` : ''}
      </Text>
    </Inline>
  );
}

function App() {
  const [brief, setBrief] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    invoke('getIssueBrief')
      .then((data) => {
        setBrief(data);
        setError(null);
      })
      .catch((err) => setError(err.message || 'Failed to load the brief.'));
  }, []);

  useEffect(() => {
    load();
    // Keep the panel fresh when the issue changes underneath it.
    const subscription = events.on('JIRA_ISSUE_CHANGED', load);
    return () => {
      Promise.resolve(subscription).then((sub) => {
        if (sub && typeof sub.unsubscribe === 'function') sub.unsubscribe();
      });
    };
  }, [load]);

  if (error) {
    return (
      <SectionMessage title="Issue Brief could not load this issue" appearance="error">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }

  if (!brief) {
    return (
      <Box>
        <Inline space="space.100" alignBlock="center">
          <Spinner />
          <Text>Building the brief…</Text>
        </Inline>
      </Box>
    );
  }

  const subtaskRatio =
    brief.subtasks.total > 0 ? brief.subtasks.done / brief.subtasks.total : 0;

  return (
    <Stack space="space.300">
      {/* Readiness score */}
      <Box>
        <Stack space="space.100">
          <Inline space="space.200" alignBlock="center">
            <Heading as="h2">Readiness: {brief.score}/100</Heading>
            <Lozenge appearance={bandAppearance(brief.band)} isBold>
              {brief.band}
            </Lozenge>
          </Inline>
          <ProgressBar
            value={brief.score / 100}
            appearance={brief.band === 'At risk' ? 'danger' : 'success'}
            ariaLabel={`Readiness score ${brief.score} out of 100`}
          />
          {brief.deductions.length > 0 ? (
            <Stack space="space.050">
              {brief.deductions.map((d, i) => (
                <Text key={i}>
                  −{d.points} · {d.reason}
                </Text>
              ))}
            </Stack>
          ) : (
            <Text>Full marks — nothing is dragging this issue down.</Text>
          )}
        </Stack>
      </Box>

      {/* The brief itself */}
      <SectionMessage
        title="The brief"
        appearance={brief.blockers.length > 0 ? 'warning' : 'information'}
      >
        <Stack space="space.050">
          {brief.brief.map((line, i) => (
            <Text key={i}>{line}</Text>
          ))}
        </Stack>
      </SectionMessage>

      {/* Blockers */}
      {brief.blockers.length > 0 && (
        <Box>
          <Stack space="space.100">
            <Heading as="h3">Blockers ({brief.blockers.length} unresolved)</Heading>
            {brief.blockers.map((item) => (
              <IssueLine key={item.key} item={item} />
            ))}
          </Stack>
        </Box>
      )}

      {/* Subtasks */}
      <Box>
        <Stack space="space.100">
          <Heading as="h3">
            Subtasks — {brief.subtasks.done} of {brief.subtasks.total} done
          </Heading>
          {brief.subtasks.total > 0 ? (
            <>
              <ProgressBar
                value={subtaskRatio}
                appearance="success"
                ariaLabel={`${brief.subtasks.done} of ${brief.subtasks.total} subtasks done`}
              />
              {brief.subtasks.remaining.map((item) => (
                <IssueLine key={item.key} item={item} />
              ))}
              {brief.subtasks.remaining.length === 0 && (
                <Text>All subtasks are complete.</Text>
              )}
            </>
          ) : (
            <Text>This issue has no subtasks.</Text>
          )}
        </Stack>
      </Box>

      {/* All linked work, grouped by relationship */}
      <Box>
        <Stack space="space.200">
          <Heading as="h3">Linked work</Heading>
          {brief.linkGroups.length === 0 && <Text>No linked issues.</Text>}
          {brief.linkGroups.map((group) => (
            <Stack key={group.relation} space="space.100">
              <Text>
                <Strong>
                  {group.relation}: {group.done} of {group.total} done
                </Strong>
              </Text>
              {group.items.slice(0, MAX_ITEMS_PER_GROUP).map((item) => (
                <IssueLine key={item.key} item={item} />
              ))}
              {group.items.length > MAX_ITEMS_PER_GROUP && (
                <Text>…and {group.items.length - MAX_ITEMS_PER_GROUP} more.</Text>
              )}
            </Stack>
          ))}
        </Stack>
      </Box>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
