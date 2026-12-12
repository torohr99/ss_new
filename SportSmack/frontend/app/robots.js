const siteUrl = 'https://ss-new-backendfromr.vercel.app';

export default function robots() {
  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/insights', '/privacy', '/terms'],
      disallow: [
        '/feed',
        '/admin',
        '/profile/',
        '/settings',
        '/game/',
        '/login',
        '/signup',
        '/verify',
        '/reset-password'
      ]
    },
    sitemap: `${siteUrl}/sitemap.xml`
  };
}
