'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import dynamic from 'next/dynamic';

const TacticalMap = dynamic(() => import('./TacticalMap'), {
  ssr: false,
  loading: () => (
    <div className="tac-panel map-panel" style={{ minHeight: '460px', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
      <span style={{ fontFamily: 'Share Tech Mono', fontSize: '12px', color: 'var(--tactical-green)', letterSpacing: '2px' }}>
        RADAR İSTİHBARAT TARAMA MERKEZİ...
      </span>
    </div>
  ),
});

/* ─── Type Definitions ─── */

interface SystemMetrics {
  uptime: string;
  cpu_usage: number;
  memory_usage: number;
  storage_usage: number;
}

interface LogEntry {
  timestamp: string;
  type: 'info' | 'success' | 'warn' | 'error';
  message: string;
}

interface Tweet {
  id?: number;
  username: string;
  display_name: string;
  tweet_text: string;
  created_at: string;
  tweet_url: string;
  city?: string;
  region?: string;
  district?: string | null;
  latitude?: number;
  longitude?: number;
  threat_score?: number;
}

interface WatchlistItem {
  id: number;
  keyword: string;
  created_at: string;
}

interface ThreatTweet {
  id: number;
  watchlist_id: number;
  keyword: string;
  username: string;
  display_name: string;
  tweet_text: string;
  created_at: string;
  tweet_url: string;
  city: string | null;
  region: string | null;
  district: string | null;
  latitude: number | null;
  longitude: number | null;
  threat_score: number;
  is_telegram?: boolean;
  media_path?: string | null;
  media_type?: string | null;
}

interface DashboardStats {
  total_threats: number;
  active_watchlists: number;
  total_events: number;
  total_entities: number;
  critical_threats: number;
  high_threats: number;
  low_threats: number;
  keyword_distribution: { keyword: string; count: number }[];
  heatmap: { city: string; count: number; avg_score: number; lat: number; lng: number }[];
}

interface EventItem {
  id: number;
  title: string;
  keyword: string;
  location: string | null;
  start_time: string;
  end_time: string;
  magnitude: number;
  tweet_count: number;
}

interface EntityItem {
  id: number;
  name: string;
  type: string;
  frequency: number;
}

/* ─── API Helper ─── */
const getApiUrl = () => {
  if (typeof window !== 'undefined') {
    const hostname = window.location.hostname;
    // If the frontend is loaded via an IP or custom domain, dynamically connect to port 8000 on that same host.
    if (hostname && hostname !== 'localhost' && hostname !== '127.0.0.1') {
      return `http://${hostname}:8000`;
    }
  }
  return process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
};
const API = getApiUrl();

/* ─── Component ─── */

export default function Home() {
  // Authentication states
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);
  const [registerSuccess, setRegisterSuccess] = useState('');

  // Toggles for telemetry and logs
  const [showTelemetry, setShowTelemetry] = useState(true);
  const [showLogs, setShowLogs] = useState(true);

  // Connection states
  const [backendStatus, setBackendStatus] = useState<'online' | 'offline'>('offline');
  const [dbStatus, setDbStatus] = useState<'online' | 'offline'>('offline');
  const [systemMetrics, setSystemMetrics] = useState<SystemMetrics>({
    uptime: '00:00:00', cpu_usage: 0, memory_usage: 0, storage_usage: 38.4,
  });

  // Clock
  const [currentTime, setCurrentTime] = useState('00:00:00');
  const [localTime, setLocalTime] = useState('00:00:00');

  // Theme state
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  // Terminal logs
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const termRef = useRef<HTMLDivElement>(null);

  // Live Feed search
  const [keyword, setKeyword] = useState('');
  const [activeQuery, setActiveQuery] = useState('_watchlist');
  const [tweets, setTweets] = useState<Tweet[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Threats list
  const [threats, setThreats] = useState<ThreatTweet[]>([]);
  const [isScanningThreats, setIsScanningThreats] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [autoScan, setAutoScan] = useState(false);
  const [autoScanIntervalMin, setAutoScanIntervalMin] = useState(5);
  const [autoScanCountdown, setAutoScanCountdown] = useState(0);
  const autoScanRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoScanCountdownRef = useRef<ReturnType<typeof setInterval> | null>(null);



  // Twitter Accounts & Credentials States
  const [twitterAccounts, setTwitterAccounts] = useState<any[]>([]);
  const [newTwitterUsername, setNewTwitterUsername] = useState('');
  const [isAddingTwitterAccount, setIsAddingTwitterAccount] = useState(false);
  const [twitterUser, setTwitterUser] = useState('');
  const [twitterPass, setTwitterPass] = useState('');
  const [twitterEmail, setTwitterEmail] = useState('');
  const [alt1User, setAlt1User] = useState('');
  const [alt1Pass, setAlt1Pass] = useState('');
  const [alt1Email, setAlt1Email] = useState('');
  const [alt2User, setAlt2User] = useState('');
  const [alt2Pass, setAlt2Pass] = useState('');
  const [alt2Email, setAlt2Email] = useState('');
  const [alt3User, setAlt3User] = useState('');
  const [alt3Pass, setAlt3Pass] = useState('');
  const [alt3Email, setAlt3Email] = useState('');
  const [twitterCredsStatus, setTwitterCredsStatus] = useState<any>({ configured: false });
  const [isConfiguringTwitter, setIsConfiguringTwitter] = useState(false);
  const [twitterCookie, setTwitterCookie] = useState('');
  const [alt1Cookie, setAlt1Cookie] = useState('');
  const [alt2Cookie, setAlt2Cookie] = useState('');
  const [alt3Cookie, setAlt3Cookie] = useState('');

  // Watchlist (Tags) & Websites States
  const [watchlists, setWatchlists] = useState<any[]>([]);
  const [newKeyword, setNewKeyword] = useState('');
  const [isAddingKeyword, setIsAddingKeyword] = useState(false);
  const [websites, setWebsites] = useState<any[]>([]);
  const [newSiteUrl, setNewSiteUrl] = useState('');
  const [newSiteName, setNewSiteName] = useState('');
  const [isAddingWebsite, setIsAddingWebsite] = useState(false);

  // Collapsible toggle states (All hidden/collapsed by default!)
  const [showTagsSection, setShowTagsSection] = useState(false);
  const [showWebsitesSection, setShowWebsitesSection] = useState(false);
  const [showRedditSection, setShowRedditSection] = useState(false);
  const [showTelegramSection, setShowTelegramSection] = useState(false);
  const [showWeatherSection, setShowWeatherSection] = useState(true);
  const [showAbuseIpSection, setShowAbuseIpSection] = useState(false);

  // Weather States
  const [weatherCity, setWeatherCity] = useState('');
  const [weatherData, setWeatherData] = useState<any>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [modalWeather, setModalWeather] = useState<any | null>(null);

  // AbuseIPDB CTI States
  const [ctiIp, setCtiIp] = useState('');
  const [ctiIpData, setCtiIpData] = useState<any>(null);
  const [ctiIpLoading, setCtiIpLoading] = useState(false);
  const [ctiIpError, setCtiIpError] = useState<string | null>(null);

  const [showVtSection, setShowVtSection] = useState(false);

  // VirusTotal CTI States
  const [vtSearchType, setVtSearchType] = useState<'domain' | 'url' | 'hash'>('domain');
  const [vtQuery, setVtQuery] = useState('');
  const [vtData, setVtData] = useState<any>(null);
  const [vtLoading, setVtLoading] = useState(false);
  const [vtError, setVtError] = useState<string | null>(null);

  // Reddit Subreddit States
  const [redditSubreddits, setRedditSubreddits] = useState<any[]>([]);
  const [newSubredditName, setNewSubredditName] = useState('');
  const [isAddingSubreddit, setIsAddingSubreddit] = useState(false);

  // Reddit Direct Feed (bypasses watchlist keyword filtering)
  const [redditFeed, setRedditFeed] = useState<any[]>([]);
  const [redditLoading, setRedditLoading] = useState(false);
  const isFetchingRedditRef = useRef(false);

  // Active Main Navigation Tab
  const [activeTab, setActiveTab] = useState<'radar' | 'telegram'>('radar');

  // Telegram Config States
  const [telegramStatus, setTelegramStatus] = useState<any>({ configured: false, authorized: false, phone: null, connection_status: 'disconnected', metrics: { total_messages: 0, total_channels: 0, active_channels: 0 } });
  const [tgApiId, setTgApiId] = useState('');
  const [tgApiHash, setTgApiHash] = useState('');
  const [tgPhone, setTgPhone] = useState('');
  const [tgOtpCode, setTgOtpCode] = useState('');
  const [tg2faPassword, setTg2faPassword] = useState('');
  const [isConfiguringTg, setIsConfiguringTg] = useState(false);
  const [tgAuthStep, setTgAuthStep] = useState<'config' | 'otp' | '2fa' | 'authorized'>('config');

  // Telegram Channels & Messages
  const [telegramChannels, setTelegramChannels] = useState<any[]>([]);
  const [newTgChannel, setNewTgChannel] = useState('');
  const [isAddingTgChannel, setIsAddingTgChannel] = useState(false);
  const [telegramMessages, setTelegramMessages] = useState<any[]>([]);
  const [tgOnlyAlerts, setTgOnlyAlerts] = useState(false);
  const [tgSearchQuery, setTgSearchQuery] = useState('');

  // Telegram Analytics & Gallery
  const [telegramStats, setTelegramStats] = useState<any>({
    channel_activity: [],
    spike_activity: [],
    keyword_distribution: [],
    deleted_count: 0,
    forward_chains: [],
    media_gallery: [],
    channel_growth: []
  });
  
  // Expanded Message History IDs set
  const [expandedTgMsgHistory, setExpandedTgMsgHistory] = useState<Record<number, boolean>>({});
  
  // Settings view toggle is now managed by showTelegramSection

  // Helper functions for Telegram URL Deep Linking
  const openTelegramSource = (m: any) => {
    if (!m) return;
    const cleanUsername = m.channel_username ? String(m.channel_username).replace('@', '').trim() : '';
    if (cleanUsername) {
      window.open(`https://t.me/${cleanUsername}/${m.message_id}`, '_blank');
    } else if (m.channel_id) {
      const cleanId = String(m.channel_id).replace('-100', '').trim();
      window.open(`https://t.me/c/${cleanId}/${m.message_id}`, '_blank');
    }
  };

  const openChainSource = (c: any) => {
    if (!c) return;
    const cleanUsername = c.target_channel_username ? String(c.target_channel_username).replace('@', '').trim() : '';
    if (cleanUsername) {
      window.open(`https://t.me/${cleanUsername}/${c.msg_id}`, '_blank');
    } else if (c.target_channel_id) {
      const cleanId = String(c.target_channel_id).replace('-100', '').trim();
      window.open(`https://t.me/c/${cleanId}/${c.msg_id}`, '_blank');
    }
  };

  // Helper function to group Telegram album messages dynamically
  const groupTelegramMessages = (messages: any[]) => {
    if (!messages || messages.length === 0) return [];
    
    const grouped: any[] = [];
    let currentGroup: any = null;
    
    // Sort messages descending by date (newest first)
    const sorted = [...messages].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    
    for (let i = 0; i < sorted.length; i++) {
      const msg = sorted[i];
      const mediaItem = msg.media_path ? { path: msg.media_path, type: msg.media_type } : null;
      
      if (!currentGroup) {
        currentGroup = {
          ...msg,
          media_list: mediaItem ? [mediaItem] : []
        };
      } else {
        const timeDiff = Math.abs(new Date(currentGroup.date).getTime() - new Date(msg.date).getTime()) / 1000;
        
        // Group if same channel, within 5 seconds, and either has media
        if (currentGroup.channel_id === msg.channel_id && timeDiff <= 5 && (currentGroup.media_path || msg.media_path)) {
          if (mediaItem && !currentGroup.media_list.some((m: any) => m.path === mediaItem.path)) {
            currentGroup.media_list.push(mediaItem);
          }
          if (!currentGroup.text && msg.text) {
            currentGroup.text = msg.text;
          } else if (currentGroup.text && msg.text && !currentGroup.text.includes(msg.text)) {
            currentGroup.text += "\n" + msg.text;
          }
          currentGroup.threat_score = Math.max(currentGroup.threat_score, msg.threat_score);
          if (msg.matched_keyword && !currentGroup.matched_keyword) {
            currentGroup.matched_keyword = msg.matched_keyword;
          }
        } else {
          grouped.push(currentGroup);
          currentGroup = {
            ...msg,
            media_list: mediaItem ? [mediaItem] : []
          };
        }
      }
    }
    if (currentGroup) {
      grouped.push(currentGroup);
    }
    return grouped;
  };

  // Helper function to deduplicate identical Telegram messages and aggregate sharing channels
  const deduplicateSimilarMessages = (groupedMessages: any[]) => {
    if (!groupedMessages || groupedMessages.length === 0) return [];
    
    // Sort chronologically ascending to select the earliest message as the parent/original
    const sortedChronological = [...groupedMessages].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    
    const result: any[] = [];
    const textMap = new Map<string, any>();
    
    for (const msg of sortedChronological) {
      const cleanText = msg.text ? msg.text.trim().toLowerCase() : '';
      
      // Only deduplicate if message text is not empty and has a reasonable length (e.g. > 15 chars) to prevent false positives on simple words
      if (cleanText && cleanText.length > 15) {
        if (textMap.has(cleanText)) {
          const parentMsg = textMap.get(cleanText);
          if (!parentMsg.other_sharers) {
            parentMsg.other_sharers = [];
          }
          if (!parentMsg.other_sharers.some((s: any) => s.channel_id === msg.channel_id)) {
            parentMsg.other_sharers.push({
              channel_id: msg.channel_id,
              channel_title: msg.channel_title,
              channel_username: msg.channel_username,
              message_id: msg.message_id,
              date: msg.date
            });
          }
          parentMsg.threat_score = Math.max(parentMsg.threat_score, msg.threat_score);
        } else {
          const newMsg = {
            ...msg,
            other_sharers: []
          };
          result.push(newMsg);
          textMap.set(cleanText, newMsg);
        }
      } else {
        result.push({
          ...msg,
          other_sharers: []
        });
      }
    }
    
    // Return sorted descending (newest first) for rendering in the active signal feed
    return result.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  };

  // Matched Feed Filter Query
  const [feedSearchQuery, setFeedSearchQuery] = useState('');
  const [selectedCityFilter, setSelectedCityFilter] = useState('ALL');
  const [showOnlyCritical, setShowOnlyCritical] = useState(false);




  // Event Detailed Briefing Modal States
  const [selectedEvent, setSelectedEvent] = useState<EventItem | null>(null);
  const [eventTweets, setEventTweets] = useState<Tweet[]>([]);
  const [isLoadingEventTweets, setIsLoadingEventTweets] = useState(false);

  // Dashboard aggregates
  const [dashStats, setDashStats] = useState<DashboardStats | null>(null);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [topEntities, setTopEntities] = useState<EntityItem[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [alertTab, setAlertTab] = useState<'active' | 'resolved'>('active');
  const [intelData, setIntelData] = useState<{
    event_summary: string;
    risk_explanation: string;
    trend_summary: string;
    status: string;
    model: string;
  } | null>(null);
  const [isGeneratingIntel, setIsGeneratingIntel] = useState(false);

  /* ── Logging ── */
  const addLog = useCallback((type: LogEntry['type'], message: string) => {
    const timestamp = new Date().toLocaleTimeString();
    setLogs(prev => [...prev.slice(-50), { timestamp, type, message }]);
  }, []);

  // Session Recovery & Initialization
  useEffect(() => {
    // Initialize user database if not present
    const users = localStorage.getItem('tac_users');
    if (!users) {
      localStorage.setItem('tac_users', JSON.stringify({ admin: 'admin' }));
    }

    const auth = localStorage.getItem('tac_auth');
    if (auth === 'true') {
      setIsLoggedIn(true);
      addLog('success', 'OPERATÖR KİLİDİ AÇILDI: ERİŞİM SAĞLANDI.');
    } else {
      addLog('warn', 'OPERATÖR KİLİDİ TESPİT EDİLDİ: ANAHTAR GİRİŞİ GEREKLİ.');
    }

    const savedTheme = localStorage.getItem('tac_theme') || 'dark';
    setTheme(savedTheme as 'dark' | 'light');
    if (savedTheme === 'light') {
      document.body.classList.add('light-theme');
    } else {
      document.body.classList.remove('light-theme');
    }

    addLog('info', 'TAKTİKSEL OSINT PANELİ BAŞLATILDI.');
    addLog('info', 'AKTİF SERVİS DÜĞÜMLERİNE BAĞLANILIYOR...');
  }, [addLog]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const usersStr = localStorage.getItem('tac_users') || '{"admin":"admin"}';
    try {
      const users = JSON.parse(usersStr);
      if (users[loginUser] && users[loginUser] === loginPass) {
        localStorage.setItem('tac_auth', 'true');
        setIsLoggedIn(true);
        setLoginError('');
        addLog('success', `ERİŞİM SAĞLANDI: OPERATÖR '${loginUser.toUpperCase()}' İMZASI ONAYLANDI.`);
      } else {
        setLoginError('HATA: GEÇERSİZ KULLANICI ADI VEYA ŞİFRE.');
        addLog('error', 'GİRİŞ BAŞARISIZ: YANLIŞ ŞİFRE VEYA İMZA.');
      }
    } catch {
      setLoginError('HATA: OPERATÖR VERİ TABANI ERİŞİM HATASI.');
    }
  };

  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();
    const userTrimmed = loginUser.trim();
    const passTrimmed = loginPass.trim();
    if (!userTrimmed || !passTrimmed) {
      setLoginError('HATA: KULLANICI ADI VEYA ŞİFRE BOŞ OLAMAZ.');
      return;
    }
    const usersStr = localStorage.getItem('tac_users') || '{"admin":"admin"}';
    try {
      const users = JSON.parse(usersStr);
      if (users[userTrimmed]) {
        setLoginError('HATA: BU OPERATÖR KİMLİĞİ ZATEN KAYITLI.');
        addLog('warn', `KAYIT ENGELİ: OPERATÖR KİMLİĞİ '${userTrimmed.toUpperCase()}' ZATEN KAYITLI.`);
      } else {
        users[userTrimmed] = passTrimmed;
        localStorage.setItem('tac_users', JSON.stringify(users));
        setRegisterSuccess('OPERATÖR KAYDI BAŞARILI! GİRİŞ YAPABİLİRSİNİZ.');
        setLoginError('');
        addLog('success', `KAYIT: OPERATÖR '${userTrimmed.toUpperCase()}' BAŞARIYLA KAYDEDİLDİ.`);
        setTimeout(() => {
          setIsRegistering(false);
          setRegisterSuccess('');
          setLoginPass('');
        }, 1500);
      }
    } catch {
      setLoginError('HATA: KAYIT İŞLEMİ BAŞARISIZ.');
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('tac_auth');
    setIsLoggedIn(false);
    setLoginUser('');
    setLoginPass('');
    addLog('warn', 'OPERATÖR BAĞLANTISI KESİLDİ: GÜVENLİK TÜNELİ KAPATILDI.');
  };

  const toggleTheme = () => {
    const newTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(newTheme);
    localStorage.setItem('tac_theme', newTheme);
    if (newTheme === 'light') {
      document.body.classList.add('light-theme');
      addLog('success', 'TEMA GÜNCELLEMESİ: SİSTEM AÇIK TEMA TELEMETRİ MODUNA GEÇTİ.');
    } else {
      document.body.classList.remove('light-theme');
      addLog('success', 'TEMA GÜNCELLEMESİ: SİSTEM KOYU TEMA GİZLİLİK MODUNA GEÇTİ.');
    }
  };

  const handleEventClick = async (eventItem: EventItem) => {
    setSelectedEvent(eventItem);
    setEventTweets([]);
    setIsLoadingEventTweets(true);
    addLog('info', `ID-${eventItem.id} OLAYI İÇİN İLİŞKİLİ VERİ RAPORU ALINIYOR...`);
    try {
      const res = await fetch(`${API}/api/event/${eventItem.id}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setEventTweets(data.tweets || []);
        addLog('success', `RAPOR ALINDI: ${data.tweets?.length || 0} GÜVENLİ VERİ AKIŞI İLİŞKİLENDİRİLDİ.`);
      } else {
        addLog('error', `OLAY GİZLİ İSTİHBARAT VERİSİ ALINAMADI.`);
      }
    } catch {
      addLog('error', `OLAY RAPORLAMASI ZAMAN AŞIMI HATASI.`);
    } finally {
      setIsLoadingEventTweets(false);
    }
  };

  const handleSearchWeather = async (cityToSearch: string) => {
    if (!cityToSearch.trim()) return;
    setWeatherLoading(true);
    setWeatherError(null);
    addLog('info', `OPENWEATHER: '${cityToSearch.toUpperCase()}' İÇİN METEOROLOJİK VERİ ALINIYOR...`);
    try {
      const res = await fetch(`${API}/api/weather/current?city=${encodeURIComponent(cityToSearch)}`);
      if (res.ok) {
        const data = await res.json();
        setWeatherData(data);
        addLog('success', `METEOROLOJİ RAPORU: ${data.city.toUpperCase()} RAPORU BAŞARIYLA ALINDI.`);
      } else {
        const err = await res.json();
        setWeatherError(err.detail || 'Hava durumu bilgisi alınamadı.');
        addLog('error', `OPENWEATHER HATASI: ARANAN ŞEHİR VERİSİ BULUNAMADI.`);
      }
    } catch {
      setWeatherError('Bağlantı zaman aşımına uğradı.');
      addLog('error', `OPENWEATHER AĞ BAĞLANTI HATASI.`);
    } finally {
      setWeatherLoading(false);
    }
  };

  const handleSearchIpReputation = async (ipToSearch: string) => {
    if (!ipToSearch.trim()) return;
    setCtiIpLoading(true);
    setCtiIpError(null);
    addLog('info', `ABUSEIPDB CTI: '${ipToSearch}' IP REPUTATION SORGULANIYOR...`);
    try {
      const res = await fetch(`${API}/api/cti/abuseipdb?ip=${encodeURIComponent(ipToSearch.trim())}`);
      if (res.ok) {
        const data = await res.json();
        setCtiIpData(data);
        addLog('success', `CTI RAPORU: ${ipToSearch} REPUTATION SKORU %${data.abuse_score}.`);
      } else {
        const err = await res.json();
        setCtiIpError(err.detail || 'IP reputation verisi alınamadı.');
        addLog('error', `ABUSEIPDB HATASI: IP REPUTATION SORGUSU BAŞARISIZ.`);
      }
    } catch {
      setCtiIpError('Bağlantı zaman aşımına uğradı.');
      addLog('error', `ABUSEIPDB AĞ BAĞLANTI HATASI.`);
    } finally {
      setCtiIpLoading(false);
    }
  };

  const handleSearchVt = async (type: 'domain' | 'url' | 'hash', queryToSearch: string) => {
    if (!queryToSearch.trim()) return;
    setVtLoading(true);
    setVtError(null);
    setVtSearchType(type);
    setVtQuery(queryToSearch.trim());
    addLog('info', `VIRUSTOTAL CTI: '${queryToSearch}' ${type.toUpperCase()} SORGULANIYOR...`);
    try {
      const res = await fetch(`${API}/api/cti/virustotal/${type}?${type}=${encodeURIComponent(queryToSearch.trim())}`);
      if (res.ok) {
        const data = await res.json();
        setVtData(data);
        addLog('success', `VIRUSTOTAL RAPORU: ${queryToSearch} TESPİT ORANI: ${data.malicious} motor zararlı buldu.`);
      } else {
        const err = await res.json();
        setVtError(err.detail || 'VirusTotal reputation verisi alınamadı.');
        addLog('error', `VIRUSTOTAL HATASI: SORGULAMA BAŞARISIZ.`);
      }
    } catch {
      setVtError('Bağlantı zaman aşımına uğradı.');
      addLog('error', `VIRUSTOTAL AĞ BAĞLANTI HATASI.`);
    } finally {
      setVtLoading(false);
    }
  };

  const renderTextWithCtiLinks = (text: string) => {
    if (!text) return '';
    
    // Pattern captures: IP address (Group 1), File Hash (Group 2), URL (Group 3)
    const pattern = /(\b(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\b)|(\b[a-fA-F0-9]{64}\b|\b[a-fA-F0-9]{40}\b|\b[a-fA-F0-9]{32}\b)|(https?:\/\/(?:www\.)?[-a-zA-Z0-9@:%._\+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b(?:[-a-zA-Z0-9()@:%_\+.~#?&//=]*))/g;
    
    const parts = text.split(pattern);
    if (parts.length === 1) {
      return text;
    }
    
    const resultElements: any[] = [];
    for (let i = 0; i < parts.length; i += 4) {
      if (parts[i]) {
        resultElements.push(parts[i]);
      }
      
      const ip = parts[i + 1];
      if (ip) {
        resultElements.push(
          <button
            key={`ip-${i}`}
            onClick={(e) => {
              e.stopPropagation();
              setShowAbuseIpSection(true);
              setCtiIp(ip);
              handleSearchIpReputation(ip);
            }}
            className="cti-ip-link"
            style={{
              background: 'rgba(139, 92, 246, 0.15)',
              border: '1px solid rgba(139, 92, 246, 0.45)',
              color: '#a78bfa',
              padding: '1px 4px',
              borderRadius: '3px',
              fontFamily: 'Share Tech Mono',
              fontSize: '11px',
              cursor: 'pointer',
              fontWeight: 'bold',
              margin: '0 2px',
              display: 'inline-block',
              transition: 'all 0.2s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(139, 92, 246, 0.3)';
              e.currentTarget.style.borderColor = 'rgba(139, 92, 246, 0.8)';
              e.currentTarget.style.boxShadow = '0 0 6px rgba(139, 92, 246, 0.4)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'rgba(139, 92, 246, 0.15)';
              e.currentTarget.style.borderColor = 'rgba(139, 92, 246, 0.45)';
              e.currentTarget.style.boxShadow = 'none';
            }}
            title="AbuseIPDB CTI Sorgusu Yap"
          >
            🔒 {ip}
          </button>
        );
      }
      
      const fileHash = parts[i + 2];
      if (fileHash) {
        resultElements.push(
          <button
            key={`hash-${i}`}
            onClick={(e) => {
              e.stopPropagation();
              setShowVtSection(true);
              setVtSearchType('hash');
              setVtQuery(fileHash);
              handleSearchVt('hash', fileHash);
            }}
            className="cti-hash-link"
            style={{
              background: 'rgba(239, 68, 68, 0.15)',
              border: '1px solid rgba(239, 68, 68, 0.45)',
              color: '#f87171',
              padding: '1px 4px',
              borderRadius: '3px',
              fontFamily: 'Share Tech Mono',
              fontSize: '11px',
              cursor: 'pointer',
              fontWeight: 'bold',
              margin: '0 2px',
              display: 'inline-block',
              transition: 'all 0.2s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(239, 68, 68, 0.3)';
              e.currentTarget.style.borderColor = 'rgba(239, 68, 68, 0.8)';
              e.currentTarget.style.boxShadow = '0 0 6px rgba(239, 68, 68, 0.4)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'rgba(239, 68, 68, 0.15)';
              e.currentTarget.style.borderColor = 'rgba(239, 68, 68, 0.45)';
              e.currentTarget.style.boxShadow = 'none';
            }}
            title="VirusTotal Hash İtibar Sorgusu Yap"
          >
            🔑 {fileHash.substring(0, 8)}...
          </button>
        );
      }
      
      const urlMatch = parts[i + 3];
      if (urlMatch) {
        resultElements.push(
          <button
            key={`url-${i}`}
            onClick={(e) => {
              e.stopPropagation();
              setShowVtSection(true);
              setVtSearchType('url');
              setVtQuery(urlMatch);
              handleSearchVt('url', urlMatch);
            }}
            className="cti-url-link"
            style={{
              background: 'rgba(239, 68, 68, 0.15)',
              border: '1px solid rgba(239, 68, 68, 0.45)',
              color: '#f87171',
              padding: '1px 4px',
              borderRadius: '3px',
              fontFamily: 'Share Tech Mono',
              fontSize: '11px',
              cursor: 'pointer',
              fontWeight: 'bold',
              margin: '0 2px',
              display: 'inline-block',
              transition: 'all 0.2s ease',
              maxWidth: '180px',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              verticalAlign: 'middle'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(239, 68, 68, 0.3)';
              e.currentTarget.style.borderColor = 'rgba(239, 68, 68, 0.8)';
              e.currentTarget.style.boxShadow = '0 0 6px rgba(239, 68, 68, 0.4)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'rgba(239, 68, 68, 0.15)';
              e.currentTarget.style.borderColor = 'rgba(239, 68, 68, 0.45)';
              e.currentTarget.style.boxShadow = 'none';
            }}
            title={`VirusTotal URL İtibar Sorgusu Yap:\n${urlMatch}`}
          >
            🔗 {urlMatch}
          </button>
        );
      }
    }
    
    return <>{resultElements}</>;
  };

  const renderTextWithIpLinks = renderTextWithCtiLinks;

  // Auto-fetch weather when briefing modal is opened
  useEffect(() => {
    if (selectedEvent && selectedEvent.location && selectedEvent.location !== 'Genel' && selectedEvent.location !== 'Bilinmeyen') {
      setModalWeather(null);
      fetch(`${API}/api/weather/current?city=${encodeURIComponent(selectedEvent.location)}`)
        .then(res => {
          if (res.ok) return res.json();
          throw new Error();
        })
        .then(data => {
          setModalWeather(data);
        })
        .catch(() => {
          setModalWeather(null);
        });
    } else {
      setModalWeather(null);
    }
  }, [selectedEvent]);



  // Clock tick
  useEffect(() => {
    const updateClocks = () => {
      const now = new Date();
      setCurrentTime(now.toISOString().substring(11, 19));
      setLocalTime(now.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Europe/Istanbul' }));
    };
    updateClocks();
    const t = setInterval(updateClocks, 1000);
    return () => clearInterval(t);
  }, []);

  // Auto-scroll terminal
  useEffect(() => {
    termRef.current?.scrollTo({ top: termRef.current.scrollHeight, behavior: 'smooth' });
  }, [logs]);

  // Esc key to close modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedEvent(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);



  /* ── Data Fetchers ── */

  const fetchTweets = useCallback(async (q: string, silent = false) => {
    if (!q) return;
    if (!silent) setIsSearching(true);
    try {
      const res = await fetch(`${API}/api/search?q=${encodeURIComponent(q)}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        const results = data.results || [];
        setTweets(results);
        if (!silent) addLog('info', `CANLI AKIŞ: '${q.toUpperCase()}' — ${results.length} GİRDİ.`);
      }
    } catch { if (!silent) addLog('error', `CANLI VERİ AKIŞI ALINAMADI.`); }
    finally { if (!silent) setIsSearching(false); }
  }, [addLog]);
  const fetchWebsites = useCallback(async () => {
    try {
      const res = await fetch(`${API}/api/websites`, { cache: 'no-store' });
      if (res.ok) setWebsites(await res.json());
    } catch {}
  }, []);

  const fetchWatchlists = useCallback(async () => {
    try {
      const res = await fetch(`${API}/api/watchlist`, { cache: 'no-store' });
      if (res.ok) setWatchlists(await res.json());
    } catch {}
  }, []);

  const handleAddWebsite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSiteUrl) return;
    setIsAddingWebsite(true);
    try {
      const res = await fetch(`${API}/api/websites`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: newSiteUrl, name: newSiteName || newSiteUrl }),
      });
      if (res.ok) {
        addLog('success', `KAYNAK SİTE EKLENDİ: ${newSiteUrl}`);
        setNewSiteUrl('');
        setNewSiteName('');
        fetchWebsites();
      }
    } catch {
      addLog('error', `KAYNAK SİTE EKLEME HATASI.`);
    } finally {
      setIsAddingWebsite(false);
    }
  };

  const handleDeleteWebsite = async (id: number, url: string) => {
    try {
      const res = await fetch(`${API}/api/websites/${id}`, { method: 'DELETE' });
      if (res.ok) {
        addLog('success', `KAYNAK SİTE SİLİNDİ: ${url}`);
        fetchWebsites();
      }
    } catch {
      addLog('error', `KAYNAK SİTE SİLME HATASI.`);
    }
  };

  const handleOpmlUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || backendStatus !== 'online') return;
    
    // File size limit: 5MB
    const MAX_SIZE = 5 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      addLog('error', 'HATA: OPML Dosya boyutu 5MB sınırını aşamaz.');
      e.target.value = '';
      return;
    }
    
    addLog('info', `OPML YÜKLENİYOR: '${file.name}' dosyası ayrıştırılıyor...`);
    
    const formData = new FormData();
    formData.append('file', file);
    
    try {
      const res = await fetch(`${API}/api/websites/opml`, {
        method: 'POST',
        body: formData,
      });
      
      if (res.ok) {
        const data = await res.json();
        addLog('success', `BAŞARILI: ${data.message}`);
        fetchWebsites();
      } else {
        const err = await res.json();
        addLog('error', `HATA: ${err.detail || 'OPML ayrıştırma hatası.'}`);
      }
    } catch {
      addLog('error', 'HATA: OPML yükleme sırasında ağ hatası.');
    } finally {
      e.target.value = '';
    }
  };

  const handleAddWatchlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyword) return;
    setIsAddingKeyword(true);
    try {
      const res = await fetch(`${API}/api/watchlist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keyword: newKeyword }),
      });
      if (res.ok) {
        addLog('success', `İZLEME ETİKETİ EKLENDİ: #${newKeyword.toUpperCase()}`);
        setNewKeyword('');
        fetchWatchlists();
        fetchThreats(true);
        fetchDashboardStats();
      }
    } catch {
      addLog('error', `ETİKET EKLEME HATASI.`);
    } finally {
      setIsAddingKeyword(false);
    }
  };

  const handleBulkAddWatchlists = async (rawKeywords: string) => {
    if (!rawKeywords.trim()) return;
    setIsAddingKeyword(true);
    const list = rawKeywords.split(/[,;\n\s]+/).map(k => k.trim().toUpperCase()).filter(Boolean);
    if (list.length === 0) {
      setIsAddingKeyword(false);
      return;
    }
    try {
      const res = await fetch(`${API}/api/watchlist/bulk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keywords: list }),
      });
      if (res.ok) {
        addLog('success', `TOPLU ETİKET EKLENDİ: ${list.join(', ')}`);
        fetchWatchlists();
        fetchThreats(true);
        fetchDashboardStats();
      }
    } catch {
      addLog('error', `TOPLU ETİKET EKLEME HATASI.`);
    } finally {
      setIsAddingKeyword(false);
    }
  };

  const handleDeleteWatchlist = async (id: number, keyword: string) => {
    try {
      const res = await fetch(`${API}/api/watchlist/${id}`, { method: 'DELETE' });
      if (res.ok) {
        addLog('success', `İZLEME ETİKETİ SİLİNDİ: #${keyword}`);
        fetchWatchlists();
        fetchThreats(true);
        fetchDashboardStats();
      }
    } catch {
      addLog('error', `ETİKET SİLME HATASI.`);
    }
  };

  const fetchTwitterAccounts = useCallback(async () => {
    try {
      const res = await fetch(`${API}/api/twitter/accounts?t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) setTwitterAccounts(await res.json());
    } catch {}
  }, []);

  const fetchTwitterCredentials = useCallback(async () => {
    try {
      const res = await fetch(`${API}/api/twitter/credentials`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setTwitterCredsStatus(data);
        if (data.configured) {
          setTwitterUser(data.username || '');
          setTwitterPass(data.password || '');
          setTwitterEmail(data.email || '');
          
          setAlt1User(data.alt1_username || '');
          setAlt1Pass(data.alt1_password || '');
          setAlt1Email(data.alt1_email || '');
          
          setAlt2User(data.alt2_username || '');
          setAlt2Pass(data.alt2_password || '');
          setAlt2Email(data.alt2_email || '');
          
          setAlt3User(data.alt3_username || '');
          setAlt3Pass(data.alt3_password || '');
          setAlt3Email(data.alt3_email || '');
        }
      }
    } catch {}
  }, []);


  const fetchRedditSubreddits = useCallback(async () => {
    try {
      const res = await fetch(`${API}/api/reddit/subreddits`, { cache: 'no-store' });
      if (res.ok) setRedditSubreddits(await res.json());
    } catch {}
  }, []);

  const fetchRedditFeed = useCallback(async (force = false) => {
    if (isFetchingRedditRef.current) return;
    isFetchingRedditRef.current = true;
    setRedditLoading(true);
    try {
      const url = `${API}/api/reddit/feed${force ? '?force=true' : ''}`;
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setRedditFeed(Array.isArray(data) ? data : []);
      }
    } catch (e) {
      console.error('Reddit feed fetch error:', e);
    } finally {
      isFetchingRedditRef.current = false;
      setRedditLoading(false);
    }
  }, []);

  const handleAddSubreddit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubredditName.trim()) return;
    setIsAddingSubreddit(true);
    try {
      const res = await fetch(`${API}/api/reddit/subreddits`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newSubredditName.trim() }),
      });
      if (res.ok) {
        addLog('success', `REDDIT TOPLULUĞU EKLENDİ: r/${newSubredditName.trim()}`);
        setNewSubredditName('');
        fetchRedditSubreddits();
      }
    } catch {
      addLog('error', `REDDIT TOPLULUĞU EKLEME HATASI.`);
    } finally {
      setIsAddingSubreddit(false);
    }
  };

  const handleDeleteSubreddit = async (id: number, name: string) => {
    try {
      const res = await fetch(`${API}/api/reddit/subreddits/${id}`, { method: 'DELETE' });
      if (res.ok) {
        addLog('success', `REDDIT TOPLULUĞU SİLİNDİ: r/${name}`);
        fetchRedditSubreddits();
      }
    } catch {
      addLog('error', `REDDIT TOPLULUĞU SİLME HATASI.`);
    }
  };


  /* ─── Telegram Handler Functions ─── */

  const fetchTelegramStatus = useCallback(async () => {
    try {
      const res = await fetch(`${API}/api/telegram/status`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setTelegramStatus(data);
        if (data.authorized) {
          setTgAuthStep('authorized');
        }
      }
    } catch {}
  }, []);

  const fetchTelegramChannels = useCallback(async () => {
    try {
      const res = await fetch(`${API}/api/telegram/channels`, { cache: 'no-store' });
      if (res.ok) setTelegramChannels(await res.json());
    } catch {}
  }, []);

  const fetchTelegramMessages = useCallback(async (silent = false) => {
    try {
      let url = `${API}/api/telegram/messages?limit=100`;
      if (tgSearchQuery) {
        url += `&q=${encodeURIComponent(tgSearchQuery)}`;
      }
      if (tgOnlyAlerts) {
        url += `&only_alerts=true`;
      }
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setTelegramMessages(data);
        if (!silent) {
          addLog('info', `TELEGRAM VERİTABANI: ${data.length} adet mesaj günlüğü yüklendi.`);
        }
      }
    } catch {}
  }, [tgSearchQuery, tgOnlyAlerts, addLog]);

  const fetchTelegramStats = useCallback(async () => {
    try {
      const res = await fetch(`${API}/api/telegram/stats`, { cache: 'no-store' });
      if (res.ok) setTelegramStats(await res.json());
    } catch {}
  }, []);

  const handleConfigureTelegram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tgApiId || !tgApiHash || !tgPhone) {
      addLog('warn', 'TELEGRAM HATA: API ID, HASH ve Telefon Numarası zorunludur.');
      return;
    }
    setIsConfiguringTg(true);
    addLog('info', `TELEGRAM OPERATÖR YAPILANDIRMASI BAŞLATILIYOR: Yetkilendirme kodu isteniyor...`);
    try {
      const res = await fetch(`${API}/api/telegram/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_id: tgApiId, api_hash: tgApiHash, phone: tgPhone }),
      });
      const data = await res.json();
      if (res.ok && data.status === 'otp_sent') {
        addLog('success', `TELEGRAM OTP GÖNDERİLDİ: ${data.message}`);
        setTgAuthStep('otp');
      } else {
        addLog('error', `TELEGRAM YAPILANDIRMA HATA: ${data.detail || 'Bilinmeyen hata.'}`);
      }
    } catch {
      addLog('error', `TELEGRAM YAPILANDIRMA BAĞLANTI HATASI.`);
    } finally {
      setIsConfiguringTg(false);
    }
  };

  const handleVerifyTelegram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tgOtpCode) {
      addLog('warn', 'TELEGRAM HATA: Doğrulama kodu (OTP) girilmelidir.');
      return;
    }
    setIsConfiguringTg(true);
    addLog('info', `TELEGRAM KOD DOĞRULAMASI GÖNDERİLİYOR...`);
    try {
      const res = await fetch(`${API}/api/telegram/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: tgOtpCode, password: tg2faPassword || null }),
      });
      const data = await res.json();
      if (res.ok) {
        if (data.status === '2fa_required') {
          addLog('warn', 'TELEGRAM OTP DOĞRULANDI: İki aşamalı doğrulama (2FA) şifresi gerekli.');
          setTgAuthStep('2fa');
        } else if (data.status === 'authorized') {
          addLog('success', `TELEGRAM YETKİLENDİRİLDİ: Operatör bağlantısı başarıyla kuruldu.`);
          setTgAuthStep('authorized');
          fetchTelegramStatus();
          fetchTelegramChannels();
          fetchTelegramMessages();
        }
      } else {
        addLog('error', `TELEGRAM DOĞRULAMA HATA: ${data.detail || 'Hatalı kod.'}`);
      }
    } catch {
      addLog('error', `TELEGRAM BAĞLANTI HATASI.`);
    } finally {
      setIsConfiguringTg(false);
    }
  };

  const handleAddTelegramChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTgChannel.trim()) return;
    setIsAddingTgChannel(true);
    addLog('info', `TELEGRAM KANALI EKLENİYOR: ${newTgChannel.trim()}...`);
    try {
      const res = await fetch(`${API}/api/telegram/channels`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username_or_id: newTgChannel.trim() }),
      });
      if (res.ok) {
        const data = await res.json();
        addLog('success', `TELEGRAM KANALI EKLENDİ: ${data.title} (${data.username_or_id})`);
        setNewTgChannel('');
        fetchTelegramChannels();
        fetchTelegramStatus();
      } else {
        const err = await res.json();
        addLog('error', `TELEGRAM KANAL EKLEME HATASI: ${err.detail || 'Kanal bulunamadı veya çözümlenemedi.'}`);
      }
    } catch {
      addLog('error', `TELEGRAM KANAL EKLEME BAĞLANTI HATASI.`);
    } finally {
      setIsAddingTgChannel(false);
    }
  };

  const handleDeleteTelegramChannel = async (id: number, name: string) => {
    try {
      const res = await fetch(`${API}/api/telegram/channels/${id}`, { method: 'DELETE' });
      if (res.ok) {
        addLog('success', `TELEGRAM KANALI SİLİNDİ: ${name}`);
        fetchTelegramChannels();
        fetchTelegramStatus();
      }
    } catch {
      addLog('error', `TELEGRAM KANAL KALDIRMA HATASI.`);
    }
  };

  // Real-time WebSocket Stream for Telegram Message events
  useEffect(() => {
    if (backendStatus !== 'online') return;
    
    // Construct websocket URL
    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsHost = API.replace('http://', '').replace('https://', '');
    const wsUrl = `${wsProto}//${wsHost}/api/telegram/ws`;
    
    let ws: WebSocket | null = null;
    let reconnectTimeout: ReturnType<typeof setTimeout>;

    const connect = () => {
      ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        console.info("Successfully established connection to Telegram WebSocket stream server.");
      };

      ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          const { event: evType, data } = payload;
          
          if (evType === 'new_message') {
            setTelegramMessages(prev => [data, ...prev.slice(0, 99)]);
            
            // Trigger alerts for keywords matches
            if (data.matched_keyword) {
              addLog('warn', `ALARM [TELEGRAM]: '${data.channel_title}' kanalında eşleşen anahtar kelime: #${data.matched_keyword.toUpperCase()}`);
            } else {
              addLog('info', `TELEGRAM YENİ İLETİ: ${data.channel_title} kanalından yeni sinyal alındı.`);
            }
            
            // Refresh stats to keep charts updated
            fetchTelegramStats();
            fetchTelegramStatus();
          } 
          
          else if (evType === 'edit_message') {
            setTelegramMessages(prev => prev.map(m => {
              if (m.channel_id === data.channel_id && m.message_id === data.message_id) {
                const updatedHistory = m.edit_history || [];
                return {
                  ...m,
                  text: data.text,
                  matched_keyword: data.matched_keyword,
                  threat_score: data.threat_score,
                  edit_history: [{ old_text: data.old_text, edited_at: new Date().toISOString() }, ...updatedHistory]
                };
              }
              return m;
            }));
            addLog('warn', `TELEGRAM GÜNCELLEME: Kanal ID-${data.channel_id} üzerindeki mesaj ID-${data.message_id} editlendi.`);
            fetchTelegramStats();
          } 
          
          else if (evType === 'delete_message') {
            // Keep the card but visually highlight or log that it was deleted
            setTelegramMessages(prev => prev.map(m => {
              if (m.channel_id === data.channel_id && m.message_id === data.message_id) {
                return { ...m, is_deleted: true, text: `[MESAJ SİLİNDİ] ${m.text}` };
              }
              return m;
            }));
            addLog('warn', `TELEGRAM AŞINIMI: Kanal ID-${data.channel_id} üzerindeki mesaj ID-${data.message_id} silindi.`);
            fetchTelegramStats();
          }
        } catch (err) {
          console.error("Failed to parse WebSocket stream message.", err);
        }
      };

      ws.onclose = () => {
        console.warn("Telegram WebSocket Stream connection lost. Reconnecting in 3s...");
        reconnectTimeout = setTimeout(connect, 3000);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      ws?.close();
      clearTimeout(reconnectTimeout);
    };
  }, [backendStatus, fetchTelegramStats, fetchTelegramStatus, addLog]);

  const fetchThreats = useCallback(async (silent = false) => {
    try {
      const res = await fetch(`${API}/api/watchlist/tweets?limit=1000`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setThreats(data);
        if (!silent) addLog('info', `TEHDİT VERİTABANI: ${data.length} GİRDİ YÜKLENDİ.`);
      }
    } catch {}
  }, [addLog]);

  const fetchDashboardStats = useCallback(async () => {
    try {
      const res = await fetch(`${API}/api/dashboard/stats`, { cache: 'no-store' });
      if (res.ok) setDashStats(await res.json());
    } catch {}
  }, []);

  const fetchEvents = useCallback(async () => {
    try {
      const res = await fetch(`${API}/api/events?limit=30`, { cache: 'no-store' });
      if (res.ok) setEvents(await res.json());
    } catch {}
  }, []);

  const fetchTopEntities = useCallback(async () => {
    try {
      const res = await fetch(`${API}/api/entities/top?limit=20`, { cache: 'no-store' });
      if (res.ok) setTopEntities(await res.json());
    } catch {}
  }, []);

  const fetchAlerts = useCallback(async (silent = false) => {
    try {
      const res = await fetch(`${API}/api/alerts?status=${alertTab}&limit=50`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setAlerts(data);
        if (!silent) addLog('info', `ALARMLAR: ${data.length} adet ${alertTab === 'active' ? 'aktif' : 'çözülmüş'} alarm yüklendi.`);
      }
    } catch {
      if (!silent) addLog('error', `ALARM ALMA HATASI.`);
    }
  }, [alertTab, addLog]);

  const fetchIntelligenceSummary = useCallback(async (silent = false) => {
    if (!silent) setIsGeneratingIntel(true);
    try {
      const res = await fetch(`${API}/api/intelligence/summary`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setIntelData(data);
        if (!silent) {
          addLog(
            data.status === 'nominal' ? 'success' : 'warn',
            `YZ İSTİHBARAT: Rapor ${data.model.toUpperCase()} ile çözümlendi [${data.status.toUpperCase()}]`
          );
        }
      }
    } catch {
      if (!silent) addLog('error', `YZ İSTİHBARAT taraması başarısız.`);
    } finally {
      if (!silent) setIsGeneratingIntel(false);
    }
  }, [addLog]);

  const handleResolveAlert = async (id: number) => {
    if (backendStatus !== 'online') return;
    try {
      const r = await fetch(`${API}/api/alerts/${id}/resolve`, { method: 'PATCH' });
      if (r.ok) {
        addLog('success', `ALARM: ID-${id} alarmı çözüldü olarak işaretlendi.`);
        fetchAlerts(true);
        fetchDashboardStats();
      } else {
        addLog('error', `ALARM ÇÖZÜMLEME BAŞARISIZ OLDU.`);
      }
    } catch {
      addLog('error', `ALARM ÇÖZÜMLEME HATASI.`);
    }
  };

  /* ── Health polling ── */
  useEffect(() => {
    let active = true;
    const check = async () => {
      let curBackend: 'online' | 'offline' = 'offline';
      try {
        const r = await fetch(`${API}/api/health`, { cache: 'no-store' });
        if (r.ok) { const d = await r.json(); if (d.status === 'online') curBackend = 'online'; }
      } catch {}

      if (!active) return;
      if (curBackend !== backendStatus) {
        setBackendStatus(curBackend);
        addLog(curBackend === 'online' ? 'success' : 'error',
          curBackend === 'online' ? 'ARKA PLAN MOTORU — DURUM: ÇEVRİMİÇİ' : 'ARKA PLAN MOTORU BAĞLANTISI ÇEVRİMDIŞI');
      }

      if (curBackend === 'online') {
        try {
          const r2 = await fetch(`${API}/api/status`, { cache: 'no-store' });
          if (r2.ok && active) {
            const d2 = await r2.json();
            const curDb: 'online' | 'offline' = d2.database === 'online' ? 'online' : 'offline';
            if (curDb !== dbStatus) {
              setDbStatus(curDb);
              addLog(curDb === 'online' ? 'success' : 'error',
                curDb === 'online' ? 'POSTGRESQL VERİTABANI BAĞLANDI.' : 'VERİTABANI BAĞLANTISI KESİLDİ.');
            }
            setSystemMetrics(d2.system);
          }
        } catch { if (active) setDbStatus('offline'); }
      } else {
        if (active) { setDbStatus('offline'); setSystemMetrics(m => ({ ...m, cpu_usage: 0, memory_usage: 0 })); }
      }
    };

    check();
    const iv = setInterval(check, 3000);
    return () => { active = false; clearInterval(iv); };
  }, [backendStatus, dbStatus, addLog]);

  /* ── Load data when online ── */
  useEffect(() => {
    if (backendStatus === 'online') {
      fetchTwitterAccounts();
      fetchTwitterCredentials();
      fetchWebsites();
      fetchWatchlists();
      fetchRedditSubreddits();
      fetchRedditFeed();
      fetchThreats(false);
      fetchDashboardStats();
      fetchEvents();
      fetchTopEntities();
      fetchAlerts(false);
      
      // Fetch Telegram status, channels, messages and stats
      fetchTelegramStatus();
      fetchTelegramChannels();
      fetchTelegramMessages(false);
      fetchTelegramStats();
      
      // Fetch dynamic scan interval setting from backend
      fetch(`${API}/api/settings/scan-interval`)
        .then(r => r.json())
        .then(data => {
          if (data && data.status === 'success') {
            setAutoScanIntervalMin(data.interval);
          }
        })
        .catch(err => console.error("Failed to fetch scan interval", err));
    } else {
      setTwitterAccounts([]);
      setTwitterCredsStatus({ configured: false });
      setWebsites([]);
      setWatchlists([]);
      setRedditSubreddits([]);
      setRedditFeed([]);
      setThreats([]);
      setDashStats(null);
      setEvents([]);
      setTopEntities([]);
      setAlerts([]);
      
      // Clear Telegram states
      setTelegramChannels([]);
      setTelegramMessages([]);
    }
  }, [backendStatus, alertTab, fetchAlerts, fetchTwitterAccounts, fetchTwitterCredentials, fetchWebsites, fetchWatchlists, fetchRedditSubreddits, fetchRedditFeed, fetchThreats, fetchDashboardStats, fetchEvents, fetchTopEntities, fetchTelegramStatus, fetchTelegramChannels, fetchTelegramMessages, fetchTelegramStats]);

  // Dedicated Reddit feed effect — fires when backend comes online, then every 5 minutes
  useEffect(() => {
    if (backendStatus !== 'online') return;
    
    // Immediate first load
    fetchRedditFeed();
    
    // Re-fetch every 5 minutes
    const iv = setInterval(() => {
      fetchRedditFeed();
    }, 5 * 60 * 1000);
    
    return () => clearInterval(iv);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backendStatus]);

  // Dedicated weather location auto-detection & search effect
  useEffect(() => {
    if (backendStatus !== 'online') return;
    
    const detectLocationAndSearchWeather = async () => {
      try {
        const response = await fetch('https://ipapi.co/json/');
        if (response.ok) {
          const data = await response.json();
          if (data.city) {
            setWeatherCity(data.city);
            handleSearchWeather(data.city);
            addLog('success', `GİRİŞ KONUMU ALINDI: Giriş yapılan şehir '${data.city.toUpperCase()}'. Meteorolojik analiz başlatıldı.`);
            return;
          }
        }
      } catch (e) {
        console.warn("Location detection service failed, trying backup...");
      }

      try {
        const response = await fetch('https://freeipapi.com/api/json');
        if (response.ok) {
          const data = await response.json();
          if (data.cityName) {
            setWeatherCity(data.cityName);
            handleSearchWeather(data.cityName);
            addLog('success', `GİRİŞ KONUMU ALINDI (Yedek): Giriş yapılan şehir '${data.cityName.toUpperCase()}'. Meteorolojik analiz başlatıldı.`);
            return;
          }
        }
      } catch (e) {
        console.warn("All location detection services failed, using fallback 'Ankara'.");
      }

      // Fallback
      setWeatherCity('Ankara');
      handleSearchWeather('Ankara');
      addLog('info', `GİRİŞ KONUMU ALINAMADI: Varsayılan şehir 'ANKARA' sorgulanıyor...`);
    };

    detectLocationAndSearchWeather();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backendStatus]);

  // Poll live data every 5s (Reddit refreshes separately every 5 mins)
  useEffect(() => {
    if (backendStatus !== 'online') return;
    let redditPollCount = 0;
    const iv = setInterval(() => {
      fetchTwitterAccounts();
      fetchWebsites();
      fetchWatchlists();
      fetchRedditSubreddits();
      fetchThreats(true);
      fetchDashboardStats();
      fetchEvents();
      fetchTopEntities();
      fetchAlerts(true);
      
      // Dynamic Telegram polling
      fetchTelegramStatus();
      fetchTelegramStats();
      
      // Reddit feed: refresh every 60 intervals (5min)
      redditPollCount++;
      if (redditPollCount % 60 === 0) {
        fetchRedditFeed();
      }
    }, 5000);
    return () => clearInterval(iv);
  }, [backendStatus, fetchAlerts, fetchTwitterAccounts, fetchWebsites, fetchWatchlists, fetchRedditSubreddits, fetchRedditFeed, fetchThreats, fetchDashboardStats, fetchEvents, fetchTopEntities, fetchTelegramStatus, fetchTelegramStats]);

  // Specific Telegram messaging reload effect
  useEffect(() => {
    if (backendStatus === 'online') {
      fetchTelegramMessages(true);
    }
  }, [backendStatus, tgSearchQuery, tgOnlyAlerts, fetchTelegramMessages]);





  const handleAddTwitterAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTwitterUsername.trim()) {
      alert("Lütfen en az bir kullanıcı adı yazın!");
      return;
    }
    if (backendStatus !== 'online') {
      alert("Hata: Arka plan API bağlantısı çevrimdışı! Lütfen API durum ışığının yeşil olduğundan emin olun.");
      return;
    }
    setIsAddingTwitterAccount(true);
    const usernames = newTwitterUsername.split(/[\n, ]+/).map(u => u.trim().replace("@", "")).filter(u => u.length > 0);
    if (usernames.length === 0) {
      setIsAddingTwitterAccount(false);
      return;
    }
    addLog('info', `TOPLU HESAP KAYDI: ${usernames.length} adet Twitter/X profili paralel kaydediliyor...`);
    
    try {
      let successCount = 0;
      for (const username of usernames) {
        try {
          const r = await fetch(`${API}/api/twitter/accounts`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username }),
          });
          if (r.ok) {
            successCount++;
          } else {
            const errData = await r.json().catch(() => ({}));
            alert(`"${username}" eklenirken API hatası: ${errData.detail || r.statusText}`);
          }
        } catch (fetchErr: any) {
          alert(`"${username}" eklenirken Ağ Hatası: ${fetchErr.message}\nLütfen internet bağlantınızı veya CORS izinlerini kontrol edin.`);
        }
      }
      
      addLog('success', `TWITTER OSINT: ${successCount}/${usernames.length} hedef hesap başarıyla izlemeye alındı.`);
      alert(`İşlem tamamlandı! ${successCount}/${usernames.length} hesap başarıyla izlemeye alındı.`);
    } catch (err: any) {
      addLog('error', 'TWITTER HESAP SİCİL HATASI.');
      alert("Beklenmeyen hata: " + err.message);
    }
    
    setNewTwitterUsername('');
    fetchTwitterAccounts();
    setIsAddingTwitterAccount(false);
  };

  const handleDeleteTwitterAccount = async (id: number, username: string) => {
    if (backendStatus !== 'online') return;
    try {
      const r = await fetch(`${API}/api/twitter/accounts/${id}`, { method: 'DELETE' });
      if (r.ok) {
        addLog('warn', `TWITTER KAYNAĞI: '@${username}' KALDIRILDI.`);
        fetchTwitterAccounts();
      }
    } catch {
      addLog('error', 'TWITTER HESAP SİLME BAŞARISIZ.');
    }
  };

  const handleConfigureTwitter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!twitterUser.trim() || !twitterPass.trim() || backendStatus !== 'online') return;
    setIsConfiguringTwitter(true);
    try {
      const r = await fetch(`${API}/api/twitter/credentials`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: twitterUser.trim(),
          password: twitterPass.trim(),
          email: twitterEmail.trim(),
          alt1_username: alt1User.trim(),
          alt1_password: alt1Pass.trim(),
          alt1_email: alt1Email.trim(),
          alt2_username: alt2User.trim(),
          alt2_password: alt2Pass.trim(),
          alt2_email: alt2Email.trim(),
          alt3_username: alt3User.trim(),
          alt3_password: alt3Pass.trim(),
          alt3_email: alt3Email.trim()
        }),
      });
      if (r.ok) {
        addLog('success', `TWITTER OPERATÖRÜ (@${twitterUser.trim()}) VE ALTERNATİF HESAPLAR YAPILANDIRILDI.`);
        
        // Save manual session cookies if provided to bypass Playwright login blocks
        if (twitterCookie.trim()) {
          await fetch(`${API}/api/twitter/session`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: twitterUser.trim(), cookies: twitterCookie.trim() })
          }).then(res => res.ok && addLog('info', `@${twitterUser.trim()} İÇİN OTURUM ÇEREZLERİ AKTİFLEŞTİRİLDİ.`));
          setTwitterCookie('');
        }
        if (alt1Cookie.trim() && alt1User.trim()) {
          await fetch(`${API}/api/twitter/session`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: alt1User.trim(), cookies: alt1Cookie.trim() })
          }).then(res => res.ok && addLog('info', `@${alt1User.trim()} İÇİN OTURUM ÇEREZLERİ AKTİFLEŞTİRİLDİ.`));
          setAlt1Cookie('');
        }
        if (alt2Cookie.trim() && alt2User.trim()) {
          await fetch(`${API}/api/twitter/session`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: alt2User.trim(), cookies: alt2Cookie.trim() })
          }).then(res => res.ok && addLog('info', `@${alt2User.trim()} İÇİN OTURUM ÇEREZLERİ AKTİFLEŞTİRİLDİ.`));
          setAlt2Cookie('');
        }
        if (alt3Cookie.trim() && alt3User.trim()) {
          await fetch(`${API}/api/twitter/session`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: alt3User.trim(), cookies: alt3Cookie.trim() })
          }).then(res => res.ok && addLog('info', `@${alt3User.trim()} İÇİN OTURUM ÇEREZLERİ AKTİFLEŞTİRİLDİ.`));
          setAlt3Cookie('');
        }
        
        fetchTwitterCredentials();
      }
    } catch {
      addLog('error', 'TWITTER KİMLİK YAPILANDIRMASI BAŞARISIZ.');
    } finally {
      setIsConfiguringTwitter(false);
    }
  };


  const handleDeleteThreat = async (id: number) => {
    if (backendStatus !== 'online') return;
    if (!window.confirm("Bu istihbarat kaydını veritabanından tamamen silmek istediğinize emin misiniz?")) return;
    
    try {
      const res = await fetch(`${API}/api/watchlist/tweets/${id}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        addLog('success', `İstihbarat kaydı başarıyla silindi.`);
        setThreats(prev => prev.filter(t => t.id !== id));
      } else {
        const err = await res.json();
        addLog('error', `Silme başarısız: ${err.detail || 'Bilinmeyen hata'}`);
      }
    } catch (exc: any) {
      addLog('error', `Bağlantı hatası: ${exc.message}`);
    }
  };


  const handleForceScan = async () => {
    if (backendStatus !== 'online' || isScanningThreats) return;
    setIsScanningThreats(true);
    setScanProgress(5);
    addLog('info', 'MANUEL TEHDİT TARAMASI BAŞLATILDI. CANLI VERİ AKIŞI AKTİF...');
    try {
      const r = await fetch(`${API}/api/watchlist/scan`, { method: 'POST' });
      if (r.ok) {
        addLog('success', 'SİBER İSTİHBARAT ARAMA MOTORU BAĞLANTISI NOMİNAL.');
        
        let progress = 5;
        const interval = setInterval(async () => {
          try {
            // 1. Fetch latest data in real-time
            await fetchThreats(true);
            await fetchDashboardStats();
            await fetchEvents();
            await fetchTopEntities();

            // 2. Increment progress slightly for feedback
            progress = Math.min(95, progress + Math.floor(Math.random() * 3) + 1);
            setScanProgress(progress);

            // 3. Check status
            const statusRes = await fetch(`${API}/api/watchlist/scan/status`);
            if (statusRes.ok) {
              const statusData = await statusRes.json();
              if (!statusData.running) {
                clearInterval(interval);
                setScanProgress(100);
                addLog('success', 'TEHDİT TARAMASI BAŞARIYLA TAMAMLANDI. TÜM CANLI VERİLER EKRANDA.');
                setTimeout(() => {
                  setIsScanningThreats(false);
                  setScanProgress(0);
                }, 1500);
              }
            }
          } catch (err) {
            console.error("Real-time polling error:", err);
          }
        }, 2000);
      } else { 
        addLog('error', 'TARAMA HATA DÖNDÜRDÜ.'); 
        setIsScanningThreats(false); 
        setScanProgress(0);
      }
    } catch { 
      addLog('error', 'TARAMA ZAMAN AŞIMINA UĞRADI.'); 
      setIsScanningThreats(false); 
      setScanProgress(0);
    }
  };

  /* ── Auto Scan Effect ── */
  useEffect(() => {
    if (autoScanRef.current) clearInterval(autoScanRef.current);
    if (autoScanCountdownRef.current) clearInterval(autoScanCountdownRef.current);

    if (!autoScan || backendStatus !== 'online') {
      setAutoScanCountdown(0);
      return;
    }

    const intervalMs = autoScanIntervalMin * 60 * 1000;
    setAutoScanCountdown(autoScanIntervalMin * 60);

    // Countdown ticker (every second)
    autoScanCountdownRef.current = setInterval(() => {
      setAutoScanCountdown(prev => (prev <= 1 ? autoScanIntervalMin * 60 : prev - 1));
    }, 1000);

    // Actual scan trigger
    autoScanRef.current = setInterval(() => {
      addLog('info', `OTO-TARAMA: Zamanlanmış tarama tetiklendi (her ${autoScanIntervalMin} dakikada bir).`);
      fetch(`${API}/api/watchlist/scan`, { method: 'POST' })
        .then(r => r.ok ? r.json() : Promise.reject())
        .then(() => {
          addLog('success', 'OTO-TARAMA: Tarama tamamlandı. Veriler yenileniyor...');
          fetchThreats(true);
          fetchDashboardStats();
          fetchEvents();
          fetchTopEntities();
        })
        .catch(() => addLog('error', 'OTO-TARAMA: Tarama başarısız.'));
    }, intervalMs);

    return () => {
      if (autoScanRef.current) clearInterval(autoScanRef.current);
      if (autoScanCountdownRef.current) clearInterval(autoScanCountdownRef.current);
    };
  }, [autoScan, autoScanIntervalMin, backendStatus, addLog, fetchThreats, fetchDashboardStats, fetchEvents, fetchTopEntities]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyword.trim()) {
      setActiveQuery('_watchlist');
      addLog('info', 'CANLI AKIŞ: OTOMATİK TAKİP LİSTESİ TARAMASINA GERİ DÖNÜLDÜ.');
      return;
    }
    setActiveQuery(keyword.trim().toLowerCase());
  };

  /* ── Helper functions ── */
  const threatLevel = (score: number) => {
    if (score >= 80) return 'critical';
    if (score >= 50) return 'high';
    return 'low';
  };

  const kwTagClass = (kw: string) => {
    const k = kw.toLowerCase();
    if (['protesto'].includes(k)) return 'protesto';
    if (['patlama', 'saldırı'].includes(k)) return 'patlama';
    if (['yangın'].includes(k)) return 'yangın';
    if (['deprem'].includes(k)) return 'deprem';
    return 'custom';
  };

  const overallState = () => {
    if (backendStatus === 'online' && dbStatus === 'online') return 'NOMINAL';
    if (backendStatus === 'online' || dbStatus === 'online') return 'DEGRADED';
    return 'CRITICAL';
  };

  // Compute max values for charts
  const maxEntityFreq = topEntities.length > 0 ? Math.max(...topEntities.map(e => e.frequency)) : 1;
  const maxHeatmapCount = dashStats?.heatmap?.length ? Math.max(...dashStats.heatmap.map(h => h.count)) : 1;
  const totalThreatsForDist = (dashStats?.critical_threats || 0) + (dashStats?.high_threats || 0) + (dashStats?.low_threats || 0) || 1;

  if (!isLoggedIn) {
    return (
      <div className="tac-login-container">
        <div style={{ position: 'fixed', top: '20px', right: '20px', zIndex: 1000 }}>
          <button 
            onClick={toggleTheme} 
            className="tac-btn small"
            style={{ 
              fontFamily: 'Share Tech Mono', 
              fontSize: '10px', 
              height: '28px', 
              padding: '0 10px',
              borderColor: theme === 'light' ? 'var(--tactical-amber)' : 'var(--border-color)',
              color: theme === 'light' ? 'var(--tactical-amber)' : 'var(--text-primary)',
              background: 'var(--bg-secondary)',
              cursor: 'pointer',
              boxShadow: '0 2px 8px rgba(0, 0, 0, 0.4)'
            }}
          >
            {theme === 'dark' ? '☀ AÇIK TEMA' : '🌙 KOYU TEMA'}
          </button>
        </div>
        <div className="scan-line" />
        <div className="tac-login-card">
          <div className="tac-login-head">
            <span className="tac-login-tag">{isRegistering ? 'GÜVENLİ OPERATÖR KAYDI' : 'GÜVENLİ OPERATÖR PORTALİ'}</span>
            <h1 className="tac-login-title">{isRegistering ? 'Operatör Kaydı' : 'Operatör Girişi'}</h1>
          </div>
          <form onSubmit={isRegistering ? handleRegister : handleLogin} className="tac-login-body">
            {loginError && <div className="tac-login-error">{loginError}</div>}
            {registerSuccess && <div className="tac-login-error" style={{ borderColor: 'var(--tactical-green)', color: 'var(--tactical-green)', backgroundColor: 'rgba(34, 197, 94, 0.1)' }}>{registerSuccess}</div>}
            <div className="tac-login-field">
              <label className="tac-login-label">KULLANICI ADI</label>
              <input
                type="text"
                className="tac-login-input"
                placeholder={isRegistering ? "Yeni kullanıcı adı" : "admin"}
                value={loginUser}
                onChange={e => setLoginUser(e.target.value)}
                autoFocus
              />
            </div>
            <div className="tac-login-field">
              <label className="tac-login-label">ŞİFRE</label>
              <input
                type="password"
                className="tac-login-input"
                placeholder="•••••"
                value={loginPass}
                onChange={e => setLoginPass(e.target.value)}
              />
            </div>
            <button type="submit" className="tac-login-btn">
              {isRegistering ? 'KAYIT OL' : 'GİRİŞ YAP'}
            </button>
          </form>
          <div className="tac-login-footer">
            <div style={{ marginBottom: '10px' }}>
              <button 
                onClick={() => {
                  setIsRegistering(!isRegistering);
                  setLoginError('');
                  setRegisterSuccess('');
                  setLoginUser('');
                  setLoginPass('');
                }}
                className="tac-btn small"
                style={{ width: '100%', fontFamily: 'Share Tech Mono', fontSize: '10px', height: '26px' }}
              >
                {isRegistering ? '← ZATEN HESABIM VAR (GİRİŞ YAP)' : 'YENİ OPERATÖR KABULÜ (KAYIT OL)'}
              </button>
            </div>
            {!isRegistering && (
              <div className="tac-login-creds">
                VARSAYILAN OPERATÖR BİLGİLERİ: admin / admin
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const uniqueCities = Array.from(
    new Set(
      threats
        .map(t => t.city)
        .filter((city): city is string => !!city && city !== 'Bilinmeyen')
    )
  ).sort();

  const filteredThreats = threats.filter(t => {
    // Critical only filter
    if (showOnlyCritical && t.threat_score < 80) {
      return false;
    }

    // City filter
    if (selectedCityFilter !== 'ALL') {
      if (!t.city || t.city.toLowerCase() !== selectedCityFilter.toLowerCase()) {
        return false;
      }
    }

    // Search query filter
    const q = feedSearchQuery.toLowerCase().trim();
    if (!q) return true;
    return t.tweet_text.toLowerCase().includes(q) ||
           t.username.toLowerCase().includes(q) ||
           t.display_name.toLowerCase().includes(q) ||
           t.keyword.toLowerCase().includes(q) ||
           (t.city && t.city.toLowerCase().includes(q));
  });

  return (
    <main className="dashboard-container">
      <div className="scan-line" />

      {/* ════════════ HEADER ════════════ */}
      <header className="tactical-header">
        <div className="header-left">
          <span className="header-tag">GÜVENLİ BAĞLANTI DÜĞÜMÜ // TM-109</span>
          <h1 className="header-title">Taktiksel OSINT Monitörü</h1>
          
          <div className="telegram-tabs" style={{ marginLeft: '20px', marginRight: '40px' }}>
            <button 
              onClick={() => setActiveTab('radar')} 
              className={`telegram-tab-btn ${activeTab === 'radar' ? 'active' : ''}`}
            >
              ◉ SİNYAL RADAR & ANALİZ
            </button>
            <button 
              onClick={() => setActiveTab('telegram')} 
              className={`telegram-tab-btn ${activeTab === 'telegram' ? 'active' : ''}`}
            >
              🤖 TELEGRAM İSTİHBARATI
            </button>
          </div>
        </div>
        <div className="header-right">
          <button 
            onClick={() => setShowTelemetry(!showTelemetry)} 
            className={`tac-btn small ${showTelemetry ? 'active' : ''}`}
            style={{ fontFamily: 'Share Tech Mono', fontSize: '10px', height: '24px', padding: '0 8px' }}
          >
            {showTelemetry ? '[TELEMETRİ: AKTİF]' : '[TELEMETRİ]'}
          </button>
          <button 
            onClick={() => setShowLogs(!showLogs)} 
            className={`tac-btn small ${showLogs ? 'active' : ''}`}
            style={{ fontFamily: 'Share Tech Mono', fontSize: '10px', height: '24px', padding: '0 8px' }}
          >
            {showLogs ? '[SİSTEM LOGLARI: AKTİF]' : '[SİSTEM LOGLARI]'}
          </button>
          <button 
            onClick={handleLogout} 
            className="tac-btn small disconnect"
            style={{ fontFamily: 'Share Tech Mono', fontSize: '10px', height: '24px', padding: '0 8px' }}
          >
            BAĞLANTIYI KES
          </button>

          <div className="header-status-group">
            <span className="status-indicator">
              <span className={`status-dot ${backendStatus}`} />
              <span style={{ color: backendStatus === 'online' ? 'var(--tactical-green)' : 'var(--tactical-red)' }}>API</span>
            </span>
            <span className="status-indicator">
              <span className={`status-dot ${dbStatus}`} />
              <span style={{ color: dbStatus === 'online' ? 'var(--tactical-green)' : 'var(--tactical-red)' }}>DB</span>
            </span>
            <span className="status-indicator">
              <span style={{
                fontSize: '10px',
                fontWeight: 700,
                color: overallState() === 'NOMINAL' ? 'var(--tactical-green)' :
                       overallState() === 'DEGRADED' ? 'var(--tactical-amber)' : 'var(--tactical-red)',
              }}>
                {overallState()}
              </span>
            </span>
          </div>
          <div className="header-stat">
            <span className="header-stat-label">ÇALIŞMA SÜRESİ</span>
            <span className="header-stat-value">{systemMetrics.uptime}</span>
          </div>
          <div className="header-stat" style={{ borderColor: 'var(--tactical-amber)' }}>
            <span className="header-stat-label" style={{ color: 'var(--tactical-amber)' }}>TR YEREL</span>
            <span className="header-stat-value" style={{ color: 'var(--tactical-amber)' }}>{localTime}</span>
          </div>
          <div className="header-stat">
            <span className="header-stat-label">UTC</span>
            <span className="header-stat-value">{currentTime}</span>
          </div>
          <div className="header-stat" style={{ justifyContent: 'center' }}>
            <span className="header-stat-label">TEMA</span>
            <button 
              onClick={toggleTheme} 
              className="tac-btn small"
              style={{ 
                fontFamily: 'Share Tech Mono', 
                fontSize: '10px', 
                height: '22px', 
                padding: '0 6px',
                borderColor: theme === 'light' ? 'var(--tactical-amber)' : 'var(--border-color)',
                color: theme === 'light' ? 'var(--tactical-amber)' : 'var(--text-primary)',
                marginTop: '1px',
                cursor: 'pointer'
              }}
            >
              {theme === 'dark' ? '☀ AÇIK' : '🌙 KOYU'}
            </button>
          </div>
        </div>
      </header>

      {/* ════════════ KPI STATS BAR ════════════ */}
      <section className="stats-bar">
        <div 
          onClick={() => {
            setShowOnlyCritical(false);
            setSelectedCityFilter('ALL');
            setFeedSearchQuery('');
          }}
          className="stat-card green"
          style={{ cursor: 'pointer', transition: 'all 0.2s' }}
          title="Filtreleri sıfırla ve tüm istihbaratı göster"
        >
          <div className="stat-icon green">▲</div>
          <div className="stat-content">
            <span className="stat-value" style={{ color: 'var(--tactical-green)' }}>{threats.length}</span>
            <span className="stat-label">Toplam İstihbarat</span>
          </div>
        </div>
        <div 
          onClick={() => setShowOnlyCritical(!showOnlyCritical)}
          className={`stat-card red ${showOnlyCritical ? 'active-filter' : ''}`}
          style={{ 
            cursor: 'pointer', 
            transition: 'all 0.2s',
            border: showOnlyCritical ? '1px solid var(--tactical-red)' : '1px solid transparent',
            boxShadow: showOnlyCritical ? '0 0 10px rgba(239, 68, 68, 0.25)' : 'none'
          }}
          title="Sadece kritik alarmları (risk >= 80) filtrele"
        >
          <div className="stat-icon red">⚠</div>
          <div className="stat-content">
            <span className="stat-value" style={{ color: 'var(--tactical-red)' }}>{threats.filter(t => t.threat_score >= 80).length}</span>
            <span className="stat-label">Kritik Alarmlar</span>
          </div>
        </div>
        <div className="stat-card cyan">
          <div className="stat-icon cyan">◉</div>
          <div className="stat-content">
            <span className="stat-value" style={{ color: 'var(--tactical-cyan)' }}>{watchlists.length}</span>
            <span className="stat-label">İzlenen Etiketler</span>
          </div>
        </div>
        <div className="stat-card blue">
          <div className="stat-icon blue">⬡</div>
          <div className="stat-content">
            <span className="stat-value" style={{ color: 'var(--tactical-blue)' }}>{websites.length}</span>
            <span className="stat-label">İzlenen Web Siteleri</span>
          </div>
        </div>
      </section>

      {/* ════════════ MAIN 2-COLUMN GRID ════════════ */}
      <section className="main-grid-2col" style={{ display: 'grid', gridTemplateColumns: '380px 1fr', gap: '20px', alignItems: 'start', marginBottom: '20px', width: '100%' }}>
        
        {/* ──── LEFT COLUMN: İSTİHBARAT YAPILANDIRMA PANELI ──── */}
        <div className="tac-sidebar" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Panel 1: Takip Edilecek Etiketler */}
          <div className="tac-panel">
            <div className="tac-panel-head" style={{ cursor: 'pointer' }} onClick={() => setShowTagsSection(!showTagsSection)}>
              <div className="tac-panel-title">
                <span className="ind-dot amber" /> [1] TAKİP EDİLECEK ETİKETLER ({watchlists.length})
              </div>
              <span className="tac-panel-tag" style={{ background: showTagsSection ? 'rgba(245,158,11,0.2)' : 'rgba(245,158,11,0.05)', border: '1px solid rgba(245,158,11,0.4)', color: '#f59e0b', fontSize: '10px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '20px', height: '20px', borderRadius: '3px', transition: 'all 0.2s ease-in-out' }}>
                {showTagsSection ? '▲' : '▼'}
              </span>
            </div>
            
            {showTagsSection && (
              <div className="tac-panel-body" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <form onSubmit={handleAddWatchlist} style={{ display: 'flex', gap: '6px' }}>
                  <input
                    type="text"
                    className="tac-input"
                    placeholder="Yeni Etiket Girin (Örn: YANGIN)..."
                    value={newKeyword}
                    onChange={e => setNewKeyword(e.target.value)}
                    disabled={backendStatus !== 'online'}
                    style={{ flex: 1, height: '28px', fontSize: '11px' }}
                  />
                  <button type="submit" className="tac-btn small" disabled={backendStatus !== 'online' || isAddingKeyword} style={{ height: '28px' }}>
                    {isAddingKeyword ? '...' : 'EKLE'}
                  </button>
                </form>
                
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <textarea
                    className="bulk-textarea"
                    placeholder="Toplu etiket eklemek için buraya aralarına virgül, boşluk veya satır koyarak yazıp ENTER'a basınız..."
                    onKeyDown={e => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleBulkAddWatchlists((e.target as HTMLTextAreaElement).value);
                        (e.target as HTMLTextAreaElement).value = '';
                      }
                    }}
                    disabled={backendStatus !== 'online'}
                    style={{ 
                      width: '100%', 
                      minHeight: '45px', 
                      fontSize: '10px', 
                      padding: '6px', 
                      fontFamily: 'Share Tech Mono', 
                      background: 'var(--bg-tertiary)', 
                      border: '1px solid var(--border-color)', 
                      color: 'var(--text-primary)', 
                      resize: 'vertical' 
                    }}
                  />
                  <span style={{ fontSize: '8px', color: 'var(--text-muted)' }}>* Toplu eklemek için metni girip [ENTER] tuşuna basınız.</span>
                </div>

                <div className="watchlist-chips" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px', maxHeight: '110px', overflowY: 'auto' }}>
                  {watchlists.length === 0 ? (
                    <span style={{ fontSize: '10px', color: 'var(--text-dim)' }}>[HİÇ ETİKET KAYDI BULUNMUYOR]</span>
                  ) : (
                    watchlists.map(w => (
                      <span key={w.id} className={`wl-chip ${kwTagClass(w.keyword)}`} style={{ fontSize: '10px', display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '2px 6px' }}>
                        #{w.keyword.toUpperCase()}
                        <span 
                          onClick={() => handleDeleteWatchlist(w.id, w.keyword)}
                          style={{ cursor: 'pointer', color: 'var(--tactical-red)', fontWeight: 'bold', marginLeft: '2px' }}
                          title="Kaldır"
                        >
                          ×
                        </span>
                      </span>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Panel 2: Takip Edilecek Web Siteleri */}
          <div className="tac-panel" style={{ borderColor: 'rgba(74, 222, 128, 0.25)' }}>
            <div className="tac-panel-head" style={{ cursor: 'pointer' }} onClick={() => setShowWebsitesSection(!showWebsitesSection)}>
              <div className="tac-panel-title">
                <span className="ind-dot green" /> [2] TAKİP EDİLECEK WEB SİTELERİ ({websites.length})
              </div>
              <span className="tac-panel-tag" style={{ background: showWebsitesSection ? 'rgba(74,222,128,0.2)' : 'rgba(74,222,128,0.05)', border: '1px solid rgba(74,222,128,0.4)', color: '#4ade80', fontSize: '10px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '20px', height: '20px', borderRadius: '3px', transition: 'all 0.2s ease-in-out' }}>
                {showWebsitesSection ? '▲' : '▼'}
              </span>
            </div>
            
            {showWebsitesSection && (
              <div className="tac-panel-body" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <form onSubmit={handleAddWebsite} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <input
                    type="text"
                    className="tac-input"
                    placeholder="Web Site / RSS URL (Örn: https://ntv.com.tr/rss)..."
                    value={newSiteUrl}
                    onChange={e => setNewSiteUrl(e.target.value)}
                    disabled={backendStatus !== 'online'}
                    style={{ height: '28px', fontSize: '11px' }}
                  />
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <input
                      type="text"
                      className="tac-input"
                      placeholder="Site Adı (Örn: NTV Haber)..."
                      value={newSiteName}
                      onChange={e => setNewSiteName(e.target.value)}
                      disabled={backendStatus !== 'online'}
                      style={{ flex: 1, height: '28px', fontSize: '11px' }}
                    />
                    <button type="submit" className="tac-btn small" disabled={backendStatus !== 'online' || isAddingWebsite} style={{ height: '28px' }}>
                      {isAddingWebsite ? '...' : 'KAYDET'}
                    </button>
                  </div>
                </form>

                {/* OPML IMPORT */}
                <div style={{ 
                  background: 'var(--bg-tertiary)', 
                  border: '1px dashed var(--border-color)', 
                  padding: '10px', 
                  borderRadius: '3px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px'
                }}>
                  <span style={{ fontSize: '9px', color: 'var(--tactical-green)', fontFamily: 'Share Tech Mono', display: 'block', fontWeight: 'bold' }}>
                    📥 TOPLU RSS İÇE AKTAR (.OPML / .XML)
                  </span>
                  <input 
                    type="file" 
                    accept=".opml,.xml"
                    onChange={handleOpmlUpload}
                    disabled={backendStatus !== 'online'}
                    style={{ 
                      fontSize: '10px', 
                      width: '100%', 
                      color: 'var(--text-primary)',
                      cursor: 'pointer' 
                    }}
                  />
                  <span style={{ fontSize: '8px', color: 'var(--text-muted)' }}>* Maksimum dosya boyutu: 5MB</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '150px', overflowY: 'auto', paddingRight: '4px' }}>
                  {websites.length === 0 ? (
                    <span style={{ fontSize: '10px', color: 'var(--text-dim)' }}>[HİÇ SİTE KAYDI BULUNMUYOR]</span>
                  ) : (
                    websites.map(site => (
                      <div key={site.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 8px', background: 'var(--bg-tertiary)', border: '1px solid var(--border-color)', borderRadius: '3px' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1, marginRight: '8px' }}>
                          <span style={{ fontSize: '11px', color: 'var(--text-primary)', fontWeight: 'bold', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {site.name || site.url}
                          </span>
                          <span style={{ fontSize: '9px', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {site.url}
                          </span>
                        </div>
                        <button 
                          onClick={() => handleDeleteWebsite(site.id, site.url)}
                          style={{ background: 'none', border: 'none', color: 'var(--tactical-red)', cursor: 'pointer', fontSize: '13px', fontWeight: 'bold', padding: '0 2px' }}
                          title="Kaldır"
                        >
                          ×
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Panel 3: Reddit Topluluk İstihbaratı */}
          <div className="tac-panel" style={{ borderColor: 'rgba(255, 100, 50, 0.35)' }}>
            <div className="tac-panel-head" style={{ cursor: 'pointer' }} onClick={() => setShowRedditSection(!showRedditSection)}>
              <div className="tac-panel-title">
                <span className="ind-dot orange" /> [3] REDDIT TOPLULUK İSTİHBARATI ({redditSubreddits.length})
              </div>
              <span className="tac-panel-tag" style={{ background: showRedditSection ? 'rgba(255,100,50,0.2)' : 'rgba(255,100,50,0.05)', border: '1px solid rgba(255,100,50,0.4)', color: '#ff6432', fontSize: '10px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '20px', height: '20px', borderRadius: '3px', transition: 'all 0.2s ease-in-out' }}>
                {showRedditSection ? '▲' : '▼'}
              </span>
            </div>
            
            {showRedditSection && (
              <div className="tac-panel-body" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <form onSubmit={handleAddSubreddit} style={{ display: 'flex', gap: '6px' }}>
                  <input
                    type="text"
                    placeholder="Subreddit adı (ör: Turkey, haberler...)"
                    value={newSubredditName}
                    onChange={e => setNewSubredditName(e.target.value)}
                    disabled={backendStatus !== 'online' || isAddingSubreddit}
                    className="tac-input"
                    style={{ flex: 1, height: '26px', fontSize: '10px', padding: '2px 8px', fontFamily: 'Share Tech Mono' }}
                  />
                  <button type="submit" className="tac-btn small" disabled={backendStatus !== 'online' || isAddingSubreddit} style={{ height: '26px', whiteSpace: 'nowrap' }}>
                    {isAddingSubreddit ? 'EKLENİYOR...' : '+ EKLE'}
                  </button>
                </form>

                <div className="watchlist-chips" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '2px', maxHeight: '110px', overflowY: 'auto' }}>
                  {redditSubreddits.length === 0 ? (
                    <span style={{ fontSize: '10px', color: 'var(--text-dim)' }}>[HİÇ REDDIT TOPLULUĞU BULUNMUYOR]</span>
                  ) : (
                    redditSubreddits.map((sub: any) => (
                      <span key={sub.id} className="wl-chip" style={{ borderColor: 'rgba(255, 100, 50, 0.4)', color: '#ff6432', fontSize: '10px', padding: '2px 6px', borderRadius: '3px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        r/{sub.name}
                        <span 
                          onClick={() => {
                            if (window.confirm(`"r/${sub.name}" subreddit'ini silmek istediğinize emin misiniz?`)) {
                              handleDeleteSubreddit(sub.id, sub.name);
                            }
                          }} 
                          style={{ cursor: 'pointer', color: 'var(--tactical-red)', fontWeight: 'bold' }}
                          title={`Kaldır: r/${sub.name}`}
                        >
                          ×
                        </span>
                      </span>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Panel 4: Telegram Yapılandırma & Kanallar */}
          <div className="tac-panel" style={{ borderColor: 'rgba(34, 211, 238, 0.35)' }}>
            <div className="tac-panel-head" style={{ cursor: 'pointer' }} onClick={() => setShowTelegramSection(!showTelegramSection)}>
              <div className="tac-panel-title">
                <span className="ind-dot cyan" /> [4] TELEGRAM YAPILANDIRMA & KANALLAR ({telegramChannels.length})
              </div>
              <span className={`ind-badge ${telegramStatus.authorized ? 'green' : 'red'}`} style={{ fontSize: '8px', padding: '1px 4px', marginRight: '8px' }}>
                {telegramStatus.authorized ? 'BAĞLI' : 'YETKİSİZ'}
              </span>
              <span className="tac-panel-tag" style={{ background: showTelegramSection ? 'rgba(34,211,238,0.2)' : 'rgba(34,211,238,0.05)', border: '1px solid rgba(34,211,238,0.4)', color: 'var(--tactical-cyan)', fontSize: '10px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '20px', height: '20px', borderRadius: '3px', transition: 'all 0.2s ease-in-out' }}>
                {showTelegramSection ? '▲' : '▼'}
              </span>
            </div>
            
            {showTelegramSection && (
              <div className="tac-panel-body" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {/* Configuration Step */}
                {tgAuthStep === 'config' && (
                  <form onSubmit={handleConfigureTelegram} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <span style={{ fontSize: '8px', color: 'var(--text-muted)', fontFamily: 'Share Tech Mono' }}>OPERATÖR BAĞLANTI AYARLARI:</span>
                    <input
                      type="text"
                      placeholder="API ID"
                      value={tgApiId}
                      onChange={e => setTgApiId(e.target.value)}
                      className="tac-input"
                      style={{ height: '22px', fontSize: '9px', padding: '2px 6px', fontFamily: 'Share Tech Mono' }}
                    />
                    <input
                      type="password"
                      placeholder="API HASH"
                      value={tgApiHash}
                      onChange={e => setTgApiHash(e.target.value)}
                      className="tac-input"
                      style={{ height: '22px', fontSize: '9px', padding: '2px 6px', fontFamily: 'Share Tech Mono' }}
                    />
                    <input
                      type="text"
                      placeholder="Telefon (Ör: +90555...)"
                      value={tgPhone}
                      onChange={e => setTgPhone(e.target.value)}
                      className="tac-input"
                      style={{ height: '22px', fontSize: '9px', padding: '2px 6px', fontFamily: 'Share Tech Mono' }}
                    />
                    <button type="submit" className="tac-btn small" disabled={isConfiguringTg} style={{ height: '24px', fontSize: '9px' }}>
                      {isConfiguringTg ? 'KOD İSTENİYOR...' : 'DOĞRULAMA KODU İSTE'}
                    </button>
                  </form>
                )}

                {/* OTP Verification Step */}
                {tgAuthStep === 'otp' && (
                  <form onSubmit={handleVerifyTelegram} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <span style={{ fontSize: '8px', color: 'var(--tactical-amber)', fontFamily: 'Share Tech Mono' }}>TELEGRAM OTP KODUNU GİRİN:</span>
                    <input
                      type="text"
                      placeholder="OTP Doğrulama Kodu"
                      value={tgOtpCode}
                      onChange={e => setTgOtpCode(e.target.value)}
                      className="tac-input"
                      style={{ height: '22px', fontSize: '9px', padding: '2px 6px', fontFamily: 'Share Tech Mono', borderColor: 'var(--tactical-amber)' }}
                    />
                    <button type="submit" className="tac-btn small" disabled={isConfiguringTg} style={{ height: '24px', fontSize: '9px', borderColor: 'var(--tactical-amber)', color: 'var(--tactical-amber)' }}>
                      {isConfiguringTg ? 'DOĞRULANIYOR...' : 'KODU ONAYLA'}
                    </button>
                    <button type="button" onClick={() => setTgAuthStep('config')} className="tac-btn small" style={{ height: '18px', fontSize: '8px', background: 'transparent', borderColor: 'transparent' }}>
                      [Geri Dön]
                    </button>
                  </form>
                )}

                {/* 2FA Password Step */}
                {tgAuthStep === '2fa' && (
                  <form onSubmit={handleVerifyTelegram} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <span style={{ fontSize: '8px', color: 'var(--tactical-red)', fontFamily: 'Share Tech Mono' }}>İKİ AŞAMALI (2FA) ŞİFRE GEREKLİ:</span>
                    <input
                      type="password"
                      placeholder="2FA Hesap Şifresi"
                      value={tg2faPassword}
                      onChange={e => setTg2faPassword(e.target.value)}
                      className="tac-input"
                      style={{ height: '22px', fontSize: '9px', padding: '2px 6px', fontFamily: 'Share Tech Mono', borderColor: 'var(--tactical-red)' }}
                    />
                    <button type="submit" className="tac-btn small" disabled={isConfiguringTg} style={{ height: '24px', fontSize: '9px', borderColor: 'var(--tactical-red)', color: 'var(--tactical-red)' }}>
                      {isConfiguringTg ? 'BAĞLANILIYOR...' : 'ŞİFREYİ DOĞRULA'}
                    </button>
                  </form>
                )}

                {/* Authorized / Channel Management Step */}
                {tgAuthStep === 'authorized' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <span style={{ fontSize: '9px', color: 'var(--tactical-green)', fontFamily: 'Share Tech Mono', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <span className="ind-dot green" style={{ width: '4px', height: '4px' }} /> BAĞLI OPERATÖR: {telegramStatus.phone}
                    </span>

                    {/* Add Channel Form */}
                    <form onSubmit={handleAddTelegramChannel} style={{ display: 'flex', gap: '4px' }}>
                      <input
                        type="text"
                        placeholder="Telegram kanalı (Ör: @solcu_gazete)"
                        value={newTgChannel}
                        onChange={e => setNewTgChannel(e.target.value)}
                        disabled={isAddingTgChannel}
                        className="tac-input"
                        style={{ flex: 1, height: '24px', fontSize: '9px', padding: '2px 6px', fontFamily: 'Share Tech Mono' }}
                      />
                      <button type="submit" className="tac-btn small" disabled={isAddingTgChannel} style={{ height: '24px', whiteSpace: 'nowrap', fontSize: '9px' }}>
                        {isAddingTgChannel ? 'EKLE' : '+ EKLE'}
                      </button>
                    </form>

                    <div className="watchlist-chips" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', maxHeight: '110px', overflowY: 'auto', padding: '2px 0' }}>
                      {telegramChannels.length === 0 ? (
                        <span style={{ fontSize: '9px', color: 'var(--text-dim)' }}>[TAKİPTE HİÇ KANAL BULUNMUYOR]</span>
                      ) : (
                        telegramChannels.map((c: any) => (
                          <span key={c.id} className="wl-chip" style={{ borderColor: 'rgba(34, 211, 238, 0.4)', color: 'var(--tactical-cyan)', fontSize: '9px', padding: '2px 5px', borderRadius: '3px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            {c.title}
                            <span 
                              onClick={() => {
                                if (window.confirm(`"${c.title}" kanalını takipten çıkarmak istediğinize emin misiniz?`)) {
                                  handleDeleteTelegramChannel(c.id, c.title);
                                }
                              }} 
                              style={{ cursor: 'pointer', color: 'var(--tactical-red)', fontWeight: 'bold' }}
                              title={`Kaldır: ${c.title}`}
                            >
                              ×
                            </span>
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Panel 5: Siber Tehdit İstihbaratı & AbuseIPDB IP reputation */}
          <div className="tac-panel" style={{ borderColor: 'rgba(139, 92, 246, 0.35)' }}>
            <div className="tac-panel-head" style={{ cursor: 'pointer' }} onClick={() => setShowAbuseIpSection(!showAbuseIpSection)}>
              <div className="tac-panel-title">
                <span className="ind-dot purple" style={{ background: '#8b5cf6' }} /> [5] SİBER TEHDİT İSTİHBARATI (ABUSEIPDB)
              </div>
              <span className="tac-panel-tag" style={{ background: showAbuseIpSection ? 'rgba(139,92,246,0.2)' : 'rgba(139,92,246,0.05)', border: '1px solid rgba(139,92,246,0.4)', color: '#8b5cf6', fontSize: '10px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '20px', height: '20px', borderRadius: '3px', transition: 'all 0.2s ease-in-out' }}>
                {showAbuseIpSection ? '▲' : '▼'}
              </span>
            </div>
            
            {showAbuseIpSection && (
              <div className="tac-panel-body" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <form onSubmit={(e) => { e.preventDefault(); handleSearchIpReputation(ctiIp); }} style={{ display: 'flex', gap: '6px' }}>
                  <input
                    type="text"
                    placeholder="Sorgulanacak IP adresi girin (Örn: 8.8.8.8)..."
                    value={ctiIp}
                    onChange={e => setCtiIp(e.target.value)}
                    className="tac-input"
                    style={{ flex: 1, height: '26px', fontSize: '10px', padding: '2px 8px', fontFamily: 'Share Tech Mono' }}
                  />
                  <button type="submit" className="tac-btn small" disabled={ctiIpLoading} style={{ height: '26px', whiteSpace: 'nowrap', borderColor: '#8b5cf6', color: '#8b5cf6' }}>
                    {ctiIpLoading ? '...' : 'SORGULA'}
                  </button>
                </form>

                {/* AbuseIPDB Quota Tracker Badge */}
                <div style={{ 
                  display: 'flex', 
                  justifyContent: 'space-between', 
                  alignItems: 'center', 
                  background: 'rgba(139, 92, 246, 0.08)', 
                  border: '1px solid rgba(139, 92, 246, 0.25)', 
                  borderRadius: '3px', 
                  padding: '4px 8px', 
                  fontSize: '8.5px', 
                  fontFamily: 'Share Tech Mono', 
                  color: '#a78bfa'
                }}>
                  <span>⚡ GÜNLÜK KOTA SINIRI:</span>
                  <span style={{ fontWeight: 'bold', color: 'var(--tactical-cyan)' }}>1000 SORGULAMA / GÜN</span>
                </div>

                {ctiIpError && (
                  <div style={{ fontSize: '10px', color: 'var(--tactical-red)', fontFamily: 'Share Tech Mono', background: 'rgba(239, 68, 68, 0.1)', padding: '6px', borderRadius: '3px', border: '1px solid rgba(239, 68, 68, 0.2)' }}>
                    ⚠ {ctiIpError}
                  </div>
                )}

                {ctiIpData ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', background: 'var(--bg-tertiary)', border: '1px solid var(--border-color)', borderRadius: '4px', padding: '10px' }}>
                    {/* Header */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px dashed var(--border-color)', paddingBottom: '6px' }}>
                      <span style={{ fontSize: '11px', fontWeight: 'bold', color: 'var(--text-primary)', fontFamily: 'Share Tech Mono' }}>
                        🔒 {ctiIpData.ip}
                      </span>
                      <span style={{ 
                        fontSize: '9px', 
                        fontWeight: 'bold', 
                        padding: '2px 6px', 
                        borderRadius: '3px',
                        fontFamily: 'Share Tech Mono',
                        background: ctiIpData.threat_category === 'CLEAN' ? 'rgba(74, 222, 128, 0.15)' : ctiIpData.threat_category === 'SUSPICIOUS' ? 'rgba(245, 158, 11, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                        border: `1px solid ${ctiIpData.threat_category === 'CLEAN' ? 'rgba(74, 222, 128, 0.4)' : ctiIpData.threat_category === 'SUSPICIOUS' ? 'rgba(245, 158, 11, 0.4)' : 'rgba(239, 68, 68, 0.4)'}`,
                        color: ctiIpData.threat_category === 'CLEAN' ? 'var(--tactical-green)' : ctiIpData.threat_category === 'SUSPICIOUS' ? 'var(--tactical-amber)' : 'var(--tactical-red)'
                      }}>
                        {ctiIpData.threat_category === 'CLEAN' ? 'TEMİZ IP' : ctiIpData.threat_category === 'SUSPICIOUS' ? 'ŞÜPHELİ IP' : 'KRİTİK ZARARLI IP'}
                      </span>
                    </div>

                    {/* Threat Score Bar */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', background: 'rgba(0,0,0,0.2)', padding: '6px', borderRadius: '3px', border: '1px solid rgba(255,255,255,0.03)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '8px', color: 'var(--text-muted)' }}>
                        <span>KÖTÜYE KULLANIM GÜVEN SKORU (ABUSE SCORE)</span>
                        <span style={{ fontWeight: 'bold', color: ctiIpData.abuse_score >= 50 ? 'var(--tactical-red)' : ctiIpData.abuse_score >= 15 ? 'var(--tactical-amber)' : 'var(--tactical-green)' }}>
                          %{ctiIpData.abuse_score}
                        </span>
                      </div>
                      <div style={{ width: '100%', height: '6px', background: 'rgba(255,255,255,0.05)', borderRadius: '3px', overflow: 'hidden' }}>
                        <div style={{ 
                          width: `${ctiIpData.abuse_score}%`, 
                          height: '100%', 
                          background: ctiIpData.abuse_score >= 50 ? 'linear-gradient(90deg, #ef4444, #b91c1c)' : ctiIpData.abuse_score >= 15 ? 'linear-gradient(90deg, #f59e0b, #d97706)' : 'linear-gradient(90deg, #10b981, #059669)',
                          borderRadius: '3px',
                          boxShadow: ctiIpData.abuse_score >= 15 ? `0 0 8px ${ctiIpData.abuse_score >= 50 ? '#ef4444' : '#f59e0b'}` : 'none'
                        }} />
                      </div>
                    </div>

                    {/* Metadata Grid */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', background: 'rgba(255,255,255,0.02)', padding: '5px', borderRadius: '3px', border: '1px solid rgba(255,255,255,0.05)' }}>
                        <span style={{ fontSize: '7px', color: 'var(--text-muted)' }}>ISS / OPERATÖR</span>
                        <span style={{ fontSize: '10px', fontWeight: 'bold', color: 'var(--text-primary)', fontFamily: 'Share Tech Mono', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={ctiIpData.isp}>
                          {ctiIpData.isp}
                        </span>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', background: 'rgba(255,255,255,0.02)', padding: '5px', borderRadius: '3px', border: '1px solid rgba(255,255,255,0.05)' }}>
                        <span style={{ fontSize: '7px', color: 'var(--text-muted)' }}>ÜLKE KODU / ALAN ADI</span>
                        <span style={{ fontSize: '10px', fontWeight: 'bold', color: 'var(--tactical-cyan)', fontFamily: 'Share Tech Mono', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={ctiIpData.domain ? `${ctiIpData.country} (${ctiIpData.domain})` : ctiIpData.country}>
                          🌍 {ctiIpData.country} {ctiIpData.domain ? `// ${ctiIpData.domain}` : ''}
                        </span>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', background: 'rgba(255,255,255,0.02)', padding: '5px', borderRadius: '3px', border: '1px solid rgba(255,255,255,0.05)' }}>
                        <span style={{ fontSize: '7px', color: 'var(--text-muted)' }}>TOPLAM RAPOR</span>
                        <span style={{ fontSize: '10px', fontWeight: 'bold', color: 'var(--tactical-amber)', fontFamily: 'Share Tech Mono' }}>
                          🚨 {ctiIpData.total_reports} Kez
                        </span>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', background: 'rgba(255,255,255,0.02)', padding: '5px', borderRadius: '3px', border: '1px solid rgba(255,255,255,0.05)' }}>
                        <span style={{ fontSize: '7px', color: 'var(--text-muted)' }}>KULLANIM TİPİ</span>
                        <span style={{ fontSize: '10px', fontWeight: 'bold', color: 'var(--text-secondary)', fontFamily: 'Share Tech Mono', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={ctiIpData.usage_type}>
                          {ctiIpData.usage_type}
                        </span>
                      </div>
                    </div>

                    {/* Threat Reason */}
                    <div style={{ background: ctiIpData.threat_category === 'CLEAN' ? 'rgba(74, 222, 128, 0.08)' : ctiIpData.threat_category === 'SUSPICIOUS' ? 'rgba(245, 158, 11, 0.08)' : 'rgba(239, 68, 68, 0.08)', border: `1px solid ${ctiIpData.threat_category === 'CLEAN' ? 'rgba(74, 222, 128, 0.2)' : ctiIpData.threat_category === 'SUSPICIOUS' ? 'rgba(245, 158, 11, 0.2)' : 'rgba(239, 68, 68, 0.2)'}`, padding: '6px', borderRadius: '3px' }}>
                      <div style={{ fontSize: '8px', fontWeight: 'bold', color: 'var(--text-primary)', marginBottom: '2px' }}>
                        📝 TEHDİT DEĞERLENDİRMESİ VE GÖZLEM:
                      </div>
                      <p style={{ fontSize: '8.5px', color: 'var(--text-muted)', margin: 0, lineHeight: '1.3' }}>
                        {ctiIpData.threat_reason}
                      </p>
                    </div>

                    {/* Cache alert */}
                    <div style={{ fontSize: '7px', color: 'var(--text-dim)', textAlign: 'right', fontFamily: 'Share Tech Mono' }}>
                      *SORGULAMA SONUÇLARI 15 DAKİKA BELLEKTE TUTULUR
                    </div>
                  </div>
                ) : (
                  <div style={{ fontSize: '10px', color: 'var(--text-dim)', textAlign: 'center', padding: '10px 0', fontFamily: 'Share Tech Mono', background: 'rgba(255,255,255,0.01)', border: '1px dashed var(--border-color)', borderRadius: '3px' }}>
                    [SORGULANACAK IP ADRESİNİ YAZIN VEYA AKIŞTAKİ IP LİNKLERİNE TIKLAYIN]
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Panel 6: VirusTotal Zararlı Analizi & CTI Lookups */}
          <div className="tac-panel" style={{ borderColor: 'rgba(239, 68, 68, 0.35)' }}>
            <div className="tac-panel-head" style={{ cursor: 'pointer' }} onClick={() => setShowVtSection(!showVtSection)}>
              <div className="tac-panel-title">
                <span className="ind-dot red" style={{ background: '#ef4444' }} /> [6] VİRÜSTOTAL ZARARLI ANALİZİ (VIRUSTOTAL)
              </div>
              <span className="tac-panel-tag" style={{ background: showVtSection ? 'rgba(239,68,68,0.2)' : 'rgba(239,68,68,0.05)', border: '1px solid rgba(239,68,68,0.4)', color: '#ef4444', fontSize: '10px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '20px', height: '20px', borderRadius: '3px', transition: 'all 0.2s ease-in-out' }}>
                {showVtSection ? '▲' : '▼'}
              </span>
            </div>
            
            {showVtSection && (
              <div className="tac-panel-body" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {/* Search Type Selector Tabs */}
                <div style={{ display: 'flex', gap: '4px', marginBottom: '2px' }}>
                  {(['domain', 'url', 'hash'] as const).map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => {
                        setVtSearchType(type);
                        setVtQuery('');
                        setVtData(null);
                        setVtError(null);
                      }}
                      style={{
                        flex: 1,
                        fontSize: '9px',
                        fontFamily: 'Share Tech Mono',
                        padding: '3px 0',
                        background: vtSearchType === type ? 'rgba(239, 68, 68, 0.2)' : 'rgba(239, 68, 68, 0.03)',
                        border: `1px solid ${vtSearchType === type ? 'rgba(239, 68, 68, 0.7)' : 'rgba(239, 68, 68, 0.15)'}`,
                        color: vtSearchType === type ? '#f87171' : 'var(--text-muted)',
                        cursor: 'pointer',
                        borderRadius: '3px',
                        textTransform: 'uppercase',
                        fontWeight: 'bold',
                        transition: 'all 0.2s ease'
                      }}
                    >
                      {type === 'domain' ? '🌐 DOMAIN' : type === 'url' ? '🔗 URL/LINK' : '🔑 HASH'}
                    </button>
                  ))}
                </div>

                {/* Form Input */}
                <form onSubmit={(e) => { e.preventDefault(); handleSearchVt(vtSearchType, vtQuery); }} style={{ display: 'flex', gap: '6px' }}>
                  <input
                    type="text"
                    placeholder={
                      vtSearchType === 'domain' ? 'Alan adı girin (Örn: google.com)...' :
                      vtSearchType === 'url' ? 'URL adresi girin (Örn: http://...)...' :
                      'MD5/SHA1/SHA256 hash girin (Örn: 44d88612...)...'
                    }
                    value={vtQuery}
                    onChange={e => setVtQuery(e.target.value)}
                    className="tac-input"
                    style={{ flex: 1, height: '26px', fontSize: '10px', padding: '2px 8px', fontFamily: 'Share Tech Mono' }}
                  />
                  <button type="submit" className="tac-btn small" disabled={vtLoading} style={{ height: '26px', whiteSpace: 'nowrap', borderColor: '#ef4444', color: '#ef4444' }}>
                    {vtLoading ? '...' : 'SORGULA'}
                  </button>
                </form>

                {/* VirusTotal Quota tracker */}
                <div style={{ 
                  display: 'flex', 
                  justifyContent: 'space-between', 
                  alignItems: 'center', 
                  background: 'rgba(239, 68, 68, 0.08)', 
                  border: '1px solid rgba(239, 68, 68, 0.25)', 
                  borderRadius: '3px', 
                  padding: '4px 8px', 
                  fontSize: '8.5px', 
                  fontFamily: 'Share Tech Mono', 
                  color: '#f87171'
                }}>
                  <span>⚡ GÜNLÜK VT KOTA SINIRI:</span>
                  <span style={{ fontWeight: 'bold', color: 'var(--tactical-cyan)' }}>500 SORGULAMA / GÜN</span>
                </div>

                {vtError && (
                  <div style={{ fontSize: '10px', color: 'var(--tactical-red)', fontFamily: 'Share Tech Mono', background: 'rgba(239, 68, 68, 0.1)', padding: '6px', borderRadius: '3px', border: '1px solid rgba(239, 68, 68, 0.2)' }}>
                    ⚠ {vtError}
                  </div>
                )}

                {vtData ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', background: 'var(--bg-tertiary)', border: '1px solid var(--border-color)', borderRadius: '4px', padding: '10px' }}>
                    {/* Header */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px dashed var(--border-color)', paddingBottom: '6px' }}>
                      <span style={{ fontSize: '10px', fontWeight: 'bold', color: 'var(--text-primary)', fontFamily: 'Share Tech Mono', maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={vtData.target}>
                        🎯 {vtData.target}
                      </span>
                      <span style={{ 
                        fontSize: '9px', 
                        fontWeight: 'bold', 
                        padding: '2px 6px', 
                        borderRadius: '3px',
                        fontFamily: 'Share Tech Mono',
                        background: vtData.threat_category === 'CLEAN' ? 'rgba(74, 222, 128, 0.15)' : vtData.threat_category === 'SUSPICIOUS' ? 'rgba(245, 158, 11, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                        border: `1px solid ${vtData.threat_category === 'CLEAN' ? 'rgba(74, 222, 128, 0.4)' : vtData.threat_category === 'SUSPICIOUS' ? 'rgba(245, 158, 11, 0.4)' : 'rgba(239, 68, 68, 0.4)'}`,
                        color: vtData.threat_category === 'CLEAN' ? 'var(--tactical-green)' : vtData.threat_category === 'SUSPICIOUS' ? 'var(--tactical-amber)' : 'var(--tactical-red)'
                      }}>
                        {vtData.threat_category === 'CLEAN' ? 'GÜVENLİ' : vtData.threat_category === 'SUSPICIOUS' ? 'ŞÜPHELİ' : 'ZARARLI İÇERİK'}
                      </span>
                    </div>

                    {/* Risk Engine Bar */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', background: 'rgba(0,0,0,0.2)', padding: '6px', borderRadius: '3px', border: '1px solid rgba(255,255,255,0.03)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '8px', color: 'var(--text-muted)' }}>
                        <span>ZARARLI BULAN MOTOR ORANI</span>
                        <span style={{ fontWeight: 'bold', color: vtData.malicious >= 3 ? 'var(--tactical-red)' : vtData.malicious >= 1 ? 'var(--tactical-amber)' : 'var(--tactical-green)' }}>
                          🚨 {vtData.malicious} / {vtData.malicious + vtData.suspicious + vtData.harmless + vtData.undetected} Motor
                        </span>
                      </div>
                      <div style={{ width: '100%', height: '6px', background: 'rgba(255,255,255,0.05)', borderRadius: '3px', overflow: 'hidden' }}>
                        <div style={{ 
                          width: `${Math.min(100, ((vtData.malicious / (vtData.malicious + vtData.suspicious + vtData.harmless || 70)) * 100) || 0)}%`, 
                          height: '100%', 
                          background: vtData.malicious >= 3 ? 'linear-gradient(90deg, #ef4444, #b91c1c)' : vtData.malicious >= 1 ? 'linear-gradient(90deg, #f59e0b, #d97706)' : 'linear-gradient(90deg, #10b981, #059669)',
                          borderRadius: '3px',
                          boxShadow: vtData.malicious >= 3 ? '0 0 8px #ef4444' : 'none'
                        }} />
                      </div>
                    </div>

                    {/* Metadata Grid depending on type */}
                    {vtData.type === 'domain' && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', background: 'rgba(255,255,255,0.02)', padding: '5px', borderRadius: '3px', border: '1px solid rgba(255,255,255,0.05)' }}>
                          <span style={{ fontSize: '7px', color: 'var(--text-muted)' }}>REGISTRAR</span>
                          <span style={{ fontSize: '10px', fontWeight: 'bold', color: 'var(--text-primary)', fontFamily: 'Share Tech Mono', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={vtData.registrar}>
                            {vtData.registrar}
                          </span>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', background: 'rgba(255,255,255,0.02)', padding: '5px', borderRadius: '3px', border: '1px solid rgba(255,255,255,0.05)' }}>
                          <span style={{ fontSize: '7px', color: 'var(--text-muted)' }}>OLUŞTURULMA TARİHİ</span>
                          <span style={{ fontSize: '10px', fontWeight: 'bold', color: 'var(--tactical-cyan)', fontFamily: 'Share Tech Mono' }}>
                            📅 {vtData.creation_date}
                          </span>
                        </div>
                      </div>
                    )}

                    {vtData.type === 'url' && (
                      <div style={{ display: 'flex', flexDirection: 'column', background: 'rgba(255,255,255,0.02)', padding: '5px', borderRadius: '3px', border: '1px solid rgba(255,255,255,0.05)' }}>
                        <span style={{ fontSize: '7px', color: 'var(--text-muted)' }}>SAYFA BAŞLIĞI (PAGE TITLE)</span>
                        <span style={{ fontSize: '9.5px', fontWeight: 'bold', color: 'var(--text-primary)', fontFamily: 'Share Tech Mono', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={vtData.title}>
                          📄 {vtData.title}
                        </span>
                      </div>
                    )}

                    {vtData.type === 'hash' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', background: 'rgba(255,255,255,0.02)', padding: '5px', borderRadius: '3px', border: '1px solid rgba(255,255,255,0.05)' }}>
                            <span style={{ fontSize: '7px', color: 'var(--text-muted)' }}>DOSYA BOYUTU</span>
                            <span style={{ fontSize: '10px', fontWeight: 'bold', color: 'var(--tactical-cyan)', fontFamily: 'Share Tech Mono' }}>
                              ⚖️ {(vtData.size / 1024).toFixed(1)} KB
                            </span>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', background: 'rgba(255,255,255,0.02)', padding: '5px', borderRadius: '3px', border: '1px solid rgba(255,255,255,0.05)' }}>
                            <span style={{ fontSize: '7px', color: 'var(--text-muted)' }}>DOSYA TÜRÜ</span>
                            <span style={{ fontSize: '9.5px', fontWeight: 'bold', color: 'var(--text-secondary)', fontFamily: 'Share Tech Mono', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={vtData.file_type}>
                              ⚙️ {vtData.file_type}
                            </span>
                          </div>
                        </div>
                        <div style={{ background: 'rgba(255,255,255,0.01)', padding: '5px', borderRadius: '3px', border: '1px dashed rgba(255,255,255,0.05)', fontSize: '8.5px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={vtData.name}>
                          <span style={{ color: 'var(--text-muted)' }}>DOSYA ADI:</span> <span style={{ fontFamily: 'Share Tech Mono', fontWeight: 'bold', color: 'var(--text-primary)' }}>{vtData.name}</span>
                        </div>
                      </div>
                    )}

                    {/* Categories list if present */}
                    {vtData.categories && vtData.categories.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '3px', background: 'rgba(0,0,0,0.1)', padding: '5px', borderRadius: '3px', border: '1px solid rgba(255,255,255,0.03)' }}>
                        <div style={{ fontSize: '7px', color: 'var(--text-muted)', width: '100%', marginBottom: '2px', fontWeight: 'bold' }}>
                          🏷️ GÜVENLİK KATEGORİ ETİKETLERİ:
                        </div>
                        {vtData.categories.slice(0, 5).map((cat: string, idx: number) => (
                          <span key={idx} style={{ fontSize: '7.5px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#f87171', padding: '1px 3px', borderRadius: '2px', fontFamily: 'Share Tech Mono' }}>
                            {cat}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Threat Reason */}
                    <div style={{ background: vtData.threat_category === 'CLEAN' ? 'rgba(74, 222, 128, 0.08)' : vtData.threat_category === 'SUSPICIOUS' ? 'rgba(245, 158, 11, 0.08)' : 'rgba(239, 68, 68, 0.08)', border: `1px solid ${vtData.threat_category === 'CLEAN' ? 'rgba(74, 222, 128, 0.2)' : vtData.threat_category === 'SUSPICIOUS' ? 'rgba(245, 158, 11, 0.2)' : 'rgba(239, 68, 68, 0.2)'}`, padding: '6px', borderRadius: '3px' }}>
                      <div style={{ fontSize: '8px', fontWeight: 'bold', color: 'var(--text-primary)', marginBottom: '2px' }}>
                        📝 CTI TEHDİT DEĞERLENDİRMESİ:
                      </div>
                      <p style={{ fontSize: '8.5px', color: 'var(--text-muted)', margin: 0, lineHeight: '1.3' }}>
                        {vtData.threat_reason}
                      </p>
                    </div>

                    {/* Cache alert */}
                    <div style={{ fontSize: '7px', color: 'var(--text-dim)', textAlign: 'right', fontFamily: 'Share Tech Mono' }}>
                      *SORGULAMA SONUÇLARI 15 DAKİKA BELLEKTE TUTULUR
                    </div>
                  </div>
                ) : (
                  <div style={{ fontSize: '10px', color: 'var(--text-dim)', textAlign: 'center', padding: '10px 0', fontFamily: 'Share Tech Mono', background: 'rgba(255,255,255,0.01)', border: '1px dashed var(--border-color)', borderRadius: '3px' }}>
                    [ARANACAK VARLIĞI SEÇİP SORGULAYIN VEYA AKIŞTAKİ BAĞLANTILARA/HASH'LERE TIKLAYIN]
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Spacing & Visual separator for standalone Meteorological panel */}
          <div style={{ margin: '12px 0', borderTop: '1px dashed rgba(255,255,255,0.06)' }} />

          {/* Standing standalone Meteorological panel in a gray dim container */}
          <div 
            className="tac-panel" 
            style={{ 
              borderColor: 'rgba(255, 255, 255, 0.18)', 
              background: 'rgba(24, 24, 27, 0.95)', 
              boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5), inset 0 0 12px rgba(255, 255, 255, 0.05)',
              opacity: 1
            }}
          >
            <div 
              className="tac-panel-head" 
              style={{ 
                background: 'rgba(255, 255, 255, 0.03)', 
                borderBottom: showWeatherSection ? '1px solid rgba(255, 255, 255, 0.12)' : 'none',
                padding: '10px 14px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}
            >
              <div className="tac-panel-title" style={{ color: 'rgba(255, 255, 255, 0.55)', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '8px', fontFamily: 'Share Tech Mono' }}>
                <span className="ind-dot" style={{ background: 'rgba(255, 255, 255, 0.3)', boxShadow: 'none' }} />
                ☁ METEOROLOJİK ANALİZ (OPENWEATHER)
              </div>
              
              <button 
                type="button"
                onClick={() => setShowWeatherSection(!showWeatherSection)}
                style={{
                  background: 'rgba(255, 255, 255, 0.04)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  borderRadius: '3px',
                  color: 'rgba(255, 255, 255, 0.45)',
                  fontSize: '8.5px',
                  padding: '2px 8px',
                  cursor: 'pointer',
                  fontFamily: 'Share Tech Mono',
                  letterSpacing: '0.5px',
                  transition: 'all 0.2s ease'
                }}
              >
                {showWeatherSection ? '[ GİZLE ]' : '[ GÖSTER ]'}
              </button>
            </div>
            
            {showWeatherSection && (
              <div className="tac-panel-body" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <form onSubmit={(e) => { e.preventDefault(); handleSearchWeather(weatherCity); }} style={{ display: 'flex', gap: '6px' }}>
                  <input
                    type="text"
                    placeholder="Şehir adı girin (Örn: Ankara, Hatay)..."
                    value={weatherCity}
                    onChange={e => setWeatherCity(e.target.value)}
                    className="tac-input"
                    style={{ 
                      flex: 1, 
                      height: '26px', 
                      fontSize: '10px', 
                      padding: '2px 8px', 
                      fontFamily: 'Share Tech Mono',
                      background: 'rgba(255, 255, 255, 0.01)',
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                      color: 'rgba(255, 255, 255, 0.7)'
                    }}
                  />
                  <button 
                    type="submit" 
                    className="tac-btn small" 
                    disabled={weatherLoading} 
                    style={{ 
                      height: '26px', 
                      whiteSpace: 'nowrap', 
                      borderColor: 'rgba(255, 255, 255, 0.25)', 
                      color: 'rgba(255, 255, 255, 0.6)',
                      background: 'rgba(255, 255, 255, 0.02)'
                    }}
                  >
                    {weatherLoading ? '...' : 'SORGULA'}
                  </button>
                </form>

                {weatherError && (
                  <div style={{ fontSize: '10px', color: 'rgba(239, 68, 68, 0.7)', fontFamily: 'Share Tech Mono', background: 'rgba(239, 68, 68, 0.05)', padding: '6px', borderRadius: '3px', border: '1px solid rgba(239, 68, 68, 0.15)' }}>
                    ⚠ {weatherError}
                  </div>
                )}

                {weatherData ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', background: 'rgba(255, 255, 255, 0.02)', border: '1px solid rgba(255, 255, 255, 0.1)', borderRadius: '4px', padding: '10px' }}>
                    {/* Header */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px dashed rgba(255, 255, 255, 0.12)', paddingBottom: '6px' }}>
                      <span style={{ fontSize: '11px', fontWeight: 'bold', color: '#ffffff', fontFamily: 'Share Tech Mono' }}>
                        🌐 {weatherData.city.toUpperCase()}, {weatherData.country}
                      </span>
                      {weatherData.icon && (
                        <img 
                          src={`https://openweathermap.org/img/wn/${weatherData.icon}@2x.png`} 
                          alt="Hava Durumu" 
                          style={{ width: '28px', height: '28px', margin: '-6px 0', opacity: 0.8 }}
                        />
                      )}
                    </div>

                    {/* Temperature Row */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', background: 'rgba(255,255,255,0.04)', padding: '6px', borderRadius: '3px', border: '1px solid rgba(255,255,255,0.08)' }}>
                        <span style={{ fontSize: '7.5px', color: 'rgba(255,255,255,0.5)' }}>SICAKLIK / HİSSEDİLEN</span>
                        <span style={{ fontSize: '12px', fontWeight: 'bold', color: '#ffffff', fontFamily: 'Share Tech Mono' }}>
                          {weatherData.temp}°C / {weatherData.feels_like}°C
                        </span>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', background: 'rgba(255,255,255,0.04)', padding: '6px', borderRadius: '3px', border: '1px solid rgba(255,255,255,0.08)' }}>
                        <span style={{ fontSize: '7.5px', color: 'rgba(255,255,255,0.5)' }}>NEM ORANI</span>
                        <span style={{ fontSize: '12px', fontWeight: 'bold', color: '#ffffff', fontFamily: 'Share Tech Mono' }}>
                          %{weatherData.humidity}
                        </span>
                      </div>
                    </div>

                    {/* Wind and Visibility */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', background: 'rgba(255,255,255,0.04)', padding: '6px', borderRadius: '3px', border: '1px solid rgba(255,255,255,0.08)' }}>
                        <span style={{ fontSize: '7.5px', color: 'rgba(255,255,255,0.5)' }}>RÜZGAR (HIZ / YÖN)</span>
                        <span style={{ fontSize: '11px', fontWeight: 'bold', color: '#ffffff', fontFamily: 'Share Tech Mono' }}>
                          {weatherData.wind_kmh} km/sa ({weatherData.wind_deg}°)
                        </span>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', background: 'rgba(255,255,255,0.04)', padding: '6px', borderRadius: '3px', border: '1px solid rgba(255,255,255,0.08)' }}>
                        <span style={{ fontSize: '7.5px', color: 'rgba(255,255,255,0.5)' }}>GÖRÜŞ MESAFESİ</span>
                        <span style={{ fontSize: '11px', fontWeight: 'bold', color: '#ffffff', fontFamily: 'Share Tech Mono' }}>
                          {weatherData.visibility_km} km ({weatherData.visibility_status === 'HIGH' ? 'AÇIK' : weatherData.visibility_status === 'MEDIUM' ? 'ORTA' : 'DÜŞÜK'})
                        </span>
                      </div>
                    </div>

                    {/* Condition Description */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9px', background: 'rgba(255,255,255,0.02)', padding: '5px 8px', borderRadius: '3px', border: '1px dashed rgba(255,255,255,0.1)' }}>
                      <span style={{ color: 'rgba(255,255,255,0.5)' }}>DURUM DETAYI:</span>
                      <span style={{ fontWeight: 'bold', color: '#ffffff', fontFamily: 'Share Tech Mono' }}>{weatherData.description}</span>
                    </div>

                    {/* Taktiksel Operasyonel Değerlendirme Modülü */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', borderTop: '1px dashed rgba(255, 255, 255, 0.1)', paddingTop: '8px', marginTop: '4px' }}>
                      <span style={{ fontSize: '9px', fontWeight: 'bold', color: 'rgba(255, 255, 255, 0.7)', fontFamily: 'Share Tech Mono', display: 'block' }}>
                        🛡️ OPERASYONEL METEOROLOJİK DEĞERLENDİRME:
                      </span>
                      
                      {/* UAV Flight */}
                      <div style={{ background: weatherData.tactical_assessment.uav_suitability.status === 'OPTIMAL' ? 'rgba(74, 222, 128, 0.08)' : weatherData.tactical_assessment.uav_suitability.status === 'CAUTION' ? 'rgba(245, 158, 11, 0.08)' : 'rgba(239, 68, 68, 0.08)', border: `1px solid ${weatherData.tactical_assessment.uav_suitability.status === 'OPTIMAL' ? 'rgba(74, 222, 128, 0.25)' : weatherData.tactical_assessment.uav_suitability.status === 'CAUTION' ? 'rgba(245, 158, 11, 0.25)' : 'rgba(239, 68, 68, 0.25)'}`, padding: '6px', borderRadius: '3px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9px', fontWeight: 'bold', marginBottom: '2px' }}>
                          <span style={{ color: 'rgba(255,255,255,0.85)' }}>🚁 İHA/SİHA UÇUŞ UYGUNLUĞU:</span>
                          <span style={{ color: weatherData.tactical_assessment.uav_suitability.status === 'OPTIMAL' ? 'rgb(74, 222, 128)' : weatherData.tactical_assessment.uav_suitability.status === 'CAUTION' ? 'rgb(245, 158, 11)' : 'rgb(239, 68, 68)' }}>
                            {weatherData.tactical_assessment.uav_suitability.status === 'OPTIMAL' ? 'UYGUN' : weatherData.tactical_assessment.uav_suitability.status === 'CAUTION' ? 'KISITLI' : 'KRİTİK'}
                          </span>
                        </div>
                        <p style={{ fontSize: '8px', color: 'rgba(255,255,255,0.6)', margin: 0, lineHeight: '1.2' }}>
                          {weatherData.tactical_assessment.uav_suitability.reason}
                        </p>
                      </div>

                      {/* Wildfire */}
                      <div style={{ background: weatherData.tactical_assessment.wildfire_risk.status === 'LOW' ? 'rgba(74, 222, 128, 0.08)' : weatherData.tactical_assessment.wildfire_risk.status === 'MEDIUM' ? 'rgba(245, 158, 11, 0.08)' : 'rgba(239, 68, 68, 0.08)', border: `1px solid ${weatherData.tactical_assessment.wildfire_risk.status === 'LOW' ? 'rgba(74, 222, 128, 0.25)' : weatherData.tactical_assessment.wildfire_risk.status === 'MEDIUM' ? 'rgba(245, 158, 11, 0.25)' : 'rgba(239, 68, 68, 0.25)'}`, padding: '6px', borderRadius: '3px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9px', fontWeight: 'bold', marginBottom: '2px' }}>
                          <span style={{ color: 'rgba(255,255,255,0.85)' }}>🔥 YANGIN YAYILIM RİSKİ:</span>
                          <span style={{ color: weatherData.tactical_assessment.wildfire_risk.status === 'LOW' ? 'rgb(74, 222, 128)' : weatherData.tactical_assessment.wildfire_risk.status === 'MEDIUM' ? 'rgb(245, 158, 11)' : 'rgb(239, 68, 68)' }}>
                            {weatherData.tactical_assessment.wildfire_risk.status === 'LOW' ? 'DÜŞÜK' : weatherData.tactical_assessment.wildfire_risk.status === 'MEDIUM' ? 'ORTA' : 'KRİTİK'}
                          </span>
                        </div>
                        <p style={{ fontSize: '8px', color: 'rgba(255,255,255,0.6)', margin: 0, lineHeight: '1.2' }}>
                          {weatherData.tactical_assessment.wildfire_risk.reason}
                        </p>
                      </div>

                    </div>
                  </div>
                ) : (
                  <div style={{ fontSize: '9px', color: 'rgba(255,255,255,0.3)', textAlign: 'center', padding: '10px 0', fontFamily: 'Share Tech Mono', background: 'rgba(255,255,255,0.005)', border: '1px dashed rgba(255,255,255,0.05)', borderRadius: '3px' }}>
                    [ŞEHİR TESPİT EDİLİYOR VEYA LOKASYON ANALİZİ YAPILIYOR...]
                  </div>
                )}
              </div>
            )}
          </div>
        </div>


        {/* ──── RIGHT COLUMN: UNIFIED EŞLEŞEN İSTİHBARAT VEYA TELEGRAM İSTİHBARATI ──── */}
        <div className="tac-main-panel" style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
          
          {/* TAB 1: SİNYAL RADAR & ANALİZ */}
          {activeTab === 'radar' && (
            <>
              {/* Taktiksel Harita */}
              {backendStatus === 'online' && (
                <div style={{ height: '320px', width: '100%', marginBottom: '4px' }} className="tactical-map-wrapper">
                  <TacticalMap 
                    threats={filteredThreats} 
                    theme={theme} 
                    onThreatClick={(threat) => {
                      // Find if there is a matching correlated event in the "events" state list
                      const matchingEvent = events.find(ev => 
                        ev.keyword.toLowerCase() === threat.keyword.toLowerCase() && 
                        (ev.location?.toLowerCase() === threat.city?.toLowerCase() || 
                         ev.location?.toLowerCase() === threat.region?.toLowerCase())
                      );
                      
                      if (matchingEvent) {
                        handleEventClick(matchingEvent);
                      } else {
                        // Fallback to presenting the clicked threat as a mock event briefing!
                        const mockEvent: EventItem = {
                          id: typeof threat.id === 'number' ? threat.id : parseInt(String(threat.id).replace('tg_', '')) || 0,
                          title: `Taktiksel Konum Analizi: ${threat.city?.toUpperCase() || 'GENEL'}`,
                          keyword: threat.keyword || 'GENEL',
                          location: threat.city || 'Genel',
                          start_time: threat.created_at,
                          end_time: threat.created_at,
                          magnitude: 1,
                          tweet_count: 1
                        };
                        setSelectedEvent(mockEvent);
                        setEventTweets([{
                          id: typeof threat.id === 'number' ? threat.id : parseInt(String(threat.id).replace('tg_', '')) || 0,
                          username: threat.username,
                          display_name: threat.display_name,
                          tweet_text: threat.tweet_text,
                          created_at: threat.created_at,
                          tweet_url: threat.tweet_url || '',
                          city: threat.city || undefined,
                          region: threat.region || undefined,
                          district: threat.district,
                          latitude: threat.latitude || undefined,
                          longitude: threat.longitude || undefined,
                          threat_score: threat.threat_score
                        }]);
                        setIsLoadingEventTweets(false);
                      }
                    }}
                  />
                </div>
              )}

              <div className="tac-panel" style={{ minHeight: '620px' }}>
                <div className="tac-panel-head" style={{ padding: '12px 20px' }}>
                  <div className="tac-panel-title" style={{ fontSize: '14px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span className="ind-dot green" /> EŞLEŞEN İSTİHBARAT AKIŞI
                    {showOnlyCritical && (
                      <span 
                        onClick={() => setShowOnlyCritical(false)}
                        className="tac-panel-tag" 
                        style={{ 
                          color: 'var(--tactical-red)', 
                          backgroundColor: 'rgba(239, 68, 68, 0.1)', 
                          borderColor: 'rgba(239, 68, 68, 0.3)',
                          cursor: 'pointer',
                          fontSize: '9px',
                          padding: '2px 6px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px'
                        }}
                        title="Filtreyi temizlemek için tıklayın"
                      >
                        ⚠ KRİTİK FİLTRE AKTİF [TEMİZLE ✕]
                      </span>
                    )}
                  </div>
                  
                  {/* TRIGGER AND SCHEDULER CONTROLS */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                    {/* Countdown */}
                    {autoScan && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontFamily: 'Share Tech Mono', fontSize: '10px', color: 'var(--tactical-green)', backgroundColor: 'var(--tactical-green-dim)', border: '1px solid var(--tactical-green-border)', padding: '2px 8px', borderRadius: '3px' }}>
                        <span>⟳ OTO-TARAMA</span>
                        <span>T-{Math.floor(autoScanCountdown / 60)}dk {(autoScanCountdown % 60).toString().padStart(2, '0')}sn</span>
                      </div>
                    )}

                    {/* Auto Scan Setup */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <select
                        value={autoScanIntervalMin}
                        onChange={async e => {
                          const val = Number(e.target.value);
                          setAutoScanIntervalMin(val);
                          try {
                            await fetch(`${API}/api/settings/scan-interval?minutes=${val}`, { method: 'POST' });
                            addLog('success', `ARKA PLAN TARAMA ARALIĞI ${val} DK OLARAK GÜNCELLENDİ.`);
                          } catch (err) {
                            console.error('Failed to update backend scan interval', err);
                          }
                        }}
                        className="tac-input"
                        disabled={backendStatus !== 'online'}
                        style={{ height: '24px', fontSize: '9px', width: '75px', padding: '0 4px', background: 'var(--bg-tertiary)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
                      >
                        <option value="1">1 Dk</option>
                        <option value="5">5 Dk</option>
                        <option value="10">10 Dk</option>
                        <option value="15">15 Dk</option>
                      </select>

                      <button
                        onClick={() => setAutoScan(v => !v)}
                        disabled={backendStatus !== 'online'}
                        className="tac-btn small"
                        style={{
                          height: '24px', fontSize: '10px', padding: '0 10px',
                          background: autoScan ? 'var(--tactical-green)' : 'rgba(255,255,255,0.08)',
                          color: autoScan ? '#000' : 'var(--text-primary)',
                          borderColor: autoScan ? 'var(--tactical-green)' : 'var(--border-color)',
                          fontWeight: autoScan ? 700 : 400,
                          cursor: 'pointer'
                        }}
                      >
                        {autoScan ? 'DURDUR' : 'ZAMANLA'}
                      </button>
                    </div>

                    <div style={{ borderLeft: '1px solid var(--border-color)', height: '16px' }} />

                    {/* Scraper manual force run */}
                    <button
                      onClick={handleForceScan}
                      disabled={backendStatus !== 'online' || isScanningThreats}
                      className="tac-btn small"
                      style={{ height: '24px', padding: '0 12px', fontSize: '10px', fontWeight: 700, borderColor: 'var(--tactical-green)', color: 'var(--tactical-green)', background: 'var(--tactical-green-dim)', cursor: 'pointer' }}
                    >
                      {isScanningThreats ? `SİBER TARAMA AKTİF — %${scanProgress}` : 'İSTİHBARAT TARAMASI BAŞLAT'}
                    </button>
                  </div>
                </div>

                <div className="tac-panel-body" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  
                  {/* Filter search box & City dropdown */}
                  <div style={{ display: 'flex', gap: '8px', width: '100%', marginBottom: '4px' }}>
                    <div style={{ position: 'relative', flex: 1 }}>
                      <input
                        type="text"
                        className="tac-input"
                        placeholder="İSTİHBARAT AKIŞINI FİLTRELE (KULLANICI, BAŞLIK, ETİKET VEYA ŞEHİR GİRİN)..."
                        value={feedSearchQuery}
                        onChange={e => setFeedSearchQuery(e.target.value)}
                        disabled={backendStatus !== 'online'}
                        style={{ width: '100%', height: '36px', paddingLeft: '32px', fontSize: '12px', letterSpacing: '0.5px' }}
                      />
                      <span style={{ position: 'absolute', left: '12px', top: '10px', color: 'var(--text-muted)', fontSize: '12px' }}>🔍</span>
                      {feedSearchQuery && (
                        <button 
                          onClick={() => setFeedSearchQuery('')}
                          style={{ position: 'absolute', right: '12px', top: '9px', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '14px' }}
                        >
                          ×
                        </button>
                      )}
                    </div>

                    <select
                      value={selectedCityFilter}
                      onChange={e => setSelectedCityFilter(e.target.value)}
                      disabled={backendStatus !== 'online'}
                      className="tac-input"
                      style={{
                        width: '180px',
                        height: '36px',
                        fontSize: '11px',
                        fontFamily: 'Share Tech Mono, monospace',
                        background: 'var(--bg-tertiary)',
                        border: '1px solid var(--border-color)',
                        color: 'var(--text-primary)',
                        cursor: 'pointer'
                      }}
                    >
                      <option value="ALL">🌐 TÜM ŞEHİRLER</option>
                      {uniqueCities.map(city => (
                        <option key={city} value={city}>
                          📍 {city.toUpperCase()}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Feed Content List */}
                  {backendStatus !== 'online' ? (
                    <div className="empty-state" style={{ padding: '80px 0' }}>[ARKA PLAN BAĞLANTISI KESİLDİ - VERİ AKIŞI ÇEVRİMDIŞI]</div>
                  ) : filteredThreats.length === 0 ? (
                    <div className="empty-state" style={{ padding: '80px 0' }}>
                      {feedSearchQuery ? '[FİLTREYE UYGUN KAYIT BULUNAMADI]' : '[HİÇBİR EŞLEŞEN İSTİHBARAT VERİSİ BULUNMUYOR - YUKARIDAN TARAMAYI TETİKLEYİNİZ]'}
                    </div>
                  ) : (() => {
                    const websiteThreats = filteredThreats.filter(t => t.display_name.includes('📰'));
                    const socialThreats = filteredThreats.filter(t => t.username?.startsWith('r/'));
                    
                    const renderCard = (t: any) => {
                      const level = threatLevel(t.threat_score);
                      const isTelegram = t.is_telegram === true || t.display_name.includes('[TELEGRAM]');
                      const isReddit = !isTelegram && t.username?.startsWith('r/');
                      const isWebsite = !isTelegram && !isReddit;
                      return (
                        <div 
                          key={t.id} 
                          className={`threat-row ${level} clickable`}
                          style={{ 
                            cursor: 'pointer',
                            background: 'var(--bg-tertiary)',
                            border: '1px solid var(--border-color)',
                            borderLeft: `4px solid ${level === 'critical' ? 'var(--tactical-red)' : level === 'high' ? 'var(--tactical-amber)' : 'var(--tactical-green)'}`,
                            borderRadius: '4px',
                            padding: '12px',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'stretch',
                            width: '100%',
                            gap: '8px',
                            transition: 'all 0.2s ease'
                          }}
                          onClick={() => t.tweet_url && window.open(t.tweet_url, '_blank')}
                          title="Haber / İleti sayfasına gitmek için tıklayın"
                        >
                          {/* Header metadata row */}
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <span style={{ 
                                fontFamily: 'Share Tech Mono', 
                                fontSize: '9px', 
                                fontWeight: 'bold',
                                padding: '2px 6px',
                                borderRadius: '3px',
                                background: isTelegram ? 'rgba(34, 211, 238, 0.12)' : isReddit ? 'rgba(249, 115, 22, 0.12)' : 'rgba(74, 222, 128, 0.12)',
                                color: isTelegram ? 'var(--tactical-cyan)' : isReddit ? '#f97316' : 'var(--tactical-green)',
                                border: `1px solid ${isTelegram ? 'var(--tactical-cyan-border)' : isReddit ? 'rgba(249, 115, 22, 0.3)' : 'var(--tactical-green-border)'}`,
                                letterSpacing: '0.5px'
                              }}>
                                {isTelegram ? '🤖 TELEGRAM' : isReddit ? '🤖 REDDIT' : '📰 WEB SİTESİ'}
                              </span>
                              
                              <span style={{ fontSize: '12px', fontWeight: 'bold', color: 'var(--text-primary)' }}>
                                {t.display_name}
                              </span>
                              
                              {t.username && t.username !== 'website' && (
                                <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                                  {isReddit ? t.username : `@${t.username}`}
                                </span>
                              )}
                            </div>
                            
                            {/* Risk / Threat level badge & Delete action */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }} onClick={(e) => e.stopPropagation()}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span style={{ fontSize: '9px', color: 'var(--text-dim)', fontFamily: 'Share Tech Mono' }}>TEHDİT SKORU:</span>
                                <span className={`threat-score-badge ${level}`} style={{ fontSize: '10px', padding: '2px 6px', borderRadius: '3px' }}>
                                  {t.threat_score}%
                                </span>
                              </div>
                              
                              {!isTelegram && (
                                <button
                                  onClick={() => handleDeleteThreat(t.id)}
                                  style={{
                                    background: 'none',
                                    border: 'none',
                                    color: 'var(--tactical-red)',
                                    cursor: 'pointer',
                                    fontSize: '12px',
                                    padding: '2px 4px',
                                    borderRadius: '3px',
                                    transition: 'all 0.2s',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center'
                                  }}
                                  className="delete-threat-btn"
                                  title="Bu istihbaratı veritabanından sil"
                                >
                                  🗑️
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Article Text Content */}
                          <div style={{ fontSize: '13px', color: 'var(--text-primary)', lineHeight: '1.45', wordBreak: 'break-word' }}>
                            {renderTextWithIpLinks(t.tweet_text)}
                          </div>

                          {/* Telegram Media inside Unified Feed */}
                          {t.media_path && t.media_type === 'photo' && (
                            <div style={{ 
                              width: '280px', 
                              height: '180px', 
                              overflow: 'hidden', 
                              borderRadius: '4px', 
                              border: '1px solid var(--border-color)', 
                              marginTop: '4px',
                              alignSelf: 'center',
                              display: 'flex',
                              justifyContent: 'center',
                              alignItems: 'center',
                              background: 'rgba(0,0,0,0.5)'
                            }}>
                              <img 
                                src={`${API}${t.media_path}`} 
                                alt="Telegram Medya" 
                                style={{ 
                                  width: '100%', 
                                  height: '100%', 
                                  objectFit: 'contain'
                                }}
                              />
                            </div>
                          )}

                          {t.media_path && t.media_type === 'video' && (
                            <div style={{ 
                              width: '280px', 
                              height: '180px', 
                              borderRadius: '4px', 
                              border: '1px solid var(--border-color)', 
                              marginTop: '4px', 
                              overflow: 'hidden',
                              alignSelf: 'center',
                              background: '#000',
                              display: 'flex',
                              justifyContent: 'center',
                              alignItems: 'center'
                            }} onClick={(e) => e.stopPropagation()}>
                              <video controls style={{ width: '100%', height: '100%', objectFit: 'contain' }}>
                                <source src={`${API}${t.media_path}`} type="video/mp4" />
                              </video>
                            </div>
                          )}

                          {/* Footer metadata row */}
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--border-subtle)', paddingTop: '6px', marginTop: '2px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                              {t.keyword && (
                                <span className={`threat-keyword-tag ${kwTagClass(t.keyword)}`} style={{ fontSize: '9px', padding: '1px 6px' }}>
                                  #{t.keyword.toUpperCase()}
                                </span>
                              )}
                              {t.city && t.city !== 'Bilinmeyen' && (
                                <span style={{ 
                                  fontSize: '9px', 
                                  fontFamily: 'Share Tech Mono, monospace',
                                  background: 'var(--tactical-cyan-dim)',
                                  color: 'var(--tactical-cyan)',
                                  border: '1px solid var(--tactical-cyan-border)',
                                  padding: '2px 6px',
                                  borderRadius: '3px',
                                  textTransform: 'uppercase',
                                  letterSpacing: '0.5px',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px'
                                }}>
                                  📍 KONUM: {t.city.toUpperCase()} {t.district ? `/ ${t.district.toUpperCase()}` : t.region && t.region !== 'Genel' ? `/ ${t.region.toUpperCase()}` : ''}
                                </span>
                              )}
                            </div>
                            
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <span style={{ fontSize: '9px', color: 'var(--text-dim)', fontFamily: 'Share Tech Mono' }}>
                                {new Date(t.created_at).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                              </span>
                              
                              <span style={{ fontSize: '9px', color: 'var(--tactical-green)', textDecoration: 'underline', fontFamily: 'Share Tech Mono' }}>
                                KAYNAĞA GİT ↗
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    };

                    return (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', width: '100%', marginTop: '10px' }}>
                        {/* Left Column: News/Websites */}
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                          <div style={{ 
                            display: 'flex', 
                            justifyContent: 'space-between', 
                            alignItems: 'center', 
                            fontFamily: 'Share Tech Mono', 
                            fontSize: '11px', 
                            color: 'var(--tactical-green)', 
                            borderBottom: '1px solid rgba(74, 222, 128, 0.2)', 
                            paddingBottom: '6px', 
                            marginBottom: '10px', 
                            textTransform: 'uppercase', 
                            letterSpacing: '0.5px' 
                          }}>
                            <span>📰 BASIN & HABER SİTELERİ ({websiteThreats.length})</span>
                          </div>
                          {websiteThreats.length === 0 ? (
                            <div className="empty-state" style={{ padding: '60px 0', border: '1px dashed var(--border-color)', borderRadius: '4px' }}>[HABER AKIŞI BOŞ]</div>
                          ) : (
                            <div className="threats-scroll" style={{ display: 'flex', flexDirection: 'column', gap: '10px', overflowY: 'auto', maxHeight: 'calc(100vh - 300px)', paddingRight: '6px' }}>
                              {websiteThreats.map(renderCard)}
                            </div>
                          )}
                        </div>

                        {/* Right Column: Reddit Community Intelligence */}
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                          <div style={{ 
                            display: 'flex', 
                            justifyContent: 'space-between', 
                            alignItems: 'center', 
                            fontFamily: 'Share Tech Mono', 
                            fontSize: '11px', 
                            color: '#f97316', 
                            borderBottom: '1px solid rgba(249, 115, 22, 0.2)', 
                            paddingBottom: '6px', 
                            marginBottom: '10px', 
                            textTransform: 'uppercase', 
                            letterSpacing: '0.5px' 
                          }}>
                            <span>📱 REDDIT TOPLULUK İSTİHBARATI ({redditFeed.length})</span>
                            <button
                              onClick={() => fetchRedditFeed(true)}
                              style={{ fontFamily: 'Share Tech Mono', fontSize: '9px', background: 'rgba(249,115,22,0.1)', border: '1px solid rgba(249,115,22,0.4)', color: '#f97316', padding: '2px 8px', cursor: 'pointer', borderRadius: '2px' }}
                            >
                              {redditLoading ? '⟳ YÜKLENİYOR...' : '↺ YENİLE'}
                            </button>
                          </div>
                          {redditLoading && redditFeed.length === 0 ? (
                            <div className="empty-state" style={{ padding: '60px 0' }}>⟳ REDDIT AKIŞI YÜKLÜYOR...</div>
                          ) : redditFeed.length === 0 ? (
                            <div className="empty-state" style={{ padding: '60px 0', border: '1px dashed var(--border-color)', borderRadius: '4px' }}>[REDDIT AKIŞI BOŞ — YENİLE butonuna bas]</div>
                          ) : (
                            <div className="threats-scroll" style={{ display: 'flex', flexDirection: 'column', gap: '10px', overflowY: 'auto', maxHeight: 'calc(100vh - 300px)', paddingRight: '6px' }}>
                              {redditFeed.map((t: any, idx: number) => {
                                const level = threatLevel(t.threat_score || 30);
                                return (
                                  <div
                                    key={`reddit-${idx}`}
                                    className={`threat-row ${level} clickable`}
                                    onClick={() => t.tweet_url && window.open(t.tweet_url, '_blank')}
                                    style={{
                                      cursor: 'pointer',
                                      background: 'var(--bg-tertiary)',
                                      border: '1px solid rgba(249,115,22,0.25)',
                                      borderLeft: '4px solid #f97316',
                                      borderRadius: '4px',
                                      padding: '12px',
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: '6px',
                                    }}
                                  >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                                      <span style={{ fontFamily: 'Share Tech Mono', fontSize: '10px', color: '#f97316', fontWeight: 'bold' }}>r/{t.subreddit || t.username?.replace('r/', '')}</span>
                                      <span style={{ fontFamily: 'Share Tech Mono', fontSize: '9px', color: 'var(--text-muted)' }}>{t.created_at ? new Date(t.created_at).toLocaleString('tr-TR') : ''}</span>
                                    </div>
                                    <div style={{ fontSize: '12px', color: 'var(--text-primary)', lineHeight: '1.5', fontWeight: '500' }}>
                                      {t.title || t.tweet_text}
                                    </div>
                                    
                                    {/* Reddit Media List rendering (Telegram-style Album!) */}
                                    {t.media_list && t.media_list.length > 0 && (
                                      <div style={{ 
                                        display: 'flex', 
                                        flexWrap: 'wrap', 
                                        gap: '8px', 
                                        marginTop: '4px',
                                        justifyContent: 'center'
                                      }} onClick={(e) => e.stopPropagation()}>
                                        {t.media_list.map((med: any, mIdx: number) => {
                                          const imgUrl = med.path.startsWith('http') ? med.path : `${API}${med.path.replace('/app/data', '/media')}`;
                                          return (
                                            <div key={mIdx} style={{ 
                                              width: t.media_list.length > 1 ? '135px' : '280px', 
                                              height: t.media_list.length > 1 ? '90px' : '180px', 
                                              overflow: 'hidden', 
                                              borderRadius: '4px', 
                                              border: '1px solid var(--border-color)', 
                                              display: 'flex',
                                              justifyContent: 'center',
                                              alignItems: 'center',
                                              background: 'rgba(0,0,0,0.5)',
                                              cursor: 'pointer'
                                            }} onClick={() => t.tweet_url && window.open(t.tweet_url, '_blank')}>
                                              <img 
                                                src={imgUrl} 
                                                alt="Reddit Medya" 
                                                style={{ 
                                                  width: '100%', 
                                                  height: '100%', 
                                                  objectFit: 'contain'
                                                }}
                                              />
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}

                                    <div style={{ fontFamily: 'Share Tech Mono', fontSize: '9px', color: 'var(--text-muted)' }}>
                                      👤 {t.author || 'unknown'} • 🔗 tıkla
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            </>
          )}

          {/* TAB 2: TELEGRAM İSTİHBARATI PANELİ */}
          {activeTab === 'telegram' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              
              {/* Telegram Dashboard KPI Bar */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px' }}>
                <div className="stat-card cyan" style={{ padding: '10px 14px' }}>
                  <div className="stat-icon cyan">📢</div>
                  <div className="stat-content">
                    <span className="stat-value" style={{ color: 'var(--tactical-cyan)' }}>{telegramStatus.metrics.active_channels}</span>
                    <span className="stat-label">Aktif Kanallar</span>
                  </div>
                </div>
                <div className="stat-card green" style={{ padding: '10px 14px' }}>
                  <div className="stat-icon green">🗳️</div>
                  <div className="stat-content">
                    <span className="stat-value" style={{ color: 'var(--tactical-green)' }}>{telegramStatus.metrics.total_messages}</span>
                    <span className="stat-label">Toplam İleti</span>
                  </div>
                </div>
                <div className="stat-card red" style={{ padding: '10px 14px' }}>
                  <div className="stat-icon red">💥</div>
                  <div className="stat-content">
                    <span className="stat-value" style={{ color: 'var(--tactical-red)' }}>{telegramMessages.filter(m => m.matched_keyword).length}</span>
                    <span className="stat-label">Kelime Alarmları</span>
                  </div>
                </div>
                <div className="stat-card amber" style={{ padding: '10px 14px' }}>
                  <div className="stat-icon amber">🔥</div>
                  <div className="stat-content">
                    <span className="stat-value" style={{ color: 'var(--tactical-amber)' }}>{telegramStats.deleted_count}</span>
                    <span className="stat-label">Silinen İletiler (Log)</span>
                  </div>
                </div>
              </div>

              {/* Telegram Split Screen Layout */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(350px, 1fr))', gap: '20px', minHeight: '620px' }}>
                
                {/* LEFT SIDE: REAL-TIME MESSAGES FEED STREAM */}
                <div className="tac-panel" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div className="tac-panel-head" style={{ padding: '10px 16px' }}>
                    <div className="tac-panel-title" style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--tactical-cyan)' }}>
                      <span className="ind-dot cyan" /> CANLI TELEGRAM SİNYAL AKIŞI
                    </div>
                    
                    {/* Live stream filters */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '9px', cursor: 'pointer', fontFamily: 'Share Tech Mono', color: tgOnlyAlerts ? 'var(--tactical-red)' : 'var(--text-muted)' }}>
                        <input 
                          type="checkbox" 
                          checked={tgOnlyAlerts} 
                          onChange={e => setTgOnlyAlerts(e.target.checked)} 
                          style={{ cursor: 'pointer' }}
                        />
                        SADECE ALARMLAR
                      </label>
                    </div>
                  </div>

                  <div className="tac-panel-body" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {/* Search box for feed */}
                    <div style={{ position: 'relative', width: '100%' }}>
                      <input
                        type="text"
                        placeholder="Telegram mesajlarında ara (kanal veya kelime)..."
                        value={tgSearchQuery}
                        onChange={e => setTgSearchQuery(e.target.value)}
                        className="tac-input"
                        style={{ width: '100%', height: '28px', paddingLeft: '28px', fontSize: '11px' }}
                      />
                      <span style={{ position: 'absolute', left: '10px', top: '6px', fontSize: '10px', color: 'var(--text-muted)' }}>🔍</span>
                    </div>

                    {/* Messages Scroll Box */}
                    {telegramMessages.length === 0 ? (
                      <div className="empty-state" style={{ padding: '100px 0', border: '1px dashed var(--border-color)', borderRadius: '4px' }}>
                        {tgSearchQuery ? '[FİLTREYE UYGUN TELGRAF BAĞLANTISI TESPİT EDİLEMEDİ]' : '[HERHANGİ BİR AKTİF TELEGRAM İLETİ AKIŞI BULUNMUYOR]'}
                      </div>
                    ) : (
                      <div className="threats-scroll" style={{ display: 'flex', flexDirection: 'column', gap: '8px', overflowY: 'auto', maxHeight: '820px', paddingRight: '4px' }}>
                        {deduplicateSimilarMessages(groupTelegramMessages(telegramMessages)).map((msg: any) => {
                          const level = threatLevel(msg.threat_score);
                          const isAlert = msg.matched_keyword !== null && msg.matched_keyword !== '';
                          const isDeleted = msg.is_deleted === true;
                          const isExpandedHistory = expandedTgMsgHistory[msg.id] === true;
                          
                          return (
                            <div 
                              key={msg.id} 
                              className={`threat-row ${level} ${isAlert ? 'telegram-alert-card' : ''}`}
                              onClick={() => openTelegramSource(msg)}
                              style={{ 
                                background: 'var(--bg-tertiary)',
                                border: '1px solid var(--border-color)',
                                borderLeft: isAlert ? 'none' : `3px solid ${level === 'critical' ? 'var(--tactical-red)' : level === 'high' ? 'var(--tactical-amber)' : 'var(--tactical-green)'}`,
                                borderRadius: '4px',
                                padding: '10px',
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'stretch',
                                width: '100%',
                                gap: '6px',
                                transition: 'all 0.2s',
                                cursor: 'pointer',
                                opacity: isDeleted ? 0.6 : 1
                              }}
                            >
                              {/* Alarm Indicator Header (Requirement 16) */}
                              {isAlert && (
                                <div className="telegram-alert-header">
                                  ⚠️ OSINT TEHDİT ALARMI: #{msg.matched_keyword?.toUpperCase()} (RİSK: {msg.threat_score}%)
                                </div>
                              )}

                              {/* Message metadata */}
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <span style={{ 
                                    fontFamily: 'Share Tech Mono', 
                                    fontSize: '9px', 
                                    fontWeight: 'bold',
                                    padding: '1px 5px',
                                    borderRadius: '2px',
                                    background: 'rgba(34, 211, 238, 0.1)',
                                    color: 'var(--tactical-cyan)',
                                    border: '1px solid rgba(34, 211, 238, 0.2)'
                                  }}>
                                    🤖 TG KANALI
                                  </span>
                                  <span style={{ fontSize: '11px', fontWeight: 'bold', color: 'var(--text-primary)' }}>
                                    {msg.channel_title}
                                  </span>
                                  {msg.channel_username && (
                                    <span 
                                      style={{ fontSize: '9px', color: 'var(--text-muted)', cursor: 'pointer' }} 
                                      onClick={(e) => { 
                                        e.stopPropagation(); 
                                        const cleanUser = String(msg.channel_username).replace('@', '').trim();
                                        window.open(`https://t.me/${cleanUser}/${msg.message_id}`, '_blank'); 
                                      }}
                                    >
                                      @{msg.channel_username}
                                    </span>
                                  )}
                                </div>

                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '9px', color: 'var(--text-dim)', fontFamily: 'Share Tech Mono' }}>
                                  <span>{new Date(msg.date).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                                </div>
                              </div>

                              {/* Forward chains details (Requirement 19) */}
                              {msg.is_forward && (
                                <div style={{ fontSize: '9px', color: 'var(--tactical-purple)', fontFamily: 'Share Tech Mono', background: 'rgba(192, 132, 252, 0.08)', border: '1px solid rgba(192, 132, 252, 0.2)', padding: '2px 6px', borderRadius: '2px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                  <span>↪️ FORWARD ZİNCİRİ:</span>
                                  <span>{msg.forward_from_chat_title || `Kaynak Kanal ID: ${msg.forward_from_chat_id}`}</span>
                                </div>
                              )}

                              {/* Message reply indicator */}
                              {msg.is_reply && (
                                <div style={{ fontSize: '9px', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                                  💬 ID-{msg.reply_to_msg_id} numaralı mesaja yanıt olarak
                                </div>
                              )}

                              {/* Text Body */}
                              <div style={{ fontSize: '12px', color: isDeleted ? 'var(--tactical-red)' : 'var(--text-primary)', lineHeight: '1.4', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                                {msg.text ? renderTextWithIpLinks(msg.text) : <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>[GÖRSEL / MEDYA PAYLAŞIMI]</span>}
                              </div>

                              {/* Media List rendering */}
                              {msg.media_list && msg.media_list.length > 0 && (
                                <div style={{ 
                                  display: 'flex', 
                                  flexWrap: 'wrap', 
                                  gap: '8px', 
                                  marginTop: '4px',
                                  justifyContent: 'center'
                                }}>
                                  {msg.media_list.map((med: any, mIdx: number) => {
                                    if (med.type === 'photo') {
                                      return (
                                        <div key={mIdx} style={{ 
                                          width: msg.media_list.length > 1 ? '135px' : '280px', 
                                          height: msg.media_list.length > 1 ? '90px' : '180px', 
                                          overflow: 'hidden', 
                                          borderRadius: '4px', 
                                          border: '1px solid var(--border-color)', 
                                          display: 'flex',
                                          justifyContent: 'center',
                                          alignItems: 'center',
                                          background: 'rgba(0,0,0,0.5)'
                                        }}>
                                          <img 
                                            src={`${API}${med.path.replace('/app/data', '/media')}`} 
                                            alt="Telegram Medya" 
                                            style={{ 
                                              width: '100%', 
                                              height: '100%', 
                                              objectFit: 'contain'
                                            }}
                                          />
                                        </div>
                                      );
                                    } else if (med.type === 'video') {
                                      return (
                                        <div key={mIdx} style={{ 
                                          width: msg.media_list.length > 1 ? '135px' : '280px', 
                                          height: msg.media_list.length > 1 ? '90px' : '180px', 
                                          borderRadius: '4px', 
                                          border: '1px solid var(--border-color)', 
                                          overflow: 'hidden',
                                          background: '#000',
                                          display: 'flex',
                                          justifyContent: 'center',
                                          alignItems: 'center'
                                        }} onClick={(e) => e.stopPropagation()}>
                                          <video controls style={{ width: '100%', height: '100%', objectFit: 'contain' }}>
                                            <source src={`${API}${med.path.replace('/app/data', '/media')}`} type="video/mp4" />
                                          </video>
                                        </div>
                                      );
                                    }
                                    return null;
                                  })}
                                </div>
                              )}

                              {/* Dynamic geocoding metadata tag */}
                              {msg.city && msg.city !== 'Bilinmeyen' && (
                                <span style={{ 
                                  fontSize: '8px', 
                                  fontFamily: 'Share Tech Mono, monospace',
                                  background: 'var(--tactical-cyan-dim)',
                                  color: 'var(--tactical-cyan)',
                                  border: '1px solid var(--tactical-cyan-border)',
                                  padding: '1px 5px',
                                  borderRadius: '2px',
                                  textTransform: 'uppercase',
                                  alignSelf: 'flex-start',
                                  marginTop: '2px'
                                }}>
                                  📍 JEOPOLİTİK KONUM: {msg.city.toUpperCase()}
                                </span>
                              )}

                              {/* Edit History (Requirement 17: displays old versions) */}
                              {msg.edit_history && msg.edit_history.length > 0 && (
                                <div style={{ marginTop: '4px', borderTop: '1px dashed var(--border-color)', paddingTop: '4px' }}>
                                  <span 
                                    onClick={(e) => { e.stopPropagation(); setExpandedTgMsgHistory(prev => ({ ...prev, [msg.id]: !isExpandedHistory })); }}
                                    style={{ fontSize: '9px', color: 'var(--tactical-amber)', cursor: 'pointer', fontFamily: 'Share Tech Mono', textDecoration: 'underline' }}
                                  >
                                    {isExpandedHistory ? '[-] DÜZENLEME TARİHÇESİNİ GİZLE' : `[+] DÜZENLENDİ: ${msg.edit_history.length} eski versiyonu göster`}
                                  </span>
                                  
                                  {isExpandedHistory && (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '4px', background: 'rgba(245, 158, 11, 0.04)', padding: '6px', borderRadius: '3px', border: '1px solid rgba(245, 158, 11, 0.2)' }}>
                                      {msg.edit_history.map((hist: any, hIdx: number) => (
                                        <div key={hIdx} style={{ fontSize: '10px', color: 'var(--text-muted)', borderBottom: hIdx < msg.edit_history.length - 1 ? '1px dashed rgba(255,255,255,0.06)' : 'none', paddingBottom: '3px', marginBottom: '2px' }}>
                                          <span style={{ fontSize: '8px', color: 'var(--text-dim)', display: 'block', fontFamily: 'Share Tech Mono' }}>EDİT #{(msg.edit_history.length - hIdx)}: {new Date(hist.edited_at).toLocaleTimeString()}</span>
                                          {hist.old_text}
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* Aynı mesajın diğer kanallar tarafından paylaşılma bilgisi (Deduplication UI) */}
                              {msg.other_sharers && msg.other_sharers.length > 0 && (
                                <div style={{ 
                                  marginTop: '6px', 
                                  borderTop: '1px dashed var(--border-color)', 
                                  paddingTop: '6px',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: '4px'
                                }}>
                                  <div style={{ 
                                    fontSize: '9px', 
                                    color: 'var(--tactical-cyan)', 
                                    fontFamily: 'Share Tech Mono',
                                    fontWeight: 'bold',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '4px'
                                  }}>
                                    <span>📢 AYRICA PAYLAŞAN DİĞER KANALLAR ({msg.other_sharers.length}):</span>
                                  </div>
                                  <div style={{ 
                                    display: 'flex', 
                                    flexWrap: 'wrap', 
                                    gap: '6px',
                                    marginTop: '2px'
                                  }}>
                                    {msg.other_sharers.map((sharer: any, sIdx: number) => (
                                      <span 
                                        key={sIdx}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          const cleanUser = sharer.channel_username ? String(sharer.channel_username).replace('@', '').trim() : '';
                                          if (cleanUser) {
                                            window.open(`https://t.me/${cleanUser}/${sharer.message_id}`, '_blank');
                                          } else if (sharer.channel_id) {
                                            const cleanId = String(sharer.channel_id).replace('-100', '').trim();
                                            window.open(`https://t.me/c/${cleanId}/${sharer.message_id}`, '_blank');
                                          }
                                        }}
                                        title={`${sharer.channel_title} // ${new Date(sharer.date).toLocaleTimeString()}`}
                                        style={{ 
                                          fontSize: '9px', 
                                          padding: '2px 6px',
                                          borderRadius: '3px',
                                          background: 'rgba(34, 211, 238, 0.05)',
                                          color: 'var(--text-muted)',
                                          border: '1px solid rgba(255, 255, 255, 0.08)',
                                          cursor: 'pointer',
                                          transition: 'all 0.15s'
                                        }}
                                        onMouseEnter={(e) => {
                                          e.currentTarget.style.borderColor = 'var(--tactical-cyan)';
                                          e.currentTarget.style.color = 'var(--tactical-cyan)';
                                          e.currentTarget.style.background = 'rgba(34, 211, 238, 0.1)';
                                        }}
                                        onMouseLeave={(e) => {
                                          e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.08)';
                                          e.currentTarget.style.color = 'var(--text-muted)';
                                          e.currentTarget.style.background = 'rgba(34, 211, 238, 0.05)';
                                        }}
                                      >
                                        📢 {sharer.channel_title}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* RIGHT SIDE: ANALYTICS & WIDGETS */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  
                  {/* Widget 1: Spike Activity Chart (Requirement 15) */}
                  <div className="tac-panel">
                    <div className="tac-panel-head">
                      <div className="tac-panel-title" style={{ fontSize: '11px', color: 'var(--tactical-cyan)' }}>⏳ ZAMAN DİLİMİ MESAJ YOĞUNLUĞU (SPIKE RATE)</div>
                    </div>
                    <div className="tac-panel-body" style={{ padding: '12px' }}>
                      <div className="spike-bar-container">
                        {telegramStats.spike_activity && telegramStats.spike_activity.length > 0 ? (
                          telegramStats.spike_activity.map((s: any, idx: number) => {
                            const maxCount = Math.max(...telegramStats.spike_activity.map((item: any) => item.count)) || 1;
                            const heightPct = (s.count / maxCount) * 70;
                            const isHot = s.count > (maxCount * 0.7);
                            const isLeftEdge = idx < 3;
                            const isRightEdge = idx > 20;
                            const edgeClass = isLeftEdge ? 'left-edge' : isRightEdge ? 'right-edge' : '';
                            return (
                              <div 
                                key={idx} 
                                className={`spike-bar ${isHot ? 'hot' : 'active'} ${edgeClass}`} 
                                style={{ height: `${Math.max(4, heightPct)}%` }} 
                                data-label={`${s.time.split(' ')[1]} // ${s.count} mesaj`}
                              />
                            );
                          })
                        ) : (
                          <span style={{ fontSize: '10px', color: 'var(--text-dim)', alignSelf: 'center', margin: '0 auto' }}>[ANALİZ DETAYI ALINAMIYOR]</span>
                        )}
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '8px', color: 'var(--text-muted)', marginTop: '4px', fontFamily: 'Share Tech Mono' }}>
                        <span>L-24 SAAT</span>
                        <span>ŞİMDİ</span>
                      </div>
                    </div>
                  </div>

                  {/* Widget 2: Most Active Channels & Growth Trends */}
                  <div className="tac-panel">
                    <div className="tac-panel-head">
                      <div className="tac-panel-title" style={{ fontSize: '11px', color: 'var(--tactical-cyan)' }}>⚡ EN AKTİF HEDEFLER & ÜYE DETAYLARI</div>
                    </div>
                    <div className="tac-panel-body" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '160px', overflowY: 'auto' }}>
                      {telegramStats.channel_activity && telegramStats.channel_activity.length > 0 ? (
                        telegramStats.channel_activity.map((chan: any, idx: number) => {
                          // Find corresponding growth record to show members count
                          const growthRec = telegramStats.channel_growth?.find((g: any) => g.channel_id === chan.channel_id);
                          return (
                            <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '3px' }}>
                              <span style={{ fontWeight: 'bold' }}>{chan.channel}</span>
                              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                                {growthRec && (
                                  <span className="growth-badge">{growthRec.members.toLocaleString()} ÜYE</span>
                                )}
                                <span style={{ color: 'var(--tactical-cyan)' }}>{chan.count} sinyal</span>
                              </div>
                            </div>
                          );
                        })
                      ) : (
                        <span style={{ fontSize: '10px', color: 'var(--text-dim)' }}>[YETERLİ VERİ BİRİKİMİ SAĞLANAMADI]</span>
                      )}
                    </div>
                  </div>

                  {/* Widget 3: Forward Chain visualization (Requirement 19) */}
                  <div className="tac-panel">
                    <div className="tac-panel-head">
                      <div className="tac-panel-title" style={{ fontSize: '11px', color: 'var(--tactical-purple)' }}>🔗 İSTİHBARAT FORWARD AKIŞ AĞACI</div>
                    </div>
                    <div className="tac-panel-body" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '180px', overflowY: 'auto' }}>
                      {telegramStats.forward_chains && telegramStats.forward_chains.length > 0 ? (
                        telegramStats.forward_chains.map((chain: any, idx: number) => (
                          <div key={idx} className="forward-chain-item" onClick={() => openChainSource(chain)}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--tactical-purple)', fontFamily: 'Share Tech Mono', fontSize: '9px', borderBottom: '1px dashed rgba(255,255,255,0.06)', paddingBottom: '2px' }}>
                              <span>KAYNAK: {chain.source_channel_title}</span>
                              <span>➡️ HEDEF: {chain.target_channel}</span>
                            </div>
                            <div style={{ fontStyle: 'italic', color: 'var(--text-primary)', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                              &quot;{chain.text_preview}&quot;
                            </div>
                          </div>
                        ))
                      ) : (
                        <span style={{ fontSize: '10px', color: 'var(--text-dim)' }}>[İSTİHBARAT AKIŞ ZİNCİRİ TESBİT EDİLMEDİ]</span>
                      )}
                    </div>
                  </div>

                  {/* Widget 4: Media Gallery Grid (Requirement 15) */}
                  <div className="tac-panel">
                    <div className="tac-panel-head">
                      <div className="tac-panel-title" style={{ fontSize: '11px', color: 'var(--tactical-cyan)' }}>🖼️ İNTERSEPT EDİLEN MEDYA GALERİSİ</div>
                    </div>
                    <div className="tac-panel-body" style={{ padding: '12px' }}>
                      {telegramStats.media_gallery && telegramStats.media_gallery.length > 0 ? (
                        <div className="media-gallery-grid">
                          {telegramStats.media_gallery.map((med: any) => (
                            <div 
                              key={med.id} 
                              className="media-gallery-item"
                              title={`${med.channel_title} // ${new Date(med.date).toLocaleTimeString()}`}
                              onClick={() => openTelegramSource(med)}
                            >
                              {med.media_type === 'photo' ? (
                                <img src={`${API}${med.media_path}`} alt="intercepted" />
                              ) : (
                                <div style={{ width: '100%', height: '100%', position: 'relative', overflow: 'hidden' }}>
                                  <video 
                                    src={`${API}${med.media_path}`} 
                                    preload="metadata" 
                                    muted 
                                    playsInline
                                    style={{ width: '100%', height: '100%', objectFit: 'cover' }} 
                                  />
                                  <div style={{ 
                                    position: 'absolute', 
                                    bottom: '4px', 
                                    right: '4px', 
                                    background: 'rgba(0,0,0,0.6)', 
                                    padding: '2px 4px', 
                                    borderRadius: '3px', 
                                    fontSize: '10px', 
                                    display: 'flex', 
                                    alignItems: 'center',
                                    zIndex: 2
                                  }}>📹</div>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="empty-state" style={{ padding: '40px 0' }}>[GALERİ DETAYI ALINAMIYOR]</div>
                      )}
                    </div>
                  </div>

                </div>

              </div>

            </div>
          )}

        </div>
      </section>

      {/* ════════════ DIAGNOSTICS ROW (SYSTEM TELEMETRY & TERMINAL CONSOLE LOGS) ════════════ */}
      {(showTelemetry || showLogs) && (
        <section className="diagnostics-bar" style={{ 
          display: 'grid', 
          gridTemplateColumns: showTelemetry && showLogs ? '1fr 2fr' : '1fr', 
          gap: '15px',
          marginTop: '20px',
          width: '100%'
        }}>
          {/* ──── SYSTEM METRICS ──── */}
          {showTelemetry && (
            <div className="tac-panel">
              <div className="tac-panel-head">
                <div className="tac-panel-title"><span className="ind-dot green" /> Sistem Durumu</div>
                <span className="tac-panel-tag">TELEMETRİ</span>
              </div>
              <div className="tac-panel-body" style={{ padding: '16px' }}>
                <div className="sys-metric-group" style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '12px' }}>
                  <div className="sys-metric-row">
                    <div className="sys-metric-header" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', marginBottom: '4px' }}>
                      <span className="sys-metric-name">CPU Yükü</span>
                      <span className="sys-metric-val">{systemMetrics.cpu_usage}%</span>
                    </div>
                    <div className="sys-bar" style={{ height: '6px', background: 'var(--bg-tertiary)', border: '1px solid var(--border-color)', borderRadius: '3px', overflow: 'hidden' }}>
                      <div className="sys-bar-fill" style={{ width: `${systemMetrics.cpu_usage}%`, height: '100%', background: 'var(--tactical-green)' }} />
                    </div>
                  </div>
                  <div className="sys-metric-row">
                    <div className="sys-metric-header" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', marginBottom: '4px' }}>
                      <span className="sys-metric-name">Bellek</span>
                      <span className="sys-metric-val">{systemMetrics.memory_usage}%</span>
                    </div>
                    <div className="sys-bar" style={{ height: '6px', background: 'var(--bg-tertiary)', border: '1px solid var(--border-color)', borderRadius: '3px', overflow: 'hidden' }}>
                      <div className="sys-bar-fill" style={{ width: `${systemMetrics.memory_usage}%`, height: '100%', background: 'var(--tactical-green)' }} />
                    </div>
                  </div>
                  <div className="sys-metric-row">
                    <div className="sys-metric-header" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', marginBottom: '4px' }}>
                      <span className="sys-metric-name">Depolama</span>
                      <span className="sys-metric-val">{systemMetrics.storage_usage}%</span>
                    </div>
                    <div className="sys-bar" style={{ height: '6px', background: 'var(--bg-tertiary)', border: '1px solid var(--border-color)', borderRadius: '3px', overflow: 'hidden' }}>
                      <div className="sys-bar-fill" style={{ width: `${systemMetrics.storage_usage}%`, height: '100%', background: 'var(--tactical-green)' }} />
                    </div>
                  </div>
                </div>
                <div className="sys-detail-list" style={{ display: 'flex', flexDirection: 'column', gap: '4px', borderTop: '1px dashed var(--border-color)', paddingTop: '10px', fontSize: '11px' }}>
                  <div className="sys-detail-row" style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="sys-detail-label" style={{ color: 'var(--text-muted)' }}>Platform</span>
                    <span className="sys-detail-val">Windows 11 x64</span>
                  </div>
                  <div className="sys-detail-row" style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="sys-detail-label" style={{ color: 'var(--text-muted)' }}>Motor</span>
                    <span className="sys-detail-val">Docker Compose v2</span>
                  </div>
                  <div className="sys-detail-row" style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="sys-detail-label" style={{ color: 'var(--text-muted)' }}>Sunucu (Backend)</span>
                    <span className="sys-detail-val">FastAPI / Uvicorn</span>
                  </div>
                  <div className="sys-detail-row" style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="sys-detail-label" style={{ color: 'var(--text-muted)' }}>Veritabanı</span>
                    <span className="sys-detail-val">PostgreSQL 16</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ──── OPERATIONAL LOG ──── */}
          {showLogs && (
            <div className="tac-panel">
              <div className="tac-panel-head">
                <div className="tac-panel-title"><span className="ind-dot green" /> Operasyonel Loglar</div>
                <span className="tac-panel-tag">SİSTEM_LOGU</span>
              </div>
              <div className="tac-panel-body" style={{ padding: '16px' }}>
                <div className="terminal-console" ref={termRef} style={{ maxHeight: '200px', overflowY: 'auto', fontFamily: 'Share Tech Mono', fontSize: '11px', color: 'var(--text-primary)', background: 'var(--bg-tertiary)', border: '1px solid var(--border-color)', borderRadius: '4px', padding: '10px' }}>
                  {logs.map((log, idx) => (
                    <div key={idx} className="term-line" style={{ marginBottom: '4px', display: 'flex', gap: '8px' }}>
                      <span className="term-ts" style={{ color: 'var(--text-muted)' }}>[{log.timestamp}]</span>
                      <span className={`term-msg ${log.type}`} style={{
                        color: log.type === 'error' ? 'var(--tactical-red)' :
                               log.type === 'success' ? 'var(--tactical-green)' :
                               log.type === 'warn' ? 'var(--tactical-amber)' : 'var(--text-primary)'
                      }}>
                        {log.type === 'error' && '▼ '}
                        {log.type === 'success' && '▲ '}
                        {log.type === 'warn' && '❖ '}
                        {log.type === 'info' && '▪ '}
                        {log.message}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      )}
      {/* ─── BRIEFING MODAL ─── */}
      {selectedEvent && (
        <div className="briefing-modal-overlay" onClick={() => setSelectedEvent(null)}>
          <div className="briefing-modal-container" onClick={e => e.stopPropagation()}>
            <div className="briefing-modal-head">
              <div className="briefing-modal-title-group">
                <span className="briefing-modal-tag">TAKTIKSEL OLAY DETAYLARI // DETAILED BRIEFING</span>
                <h2 className="briefing-modal-title">{selectedEvent.title}</h2>
              </div>
              <button className="briefing-modal-close" onClick={() => setSelectedEvent(null)}>KAPAT [ESC]</button>
            </div>
            
            <div className="briefing-modal-body">
              <div className="briefing-meta-grid">
                <div className="briefing-meta-item">
                  <span className="briefing-meta-label">Anahtar Kelime</span>
                  <span className="briefing-meta-val">#{selectedEvent.keyword.toUpperCase()}</span>
                </div>
                <div className="briefing-meta-item">
                  <span className="briefing-meta-label">Lokasyon</span>
                  <span className="briefing-meta-val">{selectedEvent.location || 'Genel'}</span>
                </div>
                <div className="briefing-meta-item">
                  <span className="briefing-meta-label">Olay Başlangıcı</span>
                  <span className="briefing-meta-val">
                    {new Date(selectedEvent.start_time).toLocaleString('tr-TR', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}
                  </span>
                </div>
                <div className="briefing-meta-item">
                  <span className="briefing-meta-label">Paylaşım Sayısı</span>
                  <span className="briefing-meta-val">{selectedEvent.tweet_count || selectedEvent.magnitude}</span>
                </div>
              </div>

              {/* Taktiksel Meteoroloji Bilgisi */}
              {modalWeather && (
                <div style={{ 
                  background: 'rgba(168, 85, 247, 0.05)', 
                  border: '1px solid rgba(168, 85, 247, 0.2)', 
                  borderRadius: '4px', 
                  padding: '8px 12px', 
                  marginTop: '10px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <span style={{ fontSize: '8px', color: '#a855f7', fontWeight: 'bold', fontFamily: 'Share Tech Mono' }}>
                      📡 OLAY BÖLGESİ METEOROLOJİK DURUM & OPERASYON ANALİZİ:
                    </span>
                    <span style={{ fontSize: '11px', color: 'var(--text-primary)', fontFamily: 'Share Tech Mono', fontWeight: 'bold' }}>
                      {modalWeather.city.toUpperCase()}: {modalWeather.temp}°C — {modalWeather.description} (Nem: %{modalWeather.humidity})
                    </span>
                    <span style={{ fontSize: '9px', color: modalWeather.tactical_assessment.uav_suitability.status === 'OPTIMAL' ? 'var(--tactical-green)' : modalWeather.tactical_assessment.uav_suitability.status === 'CAUTION' ? 'var(--tactical-amber)' : 'var(--tactical-red)', fontFamily: 'Share Tech Mono' }}>
                      🚁 İHA UÇUŞ UYGUNLUĞU: {modalWeather.tactical_assessment.uav_suitability.reason}
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                    {modalWeather.icon && (
                      <img 
                        src={`https://openweathermap.org/img/wn/${modalWeather.icon}@2x.png`} 
                        alt="Hava Durumu" 
                        style={{ width: '28px', height: '28px' }}
                      />
                    )}
                    <span style={{ fontSize: '9px', color: 'var(--tactical-green)', fontFamily: 'Share Tech Mono' }}>
                      💨 {modalWeather.wind_kmh} km/sa
                    </span>
                  </div>
                </div>
              )}

              <div className="briefing-tweets-header">
                <span>İLGİLİ İSTİHBARAT VERİLERİ VE TWEETLER ({eventTweets.length})</span>
                {isLoadingEventTweets && <span style={{ color: 'var(--tactical-amber)' }}>VERİ RAPORU OLUŞTURULUYOR...</span>}
              </div>

              <div className="briefing-tweets-scroll">
                {eventTweets.length === 0 && !isLoadingEventTweets ? (
                  <div style={{ padding: '20px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>
                    İlişkili veri girdisi bulunamadı.
                  </div>
                ) : (
                  eventTweets.map((t, idx) => {
                    const level = threatLevel(t.threat_score || 50);
                    return (
                      <div key={idx} className="popup-threat-item" style={{ background: 'var(--bg-primary)', border: '1px solid var(--border-subtle)', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <div className="popup-threat-meta" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px' }}>
                          <span className="popup-threat-time" style={{ color: 'var(--text-muted)' }}>
                            @{t.username} • {new Date(t.created_at).toLocaleTimeString('tr-TR')}
                          </span>
                          <span className={`threat-score-badge ${level}`} style={{ fontSize: '9px', padding: '1px 4px' }}>
                            %{t.threat_score || 50}
                          </span>
                        </div>
                        <div className="popup-threat-text" style={{ fontSize: '12px', color: 'var(--text-primary)' }}>
                          {renderTextWithIpLinks(t.tweet_text)}
                        </div>
                        {t.tweet_url && (
                          <div style={{ marginTop: '4px' }}>
                            <a href={t.tweet_url} target="_blank" rel="noreferrer" className="popup-threat-link" style={{ textDecoration: 'none' }}>
                              KAYNAĞA GİT ↗
                            </a>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
