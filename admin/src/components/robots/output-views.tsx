import React from 'react';
import { Badge, Box, Flex, Link, Td, Tr, Typography } from '@strapi/design-system';

import { RobotsJobRow, temporaryDownloads } from '../../../../types/robots';
import { SUPPORTED_MUX_LANGUAGES } from '../../../../types/shared-types';
import {
  asRows,
  asStrings,
  EM_DASH,
  formatDateTime,
  formatMediaRange,
  formatMediaTime,
  formatScore,
  formatSeconds,
  formatText,
} from './format';
import { Translate } from './intl';
import Note from './note';
import RobotsTable from './table';

type Outputs = Record<string, unknown>;

interface OutputView {
  /** When false, the viewer shows the raw JSON instead of an empty table. */
  hasContent: (outputs: Outputs, row: RobotsJobRow) => boolean;
  render: (outputs: Outputs, row: RobotsJobRow, t: Translate) => React.ReactElement;
}

function SimpleTable({ columns, rows }: { columns: string[]; rows: React.ReactNode[][] }) {
  return (
    <RobotsTable columns={columns} rowCount={rows.length}>
      {rows.map((cells, index) => (
        <Tr key={index}>
          {cells.map((cell, cellIndex) => (
            <Td key={cellIndex}>
              <Typography variant="omega" tag="div">
                {cell}
              </Typography>
            </Td>
          ))}
        </Tr>
      ))}
    </RobotsTable>
  );
}

function Labelled({ label, children }: React.PropsWithChildren<{ label: string }>) {
  return (
    <Box paddingBottom={4}>
      <Typography variant="sigma" textColor="neutral600" tag="p">
        {label}
      </Typography>
      <Box paddingTop={1}>{children}</Box>
    </Box>
  );
}

const Tags = ({ tags }: { tags: string[] }) => (
  <Flex gap={1} wrap="wrap">
    {tags.map((tag) => (
      <Badge key={tag}>{tag}</Badge>
    ))}
  </Flex>
);

const SUMMARIZE: OutputView = {
  hasContent: (outputs) =>
    typeof outputs.title === 'string' || typeof outputs.description === 'string' || asStrings(outputs.tags).length > 0,
  render: (outputs, _row, t) => {
    const tags = asStrings(outputs.tags);
    return (
      <>
        <AssetUpdateNotes outputs={outputs} updates={['title']} t={t} />
        {typeof outputs.title === 'string' && (
          <Labelled label={t('Robots.output.title', 'Title')}>
            <Typography variant="omega">{outputs.title}</Typography>
          </Labelled>
        )}
        {typeof outputs.description === 'string' && (
          <Labelled label={t('Robots.output.description', 'Description')}>
            <Typography variant="omega">{outputs.description}</Typography>
          </Labelled>
        )}
        {tags.length > 0 && (
          <Labelled label={t('Robots.output.tags', 'Tags')}>
            <Tags tags={tags} />
          </Labelled>
        )}
      </>
    );
  },
};

const MODERATE: OutputView = {
  hasContent: (outputs) =>
    typeof outputs.exceeds_threshold === 'boolean' ||
    Object.keys((outputs.max_scores ?? {}) as Record<string, unknown>).length > 0,
  render: (outputs, _row, t) => {
    const scores = (outputs.max_scores ?? {}) as Record<string, unknown>;
    return (
      <>
        <Box paddingBottom={4}>
          <Badge
            backgroundColor={outputs.exceeds_threshold ? 'danger100' : 'success100'}
            textColor={outputs.exceeds_threshold ? 'danger700' : 'success700'}
          >
            {outputs.exceeds_threshold
              ? t('Robots.output.exceeds', 'Exceeds a threshold')
              : t('Robots.output.within', 'Within thresholds')}
          </Badge>
        </Box>
        <SimpleTable
          columns={[t('Robots.output.category', 'Category'), t('Robots.output.highest-score', 'Highest score')]}
          rows={Object.entries(scores).map(([category, score]) => [category, formatScore(score)])}
        />
      </>
    );
  },
};

const ASK_QUESTIONS: OutputView = {
  hasContent: (outputs) => asRows(outputs.answers).length > 0,
  render: (outputs, _row, t) => (
    <SimpleTable
      columns={[
        t('Robots.output.question', 'Question'),
        t('Robots.output.answer', 'Answer'),
        t('Robots.output.time', 'Time'),
        t('Robots.output.confidence', 'Confidence'),
        t('Robots.output.reasoning', 'Reasoning'),
      ]}
      rows={asRows(outputs.answers).map((answer) => [
        formatText(answer.question),
        answer.skipped ? t('Robots.output.skipped', 'Skipped') : formatText(answer.answer),
        formatSeconds(answer.timestamp),
        formatScore(answer.confidence),
        formatText(answer.reasoning),
      ])}
    />
  ),
};

