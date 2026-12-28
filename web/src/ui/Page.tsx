import type { ReactNode } from 'react';
import css from './Page.module.css';

export type PageName = 'findings' | 'method' | 'leaderboard';

export const PAGES: Record<PageName, string> = {
  findings: 'Findings',
  method: 'Method',
  leaderboard: 'Leaderboard',
};

/** Plain links, so they can be opened in a new tab, bookmarked and shared. */
export function PageLinks({ current }: { current?: PageName }) {
  return (Object.keys(PAGES) as PageName[]).map((name) => (
    <a key={name} href={`#${name}`} aria-current={name === current ? 'page' : undefined}>
      {PAGES[name]}
    </a>
  ));
}

/** A page for reading, unlike the full-screen market. */
export function Page({ name, children }: { name: PageName; children: ReactNode }) {
  return (
    <div className={css.page}>
      <nav className={css.nav} aria-label="Pages">
        <a href="#market">
          <strong>Crash Lab</strong>
        </a>
        <PageLinks current={name} />
      </nav>
      <main className={css.inside} data-screen={name}>
        {children}
      </main>
    </div>
  );
}

/** A heading with its text beside it, or below it on a phone. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={css.section}>
      <h2>{title}</h2>
      <div>{children}</div>
    </section>
  );
}
