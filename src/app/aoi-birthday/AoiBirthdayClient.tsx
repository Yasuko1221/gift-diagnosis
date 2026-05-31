'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';

interface MediaItem {
  id: string;
  baseUrl: string;
  mimeType: string;
  mediaMetadata: {
    creationTime: string;
    width: string;
    height: string;
    video?: { status: string };
  };
}

const TOTAL_DURATION = 300; // 5 minutes
const KB_CLASSES = ['kb1', 'kb2', 'kb3', 'kb4'] as const;

function getAgeText(birthDate: Date, photoDate: Date): string {
  const diffMs = photoDate.getTime() - birthDate.getTime();
  if (diffMs < 0) return '誕生前';

  const diffDays = Math.floor(diffMs / 86400000);
  if (diffDays === 0) return '誕生日';
  if (diffDays < 30) return `生後 ${diffDays} 日`;

  const months =
    (photoDate.getFullYear() - birthDate.getFullYear()) * 12 +
    (photoDate.getMonth() - birthDate.getMonth());
  if (months <= 0) return '生後 1 ヶ月未満';
  if (months >= 12) return '1 歳';
  return `生後 ${months} ヶ月`;
}

function formatTime(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function decodeError(code: string): string {
  const map: Record<string, string> = {
    invalid_state: 'セキュリティエラーが発生しました。もう一度お試しください。',
    token_exchange_failed: 'Googleの認証に失敗しました。',
    access_denied: 'アクセスが拒否されました。',
    no_code: '認証コードが取得できませんでした。',
  };
  return map[code] ?? `エラーが発生しました: ${code}`;
}

// ── Landing page ─────────────────────────────────────────────
function LandingPage({
  onConnect,
}: {
  onConnect: (birthDate: string) => void;
}) {
  const [date, setDate] = useState('');

  return (
    <div className="min-h-screen flex items-center justify-center p-8"
      style={{
        background: 'linear-gradient(135deg, #1a0a0f 0%, #0f1a2e 50%, #0a0a14 100%)',
      }}
    >
      <div className="text-center w-full max-w-sm">
        <div className="text-7xl mb-6 animate-pulse-slow">🍼</div>
        <h1 className="text-white text-4xl font-extralight mb-1 tracking-[0.2em]">葵ちゃん</h1>
        <p className="text-white/40 text-sm mb-12 tracking-[0.3em]">誕生から 1 歳までの記録</p>

        <div className="mb-8 text-left">
          <label className="block text-white/50 text-xs tracking-[0.25em] mb-3">
            生年月日（月齢を表示するため）
          </label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full px-4 py-3 rounded-xl text-white text-sm text-center
              focus:outline-none focus:ring-1 focus:ring-white/30 transition
              placeholder-white/30"
            style={{ background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.15)' }}
          />
        </div>

        <button
          onClick={() => onConnect(date)}
          className="w-full py-4 rounded-2xl font-medium text-sm tracking-wider transition-all
            hover:opacity-90 active:scale-95 flex items-center justify-center gap-3"
          style={{ background: '#fff', color: '#111' }}
        >
          <GoogleIcon />
          Googleフォトと連携する
        </button>

        <p className="text-white/25 text-xs mt-8 leading-relaxed tracking-wide">
          「葵ちゃんの記録」アルバムの写真を使って<br />
          約 5 分間のスライドショーを自動生成します
        </p>
      </div>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 24 24">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/>
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
    </svg>
  );
}

// ── Slideshow ─────────────────────────────────────────────────
function Slideshow({
  items,
  birthDate,
}: {
  items: MediaItem[];
  birthDate: Date | null;
}) {
  const [idx, setIdx] = useState(0);
  const [nextIdx, setNextIdx] = useState<number | null>(null);
  const [transitioning, setTransitioning] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [kbKey, setKbKey] = useState(0);
  const [ended, setEnded] = useState(false);

  const slideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const progressTimer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  const secsPerSlide = Math.max(3, Math.min(10, TOTAL_DURATION / items.length));

  const advance = useCallback(() => {
    setTransitioning(true);
    const next = (idx + 1) % items.length;
    setNextIdx(next);
    setTimeout(() => {
      setIdx(next);
      setNextIdx(null);
      setTransitioning(false);
      setKbKey((k) => k + 1);
    }, 700);
  }, [idx, items.length]);

  // Auto-advance
  useEffect(() => {
    if (!isPlaying || transitioning || ended) return;
    slideTimer.current = setTimeout(advance, secsPerSlide * 1000);
    return () => clearTimeout(slideTimer.current);
  }, [idx, isPlaying, transitioning, advance, secsPerSlide, ended]);

  // Elapsed
  useEffect(() => {
    if (!isPlaying || ended) return;
    progressTimer.current = setInterval(() => {
      setElapsed((e) => {
        if (e >= TOTAL_DURATION) {
          clearInterval(progressTimer.current);
          setIsPlaying(false);
          setEnded(true);
          return TOTAL_DURATION;
        }
        return e + 0.1;
      });
    }, 100);
    return () => clearInterval(progressTimer.current);
  }, [isPlaying, ended]);

  const current = items[idx];
  const photoDate = new Date(current.mediaMetadata.creationTime);
  const ageText = birthDate ? getAgeText(birthDate, photoDate) : '';
  const progress = Math.min(1, elapsed / TOTAL_DURATION);
  const kbClass = KB_CLASSES[kbKey % KB_CLASSES.length];

  function seek(e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetIdx = Math.min(Math.floor(ratio * items.length), items.length - 1);
    setElapsed(ratio * TOTAL_DURATION);
    setIdx(targetIdx);
    setKbKey((k) => k + 1);
  }

  function restart() {
    setElapsed(0);
    setIdx(0);
    setKbKey((k) => k + 1);
    setEnded(false);
    setIsPlaying(true);
  }

  const imgSrc = (item: MediaItem) => `${item.baseUrl}=w1920-h1080`;

  return (
    <div className="relative w-full h-screen bg-black overflow-hidden select-none">
      {/* Current slide */}
      <div
        className={`absolute inset-0 transition-opacity duration-700 ${
          transitioning ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <img
          key={idx}
          src={imgSrc(current)}
          alt=""
          className={`w-full h-full object-cover ${kbClass}`}
          style={{ animationDuration: `${secsPerSlide + 1}s` }}
          draggable={false}
        />
      </div>

      {/* Next slide (preload + crossfade) */}
      {nextIdx !== null && (
        <div className="absolute inset-0 opacity-100 transition-opacity duration-700">
          <img
            src={imgSrc(items[nextIdx])}
            alt=""
            className="w-full h-full object-cover"
            draggable={false}
          />
        </div>
      )}

      {/* Vignette */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(to bottom, rgba(0,0,0,0.35) 0%, transparent 25%, transparent 65%, rgba(0,0,0,0.75) 100%)',
        }}
      />

      {/* Top bar */}
      <div className="absolute top-0 left-0 right-0 flex justify-between items-center px-6 py-5 pointer-events-none">
        <span className="text-white/40 text-xs tracking-[0.25em]">葵ちゃん 0〜1歳の記録</span>
        <span className="text-white/40 text-xs tabular-nums">
          {idx + 1} / {items.length}
        </span>
      </div>

      {/* Bottom area */}
      <div className="absolute bottom-0 left-0 right-0 px-6 pb-6 pt-4">
        {/* Age label */}
        {ageText && (
          <p className="text-white/80 text-base font-light tracking-[0.2em] mb-4 text-center">
            {ageText}
          </p>
        )}

        {/* Progress bar */}
        <div
          className="w-full h-1 rounded-full mb-4 cursor-pointer group"
          style={{ background: 'rgba(255,255,255,0.2)' }}
          onClick={seek}
        >
          <div
            className="h-full rounded-full transition-[width] duration-100"
            style={{ width: `${progress * 100}%`, background: 'rgba(255,255,255,0.75)' }}
          />
        </div>

        {/* Controls */}
        <div className="flex items-center justify-between">
          <span className="text-white/40 text-xs tabular-nums w-10">{formatTime(elapsed)}</span>

          <div className="flex items-center gap-5">
            <button
              onClick={() => { setIdx((i) => Math.max(0, i - 1)); setKbKey((k) => k + 1); }}
              className="text-white/60 hover:text-white transition text-xl"
              aria-label="前へ"
            >
              ⏮
            </button>
            <button
              onClick={() => setIsPlaying((p) => !p)}
              className="w-11 h-11 rounded-full flex items-center justify-center text-xl text-white transition hover:opacity-80 active:scale-95"
              style={{ background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.2)' }}
              aria-label={isPlaying ? '一時停止' : '再生'}
            >
              {isPlaying ? '⏸' : '▶'}
            </button>
            <button
              onClick={() => { setIdx((i) => Math.min(items.length - 1, i + 1)); setKbKey((k) => k + 1); }}
              className="text-white/60 hover:text-white transition text-xl"
              aria-label="次へ"
            >
              ⏭
            </button>
          </div>

          <span className="text-white/40 text-xs tabular-nums w-10 text-right">
            {formatTime(TOTAL_DURATION)}
          </span>
        </div>
      </div>

      {/* End screen */}
      {ended && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center"
          style={{ background: 'rgba(0,0,0,0.8)' }}
        >
          <p className="text-white text-3xl font-extralight tracking-[0.2em] mb-3">葵ちゃん</p>
          <p className="text-white/60 text-lg mb-10 tracking-wider">1歳のお誕生日おめでとう 🎂</p>
          <button
            onClick={restart}
            className="px-10 py-3 rounded-full text-sm text-white tracking-widest transition hover:opacity-80"
            style={{ background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.25)' }}
          >
            もう一度見る
          </button>
        </div>
      )}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────
type AppState = 'landing' | 'loading' | 'playing' | 'error';

export default function AoiBirthdayClient() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const [appState, setAppState] = useState<AppState>('landing');
  const [items, setItems] = useState<MediaItem[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [birthDate, setBirthDate] = useState<Date | null>(null);

  // Handle OAuth redirect result
  useEffect(() => {
    const connected = searchParams.get('connected');
    const error = searchParams.get('error');

    if (error) {
      setErrorMsg(decodeError(error));
      setAppState('error');
      return;
    }

    if (connected === 'true') {
      // Restore birth date from sessionStorage
      const saved = sessionStorage.getItem('aoi_birth_date');
      if (saved) setBirthDate(new Date(saved));
      loadMedia();
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadMedia() {
    setAppState('loading');
    try {
      const res = await fetch('/api/google-photos/media');
      const data = await res.json();

      if (!res.ok) {
        if (res.status === 401) {
          setErrorMsg('セッションが切れました。もう一度連携してください。');
        } else {
          setErrorMsg(data.error ?? 'Failed to load photos');
        }
        setAppState('error');
        return;
      }

      const photos: MediaItem[] = data.items.filter(
        (item: MediaItem) => !item.mimeType.startsWith('video/')
      );

      if (photos.length === 0) {
        setErrorMsg('「葵ちゃんの記録」アルバムに写真が見つかりませんでした。');
        setAppState('error');
        return;
      }

      setItems(photos);
      setAppState('playing');
      // Clean URL
      router.replace('/aoi-birthday');
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Unknown error');
      setAppState('error');
    }
  }

  function handleConnect(dateStr: string) {
    if (dateStr) {
      sessionStorage.setItem('aoi_birth_date', dateStr);
      setBirthDate(new Date(dateStr));
    }
    window.location.href = '/api/google-photos/auth';
  }

  if (appState === 'landing') {
    return <LandingPage onConnect={handleConnect} />;
  }

  if (appState === 'loading') {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <div className="text-center">
          <div className="w-14 h-14 border-4 border-white/10 border-t-white/70 rounded-full animate-spin mx-auto mb-6" />
          <p className="text-white/40 text-xs tracking-[0.3em]">写真を読み込んでいます…</p>
        </div>
      </div>
    );
  }

  if (appState === 'error') {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-8"
        style={{ background: '#0a0a0a' }}
      >
        <div className="text-center max-w-sm">
          <p className="text-red-400/80 text-sm mb-6 leading-relaxed">{errorMsg}</p>
          <button
            onClick={() => {
              setAppState('landing');
              setErrorMsg('');
              router.replace('/aoi-birthday');
            }}
            className="px-8 py-3 rounded-full text-white text-sm tracking-widest transition hover:opacity-70"
            style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)' }}
          >
            最初に戻る
          </button>
        </div>
      </div>
    );
  }

  return <Slideshow items={items} birthDate={birthDate} />;
}
