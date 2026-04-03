import React, { useState, useEffect, useRef, useMemo } from 'react';
import { db } from '../firebase';
import { doc, onSnapshot, getDoc, collection, getDocs, setDoc, serverTimestamp, deleteDoc } from 'firebase/firestore';
import { auth } from '../firebase';
import { Sessao, Jogador, GameEvent, Config, GameEventType } from '../types';
import { Goal, Shield, AlertTriangle, Sparkles, Clock, Users, Trophy, Eye } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { motion, AnimatePresence } from 'motion/react';
import clsx from 'clsx';
import LiveRanking from './LiveRanking';

import { SYSTEM_NAME, SYSTEM_LOGO } from '../constants/system';

interface LiveBroadcastProps {
  groupId: string;
  date: string;
}

const EVENT_CONFIG: { [key in GameEventType]?: { label: string, icon: any, color: string, textColor: string, emoji: string } } = {
  goal: { label: 'Gol', icon: Goal, color: 'bg-green-600', textColor: 'text-white', emoji: '⚽' },
  save: { label: 'Defesa', icon: Shield, color: 'bg-emerald-800', textColor: 'text-white', emoji: '🧤' },
  yellow: { label: 'Amarelo', icon: AlertTriangle, color: 'bg-yellow-500', textColor: 'text-black', emoji: '🟨' },
  nutmeg: { label: 'Caneta', icon: Sparkles, color: 'bg-purple-600', textColor: 'text-white', emoji: '✨' },
  lob: { label: 'Chapéu', icon: Sparkles, color: 'bg-purple-900', textColor: 'text-white', emoji: '🎩' },
  own_goal: { label: 'Gol Contra', icon: Goal, color: 'bg-red-600', textColor: 'text-white', emoji: '🔴' },
  skill: { label: 'Jogada', icon: Sparkles, color: 'bg-pink-500', textColor: 'text-white', emoji: '⭐' },
  assist: { label: 'Assistência', icon: Trophy, color: 'bg-blue-500', textColor: 'text-white', emoji: '🎯' },
};

