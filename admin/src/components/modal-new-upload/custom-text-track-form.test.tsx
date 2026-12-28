import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntlProvider } from 'react-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { MuxAsset } from '../../../../server/src/content-types/mux-asset/types';
import CustomTextTrackForm from './custom-text-track-form';

type DownloadClick = (event: Pick<React.MouseEvent<HTMLButtonElement>, 'preventDefault'>) => Promise<void>;

const { recordDownloadButton, signVideo } = vi.hoisted(() => ({
  recordDownloadButton: vi.fn<(onClick: DownloadClick) => void>(),
  signVideo: vi.fn<(asset: MuxAsset) => Promise<string>>(),
}));

vi.mock('@strapi/design-system', () => {
  const PassThrough = ({ children }: React.PropsWithChildren) => children;
  return {
    Box: PassThrough,
    Button: PassThrough,
    Card: PassThrough,
    CardBody: PassThrough,
    CardContent: PassThrough,
    Checkbox: PassThrough,
    Combobox: PassThrough,
    ComboboxOption: PassThrough,
    Field: { Root: PassThrough, Label: PassThrough, Error: PassThrough },
    Grid: { Root: PassThrough, Item: PassThrough },
    IconButton: ({ label, onClick }: { label: string; onClick: DownloadClick }) => {
      if (label === 'Download') recordDownloadButton(onClick);
      return null;
    },
    Typography: PassThrough,
  };
});
vi.mock('@strapi/icons', () => ({ Download: () => null, Pencil: () => null, Plus: () => null, Trash: () => null }));
vi.mock('../file-input', () => ({ FileInput: () => null }));
vi.mock('../signed-tokens-provider', () => ({ useSignedTokens: () => ({ video: signVideo }) }));

const downloadUrl = 'https://stream.mux.com/play_1/text/track_1.vtt';

async function downloadCaption(signed: boolean) {
  const muxAsset = { playback_id: 'play_1', signed } as MuxAsset;
  renderToStaticMarkup(
    <IntlProvider locale="en">
      <CustomTextTrackForm
        muxAsset={muxAsset}
        custom_text_tracks={[
          { language_code: 'en', stored_track: { id: 'track_1', type: 'text', text_type: 'subtitles' } },
        ]}
        modifyCustomTextTracks={vi.fn()}
      />
    </IntlProvider>
  );

  const handler = recordDownloadButton.mock.lastCall?.[0];
  assert.ok(handler, 'Expected a caption download button');
  const anchor = { setAttribute: vi.fn(), click: vi.fn() };
  const createElement = vi.fn(() => anchor);
  vi.stubGlobal('document', { createElement });
  await handler({ preventDefault: vi.fn() });
  expect(createElement).toHaveBeenCalledWith('a');
  expect(anchor.click).toHaveBeenCalledOnce();
  return anchor;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('caption download', () => {
  it('downloads a public caption without signing', async () => {
    signVideo.mockResolvedValue('fixture-token');
    const anchor = await downloadCaption(false);
    expect(signVideo).not.toHaveBeenCalled();
    expect(anchor.setAttribute).toHaveBeenCalledWith('href', downloadUrl);
  });

  it('downloads a public caption without a configured signing key', async () => {
    signVideo.mockRejectedValue(new Error('No signing key configured'));
    const anchor = await downloadCaption(false);
    expect(signVideo).not.toHaveBeenCalled();
    expect(anchor.setAttribute).toHaveBeenCalledWith('href', downloadUrl);
  });

  it('downloads a signed caption with its token', async () => {
    signVideo.mockResolvedValue('fixture-token');
    const anchor = await downloadCaption(true);
    expect(signVideo).toHaveBeenCalledWith(expect.objectContaining({ playback_id: 'play_1', signed: true }));
    expect(anchor.setAttribute).toHaveBeenCalledWith('href', `${downloadUrl}?token=fixture-token`);
  });
});