type AssetUpdateKey = 'title' | 'chapters' | 'thumbnail';

interface AssetUpdate {
  status?: unknown;
  replaced_track_ids?: unknown;
}

/** One outcome in `asset_updates`. Generate chapters reported its own as `asset_update` on Robots v0. */
function assetUpdateOf(outputs: Outputs, key: AssetUpdateKey): AssetUpdate | undefined {
  const updates = (outputs.asset_updates ?? {}) as Record<string, unknown>;
  const update = updates[key] ?? (key === 'chapters' ? outputs.asset_update : undefined);
  return update && typeof update === 'object' ? (update as AssetUpdate) : undefined;
}

/**
 * What a job wrote onto the Mux asset. Writing is best effort: a job can complete while its update
 * failed, so each outcome is shown on its own.
 */
function AssetUpdateNotes({ outputs, updates, t }: { outputs: Outputs; updates: AssetUpdateKey[]; t: Translate }) {
  const notes = updates.flatMap((key) => {
    const update = assetUpdateOf(outputs, key);
    if (!update) return [];

    const failed = update.status === 'failed';
    const messages: Record<AssetUpdateKey, [string, string]> = {
      title: [
        t('Robots.output.title-updated', "The Mux asset's title was set to the generated one."),
        t('Robots.output.title-failed', "Mux couldn't set the Mux asset's title to the generated one."),
      ],
      chapters: [
        t(
          'Robots.output.chapters-added',
          'The chapters were added to the Mux video. The player shows them in its progress bar.'
        ),
        asStrings(update.replaced_track_ids).length > 0
          ? t(
              'Robots.output.chapters-failed-replaced',
              "Mux deleted the video's chapters track but couldn't add these chapters, so the video may have no chapters now."
            )
          : t('Robots.output.chapters-failed', "Mux couldn't add these chapters to the video. They're listed below."),
      ],
      thumbnail: [
        t('Robots.output.thumbnail-updated', "The Mux asset's thumbnail was set to the best frame."),
        t('Robots.output.thumbnail-failed', "Mux couldn't set the Mux asset's thumbnail."),
      ],
    };

    return [
      <Note key={key} variant={failed ? 'warning' : 'success'}>
        {messages[key][failed ? 1 : 0]}
      </Note>,
    ];
  });

  if (notes.length === 0) return null;

  return (
    <Flex direction="column" alignItems="stretch" gap={2} paddingBottom={4}>
      {notes}
    </Flex>
  );
}

function ChaptersTable({ chapters, t }: { chapters: Array<Record<string, unknown>>; t: Translate }) {
  return (
    <SimpleTable
      columns={[t('Robots.output.start', 'Start'), t('Robots.output.title', 'Title')]}
      rows={chapters.map((chapter) => [formatSeconds(chapter.start_time), formatText(chapter.title)])}
    />
  );
}

const GENERATE_CHAPTERS: OutputView = {
  hasContent: (outputs) => asRows(outputs.chapters).length > 0,
  render: (outputs, _row, t) => (
    <>
      {assetUpdateOf(outputs, 'chapters') ? (
        <AssetUpdateNotes outputs={outputs} updates={['chapters']} t={t} />
      ) : (
        <Box paddingBottom={4}>
          <Note>
            {t(
              'Robots.output.chapters-not-added',
              "These chapters weren't added to the Mux video; they're listed below."
            )}
          </Note>
        </Box>
      )}
      <ChaptersTable chapters={asRows(outputs.chapters)} t={t} />
    </>
  ),
};

const narrative = (t: Translate, moment: Record<string, unknown>) => {
  const parts: string[] = [];
  if (typeof moment.audible_narrative === 'string' && moment.audible_narrative.trim()) {
    parts.push(`${t('Robots.output.heard', 'Heard')}: ${moment.audible_narrative.trim()}`);
  }
  if (typeof moment.visual_narrative === 'string' && moment.visual_narrative.trim()) {
    parts.push(`${t('Robots.output.seen', 'Seen')}: ${moment.visual_narrative.trim()}`);
  }
  const quote = (moment.quotable_segment as { text?: unknown } | undefined)?.text;
  if (typeof quote === 'string' && quote.trim()) parts.push(`${t('Robots.output.quote', 'Quote')}: ${quote.trim()}`);
  return parts.length > 0 ? parts.map((part) => <Box key={part}>{part}</Box>) : EM_DASH;
};

function MomentsTable({ moments, t }: { moments: Array<Record<string, unknown>>; t: Translate }) {
  return (
    <SimpleTable
      columns={[
        t('Robots.output.range', 'Range'),
        t('Robots.output.title', 'Title'),
        t('Robots.output.score', 'Score'),
        t('Robots.output.narrative', 'Narrative'),
      ]}
      rows={moments.map((moment) => [
        formatMediaRange(moment),
        formatText(moment.title),
        formatScore(moment.overall_score),
        narrative(t, moment),
      ])}
    />
  );
}

