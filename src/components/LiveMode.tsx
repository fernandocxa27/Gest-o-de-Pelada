import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { db, handleFirestoreError } from '../firebase';
import { doc, updateDoc, setDoc, collection, addDoc, writeBatch, query, where, getDocs, serverTimestamp, deleteDoc, getCountFromServer } from 'firebase/firestore';
import { auth } from '../firebase';
import { Sessao, Jogador, Team, GameEvent, GameEventType, LedgerEntry } from '../types';
import { SYSTEM_LOGO } from '../constants/system';
import { 
  Play, Pause, Square, Goal, Handshake, Shield, AlertTriangle, 
  Sparkles, Trash2, Edit2, Clock, User, ChevronDown, ChevronUp,
  History as HistoryIcon, Zap, X, Search, Share2, Plus, Copy, Eye, RotateCcw
} from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import clsx from 'clsx';
import LiveRanking from './LiveRanking';

interface LiveModeProps {
  date: string;
  onClose: () => void;
}

const EVENT_CONFIG: { [key in GameEventType]?: { label: string, icon: string, color: string, textColor: string } } = {
  goal: { label: 'Gol', icon: '⚽', color: 'bg-gradient-to-br from-green-500 to-green-700', textColor: 'text-white' },
  save: { label: 'Defesa', icon: '🧤', color: 'bg-gradient-to-br from-emerald-700 to-emerald-900', textColor: 'text-white' },
  yellow: { label: 'Amarelo', icon: '🟨', color: 'bg-gradient-to-br from-yellow-400 to-amber-500', textColor: 'text-black' },
  nutmeg: { label: 'Caneta', icon: '🖋️', color: 'bg-gradient-to-br from-purple-500 to-purple-700', textColor: 'text-white' },
  lob: { label: 'Chapéu', icon: '🎩', color: 'bg-gradient-to-br from-indigo-700 to-indigo-900', textColor: 'text-white' },
  own_goal: { label: 'Gol Contra', icon: '🤡', color: 'bg-gradient-to-br from-red-500 to-red-700', textColor: 'text-white' },
  skill: { label: 'Jogada', icon: '✨', color: 'bg-gradient-to-br from-pink-500 to-pink-700', textColor: 'text-white' },
};

const sanitizeEventPayload = (eventObj: any) => {
  if (eventObj === null || typeof eventObj !== 'object') return eventObj;
  
  const clean: any = {};
  Object.entries(eventObj).forEach(([key, value]) => {
    if (value !== undefined) {
      if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
        clean[key] = sanitizeEventPayload(value);
      } else if (Array.isArray(value)) {
        clean[key] = value.map(sanitizeEventPayload);
      } else {
        clean[key] = value;
      }
    }
  });
  return clean;
};

