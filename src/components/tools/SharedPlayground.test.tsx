import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlaygroundLabels } from '@/components/playground/Playground';
import { codeFragment, codeFromFragment } from '@/lib/share';
import { CopyButton } from './CopyButton';
import { SharedPlayground, type SharedPlaygroundTexts } from './SharedPlayground';

const writeText = vi.fn(() => Promise.resolve());
Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

afterEach(() => {
  window.history.replaceState(null, '', '/en/playground');
  writeText.mockClear();
});

const labels = {
  result: 'Result',
  live: 'Live',
  hint: 'Edit',
  reset: 'Reset',
  copy: 'Copy',
  copied: 'Copied',
  custom: 'custom',
  previewWidth: 'Container width',
  previewTitle: 'Preview',
  htmlEditor: 'HTML editor',
  cssEditor: 'CSS editor',
  fullscreen: 'Full screen',
  exitFullscreen: 'Exit',
  fullscreenTitle: 'Example',
  sectionTitle: 'Your code',
} satisfies PlaygroundLabels;

const texts: SharedPlaygroundTexts = {
  fromLink: 'From a link',
  invalidLink: 'Invalid link',
  copyLink: 'Copy link',
  linkCopied: 'Link copied',
  analysisTitle: 'Review',
  analysisHint: 'Live review',
  analysisEmpty: 'No problems',
  line: 'Line',
  severity: { warning: 'Check', suggestion: 'Suggestion' },
};

const pages = { float: { title: 'float and clear', href: '/en/float' } };

const renderPage = () =>
  render(
    <SharedPlayground
      locale="en"
      defaultCode={{ html: '<p>default</p>', css: '.a { display: grid; }' }}
      labels={labels}
      texts={texts}
      pages={pages}
    />,
  );

const cssEditor = () => screen.getByRole('textbox', { name: 'CSS editor' }) as HTMLTextAreaElement;

describe('SharedPlayground', () => {
  it('shows the default code, with no notice and no problems', () => {
    renderPage();
    expect(cssEditor().value).toBe('.a { display: grid; }');
    expect(screen.queryByText('From a link')).not.toBeInTheDocument();
    expect(screen.queryByText('Invalid link')).not.toBeInTheDocument();
    expect(screen.getByText('No problems')).toBeInTheDocument();
  });

  it('loads the code of a link and reviews its CSS, linking to the pages that explain the fix', async () => {
    window.location.hash = await codeFragment({ html: '<div class="col"></div>', css: '.col { float: left; }' });
    renderPage();
    await waitFor(() => expect(cssEditor().value).toBe('.col { float: left; }'));
    expect(screen.getByText('From a link')).toHaveAttribute('role', 'status');
    expect(await screen.findByText('Check')).toBeInTheDocument();
    expect(screen.getByText('.col { float: left; }', { selector: 'code' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'float and clear' })).toHaveAttribute('href', '/en/float');
  });

  it('keeps the default code and says so when the link is broken', async () => {
    window.location.hash = 'code=broken';
    renderPage();
    await waitFor(() => expect(screen.getByText('Invalid link')).toBeInTheDocument());
    expect(cssEditor().value).toBe('.a { display: grid; }');
  });

  it('follows a new link opened on the same page', async () => {
    renderPage();
    window.location.hash = await codeFragment({ html: '', css: '.b { z-index: 9999; }' });
    act(() => window.dispatchEvent(new HashChangeEvent('hashchange')));
    await waitFor(() => expect(cssEditor().value).toBe('.b { z-index: 9999; }'));
  });

  it('reviews the CSS as it is edited', () => {
    renderPage();
    fireEvent.change(cssEditor(), { target: { value: '.hero { height: 100vh; }' } });
    expect(screen.getByText('Suggestion')).toBeInTheDocument();
    expect(screen.getByText('Line', { exact: false })).toHaveTextContent('Line 1');
  });

  it('copies a link to the current code and keeps it in the address bar', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderPage();
    fireEvent.change(cssEditor(), { target: { value: '.c { gap: 1rem; }' } });
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    const url = new URL((writeText.mock.calls[0] as unknown as [string])[0]);
    await expect(codeFromFragment(url.hash)).resolves.toEqual({ html: '<p>default</p>', css: '.c { gap: 1rem; }' });
    expect(window.location.hash).toBe(url.hash);
    expect(screen.getByRole('button', { name: 'Link copied' })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument();
    vi.useRealTimers();
  });
});

describe('CopyButton', () => {
  it('copies its text and says so for two seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<CopyButton text="https://x/mcp" label="Copy" copiedLabel="Copied" />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument());
    expect(writeText).toHaveBeenCalledWith('https://x/mcp');
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('shows only the icon when it names what it copies', async () => {
    render(<CopyButton text="x" label="Copy" copiedLabel="Copied" name="Cursor" />);
    const button = screen.getByRole('button', { name: 'Copy: Cursor' });
    expect(button).toHaveTextContent('');
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Copied: Cursor' })).toBeInTheDocument());
  });
});