function ScenesTable({ scenes, t }: { scenes: Array<Record<string, unknown>>; t: Translate }) {
  return (
    <SimpleTable
      columns={[
        t('Robots.output.range', 'Range'),
        t('Robots.output.title', 'Title'),
        t('Robots.output.summary', 'Summary'),
      ]}
      rows={scenes.map((scene) => [
        formatMediaRange(scene),
        formatText(scene.title),
        formatText(scene.blended_narrative ?? scene.audible_narrative ?? scene.visual_narrative),
      ])}
    />
  );
}

const FIND_KEY_MOMENTS: OutputView = {
  hasContent: (outputs) => asRows(outputs.moments).length > 0,
  render: (outputs, _row, t) => <MomentsTable moments={asRows(outputs.moments)} t={t} />,
};

/** Robots v0 only: its times are milliseconds. */
const FIND_SCENES: OutputView = {
  hasContent: (outputs) => asRows(outputs.scenes).length > 0,
  render: (outputs, _row, t) => <ScenesTable scenes={asRows(outputs.scenes)} t={t} />,
};

const FIND_BEST_THUMBNAILS: OutputView = {
  hasContent: (outputs) => asRows(outputs.best_thumbnails).length > 0,
  render: (outputs, _row, t) => (
    <>
      <AssetUpdateNotes outputs={outputs} updates={['thumbnail']} t={t} />
      <SimpleTable
        columns={[
          t('Robots.output.time', 'Time'),
          t('Robots.output.score', 'Score'),
          t('Robots.output.description', 'Description'),
        ]}
        rows={asRows(outputs.best_thumbnails).map((thumbnail) => [
          formatMediaTime(thumbnail, 'time', 'timestamp_ms'),
          formatScore(thumbnail.overall),
          formatText(thumbnail.description),
        ])}
      />
    </>
  ),
};

/** A titled part of a view that says why it's empty instead of drawing an empty table. */
function Part({ label, empty, children }: React.PropsWithChildren<{ label: string; empty?: string }>) {
  return (
    <Labelled label={label}>
      {empty ? (
        <Typography variant="omega" textColor="neutral600">
          {empty}
        </Typography>
      ) : (
        children
      )}
    </Labelled>
  );
}

const ANALYZE_STRUCTURE: OutputView = {
  hasContent: (outputs) =>
    typeof outputs.title === 'string' ||
    typeof outputs.summary === 'string' ||
    ['tags', 'chapters', 'scenes', 'key_moments'].some(
      (key) => asRows(outputs[key]).length + asStrings(outputs[key]).length > 0
    ),
  render: (outputs, _row, t) => {
    const tags = asStrings(outputs.tags);
    const chapters = asRows(outputs.chapters);
    const scenes = asRows(outputs.scenes);
    const moments = asRows(outputs.key_moments);

    return (
      <>
        <AssetUpdateNotes outputs={outputs} updates={['title', 'chapters']} t={t} />
        {typeof outputs.title === 'string' && (
          <Labelled label={t('Robots.output.title', 'Title')}>
            <Typography variant="omega">{outputs.title}</Typography>
          </Labelled>
        )}
        {typeof outputs.summary === 'string' && (
          <Labelled label={t('Robots.output.summary', 'Summary')}>
            <Typography variant="omega">{outputs.summary}</Typography>
          </Labelled>
        )}
        {tags.length > 0 && (
          <Labelled label={t('Robots.output.tags', 'Tags')}>
            <Tags tags={tags} />
          </Labelled>
        )}
        <Part
          label={t('Robots.output.chapters', 'Chapters')}
          empty={
            chapters.length === 0
              ? t(
                  'Robots.output.no-chapters',
                  'No chapters. Mux only makes them when the analyzed part is at least 60 seconds long.'
                )
              : undefined
          }
        >
          <ChaptersTable chapters={chapters} t={t} />
        </Part>
        <Part
          label={t('Robots.output.scenes', 'Scenes')}
          empty={
            scenes.length === 0 ? t('Robots.output.no-scenes', 'No scenes. An audio-only video has none.') : undefined
          }
        >
          <ScenesTable scenes={scenes} t={t} />
        </Part>
        <Part
          label={t('Robots.output.key-moments', 'Key moments')}
          empty={moments.length === 0 ? t('Robots.output.no-key-moments', 'No moment qualified.') : undefined}
        >
          <MomentsTable moments={moments} t={t} />
        </Part>
      </>
    );
  },
};

