import './globals.css';
import React from 'react';

export const metadata = {
  title: 'TAKTİKSEL OSINT OPERASYON MERKEZİ',
  description: 'Tehdit istihbaratı, coğrafi istihbarat haritalama, varlık takibi ve olay korelasyonu sunan gelişmiş taktiksel OSINT izleme paneli.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="tr">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Share+Tech+Mono&family=JetBrains+Mono:wght@300;400;700&display=swap" rel="stylesheet" />
        <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossOrigin="" />
      </head>
      <body>{children}</body>
    </html>
  );
}
