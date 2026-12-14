import fs from 'node:fs';
import path from 'node:path';
import { db } from './db.ts';

const CANONICAL_BASE_URL =
  process.env.PUBLIC_APP_URL || 'https://ais-pre-4ef7ycjpejknsknp52u7mj-344811241016.europe-west2.run.app';

const DEFAULT_SUPABASE_URL = 'https://woxwpxwtftpelbskmuug.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_R7IOk-rl5pYJlhXwyqK-Gw_IzekhR4V';

interface SitemapUrl {
  loc: string;
  lastmod: string;
  changefreq: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
  priority: string;
}

interface SitemapCourseRow {
  id: number;
  created_at?: string | null;
}

interface SitemapTrackRow {
  id: number;
  created_at?: string | null;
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

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getSupabaseRestBaseUrl(): string {
  const raw = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL)
    .trim()
    .replace(/\/+$/, '');
  if (!raw) return `${DEFAULT_SUPABASE_URL}/rest/v1`;
  return raw.endsWith('/rest/v1') ? raw : `${raw}/rest/v1`;
}

function getSupabaseAnonKey(): string {
  return (process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY).trim();
}

function readLocalSqliteData(): { courses: SitemapCourseRow[]; tracks: SitemapTrackRow[] } {
  let courses: SitemapCourseRow[] = [];
  let tracks: SitemapTrackRow[] = [];
  try {
    courses = db
      .prepare('SELECT id, created_at FROM courses WHERE is_published = 1 ORDER BY id ASC')
      .all() as unknown as SitemapCourseRow[];
  } catch {
    // ignore if table error
  }
  try {
    tracks = db
      .prepare('SELECT id, created_at FROM tracks ORDER BY id ASC')
      .all() as unknown as SitemapTrackRow[];
  } catch {
    // ignore if table error
  }
  return { courses, tracks };
}

async function fetchSupabasePublicData(): Promise<{
  courses: SitemapCourseRow[];
  tracks: SitemapTrackRow[];
} | null> {
  const restUrl = getSupabaseRestBaseUrl();
  const anonKey = getSupabaseAnonKey();
  if (!restUrl || !anonKey) return null;

  try {
    const headers = {
      apikey: anonKey,
      'Content-Type': 'application/json',
    };
    const [coursesRes, tracksRes] = await Promise.all([
      fetch(`${restUrl}/courses?select=id,created_at&is_published=eq.true&order=id.asc`, {
        headers,
        signal: AbortSignal.timeout(3500),
      }),
      fetch(`${restUrl}/tracks?select=id,created_at&order=id.asc`, {
        headers,
        signal: AbortSignal.timeout(3500),
      }),
    ]);

    if (!coursesRes.ok) return null;
    const coursesJson = await coursesRes.json();
    if (!Array.isArray(coursesJson)) return null;

    let tracks: SitemapTrackRow[] = [];
    if (tracksRes.ok) {
      const tracksJson = await tracksRes.json();
      if (Array.isArray(tracksJson)) {
        tracks = tracksJson
          .map((t: any) => ({ id: Number(t.id), created_at: t.created_at || null }))
          .filter((t) => Number.isFinite(t.id) && t.id > 0);
      }
    }

    const courses: SitemapCourseRow[] = coursesJson
      .map((c: any) => ({ id: Number(c.id), created_at: c.created_at || null }))
      .filter((c) => Number.isFinite(c.id) && c.id > 0);

    return { courses, tracks };
  } catch {
    return null;
  }
}

function buildSitemapXml(
  baseUrl: string | undefined,
  courses: SitemapCourseRow[],
  tracks: SitemapTrackRow[]
): string {
  const origin = (baseUrl || CANONICAL_BASE_URL).replace(/\/+$/, '');
  const serverToday = formatDate();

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
      priority: '0.9',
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

  // Add published tracks if present
  for (const t of tracks) {
    const tDate = formatDate(t.created_at);
    urls.push({
      loc: `${origin}/courses?track=${t.id}`,
      lastmod: tDate,
      changefreq: 'weekly',
      priority: '0.8',
    });
  }

  // Add all published course pages (checkout routes are excluded because robots.txt disallows /checkout)
  for (const c of courses) {
    const cDate = formatDate(c.created_at);
    urls.push({
      loc: `${origin}/course/${c.id}`,
      lastmod: cDate,
      changefreq: 'weekly',
      priority: '0.8',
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
    <loc>${escapeXml(u.loc)}</loc>
    <lastmod>${u.lastmod}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<?xml-stylesheet type="text/xsl" href="/sitemap.xsl"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlElements}\n</urlset>\n`;
}

export function generateSitemapXml(baseUrl?: string): string {
  const { courses, tracks } = readLocalSqliteData();
  return buildSitemapXml(baseUrl, courses, tracks);
}

export async function generateSitemapXmlAsync(baseUrl?: string): Promise<string> {
  const remote = await fetchSupabasePublicData();
  if (remote) {
    return buildSitemapXml(baseUrl, remote.courses, remote.tracks);
  }
  const local = readLocalSqliteData();
  return buildSitemapXml(baseUrl, local.courses, local.tracks);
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

export async function generateAndSaveSitemapAsync(baseUrl?: string): Promise<string> {
  const xml = await generateSitemapXmlAsync(baseUrl);
  saveSitemapToDisk(xml);
  return xml;
}
