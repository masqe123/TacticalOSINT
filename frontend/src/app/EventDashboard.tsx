// src/app/EventDashboard.tsx
import React, { useEffect, useState } from 'react';

interface Event {
  id: number;
  title: string;
  keyword: string;
  location: string | null;
  start_time: string;
  end_time: string;
  magnitude: number;
  tweet_count: number;
}

export default function EventDashboard() {
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    const fetchEvents = async () => {
      try {
        const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
        const res = await fetch(`${apiBase}/api/events`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          setEvents(data);
        }
      } catch (err) {
        console.error('Failed to fetch events:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchEvents();
  }, []);

  const magnitudeColor = (mag: number) => {
    if (mag >= 5) return 'bg-red-600';
    if (mag >= 3) return 'bg-amber-600';
    return 'bg-green-600';
  };

  return (
    <div className="event-dashboard tactical-panel mt-4">
      <div className="panel-header">
        <div className="panel-title">
          <span className="indicator-dot" /> Aktif Olaylar
        </div>
        <div className="panel-subtitle">OLAY_KORELASYON_PANELİ</div>
      </div>
      <div className="p-2">
        {loading ? (
          <div className="text-xs text-muted">Olaylar yükleniyor...</div>
        ) : events.length === 0 ? (
          <div className="text-xs text-muted">Aktif olay bulunmuyor.</div>
        ) : (
          events.map((ev) => (
            <div key={ev.id} className="event-card flex items-center justify-between mb-2 p-2 border border-gray-700 rounded">
              <div>
                <div className="font-medium text-sm">{ev.title}</div>
                <div className="text-xs text-muted">{ev.keyword.toUpperCase()} • {ev.location || 'BİLİNMEYEN'}</div>
              </div>
              <div className="flex items-center space-x-2">
                <span className={`px-2 py-1 text-xs rounded ${magnitudeColor(ev.magnitude)}`}>
                  Şiddet {ev.magnitude}
                </span>
                <span className="text-xs text-muted">{ev.tweet_count} paylaşım</span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
