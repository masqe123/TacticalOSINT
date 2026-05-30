"use client";

import React, { useEffect, useRef } from "react";
import L from "leaflet";

interface Threat {
  id: number | string;
  watchlist_id: number | null;
  keyword: string;
  username: string;
  display_name: string;
  tweet_text: string;
  created_at: string;
  tweet_url: string | null;
  city: string | null;
  region: string | null;
  district?: string | null;
  latitude: number | null;
  longitude: number | null;
  threat_score: number;
  is_telegram?: boolean;
}

interface TacticalMapProps {
  threats: Threat[];
  theme: 'dark' | 'light';
  onThreatClick?: (threat: Threat) => void;
}

export default function TacticalMap({ threats, theme, onThreatClick }: TacticalMapProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.FeatureGroup | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const labelsLayerRef = useRef<L.TileLayer | null>(null);
  
  const [mapType, setMapType] = React.useState<'default' | 'satellite'>('satellite');
  const [isMapReady, setIsMapReady] = React.useState(false);
  const hasFittedBoundsRef = useRef<boolean>(false);
  
  // Track active markers in a ref to perform incremental, non-destructive updates
  const activeMarkersRef = useRef<Map<string, { core: L.CircleMarker; pulse: L.CircleMarker; contentHash: string }>>(new Map());

  // Helper to determine if a threat has a valid location
  const isValidLocationThreat = (t: Threat): boolean => {
    if (t.latitude === null || t.longitude === null) return false;
    const cityName = t.city ? t.city.toLowerCase().trim() : "";
    const regionName = t.region ? t.region.toLowerCase().trim() : "";
    
    return !(
      cityName === "" || 
      cityName === "bilinmeyen" || 
      cityName === "bilinmiyor" || 
      cityName === "unknown" || 
      cityName === "genel" ||
      regionName === "bilinmeyen" ||
      regionName === "bilinmiyor" ||
      regionName === "unknown"
    );
  };

  // Initialize Map
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [39.0, 35.0],
      zoom: 6,
      zoomControl: false,
      attributionControl: false,
    });

    L.control.zoom({ position: "bottomright" }).addTo(map);

    mapInstanceRef.current = map;
    const markersLayer = L.featureGroup().addTo(map);
    markersLayerRef.current = markersLayer;

    delete (L.Icon.Default.prototype as any)._getIconUrl;
    L.Icon.Default.mergeOptions({
      iconRetinaUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png",
      iconUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png",
      shadowUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png",
    });

    setIsMapReady(true);

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
      activeMarkersRef.current.clear();
      setIsMapReady(false);
    };
  }, []);

  // Dynamic Map Theme and Type Switching
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !isMapReady) return;
    
    // Remove existing layers if they exist
    if (tileLayerRef.current) {
      tileLayerRef.current.remove();
      tileLayerRef.current = null;
    }
    if (labelsLayerRef.current) {
      labelsLayerRef.current.remove();
      labelsLayerRef.current = null;
    }
    
    let tileUrl = "";
    let attribution = "";
    
    if (mapType === 'satellite') {
      tileUrl = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
      attribution = "Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community";
    } else {
      tileUrl = theme === 'light' 
        ? "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
        : "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png";
      attribution = "&copy; <a href=\"https://www.openstreetmap.org/copyright\">OpenStreetMap</a> contributors &copy; <a href=\"https://carto.com/attributions\">CARTO</a>";
    }
      
    const tiles = L.tileLayer(tileUrl, {
      maxZoom: 19,
      attribution: attribution
    }).addTo(map);
    tileLayerRef.current = tiles;

    if (mapType === 'satellite') {
      // Add hybrid labels on top of the satellite imagery
      const labelUrl = theme === 'light'
        ? "https://{s}.basemaps.cartocdn.com/light_only_labels/{z}/{x}/{y}{r}.png"
        : "https://{s}.basemaps.cartocdn.com/dark_only_labels/{z}/{x}/{y}{r}.png";
      
      const labels = L.tileLayer(labelUrl, {
        maxZoom: 19,
      }).addTo(map);
      labelsLayerRef.current = labels;
    }
  }, [theme, mapType, isMapReady]);

  // Update Markers Incrementally (Prevents re-polling from closing active popups)
  useEffect(() => {
    const map = mapInstanceRef.current;
    const markersLayer = markersLayerRef.current;
    if (!map || !markersLayer) return;

    // Filter threats that have valid coordinates and valid locations
    const validThreats = threats.filter(isValidLocationThreat);

    // Group threats by coordinates key
    const coordinatesMap = new Map<string, Threat[]>();
    validThreats.forEach((t) => {
      const key = `${t.latitude!.toFixed(4)},${t.longitude!.toFixed(4)}`;
      if (!coordinatesMap.has(key)) coordinatesMap.set(key, []);
      coordinatesMap.get(key)!.push(t);
    });

    const activeMarkers = activeMarkersRef.current;
    const currentKeys = new Set(coordinatesMap.keys());

    // 1. Remove markers that are no longer present
    activeMarkers.forEach((value, key) => {
      if (!currentKeys.has(key)) {
        markersLayer.removeLayer(value.core);
        markersLayer.removeLayer(value.pulse);
        activeMarkers.delete(key);
      }
    });

    // 2. Add or update markers incrementally
    coordinatesMap.forEach((groupedThreats, key) => {
      const [lat, lng] = key.split(",").map(Number);
      const maxThreat = Math.max(...groupedThreats.map((t) => t.threat_score));

      // Calculate content hash to determine if anything changed
      const contentHash = groupedThreats.map((t) => `${t.id}-${t.threat_score}-${t.keyword}`).join(",");

      let color = "#10b981";
      let severityClass = "threat-low";
      if (maxThreat >= 85) {
        color = "#ef4444";
        severityClass = "threat-high";
      } else if (maxThreat >= 50) {
        color = "#f59e0b";
        severityClass = "threat-medium";
      }

      const radius = 7 + Math.min(maxThreat / 12, 10);
      const firstThreat = groupedThreats[0];
      const locationTitle = `${firstThreat.city?.toUpperCase() || "BİLİNMEYEN"} / ${firstThreat.district?.toUpperCase() || firstThreat.region?.toUpperCase() || "GENEL"}`;

      // Extract unique platform names
      const platforms = Array.from(new Set(groupedThreats.map(t => {
        if (t.is_telegram) return "TELEGRAM";
        if (t.display_name.includes('📰')) return "WEB SİTESİ";
        if (t.username?.startsWith('r/')) return "REDDIT";
        return "TWITTER/X";
      })));

      // Hover Tooltip content
      const hoverContent = `
        <div class="tactical-tooltip">
          <div style="font-weight: bold; color: var(--tactical-cyan); font-size: 11px; margin-bottom: 2px;">
            ${locationTitle}
          </div>
          <div style="font-size: 10px;">En Yüksek Risk: %${maxThreat}</div>
          <div style="font-size: 10px;">Olay Sayısı: ${groupedThreats.length}</div>
          <div style="font-size: 10px; color: var(--tactical-green); margin-top: 3px; font-family: 'Share Tech Mono'; font-weight: bold;">
            Kaynaklar: ${platforms.join(", ")}
          </div>
        </div>
      `;

      const existing = activeMarkers.get(key);

      if (existing) {
        // If marker already exists, check if content changed
        if (existing.contentHash !== contentHash) {
          // Update sizes and styles dynamically
          existing.pulse.setRadius(radius * 1.6);
          existing.pulse.setStyle({ color: color, fillColor: color });

          existing.core.setRadius(radius);
          existing.core.setStyle({ color: color, fillColor: color });

          // Update tooltip content dynamically
          existing.core.setTooltipContent(hoverContent);

          // Update click event listener with updated firstThreat
          existing.core.off('click');
          existing.core.on('click', () => {
            if (onThreatClick) onThreatClick(firstThreat);
          });

          existing.contentHash = contentHash;
        }
      } else {
        // Create outer pulse ring
        const pulse = L.circleMarker([lat, lng], {
          radius: radius * 1.6,
          color: color,
          fillColor: color,
          fillOpacity: 0.06,
          weight: 1,
          className: `tactical-pulse-ring`,
        }).addTo(markersLayer);

        // Create core marker
        const core = L.circleMarker([lat, lng], {
          radius: radius,
          color: color,
          fillColor: color,
          fillOpacity: 0.3,
          weight: 2,
          className: `tactical-core-node`,
        });

        core.bindTooltip(hoverContent, {
          direction: "top",
          sticky: true,
          opacity: 0.95,
          className: "custom-leaflet-tooltip"
        });

        // Trigger parent callback on click to show center modal instead of Leaflet popup
        core.on('click', () => {
          if (onThreatClick) onThreatClick(firstThreat);
        });

        core.addTo(markersLayer);

        // Save reference
        activeMarkers.set(key, { core, pulse, contentHash });
      }
    });

    // 3. Dynamically adjust map bounds ONCE on initial load of active markers
    const hasActiveMarkers = markersLayer.getLayers().length > 0;
    if (hasActiveMarkers && !hasFittedBoundsRef.current) {
      try {
        map.fitBounds(markersLayer.getBounds(), { padding: [50, 50], maxZoom: 6 });
        hasFittedBoundsRef.current = true;
      } catch (err) {
        console.error("Map fitBounds failed:", err);
      }
    } else if (!hasActiveMarkers) {
      hasFittedBoundsRef.current = false;
    }
  }, [threats, isMapReady]);

  const handleResetView = () => {
    mapInstanceRef.current?.setView([39.0, 35.0], 6);
  };

  return (
    <div className="tac-panel map-panel">
      <div className="tac-panel-head">
        <div className="tac-panel-title">
          <span className="ind-dot red" />
          Coğrafi İstihbarat Taktiksel Haritası
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button 
            onClick={() => setMapType(prev => prev === 'default' ? 'satellite' : 'default')} 
            className="tac-btn" 
            style={{ 
              padding: '3px 8px', 
              fontSize: '10px', 
              border: mapType === 'satellite' ? '1px solid #00f0ff' : '1px solid rgba(255,255,255,0.15)',
              color: mapType === 'satellite' ? '#00f0ff' : 'rgba(255,255,255,0.7)',
              boxShadow: mapType === 'satellite' ? '0 0 8px rgba(0, 240, 255, 0.25)' : 'none',
              background: mapType === 'satellite' ? 'rgba(0, 240, 255, 0.08)' : 'transparent',
              fontWeight: mapType === 'satellite' ? 'bold' : 'normal',
              cursor: 'pointer'
            }}
          >
            {mapType === 'satellite' ? '📡 UYDU HARİTASI' : '🗺️ ŞEMA HARİTA'}
          </button>
          <button onClick={handleResetView} className="tac-btn" style={{ padding: '3px 8px', fontSize: '10px', cursor: 'pointer' }}>
            SIFIRLA
          </button>
          <span className="tac-panel-tag" style={{ color: 'var(--tactical-green)' }}>
            {threats.filter(isValidLocationThreat).length} DÜĞÜM
          </span>
        </div>
      </div>
      <div className="map-body">
        <div className="radar-sweep-effect" />
        <div ref={mapContainerRef} className="tactical-leaflet-map" style={{ height: "100%", width: "100%" }} />
        <div className="map-telemetry-overlay">
          <div className="telemetry-row">
            <span className="telemetry-label">BÖLGE:</span>
            <span className="telemetry-value text-green">TR/ANADOLU</span>
          </div>
          <div className="telemetry-row">
            <span className="telemetry-label">GÖRÜNTÜ:</span>
            <span className="telemetry-value text-cyan" style={{ color: '#00f0ff', fontWeight: 'bold' }}>{mapType === 'satellite' ? 'GERÇEK UYDU (ESRI)' : 'TAKTİKSEL Vektör'}</span>
          </div>
          <div className="telemetry-row">
            <span className="telemetry-label">DÜĞÜM SAYISI:</span>
            <span className="telemetry-value text-amber">{threats.filter(isValidLocationThreat).length}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
