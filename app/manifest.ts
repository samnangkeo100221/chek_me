import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'អាហារដ្ឋាន ចឹកមី - Food POS',
    short_name: 'ចឹកមី POS',
    description: 'ប្រព័ន្ធគ្រប់គ្រងការលក់តាមតុ មុខម្ហូប និងរបាយការណ៍ចំណេញ-ខាត អាហារដ្ឋាន ចឹកមី',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#090b10',
    theme_color: '#090b10',
    lang: 'km',
    categories: ['business', 'food', 'finance', 'productivity'],
    icons: [
      {
        src: '/pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
