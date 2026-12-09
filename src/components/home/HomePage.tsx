import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { ExampleBlock } from '@/components/docs/blocks';
import { groups, pages } from '@/content/pages';
import { richTags } from '@/lib/rich';
import {
  absoluteUrl,
  AUTHOR,
  AUTHOR_URL,
  GITHUB_URL,
  LINKEDIN_URL,
  localePath,
  serializeJsonLd,
  SITE_NAME,
} from '@/lib/seo';
import { ArrowRightIcon, LogoMark } from '../icons';
import { AboutMe } from './AboutMe';
import { McpPanel } from './McpPanel';
import { SupportSection } from './SupportSection';
import styles from './HomePage.module.css';
import { PauseOffscreen } from './PauseOffscreen';

export async function HomePage({ locale }: { locale: string }) {
  const t = await getTranslations({ locale });

  const author = { '@type': 'Person', name: AUTHOR, url: AUTHOR_URL, sameAs: [LINKEDIN_URL] };
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        name: SITE_NAME,
        url: absoluteUrl(locale),
        inLanguage: locale,
        description: t('meta.description'),
        author,
      },
      // The site is open source; this links it to its repository.
      {
        '@type': 'SoftwareSourceCode',
        name: SITE_NAME,
        codeRepository: GITHUB_URL,
        url: absoluteUrl(locale),
        author,
      },
      // The MCP server, so search engines tie the site to the page that presents it.
      {
        '@type': 'SoftwareApplication',
        name: `${SITE_NAME} MCP server`,
        applicationCategory: 'DeveloperApplication',
        operatingSystem: 'Any',
        url: absoluteUrl(locale, 'mcp'),
        description: t('mcpPage.metaDescription'),
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: 0, priceCurrency: 'EUR' },
        author,
      },
    ],
  };

  return (
    <main id="content" className={styles.home}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }} />

      <section className={styles.hero}>
        <div className={styles.heroText}>
          <h1>
            <LogoMark />
            <span className={styles.css}>CSS</span>
            <span className={styles.lab}>Layout Lab</span>
          </h1>
          <p className={styles.lead}>{t.rich('home.introduction', richTags)}</p>
          <p className={styles.note}>{t.rich('home.description', richTags)}</p>
          <Link className="button" href={localePath(locale, 'introduction')}>
            {t('home.getStarted')}
            <ArrowRightIcon />
          </Link>
        </div>
        <PauseOffscreen className={styles.morphCard}>
          <span className={styles.morphLabel}>
            display:
            <span className={styles.morphValues}>
              <b>block</b>
              <b>flex</b>
              <b>grid</b>
            </span>
          </span>
          <div className={styles.morph}>
            <i />
            <i />
            <i />
            <i />
          </div>
        </PauseOffscreen>
      </section>

      <section className={styles.map}>
        <h2>{t('home.map.title')}</h2>
        <ul>
          {groups.map((group, index) => {
            const count = pages.filter((page) => page.group === group.id).length;
            return (
              <li key={group.id} data-group={group.id}>
                <Link href={localePath(locale, group.path)}>
                  <span className={styles.mapIndex} aria-hidden="true">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className={styles.mapDiagram} aria-hidden="true">
                    {Array.from({ length: 6 }, (_, cell) => (
                      <i key={cell} />
                    ))}
                  </span>
                  <h3>{t(`nav.${group.id}`)}</h3>
                  <p>{t(`home.map.${group.id}`)}</p>
                  <span className={styles.mapCount}>{t('ui.topics', { count })}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <section className={styles.brick}>
        <div>
          <h2>{t('home.example.title')}</h2>
          <p>{t.rich('home.example.description', richTags)}</p>
        </div>
        <ExampleBlock t={t} id="brick" heading={false} />
      </section>

      <McpPanel locale={locale} />
      <AboutMe locale={locale} />
      <SupportSection locale={locale} />
    </main>
  );
}
