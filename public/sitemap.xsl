<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="1.0"
  xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
  xmlns:s="http://www.sitemaps.org/schemas/sitemap/0.9">
  <xsl:output method="html" version="1.0" encoding="UTF-8" indent="yes" />
  <xsl:template match="/">
    <html lang="ar" dir="rtl">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>خريطة الموقع | Code Pack AI Sitemap</title>
        <style>
          body {
            font-family: system-ui, -apple-system, 'Segoe UI', Tahoma, sans-serif;
            background: #f8fafc;
            color: #0f172a;
            margin: 0;
            padding: 32px 16px;
          }
          .wrap {
            max-width: 960px;
            margin: 0 auto;
            background: #ffffff;
            border: 1px solid #e2e8f0;
            border-radius: 16px;
            overflow: hidden;
            box-shadow: 0 4px 20px rgba(15, 23, 42, 0.05);
          }
          .head {
            background: #1e293b;
            color: #ffffff;
            padding: 20px 24px;
            border-bottom: 3px solid #f97316;
          }
          .head h1 {
            margin: 0 0 6px;
            font-size: 20px;
          }
          .head p {
            margin: 0;
            font-size: 13px;
            color: #cbd5e1;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            font-size: 14px;
          }
          th, td {
            padding: 12px 16px;
            text-align: right;
            border-bottom: 1px solid #e2e8f0;
          }
          th {
            background: #f1f5f9;
            color: #334155;
            font-weight: 700;
            font-size: 12px;
          }
          td.url {
            direction: ltr;
            text-align: left;
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            font-size: 13px;
          }
          a {
            color: #ea580c;
            text-decoration: none;
          }
          a:hover {
            text-decoration: underline;
          }
          .badge {
            display: inline-block;
            padding: 2px 8px;
            border-radius: 6px;
            background: #fff7ed;
            color: #c2410c;
            font-weight: 600;
            font-size: 12px;
          }
        </style>
      </head>
      <body>
        <div class="wrap">
          <div class="head">
            <h1>Code Pack AI — XML Sitemap</h1>
            <p>عدد الروابط المفهرسة في الخريطة: <xsl:value-of select="count(s:urlset/s:url)" /></p>
          </div>
          <table>
            <thead>
              <tr>
                <th>الرابط (URL)</th>
                <th>الأولوية</th>
                <th>التكرار</th>
                <th>آخر تحديث</th>
              </tr>
            </thead>
            <tbody>
              <xsl:for-each select="s:urlset/s:url">
                <tr>
                  <td class="url">
                    <a href="{s:loc}">
                      <xsl:value-of select="s:loc" />
                    </a>
                  </td>
                  <td><span class="badge"><xsl:value-of select="s:priority" /></span></td>
                  <td><xsl:value-of select="s:changefreq" /></td>
                  <td><xsl:value-of select="s:lastmod" /></td>
                </tr>
              </xsl:for-each>
            </tbody>
          </table>
        </div>
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>