export default function LiveMode({ date, onClose }: LiveModeProps) {
  const { sessoes, jogadores, groupId, config, user, userRole, addAuditLog } = useApp();
  const sessao = sessoes[date];
  const [currentTime, setCurrentTime] = useState(0);
  const [activeAction, setActiveAction] = useState<GameEventType | null>(null);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>('');
  const [targetPlayerId, setTargetPlayerId] = useState<string>('');
  const [assistPlayerId, setAssistPlayerId] = useState<string>('');
  const [isSavingStats, setIsSavingStats] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [showFinishConfirm, setShowFinishConfirm] = useState(false);
  const [showReopenConfirm, setShowReopenConfirm] = useState(false);
  const [editMinute, setEditMinute] = useState<number>(0);
  const [editType, setEditType] = useState<GameEventType>('goal');
  const [editPlayerId, setEditPlayerId] = useState<string>('');
  const [editTargetId, setEditTargetId] = useState<string>('');
  const [eventToDeleteId, setEventToDeleteId] = useState<string | null>(null);
  const [customMinute, setCustomMinute] = useState<number | null>(null);
  const [showBroadcastModal, setShowBroadcastModal] = useState(false);
  
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const nextSectionRef = useRef<HTMLDivElement>(null);

  const canManage = userRole === 'admin' || userRole === 'treasurer';

  const isFinished = useMemo(() => {
    if (!sessao) return false;
    
    // 1. Explicitly finished
    if (sessao.status === 'finished') return true;
    
    // 2. If it's live or in progress, it's NOT finished
    if (sessao.live === true || sessao.status === 'in_progress') return false;

    // 3. Date check (Past dates are finished unless live)
    const localToday = format(new Date(), 'yyyy-MM-dd');
    if (date < localToday) return true;

    // 4. Current day logic
    // If it has a score and live is explicitly false (set by handleFinish or handleReopen)
    // We only show as finished if status is NOT 'waiting' (which is set by handleReopen)
    const hasScore = (Number(sessao.score?.A) || 0) > 0 || 
                     (Number(sessao.score?.B) || 0) > 0 || 
                     (Number(sessao.score?.C) || 0) > 0;
    const hasEvents = (sessao.events?.length || 0) > 0;
    
    if ((hasScore || hasEvents) && sessao.live === false && sessao.status !== 'waiting') {
      return true;
    }

    return false;
  }, [sessao, date]);

  // Auto-scroll to next section when player is selected
  useEffect(() => {
    if (selectedPlayerId && nextSectionRef.current && scrollContainerRef.current) {
      setTimeout(() => {
        nextSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
    }
  }, [selectedPlayerId]);

  // Presence Tracking
  useEffect(() => {
    if (!groupId || !date || !user?.uid) return;

    const presenceRef = doc(db, 'grupos', groupId, 'sessoes', date, 'presence', user.uid);
    
    const updatePresence = async () => {
      try {
        await setDoc(presenceRef, { 
          lastSeen: serverTimestamp(),
          email: user.email || 'anonymous',
          role: userRole
        });
      } catch (e) {
        console.error("Error updating presence:", e);
      }
    };

    updatePresence();
    const presenceInterval = setInterval(updatePresence, 45000);

    // Cleanup presence on unmount
    const handleUnload = () => {
      deleteDoc(presenceRef);
    };
    window.addEventListener('beforeunload', handleUnload);

    return () => {
      clearInterval(presenceInterval);
      window.removeEventListener('beforeunload', handleUnload);
      deleteDoc(presenceRef).catch(() => {});
    };
  }, [groupId, date, user?.uid]);

  // Viewer Counting (Admin only)
  useEffect(() => {
    if (!groupId || !date || !canManage || sessao?.status !== 'in_progress') return;

    const countViewers = async () => {
      try {
        const presenceColl = collection(db, 'grupos', groupId, 'sessoes', date, 'presence');
        // Count all active sessions in the last 2 minutes
        const q = query(presenceColl, where('lastSeen', '>=', new Date(Date.now() - 120000)));
        const snapshot = await getCountFromServer(q);
        const count = snapshot.data().count;

        // Update session doc with count
        await updateDoc(doc(db, 'grupos', groupId, 'sessoes', date), {
          viewerCount: count,
          viewerCountUpdatedAt: serverTimestamp()
        });
      } catch (e) {
        console.error("Error counting viewers:", e);
      }
    };

    const countInterval = setInterval(countViewers, 60000); // Count every 1 minute
    countViewers(); // Initial count

    return () => clearInterval(countInterval);
  }, [groupId, date, canManage, sessao?.status]);

  const copyBroadcastLink = () => {
    setShowBroadcastModal(true);
  };

  const broadcastUrl = `${window.location.origin}?transmit=${groupId}&date=${date}`;
  const broadcastMessage = `⚽ *ACOMPANHE AO VIVO!*

Você foi convidado para assistir a partida de *${config?.name || 'Futebol'}* em tempo real! 

Confira gols, estatísticas e lances agora mesmo:
🔗 ${broadcastUrl}`;

  const handleCopyBroadcast = () => {
    navigator.clipboard.writeText(broadcastMessage);
    if (typeof (window as any).showToast === 'function') {
      (window as any).showToast("✅ Convite copiado com sucesso!");
    }
    setShowBroadcastModal(false);
  };

  const presentPlayers = jogadores.filter(p => p.present);
  const teamsCount = config.teamsCount || 3;

  const teamNames = useMemo(() => {
    return {
      A: config?.teamNameA || localStorage.getItem('ft_teamName_A') || 'TIME A',
      B: config?.teamNameB || localStorage.getItem('ft_teamName_B') || 'TIME B',
      C: config?.teamNameC || localStorage.getItem('ft_teamName_C') || 'TIME C',
    };
  }, [config]);

  useEffect(() => {
    // Define global animation functions
    (window as any).showToast = (message: string) => {
      const t = document.getElementById('eventToast');
      if (t) {
        t.textContent = message;
        t.classList.add('show');
        setTimeout(() => t.classList.remove('show'), 2000);
      }
    };

    (window as any).flashEvent = (type: string) => {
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

    (window as any).triggerGoalAnimation = (playerName: string, teamName: string) => {
      const overlay = document.getElementById('golOverlay');
      const nameEl = document.getElementById('golPlayerName');
      const teamEl = document.getElementById('golTeamName');
      const emojiEl = document.getElementById('golEmoji');
      const textEl = document.getElementById('golText');

      if (overlay && nameEl && teamEl && emojiEl && textEl) {
        nameEl.textContent = playerName;
        teamEl.textContent = teamName;

        overlay.style.display = 'flex';
        overlay.style.opacity = '1';
        
        // Reset transforms for pop effect
        emojiEl.style.transform = 'scale(0)';
        textEl.style.transform = 'scale(0)';
        nameEl.style.opacity = '0';
        teamEl.style.opacity = '0';

        // Trigger pop effect
        setTimeout(() => {
          emojiEl.style.transform = 'scale(1)';
          textEl.style.transform = 'scale(1)';
          nameEl.style.opacity = '1';
          teamEl.style.opacity = '1';
        }, 50);

        setTimeout(() => {
          overlay.style.transition = 'opacity 0.5s ease';
          overlay.style.opacity = '0';
          setTimeout(() => {
            overlay.style.display = 'none';
            overlay.style.opacity = '1';
            overlay.style.transition = 'none';
          }, 500);
        }, 2500);

        // shake
        document.body.classList.add('shake');
        setTimeout(() => document.body.classList.remove('shake'), 500);
      }
    };

    return () => {
      delete (window as any).showToast;
      delete (window as any).triggerGoalAnimation;
    };
  }, []);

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

  const getMinute = () => Math.floor(currentTime / 60000) + 1;

  const areStatsDirty = () => {
    if (!sessao?.statsConfirmedAt) return true;
    if (!sessao.events || sessao.events.length === 0) return false;
    
    const confirmedTime = new Date(sessao.statsConfirmedAt).getTime();
    return sessao.events.some(ev => ev.createdAt > confirmedTime);
  };

  const getPlayerTeam = (p: Jogador, sessaoObj?: Sessao) => {
    // 1. Check snapshot first (it's the "locked" team for the session)
    if (sessaoObj?.teamSnapshot?.[p.id]) return sessaoObj.teamSnapshot[p.id];
    
    // 2. Fallback to position-based logic (Normalized 0-1000 system)
    if (p.y !== null && p.y !== undefined) {
      // Team C boundary is approx 667/1000 (right 1/3)
      if (config.teamsCount === 3 && p.x !== null && p.x !== undefined && p.x > 667) {
        return 'C';
      }
      // Middle is 500. We add an offset to account for player icon height.
      // Since the icon is approx 44px and typical field height is 600px, 
      // an offset of 40-45 units (4-4.5%) is more accurate than 30.
      const playerCenterY = p.y + 42;
      return playerCenterY < 500 ? 'A' : 'B';
    }
    
    // 3. Último recurso: time salvo no jogador ou reserva
    return p.team || 'bench';
  };

  const calculateLiveStats = (currentEvents: GameEvent[]) => {
    const stats: { [playerId: string]: { goals: number, assists: number, saves: number, yellowCards: number, dribbles: number, rating: number, comment: string } } = {};
    const teamSnapshot: { [playerId: string]: Team } = { ...(sessao?.teamSnapshot || {}) };

    // Initialize with current presence and teams
    presentPlayers.forEach(p => {
      const existing = sessao?.stats?.[p.id] || { goals: 0, assists: 0, saves: 0, yellowCards: 0, dribbles: 0, rating: 0, comment: '' };
      stats[p.id] = { 
        goals: 0, 
        assists: 0, 
        saves: 0,
        yellowCards: 0,
        dribbles: 0,
        rating: existing.rating || 0, 
        comment: existing.comment || '' 
      };
      // Se não houver no snapshot, usa a lógica de posição
      if (!teamSnapshot[p.id]) {
        teamSnapshot[p.id] = getPlayerTeam(p, sessao);
      }
    });

    // Aggregate from events
    currentEvents.forEach(ev => {
      if (ev.playerId && stats[ev.playerId]) {
        if (ev.type === 'goal') {
          stats[ev.playerId].goals = (stats[ev.playerId].goals || 0) + 1;
        }
        if (ev.type === 'assist') {
          stats[ev.playerId].assists = (stats[ev.playerId].assists || 0) + 1;
        }
        if (ev.type === 'save') {
          stats[ev.playerId].saves = (stats[ev.playerId].saves || 0) + 1;
        }
        if (ev.type === 'yellow') {
          stats[ev.playerId].yellowCards = (stats[ev.playerId].yellowCards || 0) + 1;
        }
        if (ev.type === 'nutmeg' || ev.type === 'lob' || ev.type === 'skill') {
          stats[ev.playerId].dribbles = (stats[ev.playerId].dribbles || 0) + 1;
        }
      }
    });

    return { stats, teamSnapshot };
  };

  const handleSaveStats = async (customEvents?: GameEvent[] | React.MouseEvent) => {
    if (!groupId || !sessao || !user) return;
    setIsSavingStats(true);
    
    const eventsToUse = Array.isArray(customEvents) ? customEvents : (sessao.events || []);
    const { stats, teamSnapshot } = calculateLiveStats(eventsToUse);

    try {
      const updates = sanitizeEventPayload({
        stats,
        teamSnapshot,
        statsConfirmedAt: new Date().toISOString(),
        statsConfirmedBy: user.uid
      });
      await updateDoc(doc(db, 'grupos', groupId, 'sessoes', date), updates);
      if (!Array.isArray(customEvents)) {
        (window as any).showToast("✅ Estatísticas sincronizadas com o ranking!");
      }
    } catch (e) {
      handleFirestoreError(e, 'update', 'sessoes');
    } finally {
      setIsSavingStats(false);
    }
  };

  const handleStart = async () => {
    if (!groupId) return;
    const teamSnapshot: { [pid: string]: Team } = {};
    presentPlayers.forEach(p => {
      // Determine team from position Y (Superior vs Inferior)
      teamSnapshot[p.id] = getPlayerTeam(p);
    });

    // Charge avulsos if it's the first start or if new avulsos are present
    try {
      const q = query(
        collection(db, 'grupos', groupId, 'ledger'), 
        where('sessionRef', '==', date),
        where('category', '==', 'avulso'),
        where('kind', '==', 'charge')
      );
      const snapshot = await getDocs(q);
      const existingPlayerIds = snapshot.docs.map(doc => doc.data().playerId);
      
      const avulsosToCharge = presentPlayers.filter(p => 
        p.billingType === 'avulso' && !existingPlayerIds.includes(p.id)
      );

      if (avulsosToCharge.length > 0) {
        const batch = writeBatch(db);
        const amount = config?.feeSingle || 15;
        avulsosToCharge.forEach(p => {
          const newDoc = doc(collection(db, 'grupos', groupId, 'ledger'));
          batch.set(newDoc, {
            kind: 'charge',
            category: 'avulso',
            playerId: p.id,
            amount: amount,
            date: date,
            note: `Presença Avulso - ${date}`,
            refId: null,
            sessionRef: date,
            monthRef: date.substring(0, 7)
          });
        });
        await batch.commit();
        await addAuditLog('financial_entry', `Gerou cobrança automática para ${avulsosToCharge.length} jogadores avulsos`);
      }
    } catch (e) {
      console.error("Error charging avulsos:", e);
    }

    try {
      const updates = sanitizeEventPayload({
        status: 'in_progress',
        startTime: Date.now(),
        live: true,
        teamSnapshot
      });
      await updateDoc(doc(db, 'grupos', groupId, 'sessoes', date), updates);
    } catch (e) {
      const initialData = sanitizeEventPayload({
        date,
        status: 'in_progress',
        startTime: Date.now(),
        live: true,
        score: { A: 0, B: 0, C: 0 },
        attendance: presentPlayers.reduce((acc, p) => ({ ...acc, [p.id]: true }), {}),
        teamSnapshot,
        stats: {}
      });
      await setDoc(doc(db, 'grupos', groupId, 'sessoes', date), initialData);
    }
  };

  const handlePause = async () => {
    if (!groupId || !sessao?.startTime) return;
    const newElapsed = (sessao.elapsedTime || 0) + (Date.now() - sessao.startTime);
    const updates = sanitizeEventPayload({
      status: 'waiting',
      startTime: null,
      elapsedTime: newElapsed
    });
    await updateDoc(doc(db, 'grupos', groupId, 'sessoes', date), updates);
  };

  const handleFinish = async () => {
    if (!groupId) return;
    
    let finalElapsed = sessao?.elapsedTime || 0;
    if (sessao?.status === 'in_progress' && sessao.startTime) {
      finalElapsed += (Date.now() - sessao.startTime);
    }
    
    try {
      const updates = sanitizeEventPayload({
        status: 'finished',
        startTime: null,
        elapsedTime: finalElapsed,
        live: false,
        endedAt: new Date().toISOString()
      });
      await updateDoc(doc(db, 'grupos', groupId, 'sessoes', date), updates);
      setShowFinishConfirm(false);
      
      // Auto-save stats when finishing to update ranking
      await handleSaveStats();
    } catch (e) {
      handleFirestoreError(e, 'update', 'sessoes');
    }
  };

  const handleReopen = async () => {
    if (!groupId || !sessao) return;
    
    try {
      const updates = sanitizeEventPayload({
        status: 'waiting',
        live: true,
        endedAt: null
      });
      await updateDoc(doc(db, 'grupos', groupId, 'sessoes', date), updates);
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast("🔓 Partida reaberta!");
      }
      setShowReopenConfirm(false);
    } catch (e) {
      handleFirestoreError(e, 'update', 'sessoes');
    }
  };

  const saveEvent = async () => {
    if (!groupId || !sessao || !activeAction) return;
    if (!selectedPlayerId) {
      toast.error('Selecione o jogador!');
      return;
    }

    const player = jogadores.find(p => p.id === selectedPlayerId);
    const playerTeam = getPlayerTeam(player!, sessao);
    const minute = customMinute !== null ? customMinute : getMinute();
    const now = Date.now();
    
    const events = sessao.events || [];
    const newEvents = [...events];
    const updates: any = {};

    // Main event
    const mainEvent: GameEvent = sanitizeEventPayload({
      id: Math.random().toString(36).substring(2, 9),
      type: activeAction,
      playerId: selectedPlayerId,
      team: playerTeam,
      minute,
      createdAt: now
    });

    if (activeAction === 'nutmeg' || activeAction === 'lob' || activeAction === 'skill') {
      if (!targetPlayerId) {
        toast.error('Selecione quem sofreu a jogada!');
        return;
      }
      if (selectedPlayerId === targetPlayerId) {
        toast.error('O jogador não pode fazer isso em si mesmo!');
        return;
      }
      mainEvent.targetPlayerId = targetPlayerId;
    }

    newEvents.unshift(mainEvent);

    // Trigger light animation for all events
    (window as any).flashEvent(activeAction);

    // Handle Goal + Assist
    if (activeAction === 'goal') {
      updates[`score.${playerTeam}`] = (sessao.score[playerTeam as keyof typeof sessao.score] || 0) + 1;
      
      // Trigger animations
      const teamLabel = teamNames[playerTeam as keyof typeof teamNames] || `Time ${playerTeam}`;
      (window as any).triggerGoalAnimation(player?.name || 'Jogador', teamLabel);
      (window as any).showToast(`⚽ Gol — ${player?.name || 'Jogador'} (${teamLabel})`);
      
      // Flash scoreboard
      const scoreEl = document.getElementById(`score-${playerTeam}`);
      if (scoreEl) {
        scoreEl.classList.add('flash');
        setTimeout(() => scoreEl.classList.remove('flash'), 1000);
      }

      if (assistPlayerId) {
        const assistPlayer = jogadores.find(p => p.id === assistPlayerId);
        const assistTeam = getPlayerTeam(assistPlayer!, sessao);
        const assistEvent: GameEvent = sanitizeEventPayload({
          id: Math.random().toString(36).substring(2, 9),
          type: 'assist',
          playerId: assistPlayerId,
          team: assistTeam,
          minute,
          createdAt: now + 1 // Slightly after goal
        });
        newEvents.unshift(assistEvent);
        (window as any).flashEvent('assist');
      }
    }

    // Handle Own Goal
    if (activeAction === 'own_goal') {
      const otherTeam = playerTeam === 'A' ? 'B' : 'A';
      updates[`score.${otherTeam}`] = (sessao.score[otherTeam as keyof typeof sessao.score] || 0) + 1;
      
      const teamLabel = teamNames[otherTeam as keyof typeof teamNames] || `Time ${otherTeam}`;
      (window as any).showToast(`🔴 Gol contra — ${player?.name || 'Jogador'}`);
      
      // Flash scoreboard
      const scoreEl = document.getElementById(`score-${otherTeam}`);
      if (scoreEl) {
        scoreEl.classList.add('flash');
        setTimeout(() => scoreEl.classList.remove('flash'), 1000);
      }
    }

    // Other events toasts
    if (activeAction === 'save') {
      (window as any).showToast(`🧤 Defesa difícil — ${player.name}`);
    } else if (activeAction === 'yellow') {
      (window as any).showToast(`🟨 Cartão amarelo — ${player.name}`);
    } else if (activeAction === 'nutmeg') {
      const target = jogadores.find(p => p.id === targetPlayerId);
      (window as any).showToast(`✨ Caneta — ${player.name} em ${target?.name || 'alguém'}`);
    } else if (activeAction === 'lob') {
      const target = jogadores.find(p => p.id === targetPlayerId);
      (window as any).showToast(`🎩 Chapéu — ${player.name} em ${target?.name || 'alguém'}`);
    } else if (activeAction === 'skill') {
      (window as any).showToast(`⭐ Jogada bonita — ${player.name}`);
    }

    updates.events = newEvents.map(sanitizeEventPayload);

    // Auto-sync stats and snapshot
    const { stats, teamSnapshot } = calculateLiveStats(updates.events);
    updates.stats = stats;
    updates.teamSnapshot = teamSnapshot;
    updates.statsConfirmedAt = new Date().toISOString();
    updates.statsConfirmedBy = user?.uid;

    try {
      const sanitizedUpdates = sanitizeEventPayload(updates);
      await updateDoc(doc(db, 'grupos', groupId, 'sessoes', date), sanitizedUpdates);
      resetModal();
    } catch (e) {
      handleFirestoreError(e, 'update', 'sessoes');
    }
  };

  const resetModal = () => {
    setActiveAction(null);
    setSelectedPlayerId('');
    setTargetPlayerId('');
    setAssistPlayerId('');
    setSearchQuery('');
    setCustomMinute(null);
  };

  const deleteEvent = async () => {
    if (!groupId || !sessao || !eventToDeleteId) return;
    
    const eventId = eventToDeleteId;
    const event = sessao.events?.find(e => e.id === eventId);
    if (!event) {
      setEventToDeleteId(null);
      return;
    }

    const newEvents = (sessao.events?.filter(e => e.id !== eventId) || []).map(sanitizeEventPayload);
    const updates: any = { events: newEvents };

    // Revert score if it was a goal
    if (event.type === 'goal' && event.team) {
      updates[`score.${event.team}`] = Math.max(0, (sessao.score[event.team as keyof typeof sessao.score] || 0) - 1);
    } else if (event.type === 'own_goal' && event.team) {
      const otherTeam = event.team === 'A' ? 'B' : 'A';
      updates[`score.${otherTeam}`] = Math.max(0, (sessao.score[otherTeam as keyof typeof sessao.score] || 0) - 1);
    }

    // Auto-sync stats and snapshot
    const { stats, teamSnapshot } = calculateLiveStats(newEvents);
    updates.stats = stats;
    updates.teamSnapshot = teamSnapshot;
    updates.statsConfirmedAt = new Date().toISOString();
    updates.statsConfirmedBy = user?.uid;

    try {
      const sanitizedUpdates = sanitizeEventPayload(updates);
      await updateDoc(doc(db, 'grupos', groupId, 'sessoes', date), sanitizedUpdates);
      setEventToDeleteId(null);
    } catch (e) {
      handleFirestoreError(e, 'update', 'sessoes');
      setEventToDeleteId(null);
    }
  };

  const startEditing = (event: GameEvent) => {
    setEditingEventId(event.id);
    setEditMinute(event.minute);
    setEditType(event.type);
    setEditPlayerId(event.playerId || '');
    setEditTargetId(event.targetPlayerId || '');
  };

  const saveEdit = async () => {
    if (!groupId || !sessao || !editingEventId) return;
    
    const event = sessao.events?.find(e => e.id === editingEventId);
    if (!event) return;

    const scoreUpdates: any = { ...sessao.score };

    // 1. Revert old score impact
    if (event.type === 'goal' && event.team) {
      scoreUpdates[`score.${event.team}`] = Math.max(0, (scoreUpdates[`score.${event.team}`] || 0) - 1);
    } else if (event.type === 'own_goal' && event.team) {
      const otherTeam = event.team === 'A' ? 'B' : 'A';
      scoreUpdates[`score.${otherTeam}`] = Math.max(0, (scoreUpdates[`score.${otherTeam}`] || 0) - 1);
    }

    const newEvents = (sessao.events?.map(e => {
      if (e.id === editingEventId) {
        const player = jogadores.find(p => p.id === editPlayerId);
        const playerTeam = getPlayerTeam(player!, sessao);
        
        // 2. Apply new score impact
        if (editType === 'goal') {
          scoreUpdates[`score.${playerTeam}`] = (scoreUpdates[`score.${playerTeam}`] || 0) + 1;
        } else if (editType === 'own_goal') {
          const otherTeam = playerTeam === 'A' ? 'B' : 'A';
          scoreUpdates[`score.${otherTeam}`] = (scoreUpdates[`score.${otherTeam}`] || 0) + 1;
        }

        return { 
          ...e, 
          type: editType,
          minute: editMinute, 
          playerId: editPlayerId, 
          team: playerTeam,
          targetPlayerId: editTargetId || undefined,
          createdAt: Date.now() // Mark as dirty
        };
      }
      return e;
    }) || []).map(sanitizeEventPayload);

    const updates: any = { ...scoreUpdates, events: newEvents };

    // Auto-sync stats and snapshot
    const { stats, teamSnapshot } = calculateLiveStats(newEvents);
    updates.stats = stats;
    updates.teamSnapshot = teamSnapshot;
    updates.statsConfirmedAt = new Date().toISOString();
    updates.statsConfirmedBy = user?.uid;

    try {
      const sanitizedUpdates = sanitizeEventPayload(updates);
      await updateDoc(doc(db, 'grupos', groupId, 'sessoes', date), sanitizedUpdates);
      setEditingEventId(null);
    } catch (e) {
      handleFirestoreError(e, 'update', 'sessoes');
    }
  };

  const filteredPlayers = presentPlayers.filter(p => 
    p.name.toLowerCase().includes(searchQuery.toLowerCase())
  ).sort((a,b) => a.name.localeCompare(b.name));

  return (
    <div className="fixed inset-0 bg-bg z-50 flex flex-col overflow-hidden">
      {/* Event Flash Overlay */}
      <div id="eventFlash"></div>

      {/* Goal Overlay */}
      <div id="golOverlay" className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-md flex flex-col items-center justify-center opacity-0 pointer-events-none transition-all duration-500 scale-110">
        <div className="relative">
          <div className="absolute inset-0 bg-yellow-400 blur-3xl opacity-20 animate-pulse" />
          <h1 className="text-8xl sm:text-9xl font-black text-white italic tracking-tighter animate-bounce">GOL!</h1>
        </div>
        <div className="mt-8 text-center space-y-2">
          <div id="golPlayerName" className="text-3xl sm:text-4xl font-black text-yellow-400 uppercase tracking-tight" />
          <div id="golTeamName" className="text-sm sm:text-base font-bold text-white/60 uppercase tracking-[0.3em]" />
        </div>
      </div>

      {/* Event Toast */}
      <div id="eventToast"></div>

      {/* Header */}
      <div className="glass-header px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={onClose} className="p-2 hover:bg-black/5 rounded-full transition-colors">
            <X size={24} />
          </button>
          <div>
            {sessao?.live ? (
              <div className="flex items-center gap-2">
                <div className="live-badge-v2 scale-90 origin-left">
                  <div className="live-dot"></div>
                  <span>AO VIVO</span>
                </div>
                {sessao.viewerCount !== undefined && sessao.viewerCount > 0 && (
                  <div className="flex items-center gap-1.5 px-2 py-0.5 bg-black/5 rounded-full text-[10px] font-bold text-gray-500">
                    <Eye size={12} />
                    <span>{sessao.viewerCount}</span>
                  </div>
                )}
              </div>
            ) : isFinished ? (
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5 px-2.5 py-1 bg-red-50 text-red-600 rounded-full text-[10px] font-black uppercase tracking-tight border border-red-100">
                  <div className="w-1.5 h-1.5 bg-red-500 rounded-full" />
                  Encerrada
                </div>
                {canManage && (
                  <button
                    onClick={() => setShowReopenConfirm(true)}
                    className="flex items-center gap-1 px-2 py-1 text-blue-600 hover:bg-blue-50 rounded-full transition-all text-[10px] font-black uppercase"
                  >
                    <RotateCcw size={12} />
                    Reabrir
                  </button>
                )}
              </div>
            ) : null}
            <h1 className="text-xs font-black text-gray-400 uppercase tracking-widest">{format(new Date(date + 'T12:00:00'), 'dd/MM/yyyy')}</h1>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button 
            onClick={copyBroadcastLink}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-full text-[10px] font-black uppercase tracking-widest hover:bg-blue-700 transition-all shadow-lg shadow-blue-600/20 active:scale-95"
          >
            <Share2 size={14} />
            Transmitir
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-8 pb-24">
        {/* Scoreboard & Timer */}
        <div className="tv-scoreboard-wrapper">
          <div className="tv-timer-tab">
            <span className="opacity-60 text-[8px] sm:text-[10px] mb-0.5">
              {isFinished ? 'STATUS' : 'TEMPO'}
            </span>
            <span className="leading-none">
              {isFinished ? 'FIM DE JOGO' : formatTime(currentTime)}
            </span>
          </div>
          
          <div className="tv-main-frame">
            <div className="tv-base-frame" />
            
            <div className="tv-team-bar-left">
              <span className="tv-team-name" translate="no">{teamNames.A}</span>
            </div>
            
            <div className="tv-score-center">
              <span className="tv-score-text">
                {sessao?.score?.A || 0} - {sessao?.score?.B || 0}
                {teamsCount === 3 && ` - ${sessao?.score?.C || 0}`}
              </span>
            </div>
            
            <div className="tv-team-bar-right">
              <span className="tv-team-name" translate="no">
                {teamsCount === 3 ? teamNames.C : teamNames.B}
              </span>
            </div>
          </div>

          {/* Timer Controls */}
          {!isFinished && canManage && (
            <div className="flex gap-6 mt-8">
              {sessao?.status !== 'in_progress' ? (
                <button 
                  onClick={handleStart}
                  className="btn-3d-round w-14 h-14 bg-green-500 group"
                >
                  <Play size={24} fill="currentColor" className="group-hover:scale-110 transition-transform" />
                </button>
              ) : (
                <button 
                  onClick={handlePause}
                  className="btn-3d-round w-14 h-14 bg-yellow-500 group"
                >
                  <Pause size={24} fill="currentColor" className="group-hover:scale-110 transition-transform" />
                </button>
              )}
              <button 
                onClick={() => setShowFinishConfirm(true)}
                className="btn-3d-round w-14 h-14 bg-red-500 group"
              >
                <Square size={20} fill="currentColor" className="group-hover:scale-110 transition-transform" />
              </button>
            </div>
          )}
        </div>

        {/* Quick Actions */}
        {canManage && (
          <div className="space-y-4">
            <h3 className="text-xs font-black uppercase tracking-[0.2em] text-gray-400 flex items-center gap-2 px-1">
              <Zap size={14} className="text-yellow-500" />
              Ações Rápidas
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-6">
              {(Object.entries(EVENT_CONFIG) as [GameEventType, any][]).map(([type, config]) => (
                <button
                  key={type}
                  onClick={() => setActiveAction(type)}
                  className={clsx(
                    "btn-action h-36 group",
                    config.color,
                    config.textColor
                  )}
                >
                  <div className="btn-action-icon-wrapper group-hover:scale-125 transition-transform">
                    <span className="text-4xl drop-shadow-md">{config.icon}</span>
                  </div>
                  <span className="font-black uppercase tracking-[0.15em] text-xs drop-shadow-sm">{config.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Timeline */}
        <div id="timeline-section" className="space-y-6 scroll-mt-24">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-xs font-black uppercase tracking-[0.2em] text-gray-400 flex items-center gap-2">
              <HistoryIcon size={14} />
              Linha do Tempo
            </h3>
            {canManage && (
              <div className="flex items-center gap-2">
                <button 
                  onClick={() => document.getElementById('timeline-section')?.scrollIntoView({ behavior: 'smooth' })}
                  className="flex items-center gap-1.5 px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-500 rounded-full text-[10px] font-black uppercase tracking-widest transition-all active:scale-95"
                >
                  <Edit2 size={12} />
                  Editar
                </button>
                <button 
                  onClick={() => setActiveAction('goal')}
                  className="flex items-center gap-1.5 px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded-full text-[10px] font-black uppercase tracking-widest transition-all active:scale-95"
                >
                  <Plus size={12} />
                  Incluir Evento
                </button>
              </div>
            )}
          </div>

          <div className="timeline-container">
            <div className="timeline-line" />
            
            {sessao?.events?.map((event) => {
              const config = EVENT_CONFIG[event.type];
              const player = jogadores.find(p => p.id === event.playerId);
              const target = event.targetPlayerId ? jogadores.find(p => p.id === event.targetPlayerId) : null;
              if (!config) return null;

              const isEditing = editingEventId === event.id;

              return (
                <div key={event.id} className="relative pl-4 group">
                  <div className={clsx(
                    "timeline-dot",
                    config.color,
                    config.textColor
                  )}>
                    <span className="text-sm">{config.icon}</span>
                  </div>

                  <div className="card flex flex-col gap-3 p-4 event-item hover:shadow-lg transition-all border-l-4" style={{ borderLeftColor: config.color.replace('bg-[', '').replace(']', '') }}>
                    <div className="flex items-center gap-4">
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
                            {config.label}
                          </span>
                          <span className="text-[10px] font-black text-blue-600 bg-blue-50 px-2.5 py-1 rounded-full border border-blue-100">
                            {event.minute}'
                          </span>
                        </div>
                        <div className="mt-1">
                          {player ? (
                            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              <span className="text-sm font-black text-gray-900">{player.name}</span>
                              {player.team && (
                                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-tighter">
                                  Time {player.team}
                                </span>
                              )}
                              {target && (
                                <>
                                  <span className="text-xs text-gray-400">→</span>
                                  <span className="text-sm font-black text-gray-900">{target.name}</span>
                                </>
                              )}
                            </div>
                          ) : (
                            <span className="text-sm font-black text-gray-900">Evento Geral</span>
                          )}
                        </div>
                      </div>
                      {canManage && (
                        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button 
                            onClick={() => startEditing(event)}
                            className="p-2 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all"
                          >
                            <Edit2 size={16} />
                          </button>
                          <button 
                            onClick={() => setEventToDeleteId(event.id)}
                            className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      )}
                    </div>

                  {isEditing && (
                    <div className="bg-gray-50 p-3 rounded-xl space-y-3 border border-gray-100">
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-gray-400 uppercase">Tipo</label>
                          <select 
                            className="w-full bg-white border border-gray-200 rounded-lg px-3 py-2 text-xs font-bold"
                            value={editType}
                            onChange={e => setEditType(e.target.value as GameEventType)}
                          >
                            {(Object.entries(EVENT_CONFIG) as [GameEventType, any][]).map(([type, config]) => (
                              <option key={type} value={type}>{config.label}</option>
                            ))}
                          </select>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-gray-400 uppercase">Minuto</label>
                          <input 
                            type="number" 
                            className="w-full bg-white border border-gray-200 rounded-lg px-3 py-2 text-xs font-bold"
                            value={editMinute}
                            onChange={e => setEditMinute(parseInt(e.target.value) || 0)}
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-gray-400 uppercase">Jogador</label>
                        <select 
                          className="w-full bg-white border border-gray-200 rounded-lg px-3 py-2 text-xs font-bold"
                          value={editPlayerId}
                          onChange={e => setEditPlayerId(e.target.value)}
                        >
                          {presentPlayers.map(p => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                        </select>
                      </div>
                      {(editType === 'nutmeg' || editType === 'lob' || editType === 'skill') && (
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-gray-400 uppercase">Em quem?</label>
                          <select 
                            className="w-full bg-white border border-gray-200 rounded-lg px-3 py-2 text-xs font-bold"
                            value={editTargetId}
                            onChange={e => setEditTargetId(e.target.value)}
                          >
                            <option value="">Ninguém</option>
                            {presentPlayers.map(p => (
                              <option key={p.id} value={p.id}>{p.name}</option>
                            ))}
                          </select>
                        </div>
                      )}
                      <div className="flex gap-2">
                        <button 
                          onClick={saveEdit}
                          className="flex-1 bg-blue-600 text-white py-2 rounded-lg text-xs font-bold"
                        >
                          Salvar
                        </button>
                        <button 
                          onClick={() => setEditingEventId(null)}
                          className="flex-1 bg-gray-200 text-gray-600 py-2 rounded-lg text-xs font-bold"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

            {(!sessao?.events || sessao.events.length === 0) && (
              <div className="text-center py-12 text-gray-300 italic text-sm">
                Nenhum evento registrado. Inicie a pelada e registre as ações!
              </div>
            )}
          </div>
        </div>

        {/* Live Ranking Section */}
        {(sessao?.status === 'in_progress' || sessao?.status === 'waiting') && sessao?.events && sessao.events.length > 0 && (
          <LiveRanking 
            events={sessao.events} 
            jogadores={jogadores} 
          />
        )}
      </div>

      {/* Reopen Confirmation Modal */}
      {showReopenConfirm && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[70] flex items-center justify-center p-6">
          <div className="bg-white w-full max-w-sm rounded-3xl overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="p-6 text-center space-y-4">
              <div className="w-16 h-16 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center mx-auto">
                <Play size={32} fill="currentColor" />
              </div>
              <div className="space-y-2">
                <h3 className="text-lg font-black text-gray-900 uppercase tracking-tight">Reabrir Partida?</h3>
                <p className="text-sm text-gray-500 font-medium">
                  Deseja reabrir o modo ao vivo para continuar lançando eventos em tempo real?
                </p>
              </div>
            </div>
            <div className="flex border-t border-gray-100">
              <button 
                onClick={() => setShowReopenConfirm(false)}
                className="flex-1 px-6 py-4 text-sm font-bold text-gray-500 hover:bg-gray-50 transition-colors"
              >
                Cancelar
              </button>
              <button 
                onClick={handleReopen}
                className="flex-1 px-6 py-4 text-sm font-black text-blue-600 hover:bg-blue-50 transition-colors border-l border-gray-100"
              >
                Reabrir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Finish Confirmation Modal */}
      {showFinishConfirm && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[70] flex items-center justify-center p-6">
          <div className="bg-white w-full max-w-sm rounded-3xl overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="p-6 text-center space-y-4">
              <div className="w-16 h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto">
                <AlertTriangle size={32} />
              </div>
              <div className="space-y-2">
                <h3 className="text-lg font-black text-gray-900 uppercase tracking-tight">Encerrar Partida?</h3>
                <p className="text-sm text-gray-500 font-medium">
                  Isso irá finalizar o cronômetro e desabilitar novas ações. Esta ação não pode ser desfeita.
                </p>
              </div>
            </div>
            <div className="flex border-t border-gray-100">
              <button 
                onClick={() => setShowFinishConfirm(false)}
                className="flex-1 px-6 py-4 text-sm font-bold text-gray-500 hover:bg-gray-50 transition-colors"
              >
                Cancelar
              </button>
              <button 
                onClick={handleFinish}
                className="flex-1 px-6 py-4 text-sm font-black text-red-600 hover:bg-red-50 transition-colors border-l border-gray-100"
              >
                Encerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Event Confirmation Modal */}
      {eventToDeleteId && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[70] flex items-center justify-center p-6">
          <div className="bg-white w-full max-w-sm rounded-3xl overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="p-6 text-center space-y-4">
              <div className="w-16 h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto">
                <Trash2 size={32} />
              </div>
              <div className="space-y-2">
                <h3 className="text-lg font-black text-gray-900 uppercase tracking-tight">Excluir Evento?</h3>
                <p className="text-sm text-gray-500 font-medium">
                  Tem certeza que deseja excluir este evento? Esta ação não pode ser desfeita.
                </p>
              </div>
            </div>
            <div className="flex border-t border-gray-100">
              <button 
                onClick={() => setEventToDeleteId(null)}
                className="flex-1 px-6 py-4 text-sm font-bold text-gray-500 hover:bg-gray-50 transition-colors"
              >
                Cancelar
              </button>
              <button 
                onClick={deleteEvent}
                className="flex-1 px-6 py-4 text-sm font-black text-red-600 hover:bg-red-50 transition-colors border-l border-gray-100"
              >
                Sim, excluir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Action Modal */}
      {activeAction && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60] flex flex-col sm:items-center sm:justify-center">
          <div className="bg-white w-full h-full sm:h-auto sm:max-w-md sm:rounded-3xl flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-300">
            {/* Modal Header */}
            <div className={clsx(
              "p-6 text-white flex items-center justify-between",
              EVENT_CONFIG[activeAction]?.color
            )}>
              <div className="flex items-center gap-3">
                {React.createElement(EVENT_CONFIG[activeAction]!.icon, { size: 24 })}
                <h2 className="text-xl font-black uppercase tracking-tight">
                  {EVENT_CONFIG[activeAction]?.label}
                </h2>
              </div>
              <button onClick={resetModal} className="p-2 hover:bg-black/10 rounded-full">
                <X size={24} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6" ref={scrollContainerRef}>
              {/* Player Selection - Column Layout for A and B */}
              <div className="space-y-4">
                <label className="text-base font-black text-gray-900 uppercase tracking-widest text-center block">
                  {activeAction === 'goal' ? 'Quem fez o gol?' : 
                   activeAction === 'yellow' ? 'Quem recebeu o cartão?' :
                   activeAction === 'save' ? 'Quem fez a defesa?' :
                   activeAction === 'own_goal' ? 'Quem fez o gol contra?' : 'Quem fez a jogada?'}
                </label>
                
                <div className="grid grid-cols-2 gap-4">
                  {/* Team A Column */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 px-2 py-1.5 rounded-t-lg bg-yellow-500/10 border-b-2 border-yellow-500">
                      <div className="w-2 h-2 rounded-full bg-yellow-500" />
                      <span className="text-[10px] font-black uppercase tracking-widest text-gray-900">{teamNames.A}</span>
                    </div>
                    <div className="flex flex-col gap-2">
                      {filteredPlayers.filter(p => getPlayerTeam(p, sessao) === 'A').map(p => (
                        <button
                          key={p.id}
                          onClick={() => setSelectedPlayerId(p.id)}
                          className={clsx(
                            "p-3 rounded-xl border-2 text-left transition-all",
                            selectedPlayerId === p.id 
                              ? "border-blue-600 bg-blue-50 text-blue-700" 
                              : "border-gray-100 bg-white text-gray-600 hover:border-gray-200"
                          )}
                        >
                          <div className="text-xs font-black truncate">{p.name}</div>
                          <div className="text-[10px] font-bold opacity-60">{p.position || 'Jogador'}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Team B Column */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 px-2 py-1.5 rounded-t-lg bg-blue-600/10 border-b-2 border-blue-600">
                      <div className="w-2 h-2 rounded-full bg-blue-600" />
                      <span className="text-[10px] font-black uppercase tracking-widest text-gray-900">{teamNames.B}</span>
                    </div>
                    <div className="flex flex-col gap-2">
                      {filteredPlayers.filter(p => getPlayerTeam(p, sessao) === 'B').map(p => (
                        <button
                          key={p.id}
                          onClick={() => setSelectedPlayerId(p.id)}
                          className={clsx(
                            "p-3 rounded-xl border-2 text-left transition-all",
                            selectedPlayerId === p.id 
                              ? "border-blue-600 bg-blue-50 text-blue-700" 
                              : "border-gray-100 bg-white text-gray-600 hover:border-gray-200"
                          )}
                        >
                          <div className="text-xs font-black truncate">{p.name}</div>
                          <div className="text-[10px] font-bold opacity-60">{p.position || 'Jogador'}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Team C and Bench below if they exist */}
                {['C', 'bench'].map(team => {
                  const teamPlayers = filteredPlayers.filter(p => getPlayerTeam(p, sessao) === team);
                  if (teamPlayers.length === 0) return null;
                  const teamColor = team === 'C' ? 'bg-green-600' : 'bg-gray-400';
                  const teamLabel = team === 'bench' ? 'Reservas' : teamNames[team as keyof typeof teamNames] || `Time ${team}`;
                  
                  return (
                    <div key={team} className="space-y-2 pt-2">
                      <div className="flex items-center gap-2 px-1">
                        <div className={clsx("w-2 h-2 rounded-full", teamColor)} />
                        <span className="text-[10px] font-black uppercase tracking-widest text-gray-400">{teamLabel}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {teamPlayers.map(p => (
                          <button
                            key={p.id}
                            onClick={() => setSelectedPlayerId(p.id)}
                            className={clsx(
                              "p-3 rounded-xl border-2 text-left transition-all",
                              selectedPlayerId === p.id 
                                ? "border-blue-600 bg-blue-50 text-blue-700" 
                                : "border-gray-100 bg-white text-gray-600 hover:border-gray-200"
                            )}
                          >
                            <div className="text-xs font-black truncate">{p.name}</div>
                            <div className="text-[10px] font-bold opacity-60">{p.position || 'Jogador'}</div>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Goal Specific: Assist */}
              {activeAction === 'goal' && (
                <div className="space-y-4 pt-4 border-t border-gray-100" ref={nextSectionRef}>
                  <label className="text-base font-black text-gray-900 uppercase tracking-widest text-center block">Assistência (Opcional)</label>
                  <div className="space-y-6">
                    {/* Opção Nenhuma Assistência */}
                    <button
                      onClick={() => setAssistPlayerId('')}
                      className={clsx(
                        "w-full p-4 rounded-xl border-2 text-center transition-all flex items-center justify-center gap-2",
                        assistPlayerId === '' 
                          ? "border-blue-600 bg-blue-50 text-blue-700" 
                          : "border-gray-100 bg-white text-gray-600 hover:border-gray-200"
                      )}
                    >
                      <div className="text-sm font-black uppercase tracking-widest">Nenhuma / Sem Assistência</div>
                    </button>

                    <div className="grid grid-cols-2 gap-4">
                      {/* Team A Assist Column */}
                      <div className="space-y-3">
                        <div className="flex items-center gap-2 px-2 py-1.5 rounded-t-lg bg-yellow-500/10 border-b-2 border-yellow-500">
                          <div className="w-2 h-2 rounded-full bg-yellow-500" />
                          <span className="text-[10px] font-black uppercase tracking-widest text-gray-900">{teamNames.A}</span>
                        </div>
                        <div className="flex flex-col gap-2">
                          {filteredPlayers.filter(p => p.id !== selectedPlayerId && getPlayerTeam(p, sessao) === 'A').map(p => (
                            <button
                              key={p.id}
                              onClick={() => setAssistPlayerId(prev => prev === p.id ? '' : p.id)}
                              className={clsx(
                                "p-3 rounded-xl border-2 text-left transition-all",
                                assistPlayerId === p.id 
                                  ? "border-blue-600 bg-blue-50 text-blue-700" 
                                  : "border-gray-100 bg-white text-gray-600 hover:border-gray-200"
                              )}
                            >
                              <div className="text-xs font-black truncate">{p.name}</div>
                              <div className="text-[10px] font-bold opacity-60">{p.position || 'Jogador'}</div>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Team B Assist Column */}
                      <div className="space-y-3">
                        <div className="flex items-center gap-2 px-2 py-1.5 rounded-t-lg bg-blue-600/10 border-b-2 border-blue-600">
                          <div className="w-2 h-2 rounded-full bg-blue-600" />
                          <span className="text-[10px] font-black uppercase tracking-widest text-gray-900">{teamNames.B}</span>
                        </div>
                        <div className="flex flex-col gap-2">
                          {filteredPlayers.filter(p => p.id !== selectedPlayerId && getPlayerTeam(p, sessao) === 'B').map(p => (
                            <button
                              key={p.id}
                              onClick={() => setAssistPlayerId(prev => prev === p.id ? '' : p.id)}
                              className={clsx(
                                "p-3 rounded-xl border-2 text-left transition-all",
                                assistPlayerId === p.id 
                                  ? "border-blue-600 bg-blue-50 text-blue-700" 
                                  : "border-gray-100 bg-white text-gray-600 hover:border-gray-200"
                              )}
                            >
                              <div className="text-xs font-black truncate">{p.name}</div>
                              <div className="text-[10px] font-bold opacity-60">{p.position || 'Jogador'}</div>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {['C', 'bench'].map(team => {
                      const teamPlayers = filteredPlayers.filter(p => p.id !== selectedPlayerId && getPlayerTeam(p, sessao) === team);
                      if (teamPlayers.length === 0) return null;
                      const teamColor = team === 'C' ? 'bg-green-600' : 'bg-gray-400';
                      const teamLabel = team === 'bench' ? 'Reservas' : teamNames[team as keyof typeof teamNames] || `Time ${team}`;

                      return (
                        <div key={team} className="space-y-2">
                          <div className="flex items-center gap-2 px-1">
                            <div className={clsx("w-2 h-2 rounded-full", teamColor)} />
                            <span className="text-[10px] font-black uppercase tracking-widest text-gray-400">{teamLabel}</span>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            {teamPlayers.map(p => (
                              <button
                                key={p.id}
                                onClick={() => setAssistPlayerId(prev => prev === p.id ? '' : p.id)}
                                className={clsx(
                                  "p-3 rounded-xl border-2 text-left transition-all",
                                  assistPlayerId === p.id 
                                    ? "border-blue-600 bg-blue-50 text-blue-700" 
                                    : "border-gray-100 bg-white text-gray-600 hover:border-gray-200"
                                )}
                              >
                                <div className="text-xs font-black truncate">{p.name}</div>
                                <div className="text-[10px] font-bold opacity-60">{p.position || 'Jogador'}</div>
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Skill Specific: Target */}
              {(activeAction === 'nutmeg' || activeAction === 'lob' || activeAction === 'skill') && (
                <div className="space-y-4 pt-4 border-t border-gray-100" ref={nextSectionRef}>
                  <label className="text-base font-black text-gray-900 uppercase tracking-widest text-center block">Em quem?</label>
                  <div className="space-y-6">
                    <div className="grid grid-cols-2 gap-4">
                      {/* Team A Target Column */}
                      <div className="space-y-3">
                        <div className="flex items-center gap-2 px-2 py-1.5 rounded-t-lg bg-yellow-500/10 border-b-2 border-yellow-500">
                          <div className="w-2 h-2 rounded-full bg-yellow-500" />
                          <span className="text-[10px] font-black uppercase tracking-widest text-gray-900">{teamNames.A}</span>
                        </div>
                        <div className="flex flex-col gap-2">
                          {filteredPlayers.filter(p => p.id !== selectedPlayerId && getPlayerTeam(p, sessao) === 'A').map(p => (
                            <button
                              key={p.id}
                              onClick={() => setTargetPlayerId(p.id)}
                              className={clsx(
                                "p-3 rounded-xl border-2 text-left transition-all",
                                targetPlayerId === p.id 
                                  ? "border-blue-600 bg-blue-50 text-blue-700" 
                                  : "border-gray-100 bg-white text-gray-600 hover:border-gray-200"
                              )}
                            >
                              <div className="text-xs font-black truncate">{p.name}</div>
                              <div className="text-[10px] font-bold opacity-60">{p.position || 'Jogador'}</div>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Team B Target Column */}
                      <div className="space-y-3">
                        <div className="flex items-center gap-2 px-2 py-1.5 rounded-t-lg bg-blue-600/10 border-b-2 border-blue-600">
                          <div className="w-2 h-2 rounded-full bg-blue-600" />
                          <span className="text-[10px] font-black uppercase tracking-widest text-gray-900">{teamNames.B}</span>
                        </div>
                        <div className="flex flex-col gap-2">
                          {filteredPlayers.filter(p => p.id !== selectedPlayerId && getPlayerTeam(p, sessao) === 'B').map(p => (
                            <button
                              key={p.id}
                              onClick={() => setTargetPlayerId(p.id)}
                              className={clsx(
                                "p-3 rounded-xl border-2 text-left transition-all",
                                targetPlayerId === p.id 
                                  ? "border-blue-600 bg-blue-50 text-blue-700" 
                                  : "border-gray-100 bg-white text-gray-600 hover:border-gray-200"
                              )}
                            >
                              <div className="text-xs font-black truncate">{p.name}</div>
                              <div className="text-[10px] font-bold opacity-60">{p.position || 'Jogador'}</div>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {['C', 'bench'].map(team => {
                      const teamPlayers = filteredPlayers.filter(p => p.id !== selectedPlayerId && getPlayerTeam(p, sessao) === team);
                      if (teamPlayers.length === 0) return null;
                      const teamColor = team === 'C' ? 'bg-green-600' : 'bg-gray-400';
                      const teamLabel = team === 'bench' ? 'Reservas' : teamNames[team as keyof typeof teamNames] || `Time ${team}`;

                      return (
                        <div key={team} className="space-y-2">
                          <div className="flex items-center gap-2 px-1">
                            <div className={clsx("w-2 h-2 rounded-full", teamColor)} />
                            <span className="text-[10px] font-black uppercase tracking-widest text-gray-400">{teamLabel}</span>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            {teamPlayers.map(p => (
                              <button
                                key={p.id}
                                onClick={() => setTargetPlayerId(p.id)}
                                className={clsx(
                                  "p-3 rounded-xl border-2 text-left transition-all",
                                  targetPlayerId === p.id 
                                    ? "border-blue-600 bg-blue-50 text-blue-700" 
                                    : "border-gray-100 bg-white text-gray-600 hover:border-gray-200"
                                )}
                              >
                                <div className="text-xs font-black truncate">{p.name}</div>
                                <div className="text-[10px] font-bold opacity-60">{p.position || 'Jogador'}</div>
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-6 bg-gray-50 border-t border-gray-100">
              <button 
                onClick={saveEvent}
                disabled={!selectedPlayerId}
                className={clsx(
                  "w-full py-4 rounded-2xl font-black uppercase tracking-widest transition-all shadow-lg",
                  selectedPlayerId 
                    ? "bg-blue-600 text-white shadow-blue-600/20 active:scale-95" 
                    : "bg-gray-200 text-gray-400 cursor-not-allowed"
                )}
              >
                Confirmar Ação
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Broadcast Modal */}
      {showBroadcastModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[80] flex items-center justify-center p-6">
          <div className="bg-white w-full max-w-sm rounded-3xl overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200 relative">
            <button 
              onClick={() => setShowBroadcastModal(false)}
              className="absolute top-4 right-4 p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-all"
            >
              <X size={20} />
            </button>

            <div className="p-6 text-center space-y-4">
              <div className="relative w-20 h-20 mx-auto">
                <img 
                  src={config?.logoUrl || SYSTEM_LOGO} 
                  alt="Logo"
                  className="w-full h-full object-contain rounded-2xl shadow-md border-2 border-blue-100"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute -bottom-1 -right-1 bg-blue-600 text-white p-1 rounded-lg shadow-md">
                  <Share2 size={14} />
                </div>
              </div>
              
              <div className="space-y-2">
                <h3 className="text-lg font-black text-gray-900 uppercase tracking-tight">Convidar para Assistir</h3>
                <p className="text-sm text-gray-500 font-medium">
                  Compartilhe o link de transmissão para que outros possam acompanhar a partida em tempo real.
                </p>
              </div>

              <div className="bg-gray-50 rounded-2xl p-4 text-left border border-gray-100">
                <p className="text-[11px] text-gray-600 leading-relaxed whitespace-pre-wrap font-medium italic">
                  {broadcastMessage}
                </p>
              </div>
            </div>

            <div className="flex border-t border-gray-100">
              <button 
                onClick={() => setShowBroadcastModal(false)}
                className="flex-1 px-6 py-4 text-sm font-bold text-gray-500 hover:bg-gray-50 transition-colors"
              >
                Cancelar
              </button>
              <button 
                onClick={handleCopyBroadcast}
                className="flex-1 px-6 py-4 text-sm font-black text-blue-600 hover:bg-blue-50 transition-colors border-l border-gray-100 flex items-center justify-center gap-2"
              >
                <Copy size={16} />
                Copiar Convite
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
