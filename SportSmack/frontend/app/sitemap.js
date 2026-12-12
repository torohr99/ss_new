const siteUrl = 'https://ss-new-backendfromr.vercel.app';

export default function sitemap() {
  const lastModified = new Date('2026-12-12T00:00:00.000Z');
  return [
    { url: siteUrl, lastModified, changeFrequency: 'weekly', priority: 1 },
    { url: `${siteUrl}/insights`, lastModified, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${siteUrl}/privacy`, lastModified, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${siteUrl}/terms`, lastModified, changeFrequency: 'yearly', priority: 0.3 }
  ];
}
