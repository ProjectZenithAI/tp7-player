import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Play, Pause, FastForward, Rewind, Activity, ChevronRight, ChevronLeft, List, Plus, X, Settings2, Shuffle, Type, RefreshCcw, Globe, ListMusic, Library, Trash2, Save, Download, UploadCloud, Radio, Terminal, Bug, Zap, LayoutTemplate, AlertTriangle, FileAudio, Disc } from 'lucide-react';

// --- CONSTANTS ---
const TRANSITIONS = [
    { id: 0, label: 'CUT', desc: 'Hard Cut' },
    { id: 1, label: 'MIX', desc: 'Crossfade' },
    { id: 2, label: 'SPIN', desc: 'Vinyl Break' },
    { id: 3, label: 'DUB', desc: 'Echo Out' },
    { id: 4, label: 'HPF', desc: 'Filter Sweep' },
    { id: 5, label: 'REV', desc: 'Backspin' },
];

// --- UTILS ---
const generateDiscArtwork = () => {
    const svg = `
    <svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
        <rect width="512" height="512" fill="#e5e5e5"/>
        <circle cx="256" cy="256" r="200" fill="#dcdcdc" stroke="#b0b0b0" stroke-width="2"/>
        <circle cx="256" cy="256" r="60" fill="#222"/>
        <circle cx="256" cy="256" r="10" fill="#ff4d00"/>
        <rect x="248" y="70" width="16" height="60" rx="8" fill="#fff" opacity="0.8"/>
    </svg>`;
    return `data:image/svg+xml;base64,${btoa(svg)}`;
};

const parseLRC = (lrcString: string) => {
    const lines = lrcString.split('\n');
    const result = [];
    const timeReg = /\[(\d{2}):(\d{2})\.(\d{2,3})\]/;
    for (const line of lines) {
        const match = timeReg.exec(line);
        if (match) {
            const minutes = parseInt(match[1], 10);
            const seconds = parseInt(match[2], 10);
            const ms = parseFloat("0." + match[3]);
            const time = minutes * 60 + seconds + ms;
            const text = line.replace(timeReg, '').trim();
            if (text) result.push({ time, text });
        }
    }
    return result;
};

// --- TYPES ---
type TrackItem = { id: string; name: string; buffer: AudioBuffer | null };
type TrackMetadata = { title: string; artist: string; artworkUrl: string };
type LyricResult = { id?: string | number; trackName: string; artistName: string; duration: number; syncedLyrics?: string; plainLyrics?: string; };

type AudioNodes = {
  globalHPF: BiquadFilterNode;
  vocalEntry: BiquadFilterNode;
  instEntry: BiquadFilterNode;
  vocalGain: GainNode;
  instGain: GainNode;
  lowShelf: BiquadFilterNode;
  midPeaking: BiquadFilterNode;
  highShelf: BiquadFilterNode;
  drumComp: DynamicsCompressorNode;
  driveGain: GainNode;
  saturation: WaveShaperNode;
  dryGain: GainNode;
  widthGain: GainNode;
  delayGain: GainNode;
  delayNode: DelayNode;
  masterGain: GainNode;
  stereoPanner: StereoPannerNode;
  analyser: AnalyserNode;
};

// --- SUB-COMPONENTS ---

const ZenProgressBar = ({ currentTime, duration, onSeek }: { currentTime: number, duration: number, onSeek: (time: number) => void }) => {
    const trackRef = useRef<HTMLDivElement>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [dragTime, setDragTime] = useState(0);
    const [isPrecise, setIsPrecise] = useState(false);
    
    const startX = useRef(0);
    const startY = useRef(0);
    const startTime = useRef(0);
    const dragTimeRef = useRef(0);

    const handlePointerDown = (e: React.PointerEvent) => {
        if (!trackRef.current) return;
        const rect = trackRef.current.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const percent = Math.max(0, Math.min(1, clickX / rect.width));
        const time = percent * duration;

        setIsDragging(true);
        setIsPrecise(false);
        setDragTime(time);
        dragTimeRef.current = time;
        startX.current = e.clientX;
        startY.current = e.clientY;
        startTime.current = time;
    };

    useEffect(() => {
        if (!isDragging) return;

        const handlePointerMove = (e: PointerEvent) => {
            if (!trackRef.current) return;
            const rect = trackRef.current.getBoundingClientRect();
            const deltaX = e.clientX - startX.current;
            const deltaY = Math.max(0, e.clientY - startY.current); 

            // Precise scrubbing logic: pull down to increase precision (lower sensitivity)
            const sensitivity = Math.max(0.05, 1 - (deltaY / 300));
            setIsPrecise(deltaY > 50); 
            
            const timePerPixel = duration / rect.width;
            let newTime = startTime.current + (deltaX * timePerPixel * sensitivity);
            newTime = Math.max(0, Math.min(duration, newTime));
            
            setDragTime(newTime);
            dragTimeRef.current = newTime;
        };

        const handlePointerUp = () => {
            setIsDragging(false);
            setIsPrecise(false);
            onSeek(dragTimeRef.current);
        };

        window.addEventListener('pointermove', handlePointerMove);
        window.addEventListener('pointerup', handlePointerUp);
        window.addEventListener('pointercancel', handlePointerUp);

        return () => {
            window.removeEventListener('pointermove', handlePointerMove);
            window.removeEventListener('pointerup', handlePointerUp);
            window.removeEventListener('pointercancel', handlePointerUp);
        };
    }, [isDragging, duration, onSeek]);

    const displayTime = isDragging ? dragTime : currentTime;
    const progress = duration > 0 ? (displayTime / duration) * 100 : 0;

    const formatTime = (seconds: number) => {
        if (isNaN(seconds)) return "00:00";
        const m = Math.floor(Math.abs(seconds) / 60);
        const s = Math.floor(Math.abs(seconds) % 60);
        return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    };

    return (
        <div className="w-full mt-8 flex items-center gap-4 px-4 font-mono text-xs text-white/50 select-none">
            <span className="w-12 text-right">{formatTime(displayTime)}</span>
            <div 
                className="flex-1 h-8 flex items-center relative cursor-pointer touch-none group"
                ref={trackRef}
                onPointerDown={handlePointerDown}
            >
                <div className="w-full h-1.5 bg-white/20 rounded-full overflow-hidden transition-all duration-300 group-hover:h-2">
                    <div className="h-full bg-[#ff4d00] rounded-full" style={{ width: `${progress}%` }} />
                </div>
                <div 
                    className={`absolute top-1/2 -translate-y-1/2 w-4 h-4 bg-white rounded-full shadow-[0_0_10px_rgba(255,255,255,0.5)] transition-all duration-200 ${isDragging ? 'opacity-100 scale-125' : 'opacity-0 group-hover:opacity-100 scale-100'}`} 
                    style={{ left: `calc(${progress}% - 8px)` }} 
                />
                
                <div className={`absolute top-10 left-1/2 -translate-x-1/2 text-[10px] text-[#ff4d00] bg-black/60 px-3 py-1.5 rounded-full backdrop-blur-md border border-white/10 pointer-events-none transition-all duration-300 ${isPrecise ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2'}`}>
                    Precise Scrubbing
                </div>
            </div>
            <span className="w-12">{formatTime(duration)}</span>
        </div>
    );
};

