import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PlayIcon, ReviewIcon, ShieldIcon, SparkIcon, TerminalIcon } from '@/components/icons';
import { CopyButton } from '@/components/tools/CopyButton';
import styles from '@/components/tools/tools.module.css';
import { routing } from '@/i18n/routing';
import { absoluteUrl, AUTHOR, AUTHOR_URL, buildMetadata, localePath, serializeJsonLd, SITE_NAME } from '@/lib/seo';
import { MCP_CLIENTS, MCP_TOOLS, MCP_URL, MCP_VERSION } from '@/mcp/clients';

type Props = { params: Promise<{ locale: string }> };

const FEATURES = [
  { id: 'layout', Icon: SparkIcon },
  { id: 'review', Icon: ReviewIcon },
  { id: 'playground', Icon: PlayIcon },
] as const;

const EXAMPLES = [0, 1, 2] as const;

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale });
  return buildMetadata({
    locale,
    path: 'mcp',
    title: t('mcpPage.metaTitle'),
    description: t('mcpPage.metaDescription'),
    imageAlt: t('meta.imageAlt'),
  });
}

export default async function McpPage({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'mcpPage' });

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: `${SITE_NAME} MCP server`,
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'Any',
    softwareVersion: MCP_VERSION,
    description: t('metaDescription'),
    url: absoluteUrl(locale, 'mcp'),
    inLanguage: locale,
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: 0, priceCurrency: 'EUR' },
    author: { '@type': 'Person', name: AUTHOR, url: AUTHOR_URL },
  };

  return (
    <article className={styles.article}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }} />

      <header className={styles.hero}>
        <p className={styles.eyebrow}>{t('eyebrow')}</p>
        <h1>{t('title')}</h1>
        <p className={styles.lead}>{t('lead')}</p>
        <div className={styles.endpoint}>
          <span>{t('endpoint')}</span>
          <code>{MCP_URL}</code>
          <CopyButton className="button" text={MCP_URL} label={t('copy')} copiedLabel={t('copied')} />
        </div>
      </header>

      <section className={styles.section} aria-labelledby="features-title">
        <h2 id="features-title">{t('featuresTitle')}</h2>
        <div className={styles.features}>
          {FEATURES.map(({ id, Icon }) => (
            <article key={id} className={styles.card}>
              <span className={styles.icon}>
                <Icon />
              </span>
              <h3>{t(`features.${id}.title`)}</h3>
              <p>{t(`features.${id}.text`)}</p>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.section} aria-labelledby="install-title">
        <h2 id="install-title">{t('installTitle')}</h2>
        <p>{t('installText')}</p>
        <div className={styles.clients}>
          {MCP_CLIENTS.map((client) => (
            <article key={client.id} className={styles.client}>
              <h3>{t(`clients.${client.id}.title`)}</h3>
              <p>{t(`clients.${client.id}.text`)}</p>
              <div className={styles.code}>
                <pre>
                  <code>{client.code}</code>
                </pre>
                <CopyButton
                  className={styles.copy}
                  text={client.code}
                  label={t('copy')}
                  copiedLabel={t('copied')}
                  name={t(`clients.${client.id}.title`)}
                />
              </div>
            </article>
          ))}
          <article className={styles.client}>
            <h3>{t('clients.other.title')}</h3>
            <p>{t('clients.other.text')}</p>
          </article>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="usage-title">
        <h2 id="usage-title">{t('usageTitle')}</h2>
        <p>{t('usageText')}</p>
        <ul className={styles.examples}>
          {EXAMPLES.map((index) => (
            <li key={index}>
              <TerminalIcon />
              <span>{t(`examples.${index}`)}</span>
            </li>
          ))}
        </ul>
        <p>{t('flow')}</p>
      </section>

      <section className={styles.section} aria-labelledby="tools-title">
        <h2 id="tools-title">{t('toolsTitle')}</h2>
        <p>{t('toolsText')}</p>
        <dl className={styles.tools}>
          {MCP_TOOLS.map((tool) => (
            <div key={tool}>
              <dt>
                <code>{tool}</code>
              </dt>
              <dd>{t(`tools.${tool}`)}</dd>
            </div>
          ))}
        </dl>
        <p>{t('promptsText')}</p>
      </section>

      <section className={`${styles.section} ${styles.callout}`} aria-labelledby="privacy-title">
        <span className={styles.icon}>
          <ShieldIcon />
        </span>
        <div>
          <h2 id="privacy-title">{t('privacyTitle')}</h2>
          <p>{t('privacyText')}</p>
        </div>
      </section>

      <p className={styles.cta}>
        <Link className="button" href={localePath(locale, 'playground')}>
          <PlayIcon />
          {t('ctaPlayground')}
        </Link>
      </p>
    </article>
  );
}
