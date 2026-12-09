import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { localePath } from '@/lib/seo';
import { ArrowRightIcon, PlayIcon, PlugIcon } from '../icons';
import styles from '../tools/tools.module.css';

/** Home panel that presents the MCP server and leads to its page. */
export async function McpPanel({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: 'home.mcp' });

  return (
    <section className={styles.panel} aria-labelledby="mcp-panel-title">
      <span className={styles.panelIcon}>
        <PlugIcon />
      </span>
      <div>
        <p className={styles.eyebrow}>{t('eyebrow')}</p>
        <h2 id="mcp-panel-title">{t('title')}</h2>
        <p>{t('text')}</p>
      </div>
      <div className={styles.panelActions}>
        <Link className="button" href={localePath(locale, 'mcp')}>
          {t('cta')}
          <ArrowRightIcon />
        </Link>
        <Link className={styles.secondary} href={localePath(locale, 'playground')}>
          <PlayIcon />
          {t('secondary')}
        </Link>
      </div>
    </section>
  );
}