const Knob = ({ 
  value, min = 0, max = 100, onChange, label, size = 40, color = "#ff4d00", showValue = false, steps = 0 
}: { 
  value: number; min?: number; max?: number; onChange: (val: number) => void; label?: string; size?: number; color?: string; showValue?: boolean; steps?: number;
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const startY = useRef(0);
  const startVal = useRef(0);

  const handlePointerDown = (e: React.PointerEvent) => {
    e.stopPropagation(); 
    setIsDragging(true);
    startY.current = e.clientY;
    startVal.current = value;
  };

  useEffect(() => {
    if (!isDragging) return;

    const handlePointerMove = (e: PointerEvent) => {
        const deltaY = startY.current - e.clientY;
        const range = max - min;
        const sensitivity = 2; 
        const deltaVal = (deltaY / sensitivity) * (range / 100);
        let newVal = startVal.current + deltaVal;
        newVal = Math.max(min, Math.min(max, newVal));
        
        if (steps > 0) {
            const stepSize = (max - min) / (steps - 1);
            newVal = Math.round(newVal / stepSize) * stepSize;
        }
        onChange(newVal);
    };

    const handlePointerUp = () => setIsDragging(false);

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    
    return () => {
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
        window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [isDragging, max, min, onChange, steps]);

  const percent = (value - min) / (max - min);
  const rotation = -135 + (percent * 270);

  return (
    <div className="flex flex-col items-center gap-1.5 group select-none cursor-pointer relative touch-none" onPointerDown={handlePointerDown}>
      <div className="relative rounded-full bg-[#dcdcdc] border border-gray-400 shadow-[0_4px_8px_rgba(0,0,0,0.1),inset_0_1px_1px_rgba(255,255,255,0.8)] transition-transform active:scale-95" style={{ width: size, height: size }}>
        <div className="absolute top-0 left-0 w-full h-full rounded-full transition-transform duration-75 ease-out" style={{ transform: `rotate(${rotation}deg)` }}>
          <div className="absolute top-1 left-1/2 -translate-x-1/2 w-1 h-[30%] bg-[#333] rounded-full" />
          <div className="absolute top-1 left-1/2 -translate-x-1/2 w-1 h-[15%] rounded-full" style={{ backgroundColor: color }} />
        </div>
      </div>
      {label && <span className="text-[9px] font-bold text-gray-500 uppercase tracking-wider">{label}</span>}
      {isDragging && showValue && (
        <div className="absolute -top-6 bg-black text-white text-[9px] px-1.5 py-0.5 rounded opacity-90 z-50 font-mono">{value.toFixed(0)}</div>
      )}
    </div>
  );
};

const Fader = ({ value, onChange, label, height = 120, color = "#ff4d00" }: { value: number; onChange: (val: number) => void; label?: string; height?: number; color?: string; }) => {
  const railRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  
  const handleInteract = useCallback((clientY: number) => {
    if (!railRef.current) return;
    const rect = railRef.current.getBoundingClientRect();
    const relativeY = clientY - rect.top;
    let pct = 1 - (relativeY / rect.height);
    pct = Math.max(0, Math.min(1, pct));
    onChange(pct);
  }, [onChange]);

  const handlePointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    setIsDragging(true);
    handleInteract(e.clientY);
  };

  useEffect(() => {
      if (!isDragging) return;

      const handlePointerMove = (e: PointerEvent) => handleInteract(e.clientY);
      const handlePointerUp = () => setIsDragging(false);

      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', handlePointerUp);
      window.addEventListener('pointercancel', handlePointerUp);

      return () => {
          window.removeEventListener('pointermove', handlePointerMove);
          window.removeEventListener('pointerup', handlePointerUp);
          window.removeEventListener('pointercancel', handlePointerUp);
      };
  }, [isDragging, handleInteract]);

  return (
    <div className="flex flex-col items-center gap-2 group cursor-pointer touch-none" onPointerDown={handlePointerDown}>
      <div ref={railRef} className="relative w-8 bg-[#2a2a2a] rounded-md shadow-inner border border-gray-600/50 overflow-hidden" style={{ height }}>
        <div className="absolute top-[20%] w-full h-[1px] bg-white/10" /><div className="absolute top-[50%] w-full h-[1px] bg-white/10" /><div className="absolute top-[80%] w-full h-[1px] bg-white/10" />
        <div className="absolute top-2 bottom-2 left-1/2 -translate-x-1/2 w-[2px] bg-[#444]" />
        <div className="absolute left-1/2 -translate-x-1/2 w-6 h-10 bg-[#e0e0e0] rounded-[4px] shadow-[0_2px_4px_rgba(0,0,0,0.5)] flex items-center justify-center border-t border-white/50" style={{ bottom: `${value * (height - 40)}px`, transition: 'bottom 0.05s ease-out' }}>
            <div className="w-4 h-[2px] bg-[#333]" /><div className="absolute w-4 h-[2px] bg-current top-2" style={{ color }} />
        </div>
      </div>
      {label && <span className="text-[9px] font-bold text-gray-500 uppercase tracking-wider">{label}</span>}
    </div>
  );
};

const MuteToggle = ({ active, onClick }: { active: boolean, onClick: () => void }) => (
    <button onClick={(e) => { e.stopPropagation(); onClick(); }} className={`w-8 h-8 rounded-md flex items-center justify-center border shadow-sm transition-all active:scale-95 cursor-pointer ${active ? 'bg-[#ff4d00] border-[#cc3d00]' : 'bg-[#dcdcdc] border-gray-400'}`}>
        <span className={`text-[9px] font-bold ${active ? 'text-white' : 'text-gray-500'}`}>M</span>
    </button>
);

// --- MAIN APPLICATION ---

export default function TP7Recorder() {
  // -- Audio State --
  const [audioContext, setAudioContext] = useState<AudioContext | null>(null);
  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [currentTrackIndex, setCurrentTrackIndex] = useState(-1);
  const [playlist, setPlaylist] = useState<TrackItem[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [trackMetadata, setTrackMetadata] = useState<TrackMetadata>({ title: "No Track", artist: "Unknown Artist", artworkUrl: "" });
  
  // -- Lyrics State --
  const [lyrics, setLyrics] = useState<{ time: number; text: string }[]>([]);
  const [translatedLyrics, setTranslatedLyrics] = useState<{ time: number; text: string }[]>([]);
  const [lyricResults, setLyricResults] = useState<LyricResult[]>([]);
  const [currentLyricIndex, setCurrentLyricIndex] = useState(-1);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [translationMode, setTranslationMode] = useState(0); 
  const [visibleLyricsCount, setVisibleLyricsCount] = useState(15);
  const [isLyricsMenuOpen, setIsLyricsMenuOpen] = useState(false);
  const [isZenLyricsMenuOpen, setIsZenLyricsMenuOpen] = useState(false); 
  
  // -- Playlist Manager State --
  const [savedPlaylists, setSavedPlaylists] = useState<{ id: string, name: string, tracks: string[] }[]>([]);
  const [masterPlaylist, setMasterPlaylist] = useState<TrackItem[]>([]);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [isPlaylistManagerOpen, setIsPlaylistManagerOpen] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [replacingTrackIndex, setReplacingTrackIndex] = useState(-1);

  // -- UI State --
  const [isLoading, setIsLoading] = useState(false);
  const [loadingText, setLoadingText] = useState("LOAD");
  const [isDragging, setIsDragging] = useState(false);
  const [isZenMode, setIsZenMode] = useState(false);
  const [isZenLyricsOpen, setIsZenLyricsOpen] = useState(false);
  const [zenTilt, setZenTilt] = useState("perspective(1000px) rotateX(0deg) rotateY(0deg)");
  
  // -- Developer Mode State --
  const [devModeUnlocked, setDevModeUnlocked] = useState(false);
  const [isDevMenuOpen, setIsDevMenuOpen] = useState(false);
  const [devSettings, setDevSettings] = useState({ 
      wireframe: false, debugOverlay: false, extremeSpeed: false, forceGlitch: false, bypassEffects: false, autoScratch: false, psychedelicUI: false 
  });
  const devSettingsRef = useRef(devSettings);
  useEffect(() => { devSettingsRef.current = devSettings; }, [devSettings]);
  const debugRef = useRef<HTMLDivElement>(null);

  // -- Module State --
  const [isMixerOpen, setIsMixerOpen] = useState(false);
  const [isPlaylistOpen, setIsPlaylistOpen] = useState(false);
  const [isLyricsModuleOpen, setIsLyricsModuleOpen] = useState(false);

  // -- Mixer Params (Upgraded Sound Quality) --
  const [vocalVol, setVocalVol] = useState(1.0);
  const [instVol, setInstVol] = useState(1.0);
  const [masterVol, setMasterVol] = useState(0.85);
  const [isVocalMuted, setIsVocalMuted] = useState(false);
  const [isInstMuted, setIsInstMuted] = useState(false);
  const [lowLevel, setLowLevel] = useState(50);
  const [midLevel, setMidLevel] = useState(50);
  const [highLevel, setHighLevel] = useState(50);
  const [punchLevel, setPunchLevel] = useState(0); 
  const [glueLevel, setGlueLevel] = useState(0);   
  const [widthLevel, setWidthLevel] = useState(0);
  const [delayLevel, setDelayLevel] = useState(0);
  const [panLevel, setPanLevel] = useState(50);
  
  // -- Playlist Params --
  const [transitionType, setTransitionType] = useState(1);
  const [fineTune, setFineTune] = useState(50);
  const [isShuffle, setIsShuffle] = useState(false);

  // -- Refs & Sync --
  const lyricsContainerRef = useRef<HTMLDivElement>(null);
  const zenLyricsContainerRef = useRef<HTMLDivElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const offsetTimeRef = useRef<number>(0); 
  const nodesRef = useRef<AudioNodes | null>(null);
  
  // motorPhase tracks the 2-second spin up
  const physicsState = useRef({ rotation: 0, velocity: 0, lastMouseAngle: 0, isScrubbing: false, targetSpeed: 0, motorPhase: 0 });
  const lastFrameTime = useRef<number>(0);
  const isManualStopRef = useRef(false);
  const shuffleHistoryRef = useRef<number[]>([]);
  const silentAudioRef = useRef<HTMLAudioElement>(null);
  
  // Strict Vercel Types Requestedconst requestRef = useRef<number | null>(null);
  const requestRef = useRef<number | null>(null);
  const togglePlayRef = useRef<(() => void) | null>(null);
  const nextTrackRef = useRef<(() => void) | null>(null);
  const previousTrackRef = useRef<(() => void) | null>(null);
  const seekRef = useRef<((amount: number) => void) | null>(null);
  const seekToAbsoluteRef = useRef<((time: number) => void) | null>(null);
  
  const loadedBuffersRef = useRef<Record<string, AudioBuffer>>({});
  
  const containerRef = useRef<HTMLDivElement>(null);
  const discRef = useRef<HTMLDivElement>(null); 
  const waveformCanvasRef = useRef<HTMLCanvasElement>(null);
  const eqCanvasRef = useRef<HTMLCanvasElement>(null);
  const zenCanvasRef = useRef<HTMLCanvasElement>(null);

  // -- State Ref for Background Callbacks --
  const stateRef = useRef({ currentTrackIndex, playlist, isShuffle });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
      stateRef.current = { currentTrackIndex, playlist, isShuffle };
  }, [currentTrackIndex, playlist, isShuffle]);

  const zenLyricsOpenRef = useRef(false);
  useEffect(() => { zenLyricsOpenRef.current = isZenLyricsOpen; }, [isZenLyricsOpen]);

  // Inject hidden scrollbar styles for Zen Lyrics & Psychedelic Anim
  useEffect(() => {
    const style = document.createElement('style');
    style.innerHTML = `
      .no-scrollbar::-webkit-scrollbar { display: none; }
      .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      @keyframes hueCycle { 0% { filter: hue-rotate(0deg); } 100% { filter: hue-rotate(360deg); } }
      .psychedelic-mode { animation: hueCycle 4s linear infinite; }
    `;
    document.head.appendChild(style);
    return () => { document.head.removeChild(style); }
  }, []);

  // -- Developer Mode Keystroke Listener --
  useEffect(() => {
      let keys = '';
      const handleKeyDown = (e: KeyboardEvent) => {
          if (e.key.length === 1) {
              keys += e.key.toLowerCase();
              if (keys.length > 9) keys = keys.slice(-9);
              if (keys === 'developer') {
                  setDevModeUnlocked(true);
                  if (audioContextRef?.current) {
                      const osc = audioContextRef.current.createOscillator();
                      const g = audioContextRef.current.createGain();
                      osc.connect(g); g.connect(audioContextRef.current.destination);
                      osc.type = 'square'; osc.frequency.setValueAtTime(800, audioContextRef.current.currentTime);
                      g.gain.setValueAtTime(0.05, audioContextRef.current.currentTime);
                      g.gain.exponentialRampToValueAtTime(0.001, audioContextRef.current.currentTime + 0.3);
                      osc.start(); osc.stop(audioContextRef.current.currentTime + 0.3);
                  }
              }
          }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const audioContextRef = useRef<AudioContext | null>(null);
  useEffect(() => { audioContextRef.current = audioContext; }, [audioContext]);

  // -- Initialization (Pro Mastering Audio Graph) --
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    try {
        const stored = localStorage.getItem('tp7_playlists');
        if (stored) setSavedPlaylists(JSON.parse(stored));
    } catch(e) {}

    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    setAudioContext(ctx);
    
    const masterGain = ctx.createGain();
    const stereoPanner = ctx.createStereoPanner();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.5;
    
    const globalHPF = ctx.createBiquadFilter(); globalHPF.type = "highpass"; globalHPF.frequency.value = 20; 
    const vocalFilterLow = ctx.createBiquadFilter(); vocalFilterLow.type = "highpass"; vocalFilterLow.frequency.value = 250; 
    const vocalFilterHigh = ctx.createBiquadFilter(); vocalFilterHigh.type = "lowpass"; vocalFilterHigh.frequency.value = 3500;
    const vocalGain = ctx.createGain();

    const instFilterNotch = ctx.createBiquadFilter(); instFilterNotch.type = "notch"; instFilterNotch.frequency.value = 1000; instFilterNotch.Q.value = 1.0; 
    const instGain = ctx.createGain();
    const merger = ctx.createGain(); 

    // SOUND QUALITY EQ TWEAKS
    const lowShelf = ctx.createBiquadFilter(); lowShelf.type = "lowshelf"; lowShelf.frequency.value = 80; 
    const midPeaking = ctx.createBiquadFilter(); midPeaking.type = "peaking"; midPeaking.frequency.value = 2500; midPeaking.Q.value = 1.2; 
    const highShelf = ctx.createBiquadFilter(); highShelf.type = "highshelf"; highShelf.frequency.value = 10000; 

    // SOUND QUALITY DYNAMICS (Punch)
    const drumComp = ctx.createDynamicsCompressor();
    drumComp.attack.value = 0.015; // 15ms lets transients pop without clipping
    drumComp.release.value = 0.1;  // 100ms fast release for bounce
    drumComp.knee.value = 12;      // Smoother knee

    // SOUND QUALITY TAPE SATURATION (Glue)
    const driveGain = ctx.createGain(); driveGain.gain.value = 1.0;
    const saturation = ctx.createWaveShaper();
    const curve = new Float32Array(44100);
    for (let i = 0; i < 44100; ++i) {
        const x = (i * 2) / 44100 - 1;
        curve[i] = Math.tanh(x * 1.5); // Smoother soft-clip curve
    }
    saturation.curve = curve;
    saturation.oversample = '4x'; // 4x oversampling massively reduces digital harshness

    // SOUND QUALITY WIDENER (Haas Effect)
    const widthGain = ctx.createGain(); widthGain.gain.value = 0;
    const haasDelay = ctx.createDelay(); haasDelay.delayTime.value = 0.02; // 20ms
    const haasPanner = ctx.createStereoPanner(); haasPanner.pan.value = 1; // Hard right

    const dryGain = ctx.createGain();
    const delayNode = ctx.createDelay(2.0);
    const delayGain = ctx.createGain(); delayGain.gain.value = 0;

    // -- AUDIO ROUTING --
    vocalFilterLow.connect(vocalFilterHigh); vocalFilterHigh.connect(vocalGain); vocalGain.connect(merger);
    instFilterNotch.connect(instGain); instGain.connect(merger);
    merger.connect(globalHPF); globalHPF.connect(lowShelf);
    lowShelf.connect(midPeaking); midPeaking.connect(highShelf);
    
    // Master FX Chain
    highShelf.connect(drumComp);
    drumComp.connect(driveGain);
    driveGain.connect(saturation);
    
    saturation.connect(dryGain);
    dryGain.connect(masterGain);

    // Parallel Width (Haas)
    saturation.connect(widthGain);
    widthGain.connect(haasDelay);
    haasDelay.connect(haasPanner);
    haasPanner.connect(masterGain);

    // Parallel Delay
    saturation.connect(delayGain);
    delayGain.connect(delayNode); 
    delayNode.connect(masterGain); 
    delayNode.connect(delayGain);

    masterGain.connect(stereoPanner); stereoPanner.connect(analyser); analyser.connect(ctx.destination);

    nodesRef.current = {
      globalHPF, vocalEntry: vocalFilterLow, instEntry: instFilterNotch, vocalGain, instGain,
      lowShelf, midPeaking, highShelf, drumComp, driveGain, saturation, dryGain, widthGain, delayGain, delayNode,
      masterGain, stereoPanner, analyser
    };
    
    if ('mediaSession' in navigator) {
        navigator.mediaSession.setActionHandler('play', () => togglePlayRef.current?.());
        navigator.mediaSession.setActionHandler('pause', () => togglePlayRef.current?.());
        navigator.mediaSession.setActionHandler('nexttrack', () => nextTrackRef.current?.());
        navigator.mediaSession.setActionHandler('previoustrack', () => previousTrackRef.current?.());
        navigator.mediaSession.setActionHandler('seekto', (details) => {
            if (details.seekTime !== undefined) seekToAbsoluteRef.current?.(details.seekTime);
        });
        navigator.mediaSession.setActionHandler('seekforward', (details) => {
            seekRef.current?.(details.seekOffset || 10);
        });
        navigator.mediaSession.setActionHandler('seekbackward', (details) => {
            seekRef.current?.(-(details.seekOffset || 10));
        });
    }

    return () => { ctx.close(); if (requestRef.current !== null) cancelAnimationFrame(requestRef.current); };
  }, []);

  // --- CORE FUNCTIONS SEQUENTIALLY DECLARED ---

  // 1. playClickSound
  const playClickSound = useCallback((freq: number, type: 'high' | 'low') => {
    if (!audioContext) return;
    const osc = audioContext.createOscillator();
    const g = audioContext.createGain();
    osc.connect(g); g.connect(audioContext.destination);
    osc.type = type === 'high' ? 'sine' : 'square';
    osc.frequency.setValueAtTime(freq, audioContext.currentTime);
    g.gain.setValueAtTime(0.02, audioContext.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + 0.1);
    osc.start(); osc.stop(audioContext.currentTime + 0.1);
  }, [audioContext]);

  // 2. updatePositionState
  const updatePositionState = useCallback(() => {
    if ('mediaSession' in navigator) {
        const currentBuffer = (currentTrackIndex !== -1 && playlist[currentTrackIndex]) ? playlist[currentTrackIndex].buffer : audioBuffer;
        if (currentBuffer && isFinite(currentBuffer.duration) && currentBuffer.duration > 0) {
            try {
                navigator.mediaSession.setPositionState({
                    duration: currentBuffer.duration,
                    playbackRate: playbackSpeed,
                    position: Math.max(0, Math.min(offsetTimeRef.current, currentBuffer.duration))
                });
            } catch (e) {
                console.warn("Failed to set position state", e);
            }
        }
    }
  }, [currentTrackIndex, playlist, audioBuffer, playbackSpeed]);

  // 3. applySelectedLyric
  const applySelectedLyric = (track: LyricResult) => {
      setTranslationMode(0);
      setTranslatedLyrics([]);
      setCurrentLyricIndex(-1);
      setIsLyricsMenuOpen(false);
      setIsZenLyricsMenuOpen(false);

      const lrcText = track.syncedLyrics || track.plainLyrics;
      if (lrcText) {
          const parsed = parseLRC(lrcText);
          if (parsed.length > 0) {
              setLyrics(parsed);
          } else {
              setLyrics([{ time: 0, text: "Unsynced lyrics available." }]);
          }
      } else {
          setLyrics([{ time: 0, text: "No lyrics found for this version." }]);
      }
  };

  // 4. handleTranslationToggle
  const handleTranslationToggle = async () => {
      if (lyrics.length === 0 || lyrics[0].time === 0) return; 
      
      const nextMode = (translationMode + 1) % 3;
      setTranslationMode(nextMode);

      if (nextMode > 0 && translatedLyrics.length === 0) {
          setIsTranslating(true);
          try {
              const text = lyrics.map(l => l.text).join('\n');
              const apiKey = ""; 
              const prompt = `You are a professional song translator. Translate the following lyrics to English. Make it sound natural and poetic like a real song, preserving the emotion and flow rather than doing a strict literal translation. You MUST return exactly ${lyrics.length} lines, translating line-by-line to match the original structure perfectly. Do not add any conversational text, intro, or formatting. Here are the lyrics:\n\n${text}`;
              
              const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${apiKey}`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                      contents: [{ parts: [{ text: prompt }] }]
                  })
              });

              if (!res.ok) throw new Error("Translation API responded with an error.");
              
              const data = await res.json();
              if (!data.candidates || data.candidates.length === 0) {
                  throw new Error("Translation returned empty response.");
              }
              
              const fullTrans = data.candidates[0]?.content?.parts?.[0]?.text || "";
              const transLines = fullTrans.trim().split('\n');
              
              const newTrans = lyrics.map((l, i) => ({
                  time: l.time,
                  text: transLines[i] ? transLines[i].replace(/^[-*]\s*/, '').trim() : l.text
              }));
              setTranslatedLyrics(newTrans);
          } catch (e) {
              console.error("Translation Failed", e);
              setTranslationMode(0);
          } finally {
              setIsTranslating(false);
          }
      }
  };

  // 5. fetchMetadataAndLyrics
  const fetchMetadataAndLyrics = async (filename: string) => {
      setLyrics([]);
      setTranslatedLyrics([]);
      setTranslationMode(0);
      setLyricResults([]);
      setVisibleLyricsCount(15);
      setLyricsLoading(true);
      setCurrentLyricIndex(-1);

      let artistName = "";
      let trackName = filename.replace(/\.[^/.]+$/, ""); 

      if (trackName.includes(' - ')) {
          const parts = trackName.split(' - ');
          trackName = parts[0].trim();
          artistName = parts.slice(1).join(' ').trim();
      } else if (trackName.includes('-')) {
          const parts = trackName.split('-');
          trackName = parts[0].trim();
          artistName = parts.slice(1).join(' ').trim();
      }

      let currentMeta = { title: trackName, artist: artistName || "Unknown Artist", artworkUrl: "" };
      setTrackMetadata(currentMeta);

      try {
          const itunesQuery = artistName ? `${trackName} ${artistName}` : trackName;
          const itunesRes = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(itunesQuery)}&entity=song&limit=1`);
          const itunesData = await itunesRes.json();
          if (itunesData.results && itunesData.results.length > 0) {
              const result = itunesData.results[0];
              currentMeta = {
                  title: result.trackName,
                  artist: result.artistName,
                  artworkUrl: result.artworkUrl100.replace('100x100bb', '600x600bb') 
              };
              setTrackMetadata(currentMeta);
          }
      } catch (e) { console.error("iTunes fetch failed", e); }

      if ('mediaSession' in navigator) {
          navigator.mediaSession.metadata = new MediaMetadata({
              title: currentMeta.title,
              artist: currentMeta.artist,
              album: 'TP-7 Field Mix',
              artwork: currentMeta.artworkUrl 
                  ? [{ src: currentMeta.artworkUrl, sizes: '600x600', type: 'image/jpeg' }]
                  : [{ src: generateDiscArtwork(), sizes: '512x512', type: 'image/svg+xml' }]
          });
      }

      try {
          const query = currentMeta.artist !== "Unknown Artist" ? `${currentMeta.title} ${currentMeta.artist}` : currentMeta.title;
          const url = `https://lrclib.net/api/search?q=${encodeURIComponent(query)}`;

          const response = await fetch(url);
          const data = await response.json();

          if (Array.isArray(data) && data.length > 0) {
              setLyricResults(data);
              const bestMatch = data.find((d: LyricResult) => d.syncedLyrics) || data[0];
              applySelectedLyric(bestMatch);
          } else {
              setLyrics([{ time: 0, text: "No lyrics found." }]);
          }
      } catch (e) {
          console.error("Lyrics fetch failed", e);
          setLyrics([{ time: 0, text: "Lyrics unavailable." }]);
      }
      setLyricsLoading(false);
  };

  // 6. executeTransitionOut
  const executeTransitionOut = async () => {
      if (!audioContext || !nodesRef.current) return;
      const t = audioContext.currentTime;
      const type = TRANSITIONS[transitionType].label;
      const n = nodesRef.current;
      const g = n.masterGain.gain;
      const src = sourceNodeRef.current;

      playClickSound(200, 'low');

      if (type === 'CUT') { 
          g.setValueAtTime(0, t); 
      } 
      else if (type === 'MIX') { 
          physicsState.current.motorPhase = 0.2; // Dip the motor speed during crossfade
          g.linearRampToValueAtTime(0, t + 1.5); 
          await new Promise(r => setTimeout(r, 1500)); 
      } 
      else if (type === 'SPIN') { 
          if (src) src.playbackRate.exponentialRampToValueAtTime(0.01, t + 1);
          g.linearRampToValueAtTime(0, t + 1);
          await new Promise(r => setTimeout(r, 1000)); 
      } 
      else if (type === 'DUB') { 
          n.dryGain.gain.linearRampToValueAtTime(0, t + 0.1); 
          n.delayGain.gain.linearRampToValueAtTime(0.9, t + 0.1); 
          g.setValueAtTime(masterVol, t);
          g.linearRampToValueAtTime(0, t + 2.5); 
          await new Promise(r => setTimeout(r, 2500)); 
      } 
      else if (type === 'HPF') {
          n.globalHPF.frequency.exponentialRampToValueAtTime(10000, t + 1.5);
          g.linearRampToValueAtTime(0, t + 1.5);
          await new Promise(r => setTimeout(r, 1500));
      }
      else if (type === 'REV') { 
          if (src) src.playbackRate.setValueAtTime(-1.0, t);
          g.linearRampToValueAtTime(0, t + 1.5);
          await new Promise(r => setTimeout(r, 1500)); 
      }
  };

  // 7. executeTransitionIn
  const executeTransitionIn = () => {
      if (!audioContext || !nodesRef.current) return;
      const t = audioContext.currentTime;
      const n = nodesRef.current;
      const g = n.masterGain.gain;

      n.globalHPF.frequency.setValueAtTime(20, t);
      n.dryGain.gain.setValueAtTime(1.0, t);
      n.delayGain.gain.setValueAtTime((delayLevel / 100) * 0.6, t);

      g.cancelScheduledValues(t); 
      g.setValueAtTime(0, t);
      
      const type = TRANSITIONS[transitionType].label;
      g.linearRampToValueAtTime(masterVol, t + (type === 'MIX' ? 1.5 : 0.1));
  };

  // 8. startAudio
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const startAudio = useCallback((bufferOverride?: AudioBuffer | null) => {
    if (!audioContext || !nodesRef.current) return;
    if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
    
    isManualStopRef.current = false;
    
    if (sourceNodeRef.current) {
        sourceNodeRef.current.onended = null; 
        sourceNodeRef.current.disconnect();
    }

    let bufferToPlay = bufferOverride;
    if (!bufferToPlay && currentTrackIndex !== -1 && playlist[currentTrackIndex]) {
        bufferToPlay = playlist[currentTrackIndex].buffer;
    } else if (!bufferToPlay && audioBuffer) {
        bufferToPlay = audioBuffer;
    }
    
    if (!bufferToPlay) return;

    const n = nodesRef.current;
    const source = audioContext.createBufferSource();
    source.buffer = bufferToPlay;
    source.loop = false;
    source.connect(n.vocalEntry);
    source.connect(n.instEntry);
    
    source.onended = () => {
        if (!isManualStopRef.current) {
            handleNaturalTrackEnd();
        }
    };
    
    let startOffset = offsetTimeRef.current;
    if (startOffset < 0) startOffset = bufferToPlay.duration - (Math.abs(startOffset) % bufferToPlay.duration);
    startOffset = startOffset % bufferToPlay.duration;
    
    source.start(0, startOffset); 
    sourceNodeRef.current = source;
    
    // Reset motor phase for a fresh spin up
    physicsState.current.motorPhase = 0;
    lastFrameTime.current = performance.now(); 
    setIsPlaying(true);
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
    updatePositionState();
    
    if (silentAudioRef.current) {
        silentAudioRef.current.play().catch(e => console.warn("Media session trigger skipped", e));
    }
    
    if (!playlist.length && currentTrackIndex === -1 && fileName) {
        fetchMetadataAndLyrics(fileName); 
    }
  }, [audioContext, currentTrackIndex, playlist, fileName, audioBuffer, updatePositionState]);

  // 9. stopAudio
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stopAudio = useCallback(() => {
    isManualStopRef.current = true;
    if (!sourceNodeRef.current || !audioContext) { 
        setIsPlaying(false); 
        if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
        return; 
    }
    
    const t = audioContext.currentTime;
    nodesRef.current?.masterGain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    
    setTimeout(() => {
        if (sourceNodeRef.current) { 
            sourceNodeRef.current.stop(); 
            sourceNodeRef.current.disconnect(); 
            sourceNodeRef.current = null; 
        }
        if (nodesRef.current) {
            nodesRef.current.masterGain.gain.setValueAtTime(masterVol, audioContext.currentTime + 0.1);
        }
    }, 100);
    
    setIsPlaying(false);
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
    updatePositionState();
  }, [audioContext, masterVol, updatePositionState]);

  // 10. seekToAbsolute
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const seekToAbsolute = useCallback((time: number) => {
    const currentBuffer = (currentTrackIndex !== -1 && playlist[currentTrackIndex]) ? playlist[currentTrackIndex].buffer : audioBuffer;
    if (!currentBuffer) return;
    
    let newTime = time;
    if (newTime < 0) newTime = 0; 
    if (newTime > currentBuffer.duration) newTime = currentBuffer.duration;
    
    offsetTimeRef.current = newTime;
    setCurrentTime(newTime); 

    if (isPlaying) {
        isManualStopRef.current = true;
        if (sourceNodeRef.current) { sourceNodeRef.current.stop(); sourceNodeRef.current.disconnect(); }
        startAudio(currentBuffer); 
    }
    updatePositionState();
  }, [currentTrackIndex, playlist, audioBuffer, isPlaying, startAudio, updatePositionState]);

  // 11. seek
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const seek = useCallback((amount: number) => {
    playClickSound(400, 'low');
    seekToAbsolute(offsetTimeRef.current + amount);
  }, [seekToAbsolute, playClickSound]);

  // 12. togglePlay
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const togglePlay = useCallback(() => {
    playClickSound(600, 'high');
    if (isPlaying) { physicsState.current.targetSpeed = 0; stopAudio(); } 
    else { startAudio(); physicsState.current.targetSpeed = playbackSpeed; }
  }, [isPlaying, playbackSpeed, startAudio, stopAudio, playClickSound]);

  // 13. playTrack
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const playTrack = async (track: TrackItem, index: number, naturalTransition = false) => {
      if (!track.buffer) return; 
      if (isPlaying && !naturalTransition) await executeTransitionOut();
      setCurrentTrackIndex(index);
      setDuration(track.buffer.duration);
      setFileName(track.name);
      offsetTimeRef.current = 0;
      setCurrentTime(0);
      physicsState.current.velocity = 0;
      
      startAudio(track.buffer);
      executeTransitionIn();
      fetchMetadataAndLyrics(track.name);
  };

  // 14. handleNaturalTrackEnd
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const handleNaturalTrackEnd = useCallback(() => {
      const { currentTrackIndex: cIdx, playlist: pList, isShuffle: sfl } = stateRef.current;
      const validTracks = pList.map((t, i) => ({t, i})).filter(x => x.t.buffer !== null);
      
      if (validTracks.length === 0) { stopAudio(); return; }

      let nextIndex = -1;

      if (sfl && validTracks.length > 1) {
          let available = validTracks.filter(x => x.i !== cIdx && !shuffleHistoryRef.current.includes(x.i));
          if (available.length === 0) {
              shuffleHistoryRef.current = [];
              available = validTracks.filter(x => x.i !== cIdx);
          }
          nextIndex = available[Math.floor(Math.random() * available.length)].i;
          shuffleHistoryRef.current.push(nextIndex);
      } else {
          const nextValid = validTracks.find(x => x.i > cIdx);
          if (nextValid) nextIndex = nextValid.i;
      }

      if (nextIndex !== -1) playTrack(pList[nextIndex], nextIndex, true);
      else stopAudio();
  }, [stateRef, playTrack, stopAudio]);

  // 15. nextTrack
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const nextTrack = useCallback(() => {
      const { currentTrackIndex: cIdx, playlist: pList, isShuffle: sfl } = stateRef.current;
      const validTracks = pList.map((t, i) => ({t, i})).filter(x => x.t.buffer !== null);
      if (validTracks.length === 0) { stopAudio(); return; }

      let nextIndex = -1;

      if (sfl && validTracks.length > 1) {
          let available = validTracks.filter(x => x.i !== cIdx && !shuffleHistoryRef.current.includes(x.i));
          if (available.length === 0) {
              shuffleHistoryRef.current = [];
              available = validTracks.filter(x => x.i !== cIdx);
          }
          nextIndex = available[Math.floor(Math.random() * available.length)].i;
          shuffleHistoryRef.current.push(nextIndex);
      } else {
          const nextValid = validTracks.find(x => x.i > cIdx);
          if (nextValid) nextIndex = nextValid.i;
      }

      if (nextIndex !== -1) playTrack(pList[nextIndex], nextIndex);
      else stopAudio();
  }, [stateRef, playTrack, stopAudio]);

  // 16. previousTrack
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const previousTrack = useCallback(() => {
      const { currentTrackIndex: cIdx, playlist: pList } = stateRef.current;
      const validTracks = pList.map((t, i) => ({t, i})).filter(x => x.t.buffer !== null);
      if (validTracks.length === 0) return;

      const prevValid = [...validTracks].reverse().find(x => x.i < cIdx);
      if (prevValid) playTrack(prevValid.t, prevValid.i);
      else seekToAbsolute(0); 
  }, [stateRef, playTrack, seekToAbsolute]);

  // 17. addTracksToPlaylist
  const addTracksToPlaylist = async (files: File[]) => {
    if (!audioContext || files.length === 0) return;
    setIsLoading(true); setLoadingText(`PARSING`);
    playClickSound(800, 'low');

    const newTracks: TrackItem[] = [];

    for (const file of files) {
        setFileName(file.name); 
        try {
            const arrayBuffer = await file.arrayBuffer();
            const buffer = await audioContext.decodeAudioData(arrayBuffer);
            loadedBuffersRef.current[file.name] = buffer; 
            newTracks.push({ id: crypto.randomUUID(), name: file.name, buffer });
        } catch (e) {
            console.error("Failed to load track:", file.name, e);
        }
    }

    if (newTracks.length > 0) {
        setPlaylist(prev => {
            const updated = [...prev, ...newTracks];
            if (prev.length === 0) setTimeout(() => playTrack(newTracks[0], 0), 100);
            return updated;
        });
        
        if (activePlaylistId !== null) {
            setMasterPlaylist(prev => [...prev, ...newTracks]);
        }
        
        playClickSound(800, 'low');
    } else {
        setLoadingText("ERR");
        playClickSound(150, 'low');
    }
    setIsLoading(false);
  };

  // 18. handleReplaceTrack
  const handleReplaceTrack = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file || replacingTrackIndex === -1 || !audioContext) return;

      setIsLoading(true); setLoadingText("PARSING");
      try {
          const arrayBuffer = await file.arrayBuffer();
          const buffer = await audioContext.decodeAudioData(arrayBuffer);
          loadedBuffersRef.current[file.name] = buffer; 
          
          setPlaylist(prev => {
              const next = [...prev];
              next[replacingTrackIndex] = { ...next[replacingTrackIndex], name: file.name, buffer };
              return next;
          });
      } catch (err) {
          console.error(err);
      }
      setReplacingTrackIndex(-1);
      setIsLoading(false);
  };

  // 19. handleMissingClick
  const handleMissingClick = (index: number) => {
      setReplacingTrackIndex(index);
      if (replaceInputRef.current) replaceInputRef.current.click();
  };

  // 20. saveCurrentQueue
  const saveCurrentQueue = () => {
      if (!newPlaylistName.trim() || playlist.length === 0) return;
      const newPl = {
          id: crypto.randomUUID(),
          name: newPlaylistName.trim(),
          tracks: playlist.map(t => t.name) 
      };
      const updated = [...savedPlaylists, newPl];
      setSavedPlaylists(updated);
      localStorage.setItem('tp7_playlists', JSON.stringify(updated));
      setNewPlaylistName("");
      playClickSound(1000, 'high');
  };

  // 21. deletePlaylist
  const deletePlaylist = (id: string) => {
      const updated = savedPlaylists.filter(pl => pl.id !== id);
      setSavedPlaylists(updated);
      localStorage.setItem('tp7_playlists', JSON.stringify(updated));
      if (activePlaylistId === id) setActivePlaylistId(null);
  };

  // 22. loadSavedPlaylist
  const loadSavedPlaylist = (pl: { id: string, name: string, tracks: string[] }) => {
      if (activePlaylistId === pl.id) {
          setPlaylist(masterPlaylist);
          setActivePlaylistId(null);
      } else {
          if (activePlaylistId === null) {
              setMasterPlaylist(playlist);
          }
          const newQueue = pl.tracks.map(trackName => ({
              id: crypto.randomUUID(),
              name: trackName,
              buffer: loadedBuffersRef.current[trackName] || null
          }));
          setPlaylist(newQueue);
          setActivePlaylistId(pl.id);
      }
      
      stopAudio();
      setCurrentTrackIndex(-1);
      setIsPlaylistManagerOpen(false);
      playClickSound(800, 'low');
  };

  // 23. exportPlaylist
  const exportPlaylist = (pl: { id: string, name: string, tracks: string[] }) => {
      const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(pl));
      const downloadAnchorNode = document.createElement('a');
      downloadAnchorNode.setAttribute("href", dataStr);
      downloadAnchorNode.setAttribute("download", `${pl.name}.tp7pl.json`);
      document.body.appendChild(downloadAnchorNode);
      downloadAnchorNode.click();
      downloadAnchorNode.remove();
      playClickSound(900, 'high');
  };

  // 24. handleImportPlaylist
  const handleImportPlaylist = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (event) => {
          try {
              const pl = JSON.parse(event.target?.result as string);
              if (pl.name && Array.isArray(pl.tracks)) {
                  const newPl = { id: crypto.randomUUID(), name: pl.name, tracks: pl.tracks };
                  const updated = [...savedPlaylists, newPl];
                  setSavedPlaylists(updated);
                  localStorage.setItem('tp7_playlists', JSON.stringify(updated));
                  playClickSound(1000, 'high');
              } else {
                  console.error("Invalid playlist format");
                  playClickSound(150, 'low');
              }
          } catch(err) {
              console.error("Failed to parse playlist file", err);
              playClickSound(150, 'low');
          }
      };
      reader.readAsText(file);
      e.target.value = "";
  };

  // 25. handleFileSelect
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && audioContext) {
        addTracksToPlaylist(Array.from(e.target.files));
    }
  };

  // -- Params Update (Studio Quality Mappings) --
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!audioContext || !nodesRef.current) return;
    const n = nodesRef.current;
    const t = audioContext.currentTime;

    n.vocalGain.gain.setTargetAtTime(isVocalMuted ? 0 : vocalVol, t, 0.1);
    n.instGain.gain.setTargetAtTime(isInstMuted ? 0 : instVol, t, 0.1);
    
    // Check if bypass is active
    const bypass = devSettings.bypassEffects;

    // Pro EQ Mapping (-9dB to +9dB is much safer for mastering to prevent speaker blowout)
    n.lowShelf.gain.setTargetAtTime(bypass ? 0 : (lowLevel - 50) * 0.18, t, 0.1);
    n.midPeaking.gain.setTargetAtTime(bypass ? 0 : (midLevel - 50) * 0.18, t, 0.1);
    n.highShelf.gain.setTargetAtTime(bypass ? 0 : (highLevel - 50) * 0.18, t, 0.1);
    
    n.globalHPF.frequency.setTargetAtTime(20, t, 0.1);
    
    // Dynamic Compressor Mapping (Punch)
    const punchAmount = bypass ? 0 : punchLevel / 100;
    n.drumComp.threshold.setTargetAtTime(-10 - (punchAmount * 15), t, 0.1); // Tamed threshold drop
    n.drumComp.ratio.setTargetAtTime(1 + (punchAmount * 5), t, 0.1); // Tamed ratio

    // Saturation Drive Mapping (Glue)
    const glueAmount = bypass ? 0 : glueLevel / 100;
    const punchMakeup = 1 + (punchAmount * 1.5); // Automatic makeup gain for the volume lost by the compressor
    const drive = 1 + (glueAmount * 1.5); // Warm 1x to 2.5x drive (6x was brutal)
    
    n.driveGain.gain.setTargetAtTime(drive * punchMakeup, t, 0.1);
    n.dryGain.gain.setTargetAtTime(1 / (1 + (glueAmount * 0.8)), t, 0.1); // Perfected volume attenuation
    
    // Haas Stereo Widener Mapping
    n.widthGain.gain.setTargetAtTime(bypass ? 0 : widthLevel / 100, t, 0.1);
    
    const dlyMix = bypass ? 0 : delayLevel / 100;
    n.delayGain.gain.setTargetAtTime(dlyMix * 0.6, t, 0.1);
    n.delayNode.delayTime.value = 0.5; 
    
    n.stereoPanner.pan.setTargetAtTime((panLevel - 50) / 50, t, 0.1);
    n.masterGain.gain.setTargetAtTime(masterVol, t, 0.1);
  }, [vocalVol, instVol, masterVol, isVocalMuted, isInstMuted, lowLevel, midLevel, highLevel, punchLevel, glueLevel, widthLevel, panLevel, delayLevel, audioContext, devSettings.bypassEffects]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
      togglePlayRef.current = togglePlay;
      nextTrackRef.current = nextTrack;
      previousTrackRef.current = previousTrack;
      seekRef.current = seek;
      seekToAbsoluteRef.current = seekToAbsolute;
  });

  // -- Physics & Time Loop (Robust Background Handling) --
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    let fallbackInterval: number;

    const loop = () => {
      const now = performance.now();
      let dt = (now - lastFrameTime.current) / 1000;
      if (dt > 2.0 && !isPlaying) dt = 0; 
      lastFrameTime.current = now;

      const state = physicsState.current;
      const fpsScale = dt * 60;
      
      const lerpFactor = 1 - Math.pow(0.9, Math.min(fpsScale, 60));
      const frictionFactor = Math.pow(0.94, Math.min(fpsScale, 60));

      let targetVel = 0;
      if (!state.isScrubbing) {
        if (isPlaying) {
            // Realistic Motor Spin-Up Phase (2 seconds)
            if (state.motorPhase < 1.0) {
                state.motorPhase += dt / 2.0; 
                if (state.motorPhase > 1.0) state.motorPhase = 1.0;
            }
            // Eased acceleration curve (from 0.1 to 1.0 multiplier)
            const startRatio = 0.1;
            const eased = startRatio + (1.0 - startRatio) * (1.0 - Math.pow(1.0 - state.motorPhase, 3));
            targetVel = (playbackSpeed * 0.15) * eased;
            state.velocity += (targetVel - state.velocity) * lerpFactor;
        }
      }

      if (!isPlaying && !state.isScrubbing) {
        state.motorPhase = 0; // Reset motor phase when stopped
        state.velocity *= frictionFactor;
        if (Math.abs(state.velocity) < 0.001) state.velocity = 0;
      }
      state.rotation += state.velocity * fpsScale;
      
      // Experimental: Force Glitch
      if (devSettingsRef.current.forceGlitch) {
          state.rotation += (Math.random() - 0.5) * 2.0;
      }

      if (discRef.current) {
          discRef.current.style.transform = `rotate(${state.rotation}rad)`;
      }
      
      const currentRate = state.velocity / 0.15;
      let safeRate = Math.max(-3.0, Math.min(3.0, currentRate));
      
      // Experimental: Extreme Speed Override
      if (devSettingsRef.current.extremeSpeed) {
          safeRate = currentRate; 
      }
      
      if (Math.abs(safeRate) < 0.02 && !devSettingsRef.current.forceGlitch) safeRate = 0;

      if (sourceNodeRef.current && audioContext) {
         sourceNodeRef.current.playbackRate.value = devSettingsRef.current.forceGlitch ? (Math.random() * 3) : safeRate;
      }

      // Experimental: Auto DJ Scratch
      if (devSettingsRef.current.autoScratch && Math.random() < 0.02) {
          offsetTimeRef.current += (Math.random() - 0.5) * 5.0; // random jump up to 2.5s
      }

      // Time progression
      if (!state.isScrubbing && (safeRate !== 0 || devSettingsRef.current.forceGlitch)) {
         offsetTimeRef.current += dt * (devSettingsRef.current.forceGlitch ? 1 : safeRate);
         
         let activeDuration = duration;
         if (currentTrackIndex !== -1 && playlist[currentTrackIndex] && playlist[currentTrackIndex].buffer) {
             activeDuration = playlist[currentTrackIndex].buffer!.duration;
         } else if (audioBuffer) {
             activeDuration = audioBuffer.duration;
         }

         if (activeDuration > 0) {
             if (offsetTimeRef.current >= activeDuration) {
                  offsetTimeRef.current = activeDuration;
             } else if (offsetTimeRef.current < 0) {
                  offsetTimeRef.current = 0;
             }
         }
      }
      
      if (audioContext) {
          setCurrentTime(offsetTimeRef.current);
          
          if (lyrics.length > 0) {
              const currentT = offsetTimeRef.current;
              const idx = lyrics.findIndex(l => l.time > currentT);
              const activeIdx = idx === -1 ? lyrics.length - 1 : idx - 1;
              
              if (activeIdx !== currentLyricIndex) {
                  setCurrentLyricIndex(activeIdx);
                  
                  if (lyricsContainerRef.current && activeIdx > 0 && !isZenMode) {
                      const container = lyricsContainerRef.current;
                      const el = container.children[activeIdx] as HTMLElement;
                      if (el) {
                          const scrollPos = el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2;
                          container.scrollTo({ top: Math.max(0, scrollPos), behavior: 'smooth' });
                      }
                  }
                  
                  if (zenLyricsContainerRef.current && activeIdx > 0 && isZenMode && zenLyricsOpenRef.current) {
                      const container = zenLyricsContainerRef.current;
                      const el = container.children[activeIdx] as HTMLElement;
                      if (el) {
                          const scrollPos = el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2;
                          container.scrollTo({ top: Math.max(0, scrollPos), behavior: 'smooth' });
                      }
                  }
              }
          }
      }

      if (!document.hidden) {
          if (nodesRef.current?.analyser && waveformCanvasRef.current) drawDiscVisualizer();
          if (nodesRef.current?.analyser && eqCanvasRef.current) drawEqVisualizer();
          if (nodesRef.current?.analyser && zenCanvasRef.current && isZenMode) drawZenVisualizer();
          
          // Render Debug HUD
          if (debugRef.current && devSettingsRef.current.debugOverlay) {
              const fps = Math.round(1 / (dt || 0.016));
              debugRef.current.innerText = `FPS: ${fps}\nVEL: ${state.velocity.toFixed(4)}\nROT: ${state.rotation.toFixed(2)} rad\nTIM: ${offsetTimeRef.current.toFixed(2)} s\nBUF: ${Object.keys(loadedBuffersRef.current).length} cached`;
          }
      }
    };
    
    const tick = () => {
        loop();
        if (requestRef.current !== null) {
            requestRef.current = requestAnimationFrame(tick);
        }
    };
    
    lastFrameTime.current = performance.now();
    requestRef.current = requestAnimationFrame(tick);

    fallbackInterval = window.setInterval(() => {
        const now = performance.now();
        if (now - lastFrameTime.current > 100) {
            loop();
        }
    }, 250);

    return () => {
        if (requestRef.current !== null) cancelAnimationFrame(requestRef.current);
        window.clearInterval(fallbackInterval);
    };
  }, [isPlaying, playbackSpeed, playlist, currentTrackIndex, duration, audioBuffer, lyrics, currentLyricIndex, isZenMode, audioContext]);

  // -- Visualizers --
  const drawDiscVisualizer = () => {
    const canvas = waveformCanvasRef.current;
    if (!canvas || !nodesRef.current) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dataArray = new Uint8Array(nodesRef.current.analyser.frequencyBinCount);
    nodesRef.current.analyser.getByteTimeDomainData(dataArray);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const cx = canvas.width / 2; const cy = canvas.height / 2; const radius = 60; 
    
    ctx.beginPath(); 
    ctx.strokeStyle = '#ff4d00'; 
    ctx.lineWidth = 2.5; 
    for (let i = 0; i < dataArray.length; i+=2) {
        const v = dataArray[i] / 128.0; 
        const height = (v - 1) * 90; 
        const angle = (i / dataArray.length) * Math.PI * 2 + physicsState.current.rotation; 
        const x1 = cx + Math.cos(angle) * (radius + 5); 
        const y1 = cy + Math.sin(angle) * (radius + 5);
        const x2 = cx + Math.cos(angle) * (radius + 5 + height); 
        const y2 = cy + Math.sin(angle) * (radius + 5 + height);
        if (Math.abs(height) > 1) { ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); }
    }
    ctx.stroke();
  };
  
  const drawEqVisualizer = () => {
    const canvas = eqCanvasRef.current;
    if (!canvas || !nodesRef.current) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const bufferLength = nodesRef.current.analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    nodesRef.current.analyser.getByteFrequencyData(dataArray);
    ctx.fillStyle = '#050505'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    const barWidth = (canvas.width / bufferLength) * 2.5; let x = 0;
    for (let i = 0; i < bufferLength; i++) {
        const barHeight = (dataArray[i] / 255) * canvas.height;
        ctx.fillStyle = `rgba(255, 77, 0, ${barHeight/canvas.height})`; ctx.fillRect(x, canvas.height - barHeight, barWidth, barHeight);
        ctx.fillStyle = '#ff4d00'; ctx.fillRect(x, canvas.height - barHeight - 2, barWidth, 1);
        x += barWidth + 1;
    }
  };

  const drawZenVisualizer = () => {
      const canvas = zenCanvasRef.current;
      if (!canvas || !nodesRef.current || !isZenMode) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
          canvas.width = window.innerWidth;
          canvas.height = window.innerHeight;
      }

      const dataArray = new Uint8Array(nodesRef.current.analyser.frequencyBinCount);
      nodesRef.current.analyser.getByteFrequencyData(dataArray);
      
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      
      const cx = canvas.width / 2;
      const cy = canvas.height / 2;
      
      let bass = 0, mid = 0, high = 0;
      for(let i=0; i<20; i++) bass += dataArray[i];
      for(let i=20; i<100; i++) mid += dataArray[i];
      for(let i=100; i<256; i++) high += dataArray[i];
      bass /= 20; mid /= 80; high /= 156;

      const baseRadius = Math.min(cx, cy) * 0.35;
      
      ctx.globalCompositeOperation = 'screen';
      
      const drawAura = (rOffset: number, color: string, alpha: number) => {
          const r = baseRadius + rOffset;
          if (r <= 0) return;
          const gradient = ctx.createRadialGradient(cx, cy, r*0.4, cx, cy, r*1.8);
          gradient.addColorStop(0, color.replace('rgb', 'rgba').replace(')', `, ${alpha})`));
          gradient.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = gradient;
          ctx.fillRect(0, 0, canvas.width, canvas.height);
      };

      drawAura(bass * 2.5, 'rgb(255, 77, 0)', 0.15 + (bass/255)*0.25); 
      drawAura(mid * 2, 'rgb(100, 150, 255)', 0.1 + (mid/255)*0.2); 
      drawAura(high * 1.5, 'rgb(200, 50, 255)', 0.05 + (high/255)*0.15); 
  };

  // -- Input Handlers (Mobile-ready Pointer Events for Disc Scrubbing) --
  const [isDiscDragging, setIsDiscDragging] = useState(false);
  
  const handleDiscPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!containerRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = containerRef.current.getBoundingClientRect();
    physicsState.current.isScrubbing = true;
    setIsDiscDragging(true);
    physicsState.current.lastMouseAngle = Math.atan2(e.clientY - (rect.top + rect.height/2), e.clientX - (rect.left + rect.width/2));
    physicsState.current.velocity = 0;
  };

  useEffect(() => {
    if (!isDiscDragging) return;

    const handleDiscPointerMove = (e: PointerEvent) => {
        if (!containerRef.current) return;
        const rect = containerRef.current.getBoundingClientRect();
        const angle = Math.atan2(e.clientY - (rect.top + rect.height/2), e.clientX - (rect.left + rect.width/2));
        let delta = angle - physicsState.current.lastMouseAngle;
        if (delta > Math.PI) delta -= Math.PI * 2; 
        if (delta < -Math.PI) delta += Math.PI * 2;
        
        physicsState.current.velocity = delta; 
        physicsState.current.lastMouseAngle = angle;
        
        if (!isPlaying && duration > 0) {
             offsetTimeRef.current += delta * 0.5; // Scrub sensitivity
             if (offsetTimeRef.current < 0) offsetTimeRef.current = 0;
             if (offsetTimeRef.current > duration) offsetTimeRef.current = duration;
             setCurrentTime(offsetTimeRef.current);
        }
    };

    const handleDiscPointerUp = () => {
        physicsState.current.isScrubbing = false; 
        setIsDiscDragging(false);
        if (!isPlaying) {
            seekToAbsoluteRef.current?.(offsetTimeRef.current);
        }
    };

    window.addEventListener('pointermove', handleDiscPointerMove);
    window.addEventListener('pointerup', handleDiscPointerUp);
    window.addEventListener('pointercancel', handleDiscPointerUp);

    return () => {
        window.removeEventListener('pointermove', handleDiscPointerMove);
        window.removeEventListener('pointerup', handleDiscPointerUp);
        window.removeEventListener('pointercancel', handleDiscPointerUp);
    };
  }, [isDiscDragging, isPlaying, duration]);

  const handleZenMouseMove = (e: React.MouseEvent | React.PointerEvent) => {
      if (!isZenMode) return;
      const x = (e.clientX / window.innerWidth) - 0.5; 
      const y = (e.clientY / window.innerHeight) - 0.5;
      setZenTilt(`perspective(1000px) rotateX(${y * -20}deg) rotateY(${x * 20}deg)`);
  };

  const formatTime = (seconds: number) => {
    if (isNaN(seconds)) return "00:00.00";
    const m = Math.floor(Math.abs(seconds) / 60);
    const s = Math.floor(Math.abs(seconds) % 60);
    const ms = Math.floor((Math.abs(seconds) * 100) % 100);
    return `${seconds < 0 ? '-' : ''}${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${ms.toString().padStart(2, '0')}`;
  };

  const defaultArtwork = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI1MTIiIGhlaWdodD0iNTEyIiB2aWV3Qm94PSIwIDAgNTEyIDUxMiI+PHJlY3Qgd2lkdGg9IjEwMCUiIGhlaWdodD0iMTAwJSIgZmlsbD0iIzIyMiIvPjxwYXRoIGQ9Ik0yNTYgMTI4djE3MS45YTY0IDY0IDAgMSAwIDY0IDY0VjE5Mmg2NHYtNjRaIiBmaWxsPSIjNDQ0Ii8+PC9zdmc+';

  return (
    <div className={`w-full h-screen bg-[#e5e5e5] overflow-x-auto overflow-y-hidden font-mono select-none text-gray-800 touch-manipulation relative ${devSettings.psychedelicUI ? 'psychedelic-mode' : ''}`}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { 
          e.preventDefault(); 
          if (e.dataTransfer.files.length > 0) {
              addTracksToPlaylist(Array.from(e.dataTransfer.files));
          }
      }}
      onPointerMove={handleZenMouseMove}
      onPointerLeave={() => { setZenTilt(`perspective(1000px) rotateX(0deg) rotateY(0deg)`); }}
    >
      <audio ref={silentAudioRef} loop src="data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=" />
      
      {/* Toggle Zen Mode Button (Fixed Bottom Right) */}
      <button 
          onClick={() => { setIsZenMode(true); playClickSound(800, 'high'); }} 
          className={`fixed bottom-8 right-8 z-[500] bg-[#222] text-white p-4 rounded-full shadow-[0_10px_20px_rgba(0,0,0,0.3)] hover:scale-110 transition-all duration-500 flex items-center justify-center cursor-pointer group ${isZenMode ? 'opacity-0 pointer-events-none translate-y-10' : 'opacity-100 pointer-events-auto translate-y-0'}`}
      >
          <Radio size={20} className="group-hover:animate-pulse text-[#ff4d00]" />
      </button>

      {/* --- ZEN MODE 3D PLAYER --- */}
      <div className={`fixed inset-0 z-[200] transition-all duration-1000 overflow-hidden flex flex-col lg:flex-row bg-[#0a0a0a] ${isZenMode ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`}>
          
          {/* Blurred Background Art */}
          <div className="absolute inset-0 bg-cover bg-center opacity-60 blur-[80px] scale-125 saturate-[1.5] transition-all duration-1000" 
               style={{ backgroundImage: `url(${trackMetadata.artworkUrl || defaultArtwork})` }} />
          
          {/* Subtle 3D Aura Visualizer */}
          <canvas ref={zenCanvasRef} className="absolute inset-0 w-full h-full opacity-60 mix-blend-screen pointer-events-none" />

          {/* Main Player Area (Shrinks and shifts left when lyrics open on larger screens) */}
          <div className={`relative z-10 flex flex-col items-center justify-center h-full transition-all duration-1000 ease-[cubic-bezier(0.25,1,0.5,1)] ${isZenLyricsOpen ? 'w-full lg:w-1/2 lg:-translate-x-12' : 'w-full'}`}>
              
              {/* Dynamic Cover & Info Container */}
              <div className={`flex w-full items-center transition-all duration-1000 ease-[cubic-bezier(0.25,1,0.5,1)] 
                  ${isZenLyricsOpen 
                      ? 'flex-row justify-start px-6 pt-10 lg:pt-0 lg:px-0 lg:flex-col lg:justify-center shrink-0 lg:flex-1' 
                      : 'flex-col justify-center flex-1'
                  }
              `}>
                  {/* 3D Cover Art */}
                  <div className={`relative rounded-2xl shadow-[0_30px_60px_rgba(0,0,0,0.8)] overflow-hidden transition-all duration-1000 flex-shrink-0 pointer-events-auto ${isZenLyricsOpen ? 'w-16 h-16 md:w-20 md:h-20 lg:w-96 lg:h-96' : 'w-64 h-64 md:w-96 md:h-96'}`} 
                       style={{ transformStyle: 'preserve-3d', transform: isZenLyricsOpen ? 'none' : zenTilt }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={trackMetadata.artworkUrl || defaultArtwork} alt="Cover" className="w-full h-full object-cover" />
                      <div className="absolute inset-0 shadow-[inset_0_0_20px_rgba(0,0,0,0.3)] pointer-events-none" />
                  </div>
                  
                  {/* Track Info */}
                  <div className={`transition-all duration-1000 pointer-events-auto ${isZenLyricsOpen ? 'ml-4 lg:ml-0 lg:mt-10 text-left lg:text-center min-w-0 flex-1' : 'mt-10 text-center px-4 max-w-2xl'}`}>
                      <h2 className={`font-bold text-white tracking-tight drop-shadow-lg truncate transition-all duration-1000 ${isZenLyricsOpen ? 'text-lg md:text-2xl lg:text-5xl' : 'text-3xl md:text-5xl'}`}>{String(trackMetadata.title)}</h2>
                      <p className={`text-white/70 font-medium tracking-wide drop-shadow-md truncate transition-all duration-1000 ${isZenLyricsOpen ? 'text-sm lg:text-xl mt-0.5 lg:mt-3' : 'text-lg md:text-xl mt-3'}`}>{String(trackMetadata.artist)}</p>
                  </div>
              </div>

              {/* Mobile Spacer to push controls to the bottom when lyrics take the middle */}
              <div className={`transition-all duration-1000 w-full ${isZenLyricsOpen ? 'flex-1 lg:flex-none' : 'flex-none'}`} />

              {/* Bottom Controls Area */}
              <div className="flex flex-col items-center pb-8 lg:pb-12 shrink-0 w-full z-50">
                  {/* Progress Bar */}
                  <div className="w-full flex justify-center pointer-events-auto">
                      <ZenProgressBar currentTime={currentTime} duration={duration} onSeek={seekToAbsolute} />
                  </div>

                  {/* Glassmorphic Controls */}
                  <div className="mt-8 flex items-center justify-center gap-8 bg-white/5 backdrop-blur-2xl px-10 py-5 rounded-full border border-white/10 shadow-2xl pointer-events-auto">
                      <button onClick={previousTrack} className="hover:scale-110 transition-transform"><Rewind className="text-white/80 hover:text-white" size={28}/></button>
                      <button onClick={togglePlay} className="w-16 h-16 bg-white rounded-full flex items-center justify-center text-black hover:scale-105 transition-transform shadow-[0_0_20px_rgba(255,255,255,0.3)]">
                          {isPlaying ? <Pause size={28} fill="currentColor"/> : <Play size={28} fill="currentColor" className="ml-1"/>}
                      </button>
                      <button onClick={nextTrack} className="hover:scale-110 transition-transform"><FastForward className="text-white/80 hover:text-white" size={28}/></button>
                  </div>
              </div>
          </div>

          {/* Zen Lyrics Background floating */}
          <div className={`absolute lg:relative transition-all duration-1000 ease-[cubic-bezier(0.25,1,0.5,1)] flex flex-col z-0
              ${isZenLyricsOpen 
                  ? 'opacity-100 translate-y-0 lg:translate-x-0' 
                  : 'opacity-0 translate-y-24 lg:translate-y-0 lg:translate-x-16 pointer-events-none'
              }
              top-32 bottom-48 lg:top-0 lg:bottom-0 left-0 right-0 lg:w-1/2 lg:left-auto lg:right-0
          `}>
              <div 
                  className="flex-1 overflow-y-auto p-8 py-[60%] flex flex-col gap-6 relative no-scrollbar pointer-events-auto" 
                  ref={zenLyricsContainerRef}
                  style={{ 
                      maskImage: 'linear-gradient(to bottom, transparent 0%, black 20%, black 80%, transparent 100%)',
                      WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 20%, black 80%, transparent 100%)'
                  }}
              >
                  {lyrics.map((line, i) => {
                      const isActive = i === currentLyricIndex;
                      return (
                          <div key={i} className={`transition-all duration-700 ease-out text-center px-4 ${isActive ? 'scale-110 opacity-100 blur-0' : 'scale-95 opacity-30 blur-[6px]'}`}>
                              <p className={`text-2xl md:text-3xl lg:text-4xl font-extrabold leading-tight tracking-tight drop-shadow-[0_2px_10px_rgba(0,0,0,0.5)] ${isActive ? 'text-white' : 'text-white/70'}`}>
                                  {translationMode === 1 && translatedLyrics[i] ? translatedLyrics[i].text : line.text}
                              </p>
                              {translationMode === 2 && translatedLyrics[i] && translatedLyrics[i].text !== line.text && (
                                  <p className={`text-base lg:text-lg font-bold mt-3 tracking-wide drop-shadow-md ${isActive ? 'text-white/90' : 'text-white/50'}`}>
                                      {translatedLyrics[i].text}
                                  </p>
                              )}
                          </div>
                      );
                  })}
                  {lyrics.length === 0 && !lyricsLoading && (
                      <div className="text-center text-white/50 font-bold uppercase mt-20 tracking-widest">No Lyrics Found</div>
                  )}
              </div>
          </div>

          {/* Top Right Corner Controls */}
          <div className="absolute top-8 right-8 z-[300] flex gap-3">
              <button onClick={() => setIsZenLyricsOpen(!isZenLyricsOpen)} className={`p-3 rounded-full backdrop-blur-md cursor-pointer active:scale-95 transition-all shadow-lg border border-white/10 ${isZenLyricsOpen ? 'bg-white/20 text-white' : 'bg-black/20 text-white/50 hover:bg-black/40 hover:text-white'}`}>
                  <Type size={20} />
              </button>
              
              {isZenLyricsOpen && (
                  <>
                      <button onClick={handleTranslationToggle} className={`p-3 rounded-full backdrop-blur-md cursor-pointer active:scale-95 transition-all shadow-lg border border-white/10 ${translationMode > 0 ? 'bg-white/20 text-[#ff4d00]' : 'bg-black/20 text-white/50 hover:bg-black/40 hover:text-white'}`}>
                          <Globe size={20} />
                      </button>
                      <button onClick={() => setIsZenLyricsMenuOpen(!isZenLyricsMenuOpen)} className={`p-3 rounded-full backdrop-blur-md cursor-pointer active:scale-95 transition-all shadow-lg border border-white/10 ${isZenLyricsMenuOpen ? 'bg-white/20 text-[#ff4d00]' : 'bg-black/20 text-white/50 hover:bg-black/40 hover:text-white'}`}>
                          <ListMusic size={20} />
                      </button>
                  </>
              )}
              
              <button onClick={() => { setIsZenMode(false); }} className="text-white/50 hover:text-white transition-all bg-black/20 hover:bg-black/40 p-3 rounded-full backdrop-blur-md cursor-pointer active:scale-95 ml-4 shadow-lg border border-white/10">
                  <X size={20} />
              </button>
          </div>

          {/* Zen Lyrics Menu Modal */}
          {isZenLyricsMenuOpen && isZenMode && (
              <div className="absolute inset-0 z-[400] flex items-center justify-center bg-black/60 backdrop-blur-md p-4">
                  <div className="bg-black/40 backdrop-blur-xl border border-white/20 rounded-2xl p-6 w-full max-w-lg max-h-[80vh] flex flex-col shadow-2xl">
                      <div className="flex justify-between items-center mb-6 border-b border-white/10 pb-4">
                          <h3 className="text-white font-bold text-lg tracking-wider">SELECT LYRICS</h3>
                          <button onClick={() => setIsZenLyricsMenuOpen(false)} className="text-white/50 hover:text-white transition-colors"><X size={20}/></button>
                      </div>
                      
                      <div className="flex-1 overflow-y-auto flex flex-col gap-2 pr-2 no-scrollbar">
                          {lyricResults.slice(0, visibleLyricsCount).map((res, i) => (
                              <div key={res.id || i} onClick={() => applySelectedLyric(res)} className="bg-white/5 hover:bg-white/10 p-3 rounded-lg border border-white/5 cursor-pointer active:scale-95 transition-all shadow-sm">
                                  <div className="flex justify-between items-center mb-1">
                                      <span className="text-sm font-bold text-white truncate pr-2 flex-1">{res.trackName}</span>
                                      {res.syncedLyrics && <span className="text-[9px] font-bold bg-[#ff4d00]/20 text-[#ff4d00] px-2 py-0.5 rounded shrink-0">SYNCED</span>}
                                  </div>
                                  <div className="text-xs text-white/50 truncate flex justify-between">
                                      <span className="truncate">{res.artistName || "Unknown Artist"}</span>
                                      <span className="shrink-0 ml-2">{Math.floor(res.duration / 60)}:{(res.duration % 60).toString().padStart(2, '0')}</span>
                                  </div>
                              </div>
                          ))}
                          {visibleLyricsCount < lyricResults.length && (
                              <button onClick={() => setVisibleLyricsCount(prev => prev + 10)} className="w-full py-3 bg-white/10 text-xs font-bold uppercase text-white rounded-lg mt-2 hover:bg-white/20 transition-colors">Load More</button>
                          )}
                          {lyricResults.length === 0 && !lyricsLoading && (
                              <div className="text-center text-sm text-white/50 mt-4 font-bold">No alternatives found</div>
                          )}
                      </div>
                  </div>
              </div>
          )}
      </div>

      {/* --- STANDARD MAIN UI --- */}
      <div className={`min-w-max min-h-screen flex items-center justify-center p-8 md:p-12 transition-all duration-700 ease-in-out gap-0 mx-auto w-fit ${isZenMode ? 'scale-90 opacity-0 blur-md pointer-events-none' : 'scale-100 opacity-100 blur-0'}`}>
        
        <div className="relative flex items-center transition-all duration-700 cubic-bezier(0.25, 1, 0.5, 1)">
        
        {/* --- DEVICE 1: TP-7 RECORDER --- */}
        <div className="relative w-[380px] h-[680px] shrink-0 rounded-[48px] bg-[#d8d8d8] shadow-[0_20px_60px_-10px_rgba(0,0,0,0.4),inset_0_0_0_1px_rgba(255,255,255,0.8)] flex flex-col items-center overflow-hidden z-20">
            <div className="absolute inset-0 opacity-20 pointer-events-none mix-blend-multiply z-0" style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 400 400' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")` }} />
            
            <div className="w-full h-[28%] px-8 pt-8 flex flex-col justify-between z-10 relative">
                <div className="w-full h-full bg-[#1a1a1a] rounded-2xl shadow-[inset_0_2px_8px_rgba(0,0,0,0.8)] border-b border-white/10 p-4 flex flex-col justify-between relative overflow-hidden">
                    <div className="flex justify-between items-start text-[#ff4d00]">
                        <span className="text-[9px] font-bold tracking-[0.2em] uppercase opacity-80">TP-7 Field</span>
                        <Activity size={10} className={isPlaying ? "animate-pulse" : "opacity-30"} />
                    </div>
                    <div className="flex flex-col items-center justify-center flex-1">
                        {currentTrackIndex !== -1 && playlist[currentTrackIndex] ? (
                            <>
                                <div className="text-4xl font-bold text-[#ff4d00] tracking-tighter tabular-nums drop-shadow-[0_0_4px_rgba(255,77,0,0.3)]">{formatTime(currentTime)}</div>
                                <div className="text-[9px] text-gray-500 uppercase tracking-widest mt-1 max-w-[200px] truncate">{playlist[currentTrackIndex].name}</div>
                            </>
                        ) : (
                            audioBuffer ? (
                                <div className="text-4xl font-bold text-[#ff4d00] tracking-tighter tabular-nums drop-shadow-[0_0_4px_rgba(255,77,0,0.3)]">{formatTime(currentTime)}</div>
                            ) : (
                                <div className="text-xs text-[#ff4d00]/50 uppercase tracking-widest animate-pulse border border-[#ff4d00]/30 px-3 py-1 rounded-sm">{isLoading ? loadingText : "Insert Tape"}</div>
                            )
                        )}
                    </div>
                </div>
            </div>

            <div className="flex-1 w-full flex items-center justify-center z-20 relative">
                 <div className="absolute w-[300px] h-[300px] rounded-full shadow-[0_30px_60px_-15px_rgba(0,0,0,0.3),0_1px_0_rgba(255,255,255,0.5)] pointer-events-none" />
                 {!playlist.length && !audioBuffer && !isLoading && (
                    <label className="absolute z-50 cursor-pointer flex flex-col items-center gap-3 group transition-all hover:scale-105">
                        <div className="w-20 h-20 rounded-full bg-[#e0e0e0] shadow-[inset_0_2px_4px_rgba(255,255,255,1),0_4px_10px_rgba(0,0,0,0.1)] flex items-center justify-center group-hover:bg-[#ff4d00] transition-colors">
                            <Plus size={24} className="text-gray-500 group-hover:text-white" />
                        </div>
                        <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider group-hover:text-[#ff4d00]">Load Tape</span>
                        <input type="file" accept="audio/*,.flac,.alac,.wav,.m4a,.ogg" multiple className="hidden" onChange={handleFileSelect} />
                    </label>
                )}
                <div ref={containerRef} className={`relative w-[300px] h-[300px] rounded-full transition-transform duration-75 touch-none ${isDiscDragging ? 'cursor-grabbing' : 'cursor-grab'}`}>
                    <div ref={discRef} onPointerDown={handleDiscPointerDown} className="absolute inset-0 rounded-full transition-none touch-none">
                        <div className="absolute inset-0 rounded-full bg-[#dcdcdc] border-[1px] border-[#b0b0b0] overflow-hidden">
                             <div className="absolute inset-0 rounded-full opacity-40 bg-[repeating-conic-gradient(#dcdcdc_0deg,#dcdcdc_5deg,#c0c0c0_10deg)] mix-blend-multiply pointer-events-none" />
                             {[40, 70, 100, 130].map(r => <div key={r} className="absolute rounded-full border border-gray-400/30 pointer-events-none" style={{ inset: r }} />)}
                             <div className="absolute top-6 left-1/2 -translate-x-1/2 w-4 h-16 bg-gradient-to-b from-white to-gray-200 rounded-full shadow-[0_2px_4px_rgba(0,0,0,0.2)] z-20 pointer-events-none" />
                        </div>
                        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-28 h-28 bg-[#222] rounded-full shadow-[inset_0_4px_8px_rgba(0,0,0,0.8),0_4px_10px_rgba(0,0,0,0.3)] flex items-center justify-center z-30 pointer-events-none">
                             <div className="w-5 h-5 rounded-full bg-[#ff4d00] shadow-[0_0_12px_rgba(255,77,0,0.6)]" />
                        </div>
                        <canvas ref={waveformCanvasRef} width={300} height={300} className="absolute inset-0 pointer-events-none mix-blend-overlay opacity-90 z-10" />
                    </div>
                </div>
            </div>

            <div className="w-full h-auto px-8 pb-10 z-10 flex flex-col justify-end gap-6">
                <div className="flex flex-col gap-2 w-full">
                    <div className="flex justify-between items-center bg-[#1a1a1a] rounded-md px-3 py-1.5 shadow-[inset_0_1px_3px_rgba(0,0,0,0.5)] border-b border-white/10">
                        <span className="text-[9px] text-gray-400 font-bold tracking-widest uppercase">Tape Speed</span>
                        <span className={`text-[10px] font-mono font-bold tracking-wider ${playbackSpeed === 0 ? 'text-gray-500' : 'text-[#ff4d00]'}`}>{playbackSpeed > 0 ? '+' : ''}{playbackSpeed.toFixed(2)} IPS</span>
                    </div>
                    <div className="relative w-full h-10 bg-[#dcdcdc] rounded-lg shadow-inner border border-gray-400 flex items-center px-2">
                        <div className="absolute left-1/2 -translate-x-1/2 w-[2px] h-4 bg-gray-400 rounded-full z-0" />
                        <input type="range" min={devSettings.extremeSpeed ? "-10" : "-2.5"} max={devSettings.extremeSpeed ? "10" : "2.5"} step="0.1" value={playbackSpeed} onChange={(e) => {
                                let val = parseFloat(e.target.value); if (Math.abs(val - 1.0) < 0.05) val = 1.0; if (Math.abs(val - 0.0) < 0.05) val = 0.0; if (Math.abs(val + 1.0) < 0.05) val = -1.0;
                                setPlaybackSpeed(val); playClickSound(1200 + (val * 100), 'high');
                            }} className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-20 touch-none" />
                        <div className="absolute top-1/2 -translate-y-1/2 w-8 h-8 bg-[#e8e8e8] border border-[#b0b0b0] shadow-[0_2px_5px_rgba(0,0,0,0.2)] rounded-md flex items-center justify-center pointer-events-none z-10 transition-all duration-75" style={{ left: `calc(${((playbackSpeed + (devSettings.extremeSpeed ? 10 : 2.5)) / (devSettings.extremeSpeed ? 20 : 5)) * 100}% - 16px)` }}>
                            <div className="w-1 h-4 bg-[#ff4d00] rounded-full" />
                        </div>
                    </div>
                </div>
                <div className="flex items-center justify-between gap-6">
                    <button className="w-20 h-24 bg-gradient-to-b from-[#e8e8e8] to-[#d0d0d0] rounded-xl shadow-md border border-white/50 flex flex-col items-center justify-center active:scale-95 transition-transform cursor-pointer" onClick={() => seek(-5)}><Rewind size={24} className="text-gray-500 mb-2" /><div className="w-8 h-1 bg-gray-300 rounded-full" /></button>
                    <div className="flex gap-4">
                        <button onClick={() => { physicsState.current.targetSpeed = 0; setIsPlaying(false); stopAudio(); playClickSound(300, 'low'); }} className="w-20 h-20 rounded-full bg-[#d4d4d4] shadow-inner border border-[#b0b0b0] flex items-center justify-center active:scale-95 transition-transform cursor-pointer"><div className="w-6 h-6 bg-[#444] rounded-sm" /></button>
                        <button onClick={togglePlay} className={`w-20 h-20 rounded-full flex items-center justify-center shadow-md border border-[#b0b0b0] active:scale-95 transition-transform cursor-pointer ${isPlaying ? 'bg-[#ff4d00]' : 'bg-[#d4d4d4]'}`}>{isPlaying ? <Pause size={32} className="text-white fill-current" /> : <Play size={32} className="text-[#333] fill-current" />}</button>
                    </div>
                    <button className="w-20 h-24 bg-gradient-to-b from-[#e8e8e8] to-[#d0d0d0] rounded-xl shadow-md border border-white/50 flex flex-col items-center justify-center active:scale-95 transition-transform cursor-pointer" onClick={() => seek(5)}><FastForward size={24} className="text-gray-500 mb-2" /><div className="w-8 h-1 bg-gray-300 rounded-full" /></button>
                </div>
            </div>

            <button onClick={() => { setIsMixerOpen(!isMixerOpen); playClickSound(900, 'high'); }} className="absolute right-0 top-1/2 -translate-y-1/2 w-6 h-24 bg-[#333] rounded-l-md flex items-center justify-center cursor-pointer hover:bg-[#444] z-30 shadow-[-2px_0_5px_rgba(0,0,0,0.3)]">
                {isMixerOpen ? <ChevronLeft color="white" size={16} /> : <ChevronRight color="white" size={16} />}
            </button>
        </div>

        {/* --- HINGES 1 --- */}
        <div className={`flex flex-col justify-center gap-48 transition-all duration-700 overflow-hidden shrink-0 ${isMixerOpen ? 'w-8 opacity-100 mx-2' : 'w-0 opacity-0 mx-0'}`}>
             <div className="w-6 mx-auto h-6 bg-gradient-to-b from-gray-400 to-gray-600 rounded shadow-md border border-gray-500 flex items-center justify-center"><div className="w-1.5 h-1.5 bg-[#222] rounded-full" /></div>
             <div className="w-6 mx-auto h-6 bg-gradient-to-b from-gray-400 to-gray-600 rounded shadow-md border border-gray-500 flex items-center justify-center"><div className="w-1.5 h-1.5 bg-[#222] rounded-full" /></div>
        </div>

        {/* --- DEVICE 2: TX-6 MIXER (PRO MASTERING MODULE) --- */}
        <div className={`transition-all duration-700 ease-in-out overflow-hidden shrink-0 ${isMixerOpen ? 'w-[280px] opacity-100' : 'w-0 opacity-0'}`}>
            <div className={`relative w-[280px] h-[680px] bg-[#e0e0e0] rounded-[32px] shadow-[0_20px_60px_-10px_rgba(0,0,0,0.4),inset_0_0_0_1px_rgba(255,255,255,0.8)] border border-[#c0c0c0] flex flex-col overflow-hidden transition-transform duration-700 ${isMixerOpen ? 'scale-100' : 'scale-95'}`}>
                <div className="absolute inset-0 opacity-15 pointer-events-none mix-blend-multiply z-0" style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")` }} />

                <div className="h-[200px] bg-[#222] flex flex-col p-4 z-10 border-b border-white/10 shrink-0">
                    <div className="flex justify-between items-center mb-4">
                        <span className="text-[10px] text-white/90 font-bold tracking-widest">TX-6 MIXER</span>
                        <div className="flex gap-1"><div className="w-1 h-1 bg-[#ff4d00] rounded-full" /><div className="w-1 h-1 bg-gray-500 rounded-full" /></div>
                    </div>
                    <div className="flex-1 bg-[#050505] rounded-lg border border-white/10 relative overflow-hidden flex items-end justify-center pb-2">
                         <canvas ref={eqCanvasRef} width={220} height={120} className="w-full h-full opacity-80 pointer-events-none" />
                         <div className="absolute top-2 left-2 text-[8px] text-[#ff4d00] bg-[#ff4d00]/10 px-1 rounded border border-[#ff4d00]/20 z-10 pointer-events-none">EQ SPECTRAL</div>
                         
                         {devModeUnlocked && (
                             <button 
                                 onClick={(e) => { e.stopPropagation(); setIsDevMenuOpen(!isDevMenuOpen); }} 
                                 className="absolute top-2 right-2 text-[7px] font-bold text-green-400 bg-green-400/10 px-1.5 py-0.5 rounded border border-green-400/30 hover:bg-green-400/30 cursor-pointer z-50 transition-colors"
                             >
                                 {isDevMenuOpen ? 'CLOSE' : 'DEV'}
                             </button>
                         )}
                    </div>
                </div>

                <div className="flex-1 p-5 flex flex-col z-10 gap-3 overflow-hidden justify-between pb-6">
                    <div className="flex flex-col gap-2">
                        <span className="text-[8px] text-gray-500 font-bold text-center tracking-wider pointer-events-none">PRO EQ (80Hz / 2.5k / 10k)</span>
                        <div className="flex justify-between items-center px-1">
                            <Knob label="LOW" value={lowLevel} onChange={setLowLevel} size={36} color="#333" showValue />
                            <Knob label="MID" value={midLevel} onChange={setMidLevel} size={36} color="#333" showValue />
                            <Knob label="HIGH" value={highLevel} onChange={setHighLevel} size={36} color="#333" showValue />
                        </div>
                    </div>
                    <div className="w-full h-[1px] bg-gray-400/30 pointer-events-none" />
                    <div className="flex flex-col gap-2">
                        <span className="text-[8px] text-gray-500 font-bold text-center tracking-wider pointer-events-none">MASTER EFFECTS</span>
                        <div className="flex justify-between items-center px-1">
                             <div className="flex flex-col items-center gap-1"><Knob label="PNCH" value={punchLevel} onChange={setPunchLevel} size={28} color="#555" showValue /></div>
                             <div className="flex flex-col items-center gap-1"><Knob label="GLUE" value={glueLevel} onChange={setGlueLevel} size={28} color="#555" showValue /></div>
                             <div className="flex flex-col items-center gap-1"><Knob label="WIDE" value={widthLevel} onChange={setWidthLevel} size={28} color="#555" showValue /></div>
                             <div className="flex flex-col items-center gap-1"><Knob label="DLY" value={delayLevel} onChange={setDelayLevel} size={28} color="#555" showValue /></div>
                        </div>
                    </div>
                    <div className="w-full h-[1px] bg-gray-400/30 pointer-events-none" />
                    <div className="flex-1 flex justify-between items-end pb-2">
                        <div className="flex flex-col items-center gap-3">
                            <MuteToggle active={isInstMuted} onClick={() => setIsInstMuted(!isInstMuted)} />
                            <Fader value={instVol} onChange={setInstVol} height={110} color="#333" />
                            <span className="text-[9px] font-bold text-gray-600 bg-gray-300 px-1 rounded pointer-events-none">INST</span>
                        </div>
                        <div className="flex flex-col items-center gap-3">
                            <MuteToggle active={isVocalMuted} onClick={() => setIsVocalMuted(!isVocalMuted)} />
                            <Fader value={vocalVol} onChange={setVocalVol} height={110} color="#ff4d00" />
                            <span className="text-[9px] font-bold text-[#ff4d00] bg-[#ff4d00]/10 px-1 rounded border border-[#ff4d00]/20 pointer-events-none">VOX</span>
                        </div>
                        <div className="flex flex-col items-center gap-2 bg-[#d0d0d0] px-2 py-3 rounded-xl shadow-[inset_0_1px_4px_rgba(255,255,255,0.8),0_2px_4px_rgba(0,0,0,0.1)] border border-white/40">
                            <Knob label="PAN" value={panLevel} onChange={setPanLevel} size={28} color="#222" />
                            <Fader value={masterVol} onChange={setMasterVol} height={100} color="#222" />
                            <span className="text-[9px] font-bold text-gray-600 pointer-events-none">MAIN</span>
                        </div>
                    </div>
                </div>

                <button 
                    onClick={(e) => { 
                        e.stopPropagation(); 
                        setIsPlaylistOpen(!isPlaylistOpen); 
                        playClickSound(900, 'high'); 
                    }} 
                    className="absolute right-0 top-1/2 -translate-y-1/2 w-8 h-24 bg-[#222] rounded-l-md flex items-center justify-center cursor-pointer hover:bg-[#333] z-[100] shadow-[-4px_0_8px_rgba(0,0,0,0.4)] border-l border-white/10 active:scale-95 transition-transform"
                >
                    {isPlaylistOpen ? <ChevronLeft color="white" size={16} /> : <ChevronRight color="white" size={16} />}
                </button>
            </div>
        </div>

        {/* --- HINGES 2 --- */}
        <div className={`flex flex-col justify-center gap-48 transition-all duration-700 overflow-hidden shrink-0 ${isPlaylistOpen ? 'w-8 opacity-100 mx-2' : 'w-0 opacity-0 mx-0'}`}>
             <div className="w-6 mx-auto h-6 bg-gradient-to-b from-gray-400 to-gray-600 rounded shadow-md border border-gray-500 flex items-center justify-center"><div className="w-1.5 h-1.5 bg-[#222] rounded-full" /></div>
             <div className="w-6 mx-auto h-6 bg-gradient-to-b from-gray-400 to-gray-600 rounded shadow-md border border-gray-500 flex items-center justify-center"><div className="w-1.5 h-1.5 bg-[#222] rounded-full" /></div>
        </div>

        {/* --- DEVICE 3: TP-Z SEQUENCE (Playlist) --- */}
        <div className={`transition-all duration-700 ease-in-out overflow-hidden shrink-0 ${isPlaylistOpen ? 'w-[240px] opacity-100' : 'w-0 opacity-0'}`}>
            <div className={`relative w-[240px] h-[680px] bg-[#dcdcdc] rounded-[32px] shadow-[0_20px_60px_-10px_rgba(0,0,0,0.4),inset_0_0_0_1px_rgba(255,255,255,0.8)] border border-[#b0b0b0] flex flex-col overflow-hidden transition-transform duration-700 ${isPlaylistOpen ? 'scale-100' : 'scale-95'}`}>
                <div className="h-24 bg-[#e8e8e8] border-b border-gray-300 p-4 flex flex-col justify-between shrink-0">
                    <div className="flex justify-between items-center">
                        <span className="text-[10px] text-gray-500 font-bold tracking-widest pointer-events-none">TP-Z SEQUENCE</span>
                        <div className="flex gap-2">
                            <Library size={12} className="text-gray-400 cursor-pointer hover:text-gray-600" onClick={() => setIsPlaylistManagerOpen(true)} />
                            <Settings2 size={12} className="text-gray-400 cursor-pointer" />
                        </div>
                    </div>
                    
                    <label className="w-full bg-[#222] text-white h-9 rounded-md flex items-center justify-center gap-2 hover:bg-[#333] active:scale-95 transition-all shadow-md cursor-pointer">
                        <Plus size={14} /> <span className="text-[10px] font-bold uppercase tracking-wider">Add Music</span>
                        <input type="file" accept="audio/*,.flac,.alac,.wav,.m4a,.ogg" multiple className="hidden" onChange={handleFileSelect} />
                    </label>
                </div>

                {/* Playlist Manager Overlay */}
                <div className={`absolute inset-0 bg-[#e8e8e8]/95 backdrop-blur-md z-40 flex flex-col p-3 transition-transform duration-300 ${isPlaylistManagerOpen ? 'translate-y-0' : '-translate-y-full'}`}>
                    <div className="flex justify-between items-center py-2 border-b border-gray-300/50 mb-2 shrink-0">
                        <span className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Saved Playlists</span>
                        <X size={14} className="text-gray-500 cursor-pointer hover:text-gray-800" onClick={() => setIsPlaylistManagerOpen(false)} />
                    </div>
                    
                    <div className="flex-1 overflow-y-auto flex flex-col gap-1 pr-1">
                        {savedPlaylists.map(pl => (
                            <div key={pl.id} className={`p-2 rounded-lg border flex justify-between items-center group transition-colors ${activePlaylistId === pl.id ? 'bg-[#222] border-[#222] shadow-md' : 'bg-white border-gray-200 hover:border-gray-400'}`}>
                                <div className="flex-1 min-w-0 cursor-pointer" onClick={() => loadSavedPlaylist(pl)}>
                                    <div className={`text-[10px] font-bold truncate ${activePlaylistId === pl.id ? 'text-[#ff4d00]' : 'text-gray-800'}`}>{pl.name}</div>
                                    <div className={`text-[8px] ${activePlaylistId === pl.id ? 'text-gray-400' : 'text-gray-500'}`}>{pl.tracks.length} tracks</div>
                                </div>
                                <div className="flex gap-2 items-center opacity-0 group-hover:opacity-100 transition-opacity ml-2">
                                    <Download size={12} className={`cursor-pointer ${activePlaylistId === pl.id ? 'text-gray-400 hover:text-white' : 'text-gray-400 hover:text-[#ff4d00]'}`} onClick={(e) => { e.stopPropagation(); exportPlaylist(pl); }} />
                                    <Trash2 size={12} className="text-gray-400 hover:text-red-500 cursor-pointer" onClick={(e) => { e.stopPropagation(); deletePlaylist(pl.id); }} />
                                </div>
                            </div>
                        ))}
                        {savedPlaylists.length === 0 && (
                            <div className="text-center text-[9px] text-gray-400 mt-4 font-bold uppercase pointer-events-none">No Playlists Saved</div>
                        )}
                    </div>
                    
                    <div className="pt-2 border-t border-gray-300/50 mt-2 flex flex-col gap-2 shrink-0">
                        <input 
                            type="text" 
                            placeholder="New Playlist Name..." 
                            value={newPlaylistName}
                            onChange={(e) => setNewPlaylistName(e.target.value)}
                            className="w-full bg-white px-2 py-1.5 rounded-md text-[10px] font-mono border border-gray-300 focus:outline-none focus:border-[#ff4d00]"
                        />
                        <button onClick={saveCurrentQueue} className="w-full py-2 bg-[#ff4d00] text-[9px] font-bold uppercase text-white rounded-md hover:bg-[#e64500] transition-colors flex items-center justify-center gap-1">
                            <Save size={10} /> Save Current Queue
                        </button>
                        <label className="w-full py-2 bg-[#dcdcdc] text-[9px] font-bold uppercase text-gray-600 rounded-md hover:bg-[#d0d0d0] transition-colors flex items-center justify-center gap-1 cursor-pointer border border-gray-300">
                            <UploadCloud size={10} /> Import Playlist File
                            <input type="file" accept=".json,.tp7pl" className="hidden" onChange={handleImportPlaylist} />
                        </label>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto bg-[#f0f0f0] p-2">
                    {playlist.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-gray-400 gap-2 opacity-50 pointer-events-none">
                            <List size={24} />
                            <span className="text-[9px] font-bold uppercase">Empty Queue</span>
                        </div>
                    ) : (
                        <div className="flex flex-col gap-1">
                            {playlist.map((track, i) => {
                                const isMissing = !track.buffer;
                                return (
                                    <div key={track.id} onClick={() => isMissing ? handleMissingClick(i) : playTrack(track, i)} 
                                        className={`group relative p-3 rounded-lg flex items-center gap-3 cursor-pointer transition-all border ${isMissing ? 'bg-red-500/10 border-red-500/50 hover:bg-red-500/20' : currentTrackIndex === i ? 'bg-[#222] border-[#222] shadow-md' : 'bg-white border-gray-200 hover:border-gray-400'}`}
                                    >
                                        <div className={`w-1.5 h-1.5 rounded-full ${isMissing ? 'bg-red-500' : currentTrackIndex === i ? 'bg-[#ff4d00] animate-pulse' : 'bg-gray-300'}`} />
                                        <div className="flex-1 min-w-0">
                                            <div className={`text-[10px] font-bold truncate ${isMissing ? 'text-red-700' : currentTrackIndex === i ? 'text-white' : 'text-gray-700'}`}>{isMissing ? `MISSING: ${track.name}` : track.name}</div>
                                            <div className={`text-[9px] font-mono ${isMissing ? 'text-red-500/70' : currentTrackIndex === i ? 'text-gray-400' : 'text-gray-400'}`}>{isMissing ? 'Click to replace' : formatTime(track.buffer ? track.buffer.duration : 0)}</div>
                                        </div>
                                        {!isMissing && (
                                            <div className="opacity-0 group-hover:opacity-100 transition-opacity">
                                                <Play size={10} className={currentTrackIndex === i ? 'text-white' : 'text-gray-500'} fill="currentColor" />
                                            </div>
                                        )}
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </div>

                <div className="h-[200px] bg-[#dcdcdc] border-t border-gray-300 p-4 flex flex-col gap-4 shrink-0">
                    <div className="text-center text-[9px] font-bold text-gray-500 uppercase tracking-widest mb-1 pointer-events-none">Transition Mode</div>
                    
                    <div className="flex items-center justify-center">
                        <div className="relative">
                            <Knob 
                                label={TRANSITIONS[transitionType].label} 
                                value={transitionType} 
                                min={0} max={5} steps={6} 
                                onChange={(val) => { setTransitionType(val); playClickSound(600, 'high'); }} 
                                size={56} color="#333" 
                            />
                            <div className="absolute -bottom-4 w-full text-center text-[8px] font-mono text-gray-400 pointer-events-none">{TRANSITIONS[transitionType].desc}</div>
                        </div>
                    </div>

                    <div className="flex items-center justify-between gap-4 mt-2 px-2">
                        <div className="flex flex-col items-center">
                            <Knob label="FINE" value={fineTune} onChange={setFineTune} size={32} color="#888" />
                        </div>
                        
                        <div className="flex flex-col items-center gap-1 cursor-pointer group" onClick={() => { setIsShuffle(!isShuffle); playClickSound(700, 'high'); }}>
                            <div className={`w-8 h-8 rounded-full border border-gray-400 flex items-center justify-center bg-[#e0e0e0] shadow-sm active:scale-95 transition-all ${isShuffle ? 'border-gray-500' : ''}`}>
                                <Shuffle size={12} className={isShuffle ? 'text-gray-800' : 'text-gray-400'} />
                            </div>
                            <div className={`w-1 h-1 rounded-full transition-colors ${isShuffle ? 'bg-[#ff4d00] shadow-[0_0_5px_#ff4d00]' : 'bg-gray-300'}`} />
                        </div>

                        <div className="flex flex-col items-center">
                            <div className="w-8 h-8 rounded-full border border-gray-400 flex items-center justify-center bg-[#e0e0e0] shadow-sm active:bg-[#ff4d00] active:text-white transition-colors cursor-pointer" onClick={nextTrack}>
                                <FastForward size={14} />
                            </div>
                            <span className="text-[8px] font-bold text-gray-500 mt-1 uppercase pointer-events-none">Next</span>
                        </div>
                    </div>
                </div>

                <button 
                    onClick={(e) => { 
                        e.stopPropagation(); 
                        setIsLyricsModuleOpen(!isLyricsModuleOpen); 
                        playClickSound(900, 'high'); 
                    }} 
                    className="absolute right-0 top-1/2 -translate-y-1/2 w-8 h-24 bg-[#222] rounded-l-md flex items-center justify-center cursor-pointer hover:bg-[#333] z-[100] shadow-[-4px_0_8px_rgba(0,0,0,0.4)] border-l border-white/10 active:scale-95 transition-transform"
                >
                    {isLyricsModuleOpen ? <ChevronLeft color="white" size={16} /> : <ChevronRight color="white" size={16} />}
                </button>
            </div>
        </div>

        {/* --- HINGES 3 --- */}
        <div className={`flex flex-col justify-center gap-48 transition-all duration-700 overflow-hidden shrink-0 ${isLyricsModuleOpen ? 'w-8 opacity-100 mx-2' : 'w-0 opacity-0 mx-0'}`}>
             <div className="w-6 mx-auto h-6 bg-gradient-to-b from-gray-400 to-gray-600 rounded shadow-md border border-gray-500 flex items-center justify-center"><div className="w-1.5 h-1.5 bg-[#222] rounded-full" /></div>
             <div className="w-6 mx-auto h-6 bg-gradient-to-b from-gray-400 to-gray-600 rounded shadow-md border border-gray-500 flex items-center justify-center"><div className="w-1.5 h-1.5 bg-[#222] rounded-full" /></div>
        </div>

        {/* --- DEVICE 4: TP-L LYRICS --- */}
        <div className={`transition-all duration-700 ease-in-out overflow-hidden shrink-0 ${isLyricsModuleOpen ? 'w-[240px] opacity-100' : 'w-0 opacity-0'}`}>
            <div className={`relative w-[240px] h-[680px] bg-[#dcdcdc] rounded-[32px] shadow-[0_20px_60px_-10px_rgba(0,0,0,0.4),inset_0_0_0_1px_rgba(255,255,255,0.8)] border border-[#b0b0b0] flex flex-col overflow-hidden transition-transform duration-700 ${isLyricsModuleOpen ? 'scale-100' : 'scale-95'}`}>
                <div className="h-24 bg-[#e8e8e8] border-b border-gray-300 p-4 flex flex-col justify-between z-30 relative shrink-0">
                    <div className="flex justify-between items-center mb-1">
                        <span className="text-[10px] text-gray-500 font-bold tracking-widest pointer-events-none">TP-L LYRICS</span>
                        <div className="flex gap-2.5 items-center">
                            <Globe size={13} className={`cursor-pointer transition-all ${translationMode > 0 ? 'text-[#ff4d00]' : 'text-gray-400 hover:text-gray-600'}`} onClick={handleTranslationToggle} />
                            <ListMusic size={13} className={`cursor-pointer transition-all ${isLyricsMenuOpen ? 'text-[#ff4d00]' : 'text-gray-400 hover:text-gray-600'}`} onClick={() => setIsLyricsMenuOpen(!isLyricsMenuOpen)} />
                            <RefreshCcw size={13} className="text-gray-400 cursor-pointer hover:text-gray-600 active:rotate-180 transition-all duration-300" onClick={() => { if(fileName) fetchMetadataAndLyrics(fileName); playClickSound(600, 'high'); }} />
                        </div>
                    </div>
                    <div className="text-[9px] font-bold text-gray-400 uppercase tracking-wider text-center border border-gray-300 rounded py-1 flex items-center justify-center gap-1 bg-white/50 pointer-events-none">
                        {isTranslating ? (
                            <>Translating...</>
                        ) : lyricsLoading ? (
                            <>Fetching...</>
                        ) : lyrics.length > 0 && lyrics[0].time !== 0 ? (
                            <>SYNCED <span className="opacity-50">|</span> {translationMode === 1 ? 'EN MAIN' : translationMode === 2 ? 'EN DUAL' : 'ORIG'}</>
                        ) : (
                            <>No Lyrics</>
                        )}
                    </div>
                </div>

                <div className="flex-1 overflow-hidden relative">
                    {/* Search Menu Overlay */}
                    <div className={`absolute inset-0 bg-[#e8e8e8]/95 backdrop-blur-md z-20 flex flex-col p-2 transition-transform duration-300 ${isLyricsMenuOpen ? 'translate-y-0' : '-translate-y-full'}`}>
                        <div className="text-[10px] font-bold text-gray-500 uppercase tracking-widest text-center py-2 border-b border-gray-300/50 mb-2 shrink-0">Select Version</div>
                        <div className="flex-1 overflow-y-auto flex flex-col gap-1 pr-1">
                            {lyricResults.slice(0, visibleLyricsCount).map((res, i) => (
                                <div key={res.id || i} onClick={() => applySelectedLyric(res)} className="bg-white p-2 rounded-lg border border-gray-200 cursor-pointer hover:border-[#ff4d00] active:scale-95 transition-all shadow-sm">
                                    <div className="flex justify-between items-center mb-1">
                                        <span className="text-[10px] font-bold text-gray-800 truncate pr-2 flex-1">{res.trackName}</span>
                                        {res.syncedLyrics && <span className="text-[8px] font-bold bg-[#ff4d00]/10 text-[#ff4d00] px-1.5 py-0.5 rounded shrink-0">SYNC</span>}
                                    </div>
                                    <div className="text-[9px] text-gray-500 truncate flex justify-between">
                                        <span className="truncate">{res.artistName || "Unknown Artist"}</span>
                                        <span className="shrink-0 ml-2">{Math.floor(res.duration / 60)}:{(res.duration % 60).toString().padStart(2, '0')}</span>
                                    </div>
                                </div>
                            ))}
                            {visibleLyricsCount < lyricResults.length && (
                                <button onClick={() => setVisibleLyricsCount(prev => prev + 10)} className="w-full py-2.5 bg-[#dcdcdc] text-[9px] font-bold uppercase text-gray-600 rounded-lg mt-1 hover:bg-[#d0d0d0] transition-colors border border-gray-300">Load More</button>
                            )}
                            {lyricResults.length === 0 && !lyricsLoading && (
                                <div className="text-center text-[10px] text-gray-400 mt-4 font-bold pointer-events-none">No alternatives found</div>
                            )}
                        </div>
                    </div>

                    {/* Lyrics Display */}
                    <div className="absolute inset-0 overflow-y-auto bg-[#f0f0f0] p-4 flex flex-col gap-4 py-[60%]" ref={lyricsContainerRef}>
                        {lyrics.map((line, i) => (
                            <div key={i} className={`transition-all duration-300 text-center ${i === currentLyricIndex ? 'scale-110 opacity-100' : 'scale-100 opacity-30 blur-[0.5px]'}`}>
                                <p className={`text-[13px] font-bold leading-tight ${i === currentLyricIndex ? 'text-[#ff4d00]' : 'text-gray-600'}`}>
                                    {translationMode === 1 && translatedLyrics[i] ? translatedLyrics[i].text : line.text}
                                </p>
                                {translationMode === 2 && translatedLyrics[i] && translatedLyrics[i].text !== line.text && (
                                    <p className={`text-[9px] font-bold mt-1 tracking-wide ${i === currentLyricIndex ? 'text-gray-800' : 'text-gray-500'}`}>
                                        {translatedLyrics[i].text}
                                    </p>
                                )}
                            </div>
                        ))}
                        {lyrics.length === 0 && !lyricsLoading && (
                            <div className="text-center text-xs text-gray-400 font-bold uppercase opacity-50 mt-10 pointer-events-none">
                                Waiting for track...
                            </div>
                        )}
                    </div>
                    
                    {/* Gradient Masks */}
                    <div className="absolute top-0 left-0 right-0 h-16 bg-gradient-to-b from-[#f0f0f0] to-transparent pointer-events-none z-10" />
                    <div className="absolute bottom-0 left-0 right-0 h-16 bg-gradient-to-t from-[#f0f0f0] to-transparent pointer-events-none z-10" />
                </div>

                <div className="h-12 bg-[#dcdcdc] border-t border-gray-300 p-2 flex justify-center items-center shrink-0">
                    <div className="text-[8px] font-mono text-gray-400 font-bold tracking-widest pointer-events-none">LRCLIB / G-TRANS</div>
                </div>
            </div>
        </div>

        </div>

        {/* --- DEV MODE FEATURES --- */}
        {devSettings.wireframe && <style>{`* { outline: 1px solid rgba(255, 0, 0, 0.3) !important; }`}</style>}
        
        {devModeUnlocked && (
            <button 
                onClick={() => setIsDevMenuOpen(true)} 
                className={`fixed top-8 left-8 z-[500] bg-black/80 text-green-400 p-3 rounded-md shadow-lg border border-green-500/50 hover:bg-black hover:scale-105 font-mono text-xs flex items-center gap-2 transition-all duration-300 ${isZenMode ? 'opacity-0 pointer-events-none' : 'opacity-100 pointer-events-auto'}`}
            >
                <Terminal size={16} /> <span className="hidden md:inline font-bold tracking-wider">DEV_MODE</span>
            </button>
        )}
        
        {devSettings.debugOverlay && (
            <div ref={debugRef} className={`fixed top-24 left-8 z-[450] bg-black/80 text-green-400 p-4 rounded-md shadow-lg border border-green-500/30 font-mono text-[10px] md:text-xs whitespace-pre pointer-events-none transition-opacity ${isZenMode ? 'opacity-0' : 'opacity-100'}`}>
                Awaiting Engine Tick...
            </div>
        )}

        {isDevMenuOpen && (
            <div className="fixed inset-0 z-[600] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 pointer-events-auto">
                <div className="bg-[#111] border border-green-500/30 rounded-xl w-full max-w-md shadow-2xl overflow-hidden font-mono text-green-400 flex flex-col">
                    <div className="p-4 border-b border-green-500/20 flex justify-between items-center bg-black/50 shrink-0">
                        <div className="flex items-center gap-2 font-bold"><Bug size={18} /> EXPERIMENTAL FEATURES</div>
                        <button onClick={() => setIsDevMenuOpen(false)} className="text-green-600 hover:text-green-400 hover:scale-110 transition-transform"><X size={20}/></button>
                    </div>
                    <div className="p-6 flex flex-col gap-4 overflow-y-auto">
                        <label className="flex justify-between items-center cursor-pointer p-3 bg-black/30 rounded-lg hover:bg-black/50 border border-transparent hover:border-green-500/20 transition-all group">
                            <div className="flex items-center gap-3 text-sm"><LayoutTemplate size={16} className="text-green-600 group-hover:text-green-400"/> UI Wireframe Mode</div>
                            <input type="checkbox" checked={devSettings.wireframe} onChange={(e) => setDevSettings(p => ({...p, wireframe: e.target.checked}))} className="accent-green-500 w-4 h-4 cursor-pointer" />
                        </label>
                        <label className="flex justify-between items-center cursor-pointer p-3 bg-black/30 rounded-lg hover:bg-black/50 border border-transparent hover:border-green-500/20 transition-all group">
                            <div className="flex items-center gap-3 text-sm"><Terminal size={16} className="text-green-600 group-hover:text-green-400"/> Debug Overlay Data</div>
                            <input type="checkbox" checked={devSettings.debugOverlay} onChange={(e) => setDevSettings(p => ({...p, debugOverlay: e.target.checked}))} className="accent-green-500 w-4 h-4 cursor-pointer" />
                        </label>
                        <label className="flex justify-between items-center cursor-pointer p-3 bg-black/30 rounded-lg hover:bg-black/50 border border-transparent hover:border-blue-500/20 transition-all group">
                            <div className="flex items-center gap-3 text-sm"><FileAudio size={16} className="text-blue-600 group-hover:text-blue-400"/> Bypass Audio Effects</div>
                            <input type="checkbox" checked={devSettings.bypassEffects} onChange={(e) => setDevSettings(p => ({...p, bypassEffects: e.target.checked}))} className="accent-blue-500 w-4 h-4 cursor-pointer" />
                        </label>
                        <label className="flex justify-between items-center cursor-pointer p-3 bg-black/30 rounded-lg hover:bg-black/50 border border-transparent hover:border-purple-500/20 transition-all group">
                            <div className="flex items-center gap-3 text-sm"><Disc size={16} className="text-purple-600 group-hover:text-purple-400"/> Auto-DJ Scratching</div>
                            <input type="checkbox" checked={devSettings.autoScratch} onChange={(e) => setDevSettings(p => ({...p, autoScratch: e.target.checked}))} className="accent-purple-500 w-4 h-4 cursor-pointer" />
                        </label>
                        <label className="flex justify-between items-center cursor-pointer p-3 bg-black/30 rounded-lg hover:bg-black/50 border border-transparent hover:border-pink-500/20 transition-all group">
                            <div className="flex items-center gap-3 text-sm"><Activity size={16} className="text-pink-600 group-hover:text-pink-400"/> Psychedelic UI</div>
                            <input type="checkbox" checked={devSettings.psychedelicUI} onChange={(e) => setDevSettings(p => ({...p, psychedelicUI: e.target.checked}))} className="accent-pink-500 w-4 h-4 cursor-pointer" />
                        </label>
                        <label className="flex justify-between items-center cursor-pointer p-3 bg-black/30 rounded-lg hover:bg-black/50 border border-transparent hover:border-green-500/20 transition-all group">
                            <div className="flex items-center gap-3 text-sm"><Zap size={16} className="text-green-600 group-hover:text-green-400"/> Extreme Speed (-10x to 10x)</div>
                            <input type="checkbox" checked={devSettings.extremeSpeed} onChange={(e) => {
                                setDevSettings(p => ({...p, extremeSpeed: e.target.checked}));
                                if (!e.target.checked && Math.abs(playbackSpeed) > 2.5) setPlaybackSpeed(1.0);
                            }} className="accent-green-500 w-4 h-4 cursor-pointer" />
                        </label>
                        <label className="flex justify-between items-center cursor-pointer p-3 bg-black/30 rounded-lg hover:bg-black/50 border border-transparent hover:border-red-500/20 transition-all group">
                            <div className="flex items-center gap-3 text-sm text-red-400"><AlertTriangle size={16} className="text-red-500 group-hover:text-red-400"/> Force Engine Glitch</div>
                            <input type="checkbox" checked={devSettings.forceGlitch} onChange={(e) => setDevSettings(p => ({...p, forceGlitch: e.target.checked}))} className="accent-red-500 w-4 h-4 cursor-pointer" />
                        </label>
                        <button onClick={() => { localStorage.clear(); window.location.reload(); }} className="mt-4 p-3 bg-red-900/20 text-red-400 border border-red-900 hover:bg-red-900/40 rounded-lg transition-all w-full text-sm font-bold flex justify-center items-center gap-2 active:scale-95">
                            <Trash2 size={16} /> NUKE LOCAL STORAGE
                        </button>
                    </div>
                </div>
            </div>
        )}

      </div>
    </div>
  );
}
