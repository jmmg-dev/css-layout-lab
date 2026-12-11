'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Playground, type PlaygroundLabels } from '@/components/playground/Playground';
import type { Locale } from '@/i18n/routing';
import { buildPreviewDoc } from '@/lib/preview-doc';
import { codeFragment, codeFromFragment, type SharedCode } from '@/lib/share';
import { analyzeCss } from '@/mcp/analyze';
import playgroundStyles from '@/components/playground/Playground.module.css';
import { CheckIcon, LinkIcon } from '../icons';
import styles from './tools.module.css';

export type SharedPlaygroundTexts = {
  fromLink: string;
  invalidLink: string;
  copyLink: string;
  linkCopied: string;
  analysisTitle: string;
  analysisHint: string;
  analysisEmpty: string;
  line: string;
  severity: { warning: string; suggestion: string };
};

type Props = {
  locale: Locale;
  defaultCode: SharedCode;
  labels: PlaygroundLabels;
  texts: SharedPlaygroundTexts;
  /** Title and link of each page a finding can point to, by path. */
  pages: Record<string, { title: string; href: string }>;
};

type Status = 'default' | 'link' | 'invalid';

/** The playground of a shared link: loads the code from the URL fragment and reviews its CSS live. */
export function SharedPlayground({ locale, defaultCode, labels, texts, pages }: Props) {
  const [loaded, setLoaded] = useState({ code: defaultCode, version: 0, status: 'default' as Status });
  const [current, setCurrent] = useState(defaultCode);
  const [copied, setCopied] = useState(false);

  // The fragment never reaches the server, so the code is read once the page runs in the browser.
  useEffect(() => {
    const load = () => {
      const hash = window.location.hash;
      void codeFromFragment(hash).then((code) => {
        if (code) setLoaded((previous) => ({ code, version: previous.version + 1, status: 'link' }));
        else if (hash.length > 1) setLoaded((previous) => ({ ...previous, status: 'invalid' }));
      });
    };
    load();
    window.addEventListener('hashchange', load);
    return () => window.removeEventListener('hashchange', load);
  }, []);

  const onCodeChange = useCallback((code: SharedCode) => setCurrent(code), []);
  // With the HTML the review knows which elements each rule styles (a float on an image is fine).
  const findings = useMemo(() => analyzeCss(current.css, locale, current.html), [current, locale]);

  const copyLink = async () => {
    const url = `${window.location.origin}${window.location.pathname}#${await codeFragment(current)}`;
    // Keeping the hash in the address bar means a reload shows the same code.
    window.history.replaceState(null, '', url);
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <>
      {loaded.status !== 'default' && (
        <p className={styles.notice} data-status={loaded.status} role="status">
          {loaded.status === 'link' ? texts.fromLink : texts.invalidLink}
        </p>
      )}

      <Playground
        key={loaded.version}
        example={{ html: loaded.code.html, css: loaded.code.css, height: 240 }}
        controlLabels={[]}
        // Code from a link is never written into the document as it is: the preview cleans it first.
        initialDoc={
          loaded.status === 'default' ? buildPreviewDoc(defaultCode.html, defaultCode.css) : buildPreviewDoc('', '')
        }
        labels={labels}
        onCodeChange={onCodeChange}
        minPreviewHeight={480}
        actions={
          <>
            <button type="button" className={playgroundStyles.iconButton} onClick={copyLink}>
              {copied ? <CheckIcon /> : <LinkIcon />}
              {copied ? texts.linkCopied : texts.copyLink}
            </button>
            <span className="visually-hidden" aria-live="polite">
              {copied ? texts.linkCopied : ''}
            </span>
          </>
        }
      />

      <section className={styles.analysis} aria-labelledby="analysis-title">
        <h2 id="analysis-title">{texts.analysisTitle}</h2>
        <p className={styles.hint}>{texts.analysisHint}</p>
        {findings.length ? (
          <ul className={styles.findings}>
            {findings.map((finding) => (
              <li key={`${finding.rule}-${finding.line}`} data-severity={finding.severity}>
                <p className={styles.findingHead}>
                  <span className={styles.badge}>{texts.severity[finding.severity]}</span>
                  <span>
                    {texts.line} {finding.line}
                  </span>
                  <code>{finding.snippet}</code>
                </p>
                <p>{finding.message}</p>
                <p className={styles.fix}>{finding.fix}</p>
                {finding.docs.some((path) => pages[path]) && (
                  <p className={styles.findingDocs}>
                    {finding.docs
                      .filter((path) => pages[path])
                      .map((path) => (
                        <a key={path} href={pages[path].href}>
                          {pages[path].title}
                        </a>
                      ))}
                  </p>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.empty}>{texts.analysisEmpty}</p>
        )}
      </section>
    </>
  );
}