const ENGAGEMENT_INSIGHTS: OutputView = {
  hasContent: (outputs) => {
    const overall = (outputs.overall_insight ?? {}) as Record<string, unknown>;
    return typeof overall.summary === 'string' || asStrings(overall.trends).length > 0;
  },
  render: (outputs) => {
    const overall = (outputs.overall_insight ?? {}) as Record<string, unknown>;
    return (
      <>
        {typeof overall.summary === 'string' && (
          <Box paddingBottom={3}>
            <Typography variant="omega">{overall.summary}</Typography>
          </Box>
        )}
        {asStrings(overall.trends).map((trend) => (
          <Box key={trend} paddingBottom={1}>
            <Typography variant="omega">• {trend}</Typography>
          </Box>
        ))}
      </>
    );
  },
};

const languageName = (code: unknown) =>
  typeof code === 'string'
    ? (SUPPORTED_MUX_LANGUAGES.find((language) => language.code === code)?.label ?? code)
    : undefined;

function downloadLabel(key: string, t: Translate) {
  switch (key) {
    case 'temporary_vtt_url':
      return t('Robots.output.download-vtt', 'Download the captions (VTT)');
    case 'temporary_srt_url':
      return t('Robots.output.download-srt', 'Download the captions (SRT)');
    case 'temporary_words_url':
      return t('Robots.output.download-words', 'Download the word timings (JSON)');
    case 'temporary_audio_url':
      return t('Robots.output.download-audio', 'Download the dubbed audio');
    default:
      return t('Robots.output.download-file', 'Download the file');
  }
}

function DownloadLinks({ downloads, t }: { downloads: ReturnType<typeof temporaryDownloads>; t: Translate }) {
  const expiresAtMs = Math.min(...downloads.map((download) => download.expiresAtMs ?? Infinity));

  return (
    <Flex direction="column" alignItems="start" gap={2}>
      {downloads.map((download) => (
        <Link key={download.key} href={download.url} isExternal>
          {downloadLabel(download.key, t)}
        </Link>
      ))}
      {Number.isFinite(expiresAtMs) && (
        <Typography variant="pi" textColor="neutral600">
          {t('Robots.output.downloads-expire', 'Mux keeps these files until {date}.', {
            date: formatDateTime(expiresAtMs),
          })}
        </Typography>
      )}
    </Flex>
  );
}

// The result is a track on the Mux video, a download link, or both, so there's always something to say.
const trackView = (audio: boolean): OutputView => ({
  hasContent: () => true,
  render: (outputs, row, t) => {
    const parameters = row.parameters ?? {};
    const allDownloads = temporaryDownloads(row);
    const nowMs = Date.now();
    const downloads = allDownloads.filter((download) => (download.expiresAtMs ?? Infinity) > nowMs);

    if (parameters.upload_to_mux === false) {
      if (downloads.length === 0) {
        return (
          <Note>
            {allDownloads.length > 0
              ? t(
                  'Robots.output.not-attached',
                  "This run didn't attach the result to the Mux video. Mux only returned a temporary download link, which has expired."
                )
              : t(
                  'Robots.output.not-attached-no-link',
                  "This run didn't attach the result to the Mux video, and Mux returned no download link."
                )}
          </Note>
        );
      }

      return (
        <Flex direction="column" alignItems="stretch" gap={3}>
          <Note>
            {t(
              'Robots.output.not-attached-download',
              "This run didn't attach the result to the Mux video. Download it before Mux's link expires."
            )}
          </Note>
          <DownloadLinks downloads={downloads} t={t} />
        </Flex>
      );
    }

    const language =
      languageName(outputs.language_code) ??
      languageName(parameters.output_language_code) ??
      languageName(parameters.to_language_code) ??
      languageName(parameters.language_code) ??
      '';
    return (
      <Flex direction="column" alignItems="stretch" gap={3}>
        <Note variant="success">
          {audio
            ? t('Robots.output.added-audio', "Added audio track {language}; pick it in the player's audio menu.", {
                language,
              })
            : t('Robots.output.added-track', 'Added track {language}; see it in the Captions tab.', { language })}
        </Note>
        {downloads.length > 0 && <DownloadLinks downloads={downloads} t={t} />}
      </Flex>
    );
  },
});

export const OUTPUT_VIEWS: Record<string, OutputView> = {
  summarize: SUMMARIZE,
  moderate: MODERATE,
  'ask-questions': ASK_QUESTIONS,
  'generate-chapters': GENERATE_CHAPTERS,
  'analyze-structure': ANALYZE_STRUCTURE,
  'find-key-moments': FIND_KEY_MOMENTS,
  'find-scenes': FIND_SCENES,
  'find-best-thumbnails': FIND_BEST_THUMBNAILS,
  'generate-engagement-insights': ENGAGEMENT_INSIGHTS,
  'generate-premium-captions': trackView(false),
  'edit-captions': trackView(false),
  'translate-captions': trackView(false),
  'translate-audio': trackView(true),
};
