import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { playgroundLabels } from '@/components/docs/blocks';
import { ArrowRightIcon, PlugIcon } from '@/components/icons';
import { SharedPlayground } from '@/components/tools/SharedPlayground';
import styles from '@/components/tools/tools.module.css';
import { pages } from '@/content/pages';
import { routing } from '@/i18n/routing';
import { stripTags } from '@/lib/rich';
import { buildMetadata, localePath } from '@/lib/seo';

type Props = { params: Promise<{ locale: string }> };

/** Shown when the page is opened without a link: the classic page, header, three columns and footer, with grid. */
const DEFAULT_CODE = {
  html: `<div class="container">
  <header>header</header>
  <nav>nav</nav>
  <main>main</main>
  <aside>aside</aside>
  <footer>footer</footer>
</div>`,
  css: `.container {
  display: grid;
  gap: 0.5rem;
  grid-template-areas:
    "header header header"
    "nav main aside"
    "footer footer footer";
  grid-template-columns: 1fr 3fr 1fr;
  grid-template-rows: auto 1fr auto;
  min-height: 16rem;
}

header { grid-area: header; }
nav { grid-area: nav; }
main { grid-area: main; }
aside { grid-area: aside; }
footer { grid-area: footer; }

.container > * {
  padding: 0.75rem;
}`,
};

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale });
  return {
    ...buildMetadata({
      locale,
      path: 'playground',
      title: t('playgroundPage.metaTitle'),
      description: t('playgroundPage.metaDescription'),
      imageAlt: t('meta.imageAlt'),
    }),
    // Its content comes from each link, so search engines would only see the default example.
    robots: { index: false, follow: true },
  };
}

export default async function PlaygroundPage({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations({ locale });

  const pageLinks = Object.fromEntries(
    pages.map((page) => [
      page.path,
      { title: stripTags(t.raw(`${page.ns}.title`) as string), href: localePath(locale, page.path) },
    ]),
  );

  return (
    <article className={styles.article}>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>{t('playgroundPage.eyebrow')}</p>
        <h1>{t('playgroundPage.title')}</h1>
        <p className={styles.lead}>{t('playgroundPage.lead')}</p>
      </header>

      <SharedPlayground
        locale={locale}
        defaultCode={DEFAULT_CODE}
        labels={playgroundLabels(t, t('playgroundPage.sectionTitle'), t('nav.tools'))}
        texts={{
          fromLink: t('playgroundPage.fromLink'),
          invalidLink: t('playgroundPage.invalidLink'),
          copyLink: t('playgroundPage.copyLink'),
          linkCopied: t('playgroundPage.linkCopied'),
          analysisTitle: t('playgroundPage.analysisTitle'),
          analysisHint: t('playgroundPage.analysisHint'),
          analysisEmpty: t('playgroundPage.analysisEmpty'),
          line: t('playgroundPage.line'),
          severity: { warning: t('playgroundPage.warning'), suggestion: t('playgroundPage.suggestion') },
        }}
        pages={pageLinks}
      />

      <aside className={styles.callout}>
        <span className={styles.icon}>
          <PlugIcon />
        </span>
        <div>
          <h2>{t('playgroundPage.mcpTitle')}</h2>
          <p>{t('playgroundPage.mcpText')}</p>
        </div>
        <Link className="button" href={localePath(locale, 'mcp')}>
          {t('playgroundPage.mcpCta')}
          <ArrowRightIcon />
        </Link>
      </aside>
    </article>
  );
}
