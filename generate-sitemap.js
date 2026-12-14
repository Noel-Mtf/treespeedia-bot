const fs = require('fs');

async function generate() {
  // 1. Ideiglenes public mappa létrehozása a GitHub szerverén
  fs.mkdirSync('public', { recursive: true });

  // 2. Élő index.html és robots.txt letöltése a weboldaladról, hogy ne írjuk felül az új munkáidat
  const siteUrl = 'https://' + 'treespeedia.web.app';
  
  const indexRes = await fetch(siteUrl + '/index.html');
  fs.writeFileSync('public/index.html', await indexRes.text(), 'utf8');

  const robotsRes = await fetch(siteUrl + '/robots.txt');
  if (robotsRes.ok) {
    fs.writeFileSync('public/robots.txt', await robotsRes.text(), 'utf8');
  }

  // 3. Összes szócikk lekérése a Firestore adatbázisból (1000+ cikk felett is működik)
  const projectId = 'treespeedia';
  const host = 'https://' + 'firestore.' + 'googleapis.com';
  let pageToken = '';
  const links = new Set([siteUrl + '/']);
  const baseUrl = siteUrl + '/page/';

  do {
    const url = `${host}/v1/projects/${projectId}/databases/(default)/documents/articles?pageSize=1000${pageToken ? '&pageToken=' + pageToken : ''}`;
    const res = await fetch(url);
    const data = await res.json();

    if (data.documents) {
      data.documents.forEach(doc => {
        const id = doc.name.split('/').pop();
        links.add(baseUrl + encodeURIComponent(id));
      });
    }
    pageToken = data.nextPageToken || '';
  } while (pageToken);

  // 4. Sitemap.xml összeállítása és mentése
  const today = new Date().toISOString().split('T')[0];
  const ns = 'http://' + 'www.sitemaps.org/schemas/sitemap/0.9';
  let xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="${ns}">\n`;

  links.forEach(link => {
    const priority = link.endsWith('.app/') ? '1.0' : '0.8';
    xml += `  <url>\n    <loc>${link}</loc>\n    <lastmod>${today}</lastmod>\n    <priority>${priority}</priority>\n  </url>\n`;
  });

  xml += '</urlset>';
  fs.writeFileSync('public/sitemap.xml', xml, 'utf8');
  console.log(`Kész! Élő index.html mentve + ${links.size} oldal került a sitemapbe.`);
}

generate().catch(err => {
  console.error(err);
  process.exit(1);
});