export default function LiveBroadcast({ groupId, date }: LiveBroadcastProps) {
  const [sessao, setSessao] = useState<Sessao | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const [jogadores, setJogadores] = useState<Jogador[]>([]);
  const [currentTime, setCurrentTime] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showGoalOverlay, setShowGoalOverlay] = useState<{ name: string, team: string } | null>(null);
  const lastEventIdRef = useRef<string | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Team Names Logic
  const teamNames = useMemo(() => {
    return {
      A: localStorage.getItem('ft_teamName_A') || 'TIME A',
      B: localStorage.getItem('ft_teamName_B') || 'TIME B',
      C: localStorage.getItem('ft_teamName_C') || 'TIME C',
    };
  }, []);

  const showToast = (message: string) => {
    const toast = document.createElement('div');
    toast.className = 'fixed bottom-20 left-1/2 -translate-x-1/2 bg-slate-900/80 backdrop-blur-md border border-white/10 text-white px-8 py-4 rounded-[2rem] font-black uppercase tracking-[0.2em] text-[10px] shadow-2xl z-[9999] animate-in slide-in-from-bottom-4 duration-300';
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => {
      toast.classList.add('animate-out', 'fade-out', 'slide-out-to-bottom-4');
      setTimeout(() => toast.remove(), 300);
    }, 2500);
  };

  const flashEvent = (type: string) => {
    const el = document.getElementById('eventFlash');
    if (!el) return;
    el.className = '';
    if (type === 'goal') el.classList.add('event-flash-goal');
    if (type === 'assist') el.classList.add('event-flash-assist');
    if (type === 'save') el.classList.add('event-flash-save');
    if (type === 'yellow') el.classList.add('event-flash-yellow');
    if (type === 'nutmeg') el.classList.add('event-flash-nutmeg');
    if (type === 'lob') el.classList.add('event-flash-lob');
    if (type === 'own_goal') el.classList.add('event-flash-own');
    if (type === 'skill') el.classList.add('event-flash-skill');
    
    requestAnimationFrame(() => {
      el.classList.add('show');
      setTimeout(() => {
        el.classList.remove('show');
        setTimeout(() => { el.className = ''; }, 250);
      }, 450);
    });
  };

  const triggerEventAnimation = (event: GameEvent) => {
    const player = playersDataRef.current.find(p => p.id === event.playerId);
    const target = event.targetPlayerId ? playersDataRef.current.find(p => p.id === event.targetPlayerId) : null;
    const type = event.type;
    const playerName = player?.name || '---';

    // 1. Flash
    flashEvent(type);

    // 2. Toast
    let msg = '';
    switch(type) {
      case 'goal': msg = `⚽ Gol — ${playerName}`; break;
      case 'assist': msg = `🎯 Assistência — ${playerName}`; break;
      case 'save': msg = `🧤 Defesa difícil — ${playerName}`; break;
      case 'yellow': msg = `🟨 Cartão amarelo — ${playerName}`; break;
      case 'nutmeg': msg = `✨ Caneta — ${playerName} em ${target?.name || 'alguém'}`; break;
      case 'lob': msg = `🎩 Chapéu — ${playerName} em ${target?.name || 'alguém'}`; break;
      case 'own_goal': msg = `🔴 Gol contra — ${playerName}`; break;
      case 'skill': msg = `⭐ Jogada bonita — ${playerName}`; break;
    }
    if (msg) showToast(msg);

    // 3. Special Goal Overlay
    if (type === 'goal') {
      const teamLabel = teamNames[event.team as keyof typeof teamNames] || `Time ${event.team}`;
      setShowGoalOverlay({ name: playerName, team: teamLabel });
      setTimeout(() => setShowGoalOverlay(null), 2500);
      
      // Shake
      document.body.classList.add('shake');
      setTimeout(() => document.body.classList.remove('shake'), 500);
    }
  };

  // Update document title and favicon
  useEffect(() => {
    if (config?.name) {
      document.title = `AO VIVO - ${config.name}`;
    }
    const favicon = document.getElementById('favicon') as HTMLLinkElement;
    if (favicon && config?.logoUrl) {
      favicon.href = config.logoUrl;
    }
  }, [config?.name, config?.logoUrl]);

  // Initial Data Fetch
  useEffect(() => {
    const fetchData = async () => {
      try {
        // Fetch Config
        const configDoc = await getDoc(doc(db, 'grupos', groupId, 'config', 'main'));
        if (configDoc.exists()) {
          setConfig(configDoc.data() as Config);
        }

        // Fetch Jogadores
        const playersSnap = await getDocs(collection(db, 'grupos', groupId, 'jogadores'));
        const playersData = playersSnap.docs.map(d => ({ id: d.id, ...d.data() } as Jogador));
        setJogadores(playersData);

        setLoading(false);
      } catch (error) {
        console.error("Error fetching broadcast data:", error);
        setLoading(false);
      }
    };

    fetchData();

    // Presence Tracking
    let presenceInterval: NodeJS.Timeout;
    if (auth.currentUser) {
      const presenceRef = doc(db, 'grupos', groupId, 'sessoes', date, 'presence', auth.currentUser.uid);
      
      const updatePresence = async () => {
        try {
          await setDoc(presenceRef, { 
            lastSeen: serverTimestamp(),
            email: auth.currentUser?.email || 'anonymous'
          });
        } catch (e) {
          console.error("Error updating presence:", e);
        }
      };

      updatePresence();
      presenceInterval = setInterval(updatePresence, 45000); // Heartbeat every 45s

      // Cleanup presence on unmount
      window.addEventListener('beforeunload', () => {
        deleteDoc(presenceRef);
      });
    }

    // Listen to Session
    const unsub = onSnapshot(doc(db, 'grupos', groupId, 'sessoes', date), (doc) => {
      if (doc.exists()) {
        const data = doc.data() as Sessao;
        setSessao(data);

        // Check for new event
        if (data.events && data.events.length > 0) {
          const latestEvent = data.events[0];
          if (latestEvent.id !== lastEventIdRef.current) {
            // Only trigger if it's not the first load (or if we have a previous ID)
            if (lastEventIdRef.current) {
              triggerEventAnimation(latestEvent);
            }
            lastEventIdRef.current = latestEvent.id;
          }
        }
      }
    });

    return () => {
      unsub();
      if (presenceInterval) clearInterval(presenceInterval);
      if (auth.currentUser) {
        const presenceRef = doc(db, 'grupos', groupId, 'sessoes', date, 'presence', auth.currentUser.uid);
        deleteDoc(presenceRef).catch(() => {});
      }
    };
  }, [groupId, date]);

  // Keep players ref updated for the snapshot callback
  const playersDataRef = useRef<Jogador[]>([]);
  useEffect(() => {
    playersDataRef.current = jogadores;
  }, [jogadores]);

  // Timer Logic
  useEffect(() => {
    if (sessao?.status === 'in_progress' && sessao.startTime) {
      const updateTimer = () => {
        const now = Date.now();
        const elapsed = (sessao.elapsedTime || 0) + (now - sessao.startTime!);
        setCurrentTime(elapsed);
      };
      updateTimer();
      timerRef.current = setInterval(updateTimer, 1000);
    } else {
      setCurrentTime(sessao?.elapsedTime || 0);
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [sessao?.status, sessao?.startTime, sessao?.elapsedTime]);

  const formatTime = (ms: number) => {
    const totalSeconds = Math.floor(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  const timelineEvents = useMemo(() => {
    return (sessao?.events || []).slice(0, 15);
  }, [sessao?.events]);

  const teamACount = useMemo(() => {
    if (!sessao?.teamSnapshot) return 0;
    return Object.values(sessao.teamSnapshot).filter(t => t === 'A').length;
  }, [sessao?.teamSnapshot]);

  const teamBCount = useMemo(() => {
    if (!sessao?.teamSnapshot) return 0;
    return Object.values(sessao.teamSnapshot).filter(t => t === 'B').length;
  }, [sessao?.teamSnapshot]);

  const teamCCount = useMemo(() => {
    if (!sessao?.teamSnapshot) return 0;
    return Object.values(sessao.teamSnapshot).filter(t => t === 'C').length;
  }, [sessao?.teamSnapshot]);

  if (loading) {
    return (
      <div className="fixed inset-0 bg-slate-950 flex items-center justify-center text-white">
        <div className="flex flex-col items-center gap-8">
            <div className="relative">
              <div className="w-24 h-24 border-4 border-primary/20 rounded-full animate-pulse" />
              <div className="absolute top-0 left-0 w-24 h-24 border-4 border-primary border-t-transparent rounded-full animate-spin" />
              <div className="absolute inset-0 flex items-center justify-center p-4">
                <img 
                  src={config?.logoUrl || SYSTEM_LOGO} 
                  alt="Logo" 
                  className="w-full h-full object-contain animate-in zoom-in duration-500" 
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    const target = e.target as HTMLImageElement;
                    if (target.src !== SYSTEM_LOGO) {
                      target.src = SYSTEM_LOGO;
                    }
                  }}
                />
              </div>
            </div>
          <div className="text-center space-y-2">
            <p className="font-black uppercase tracking-[0.4em] text-[10px] text-primary">Conectando ao Estádio</p>
            <p className="text-slate-500 text-[10px] font-bold uppercase tracking-[0.2em]">Transmissão em Tempo Real</p>
          </div>
        </div>
      </div>
    );
  }

  if (!sessao) {
    return (
      <div className="fixed inset-0 bg-slate-950 flex items-center justify-center text-white p-6 text-center">
        <div className="space-y-6 max-w-sm">
          <div className="w-20 h-20 bg-slate-900 rounded-[2rem] flex items-center justify-center mx-auto border border-white/5 shadow-2xl">
            <AlertTriangle className="text-amber-500" size={32} />
          </div>
          <h1 className="text-2xl font-black uppercase tracking-tight">Partida não encontrada</h1>
          <p className="text-slate-500 text-sm leading-relaxed">Verifique se a pelada já foi iniciada pelo organizador.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-slate-950 text-slate-200 flex flex-col overflow-hidden font-sans selection:bg-primary/30">
      {/* Event Flash Overlay */}
      <div id="eventFlash"></div>

      {/* Goal Overlay */}
      <AnimatePresence>
        {showGoalOverlay && (
          <motion.div 
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.5 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 backdrop-blur-xl"
          >
            <div className="text-center space-y-8">
              <motion.div 
                animate={{ rotate: [0, -10, 10, -10, 10, 0], scale: [1, 1.2, 1, 1.2, 1] }}
                transition={{ duration: 0.5, repeat: Infinity }}
                className="text-9xl drop-shadow-[0_0_50px_rgba(255,255,255,0.3)]"
              >
                ⚽
              </motion.div>
              <div className="space-y-2">
                <h2 className="text-8xl font-black text-amber-400 italic tracking-tighter uppercase drop-shadow-[0_0_40px_rgba(251,191,36,0.5)]">
                  GOOOOOLLL!!!
                </h2>
                <div className="h-1 w-32 bg-amber-400 mx-auto rounded-full" />
              </div>
              <div className="space-y-2">
                <p className="text-5xl font-black text-white uppercase tracking-tight">{showGoalOverlay.name}</p>
                <p className="text-xl font-bold text-slate-400 uppercase tracking-[0.3em]">{showGoalOverlay.team}</p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header */}
      <header className="bg-slate-900/80 backdrop-blur-md border-b border-white/5 p-6 flex items-center justify-between shadow-2xl z-10">
        <div className="flex items-center gap-5">
          <div className="relative">
            <img 
              src={config?.logoUrl || SYSTEM_LOGO} 
              alt="Logo" 
              className="w-12 h-12 object-contain" 
              referrerPolicy="no-referrer" 
              onError={(e) => {
                const target = e.target as HTMLImageElement;
                if (target.src !== SYSTEM_LOGO) {
                  target.src = SYSTEM_LOGO;
                }
              }}
            />
            <div className="absolute -bottom-1 -right-1 w-4 h-4 bg-emerald-500 rounded-full border-2 border-slate-900 shadow-sm" />
          </div>
          <div>
            <h1 className="text-lg font-black uppercase tracking-tight text-white leading-none mb-1">{config?.name || 'Futebol'}</h1>
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-[0.2em]">
              {format(new Date(date + 'T12:00:00'), "dd 'de' MMMM, yyyy", { locale: ptBR })}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          {sessao.viewerCount !== undefined && sessao.viewerCount > 0 && (
            <div className="flex items-center gap-2 bg-slate-800/50 border border-white/5 px-4 py-2 rounded-full">
              <Eye size={14} className="text-slate-400" />
              <span className="text-[10px] font-black text-slate-400 tabular-nums">
                {sessao.viewerCount} {sessao.viewerCount === 1 ? 'ESPECTADOR' : 'ESPECTADORES'}
              </span>
            </div>
          )}
          {sessao.status === 'in_progress' ? (
            <div className="flex items-center gap-3 bg-red-500/10 border border-red-500/20 px-4 py-2 rounded-full">
              <motion.div 
                animate={{ opacity: [1, 0.4, 1] }}
                transition={{ duration: 1.5, repeat: Infinity }}
                className="w-2.5 h-2.5 bg-red-500 rounded-full shadow-[0_0_10px_rgba(239,68,68,0.5)]"
              />
              <span className="text-[10px] font-black text-red-500 uppercase tracking-[0.2em]">AO VIVO</span>
            </div>
          ) : sessao.status === 'finished' ? (
            <div className="bg-slate-800/50 border border-white/5 px-4 py-2 rounded-full">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">FINALIZADO</span>
            </div>
          ) : (
            <div className="bg-amber-500/10 border border-amber-500/20 px-4 py-2 rounded-full">
              <span className="text-[10px] font-black text-amber-500 uppercase tracking-[0.2em]">PAUSADO</span>
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex flex-col lg:flex-row overflow-hidden relative">
        {/* Background Accents */}
        <div className="absolute top-1/4 left-1/4 w-[500px] h-[500px] bg-primary/5 blur-[120px] rounded-full pointer-events-none" />
        <div className="absolute bottom-1/4 right-1/4 w-[500px] h-[500px] bg-emerald-500/5 blur-[120px] rounded-full pointer-events-none" />

        {/* Scoreboard Area */}
        <div className="flex-1 flex flex-col items-center justify-center p-8 lg:p-16 space-y-16 relative z-10">
          {/* Timer */}
          <div className="flex flex-col items-center gap-4">
            <div className="flex items-center gap-3 text-slate-500 font-black uppercase tracking-[0.4em] text-[10px]">
              <Clock size={14} className="text-primary" />
              Cronômetro de Partida
            </div>
            <div className="text-9xl lg:text-[14rem] font-black tracking-tighter tabular-nums text-white drop-shadow-[0_0_60px_rgba(255,255,255,0.05)] leading-none" style={{ fontFamily: "'Outfit', sans-serif" }}>
              {formatTime(currentTime)}
            </div>
          </div>

          {/* Scoreboard */}
          <div className="w-full max-w-7xl flex items-center justify-between gap-8">
            {/* Team A */}
            <div className="flex-1 flex flex-col items-center gap-8">
              <div className="text-center space-y-2">
                <h2 className="text-3xl lg:text-5xl font-black uppercase italic text-yellow-400 tracking-tight" translate="no">{teamNames.A}</h2>
                <div className="flex items-center justify-center gap-2 bg-yellow-500/10 text-yellow-400/70 px-3 py-1 rounded-full font-bold text-[10px] uppercase tracking-widest">
                  <Users size={12} />
                  <span>{teamACount} Atletas</span>
                </div>
              </div>
              <motion.div 
                key={sessao.score.A}
                initial={{ scale: 1.5, color: '#fbbf24' }}
                animate={{ scale: 1, color: '#ffffff' }}
                className="text-[12rem] lg:text-[18rem] font-black leading-none drop-shadow-[0_0_40px_rgba(251,191,36,0.2)]"
              >
                {sessao.score.A}
              </motion.div>
            </div>

            <div className="text-5xl lg:text-7xl font-black text-slate-800 italic tracking-tighter select-none">VS</div>

            {/* Team B */}
            <div className="flex-1 flex flex-col items-center gap-8">
              <div className="text-center space-y-2">
                <h2 className="text-3xl lg:text-5xl font-black uppercase italic text-blue-400 tracking-tight" translate="no">{teamNames.B}</h2>
                <div className="flex items-center justify-center gap-2 bg-blue-500/10 text-blue-400/70 px-3 py-1 rounded-full font-bold text-[10px] uppercase tracking-widest">
                  <Users size={12} />
                  <span>{teamBCount} Atletas</span>
                </div>
              </div>
              <motion.div 
                key={sessao.score.B}
                initial={{ scale: 1.5, color: '#3b82f6' }}
                animate={{ scale: 1, color: '#ffffff' }}
                className="text-[12rem] lg:text-[18rem] font-black leading-none drop-shadow-[0_0_40px_rgba(59,130,246,0.2)]"
              >
                {sessao.score.B}
              </motion.div>
            </div>

            {/* Team C (Optional) */}
            {sessao.score.C !== undefined && (config?.teamsCount === 3 || sessao.score.C > 0) && (
              <>
                <div className="text-5xl lg:text-7xl font-black text-slate-800 italic tracking-tighter select-none">VS</div>
                <div className="flex-1 flex flex-col items-center gap-8">
                  <div className="text-center space-y-2">
                    <h2 className="text-3xl lg:text-5xl font-black uppercase italic text-green-400 tracking-tight">{teamNames.C}</h2>
                    <div className="flex items-center justify-center gap-2 bg-green-500/10 text-green-400/70 px-3 py-1 rounded-full font-bold text-[10px] uppercase tracking-widest">
                      <Users size={12} />
                      <span>{teamCCount} Atletas</span>
                    </div>
                  </div>
                  <motion.div 
                    key={sessao.score.C}
                    initial={{ scale: 1.5, color: '#10b981' }}
                    animate={{ scale: 1, color: '#ffffff' }}
                    className="text-[12rem] lg:text-[18rem] font-black leading-none drop-shadow-[0_0_40px_rgba(16,185,129,0.2)]"
                  >
                    {sessao.score.C}
                  </motion.div>
                </div>
              </>
            )}
          </div>

          {/* Live Ranking for Broadcast */}
          {sessao.events && sessao.events.length > 0 && (
            <div className="w-full max-w-7xl mt-12 animate-in fade-in slide-in-from-bottom-12 duration-1000">
              <LiveRanking 
                events={sessao.events} 
                jogadores={jogadores} 
                isBroadcast={true}
              />
            </div>
          )}
        </div>

        {/* Timeline Sidebar */}
        <aside className="w-full lg:w-[450px] bg-slate-900/50 backdrop-blur-md border-t lg:border-t-0 lg:border-l border-white/5 flex flex-col overflow-hidden shadow-2xl">
          <div className="p-6 border-b border-white/5 flex items-center justify-between bg-slate-950/30">
            <h3 className="text-[10px] font-black uppercase tracking-[0.3em] text-slate-500 flex items-center gap-3">
              <div className="p-1.5 bg-primary/20 rounded-lg text-primary">
                <Clock size={14} />
              </div>
              Timeline da Partida
            </h3>
            <div className="flex items-center gap-2 px-3 py-1 bg-emerald-500/10 rounded-full">
              <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
              <span className="text-[10px] font-black text-emerald-500 uppercase tracking-widest">
                Real-Time
              </span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-4 custom-scrollbar">
            <AnimatePresence initial={false}>
              {timelineEvents.map((event, index) => {
                const config = EVENT_CONFIG[event.type];
                const player = jogadores.find(p => p.id === event.playerId);
                const target = event.targetPlayerId ? jogadores.find(p => p.id === event.targetPlayerId) : null;
                if (!config) return null;

                const isNew = index === 0 && lastEventIdRef.current === event.id;

                return (
                  <motion.div 
                    key={event.id}
                    initial={{ opacity: 0, x: 30 }}
                    animate={{ opacity: 1, x: 0 }}
                    className={clsx(
                      "bg-white/5 border border-white/5 p-4 rounded-[1.5rem] flex items-center gap-5 hover:bg-white/10 transition-all group relative overflow-hidden",
                      isNew && "ring-2 ring-primary/50 shadow-[0_0_20px_rgba(59,130,246,0.3)]"
                    )}
                  >
                    {isNew && (
                      <div className="absolute inset-0 bg-primary/5 animate-pulse pointer-events-none" />
                    )}
                    <div className={clsx(
                      "w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 text-2xl shadow-lg transform group-hover:scale-110 transition-transform",
                      config.color,
                      config.textColor
                    )}>
                      {config.emoji}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-3 mb-1">
                        <span className="text-xs font-black uppercase tracking-tight text-white truncate">
                          {player?.name || '---'}
                        </span>
                        <span className="text-[10px] font-black text-slate-500 bg-slate-800/50 px-2 py-1 rounded-lg shrink-0 tabular-nums">
                          {event.minute}'
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={clsx(
                          "text-[10px] font-black uppercase tracking-widest",
                          event.team === 'A' ? 'text-yellow-400' : 
                          event.team === 'B' ? 'text-blue-400' : 'text-green-400'
                        )}>
                          {config.label}
                        </span>
                        {target && (
                          <>
                            <div className="w-1 h-1 bg-slate-700 rounded-full" />
                            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest truncate">
                              em {target.name}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>

            {timelineEvents.length === 0 && (
              <div className="flex flex-col items-center justify-center py-32 text-center space-y-6 opacity-20">
                <div className="w-20 h-20 bg-slate-800 rounded-[2.5rem] flex items-center justify-center">
                  <Clock size={40} />
                </div>
                <p className="text-[10px] font-black uppercase tracking-[0.3em]">Aguardando lances...</p>
              </div>
            )}
          </div>
        </aside>
      </main>

      {/* Footer */}
      <footer className="bg-slate-900/80 backdrop-blur-md border-t border-white/5 p-4 flex items-center justify-between px-8 z-10">
        <div className="flex items-center gap-3">
          <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.5)]" />
          <span className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">
            Sinal de Transmissão Estável — {config?.name || 'Futebol'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-bold text-slate-700 uppercase tracking-[0.2em]">
            Powered by
          </span>
          <span className="text-[10px] font-black text-slate-500 uppercase tracking-[0.2em]">
            {SYSTEM_NAME}
          </span>
        </div>
      </footer>

      <style dangerouslySetInnerHTML={{ __html: `
        @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@900&display=swap');

        .custom-scrollbar::-webkit-scrollbar {
          width: 5px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(255,255,255,0.05);
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(255,255,255,0.1);
        }

        #eventFlash {
          position: fixed;
          inset: 0;
          pointer-events: none;
          z-index: 9998;
          opacity: 0;
          transition: opacity .4s cubic-bezier(0.4, 0, 0.2, 1);
        }
        #eventFlash.show {
          opacity: 1;
        }

        .event-flash-goal    { background: radial-gradient(circle at center, rgba(251,191,36,0.15), transparent 70%); }
        .event-flash-assist  { background: radial-gradient(circle at center, rgba(59,130,246,0.12), transparent 70%); }
        .event-flash-save    { background: radial-gradient(circle at center, rgba(16,185,129,0.12), transparent 70%); }
        .event-flash-yellow  { background: radial-gradient(circle at center, rgba(250,204,21,0.15), transparent 70%); }
        .event-flash-nutmeg  { background: radial-gradient(circle at center, rgba(168,85,247,0.12), transparent 70%); }
        .event-flash-lob     { background: radial-gradient(circle at center, rgba(139,92,246,0.12), transparent 70%); }
        .event-flash-own     { background: radial-gradient(circle at center, rgba(239,68,68,0.15), transparent 70%); }
        .event-flash-skill   { background: radial-gradient(circle at center, rgba(236,72,153,0.12), transparent 70%); }

        .shake {
          animation: shake 0.6s cubic-bezier(.36,.07,.19,.97) both;
        }

        @keyframes shake {
          10%, 90% { transform: translate3d(-2px, 0, 0); }
          20%, 80% { transform: translate3d(4px, 0, 0); }
          30%, 50%, 70% { transform: translate3d(-6px, 0, 0); }
          40%, 60% { transform: translate3d(6px, 0, 0); }
        }
      `}} />
    </div>
  );
}
