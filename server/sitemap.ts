import fs from 'node:fs';
import path from 'node:path';
import { db } from './db.ts';

const CANONICAL_BASE_URL =
  process.env.PUBLIC_APP_URL || 'https://ais-pre-4ef7ycjpejknsknp52u7mj-344811241016.europe-west2.run.app';

interface SitemapUrl {
  loc: string;
  lastmod: string;
  changefreq: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
  priority: string;
}

function formatDate(dateInput?: string | number | Date | null): string {
  if (!dateInput) {
    return new Date().toISOString().split('T')[0];
  }
  try {
    const d = new Date(dateInput);
    if (!isNaN(d.getTime())) {
      return d.toISOString().split('T')[0];
    }
  } catch {
    // fallback
  }
  const str = String(dateInput).trim();
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  return new Date().toISOString().split('T')[0];
}

export function generateSitemapXml(baseUrl?: string): string {
  const origin = (baseUrl || CANONICAL_BASE_URL).replace(/\/+$/, '');
  const serverToday = formatDate();

  // Query published courses
  let courses: { id: number; created_at?: string }[] = [];
  try {
    courses = db
      .prepare('SELECT id, created_at FROM courses WHERE is_published = 1 ORDER BY id ASC')
      .all() as { id: number; created_at?: string }[];
  } catch {
    // ignore if table error
  }

  // Get most recent content date for static roots
  let latestCourseDate = serverToday;
  if (courses.length > 0) {
    const lastCourse = courses[courses.length - 1];
    if (lastCourse?.created_at) {
      latestCourseDate = formatDate(lastCourse.created_at);
    }
  }

  const urls: SitemapUrl[] = [
    {
      loc: `${origin}/`,
      lastmod: latestCourseDate,
      changefreq: 'daily',
      priority: '1.0',
    },
    {
      loc: `${origin}/courses`,
      lastmod: latestCourseDate,
      changefreq: 'daily',
      priority: '0.9',
    },
    {
      loc: `${origin}/playground`,
      lastmod: serverToday,
      changefreq: 'weekly',
      priority: '0.8',
    },
    {
      loc: `${origin}/login`,
      lastmod: serverToday,
      changefreq: 'monthly',
      priority: '0.5',
    },
    {
      loc: `${origin}/register`,
      lastmod: serverToday,
      changefreq: 'monthly',
      priority: '0.5',
    },
    {
      loc: `${origin}/reset-password`,
      lastmod: serverToday,
      changefreq: 'monthly',
      priority: '0.4',
    },
    {
      loc: `${origin}/settings`,
      lastmod: serverToday,
      changefreq: 'monthly',
      priority: '0.4',
    },
  ];

  // Add all published course pages and their checkout routes
  for (const c of courses) {
    const cDate = formatDate(c.created_at);
    urls.push({
      loc: `${origin}/course/${c.id}`,
      lastmod: cDate,
      changefreq: 'weekly',
      priority: '0.8',
    });
    urls.push({
      loc: `${origin}/checkout/${c.id}`,
      lastmod: cDate,
      changefreq: 'weekly',
      priority: '0.7',
    });
  }

  // Check if any articles, posts, or blog tables exist in the database
  try {
    const articleTables = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('articles', 'posts', 'blogs', 'blog_posts')"
      )
      .all() as { name: string }[];
    for (const t of articleTables) {
      try {
        const rows = db.prepare(`SELECT * FROM ${t.name}`).all() as any[];
        for (const row of rows) {
          if (row.is_published === 0 || row.published === 0) continue;
          const slug = row.slug || row.id;
          const artDate = formatDate(row.updated_at || row.created_at);
          urls.push({
            loc: `${origin}/article/${slug}`,
            lastmod: artDate,
            changefreq: 'weekly',
            priority: '0.7',
          });
        }
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore
  }

  const urlElements = urls
    .map(
      (u) => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${u.lastmod}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
    )
    .join('\n');

  // Exact XML without any leading space or blank lines, with requested xmlns="http://sitemaps.org"
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://sitemaps.org">\n${urlElements}\n</urlset>\n`;
}

export function saveSitemapToDisk(xml: string): void {
  try {
    const publicDir = path.resolve(process.cwd(), 'public');
    if (!fs.existsSync(publicDir)) {
      fs.mkdirSync(publicDir, { recursive: true });
    }
    const publicSitemapNewPath = path.join(publicDir, 'sitemap-new.xml');
    fs.writeFileSync(publicSitemapNewPath, xml, 'utf8');

    // Remove old sitemap.xml in public if it exists
    const oldPublicSitemap = path.join(publicDir, 'sitemap.xml');
    if (fs.existsSync(oldPublicSitemap)) {
      fs.unlinkSync(oldPublicSitemap);
    }

    // Also update dist/sitemap-new.xml if dist folder exists
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      fs.writeFileSync(path.join(distDir, 'sitemap-new.xml'), xml, 'utf8');
      const oldDistSitemap = path.join(distDir, 'sitemap.xml');
      if (fs.existsSync(oldDistSitemap)) {
        fs.unlinkSync(oldDistSitemap);
      }
    }
  } catch (err) {
    console.error('[Sitemap] Failed to write sitemap-new.xml to disk:', err);
  }
}

export function generateAndSaveSitemap(baseUrl?: string): string {
  const xml = generateSitemapXml(baseUrl);
  saveSitemapToDisk(xml);
  return xml;
}
