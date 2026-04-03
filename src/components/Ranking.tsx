/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { db, handleFirestoreError } from '../firebase';
import { doc, setDoc, updateDoc, collection, addDoc, deleteDoc } from 'firebase/firestore';
import { Sessao, Jogador, Team, GameEvent, GameEventType } from '../types';
import { Trophy, Star, Goal, Handshake, Calendar, CheckCircle2, Save, Download, Printer, User, LayoutDashboard, X, Plus, Minus, Radio, Play, Square, Clock, History as HistoryIcon, Shield, AlertTriangle, Sparkles, Users, ChevronUp, ChevronDown, Trash2 } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import DashRanking from './DashRanking';
import LiveMode from './LiveMode';
import { isPreviewEnv } from '../lib/utils';
import clsx from 'clsx';

const FALLBACK_AVATAR = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' rx='50' fill='%23122a36'/%3E%3Ccircle cx='50' cy='35' r='16' fill='%23cce0ec'/%3E%3Crect x='22' y='58' width='56' rx='12' height='24' fill='%23cce0ec'/%3E%3C/svg%3E";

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

const parseDateSafe = (dateStr: string) => {
  if (!dateStr) return null;
  // Handle YYYY-MM-DD
  if (dateStr.match(/^\d{4}-\d{2}-\d{2}$/)) {
    const [y, m, d] = dateStr.split('-');
    return { year: y, month: m, day: d };
  }
  // Handle DD/MM/YYYY
  if (dateStr.match(/^\d{2}\/\d{2}\/\d{4}$/)) {
    const [d, m, y] = dateStr.split('/');
    return { year: y, month: m, day: d };
  }
  // Handle DD-MM-YYYY
  if (dateStr.match(/^\d{2}-\d{2}-\d{4}$/)) {
    const [d, m, y] = dateStr.split('-');
    return { year: y, month: m, day: d };
  }
  return null;
};

export default function Ranking() {
  const { sessoes, jogadores, ledger, config, addAuditLog, groupId, user, userRole } = useApp();
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear().toString());
  const [selectedMonth, setSelectedMonth] = useState('all');
  const [activeSubTab, setActiveSubTab] = useState<'lancamentos' | 'ranking'>('ranking');
  const [showRankModal, setShowRankModal] = useState(false);
  const [showLiveMode, setShowLiveMode] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [sortBy, setSortBy] = useState<string>('goals');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [sessionAttendance, setSessionAttendance] = useState<{ [pid: string]: boolean }>({});
  const [showAddPlayer, setShowAddPlayer] = useState(false);

  const canManage = userRole === 'admin' || userRole === 'treasurer';

  const sessao = sessoes[selectedDate];

  useEffect(() => {
    if (sessao?.attendance) {
      setSessionAttendance(sessao.attendance);
    } else {
      const initialAttendance: { [pid: string]: boolean } = {};
      jogadores.filter(p => p.present).forEach(p => {
        initialAttendance[p.id] = true;
      });
      setSessionAttendance(initialAttendance);
    }
  }, [selectedDate, sessao, jogadores]);

  const playersInSession = useMemo(() => {
    return jogadores.filter(p => sessionAttendance[p.id] || sessao?.stats?.[p.id]);
  }, [jogadores, sessionAttendance, sessao]);

  const presentPlayers = jogadores.filter(p => p.present);
  const prevScoreRef = useRef(sessao?.score);
  const [flashTeam, setFlashTeam] = useState<Team | null>(null);

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    years.add(new Date().getFullYear().toString());
    Object.values(sessoes).forEach(s => {
      years.add(s.date.substring(0, 4));
    });
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [sessoes]);

  const months = [
    { value: 'all', label: 'Ano Todo' },
    { value: '01', label: 'Janeiro' },
    { value: '02', label: 'Fevereiro' },
    { value: '03', label: 'Março' },
    { value: '04', label: 'Abril' },
    { value: '05', label: 'Maio' },
    { value: '06', label: 'Junho' },
    { value: '07', label: 'Julho' },
    { value: '08', label: 'Agosto' },
    { value: '09', label: 'Setembro' },
    { value: '10', label: 'Outubro' },
    { value: '11', label: 'Novembro' },
    { value: '12', label: 'Dezembro' },
  ];

  const playGoalSound = () => {
    const audio = new Audio('https://assets.mixkit.co/active_storage/sfx/2000/2000-preview.mp3');
    audio.volume = 0.3;
    audio.play().catch(() => {});
  };

  useEffect(() => {
    if (!sessao?.score || !prevScoreRef.current) {
      prevScoreRef.current = sessao?.score;
      return;
    }

    const teams: Team[] = ['A', 'B', 'C'];
    teams.forEach(t => {
      if (sessao.score[t as keyof typeof sessao.score] > (prevScoreRef.current?.[t as keyof typeof sessao.score] || 0)) {
        setFlashTeam(t);
        if (sessao.live) playGoalSound();
        setTimeout(() => setFlashTeam(null), 1000);
      }
    });

    prevScoreRef.current = sessao.score;
  }, [sessao?.score, sessao?.live]);

  const addGameEvent = async (type: GameEventType, playerId?: string, team?: Team) => {
    if (!groupId || !sessao?.live) return;
    const newEvent: GameEvent = {
      id: Math.random().toString(36).substring(2, 9),
      type,
      playerId,
      team,
      minute: 0, // Default for manual updates
      createdAt: Date.now()
    };
    const events = (sessao.events || []).map(sanitizeEventPayload);
    try {
      const updates = sanitizeEventPayload({ 
        events: [sanitizeEventPayload(newEvent), ...events].slice(0, 50) // Keep last 50 events
      });
      await updateDoc(doc(db, 'grupos', groupId, 'sessoes', selectedDate), updates);
    } catch (e) {
      handleFirestoreError(e, 'update', 'sessoes');
    }
  };

  const updateScore = async (team: 'A' | 'B' | 'C', value: number, isDirect: boolean = false) => {
    if (!groupId) return;
    const currentScore = sessao?.score?.[team] || 0;
    const newScore = isDirect ? value : Math.max(0, currentScore + value);
    try {
      const updates = sanitizeEventPayload({ [`score.${team}`]: newScore });
      await updateDoc(doc(db, 'grupos', groupId, 'sessoes', selectedDate), updates);
      if (!isDirect && value > 0 && sessao?.live) {
        addGameEvent('goal', undefined, team);
      }
    } catch (e) {
      handleFirestoreError(e, 'update', 'sessoes');
    }
  };

  const stats = useMemo(() => {
    const playerStats: { [id: string]: { goals: number, assists: number, saves: number, yellowCards: number, dribbles: number, rating: number, games: number, wins: number, losses: number, draws: number, ratingCount: number } } = {};
    jogadores.forEach(p => playerStats[p.id] = { goals: 0, assists: 0, saves: 0, yellowCards: 0, dribbles: 0, rating: 0, games: 0, wins: 0, losses: 0, draws: 0, ratingCount: 0 });

    Object.values(sessoes).forEach(s => {
      const parsedDate = parseDateSafe(s.date);
      if (!parsedDate) return;

      const yearMatch = parsedDate.year === selectedYear;
      const monthMatch = selectedMonth === 'all' || parsedDate.month === selectedMonth;
      
      if (!yearMatch || !monthMatch || !s.statsConfirmedAt) return;

      const winner = s.score.A > s.score.B && s.score.A > (s.score.C || 0) ? 'A' :
                     s.score.B > s.score.A && s.score.B > (s.score.C || 0) ? 'B' :
                     (s.score.C || 0) > s.score.A && (s.score.C || 0) > s.score.B ? 'C' : null;

      const sessionPlayerIds = new Set([
        ...Object.keys(s.attendance || {}),
        ...Object.keys(s.stats || {})
      ]);

      sessionPlayerIds.forEach(pid => {
        if (playerStats[pid]) {
          const isPresent = s.attendance?.[pid] === true;
          const hasStats = s.stats?.[pid] !== undefined;

          if (isPresent || hasStats) {
            playerStats[pid].games++;
            
            const st = s.stats?.[pid] || { goals: 0, assists: 0, saves: 0, yellowCards: 0, dribbles: 0, rating: 0, comment: '' };
            const team = s.teamSnapshot?.[pid];
            
            if (team) {
              if (winner) {
                if (team === winner) {
                  playerStats[pid].wins++;
                } else {
                  playerStats[pid].losses++;
                }
              } else {
                playerStats[pid].draws++;
              }
            }

            playerStats[pid].goals += Number(st.goals || 0);
            playerStats[pid].assists += Number(st.assists || 0);
            playerStats[pid].saves += Number(st.saves || 0);
            playerStats[pid].yellowCards += Number(st.yellowCards || 0);
            playerStats[pid].dribbles += Number(st.dribbles || 0);
            
            if (st.rating && st.rating > 0) {
              playerStats[pid].rating += st.rating;
              playerStats[pid].ratingCount++;
            }
          }
        }
      });
    });

    return Object.entries(playerStats)
      .map(([id, s]) => ({
        id,
        name: jogadores.find(p => p.id === id)?.name || 'Desconhecido',
        photoUrl: jogadores.find(p => p.id === id)?.photoUrl || '',
        ...s,
        winRate: s.games > 0 ? (s.wins / s.games) * 100 : 0,
        avgRating: s.ratingCount > 0 ? s.rating / s.ratingCount : 0
      }))
      .sort((a, b) => {
        const valA = (a as any)[sortBy];
        const valB = (b as any)[sortBy];

        if (valA !== valB) {
          if (sortDirection === 'asc') return valA > valB ? 1 : -1;
          return valA < valB ? 1 : -1;
        }

        // Fallback to goals
        if (sortBy !== 'goals') {
          const goalsA = (a as any).goals || 0;
          const goalsB = (b as any).goals || 0;
          if (goalsA !== goalsB) return goalsB - goalsA;
        }

        // Secondary fallback to assists
        if (sortBy !== 'assists') {
          const assistsA = (a as any).assists || 0;
          const assistsB = (b as any).assists || 0;
          if (assistsA !== assistsB) return assistsB - assistsA;
        }

        return 0;
      });
  }, [sessoes, jogadores, selectedYear, selectedMonth, sortBy, sortDirection]);

  const handleSaveSessao = async () => {
    if (!groupId) return;
    const teamSnapshot: { [pid: string]: Team } = {};
    const stats: any = {};

    playersInSession.forEach(p => {
      teamSnapshot[p.id] = sessao?.teamSnapshot?.[p.id] || p.team || 'bench';
      stats[p.id] = sessao?.stats?.[p.id] || { goals: 0, assists: 0, saves: 0, yellowCards: 0, dribbles: 0, rating: 0, comment: '' };
    });

    try {
      const updates = sanitizeEventPayload({
        date: selectedDate,
        note: sessao?.note || '',
        score: sessao?.score || { A: 0, B: 0, C: 0 },
        attendance: sessionAttendance,
        teamSnapshot,
        stats,
        statsConfirmedAt: new Date().toISOString(),
        statsConfirmedBy: user?.uid
      });
      await setDoc(doc(db, 'grupos', groupId, 'sessoes', selectedDate), updates);
      await addAuditLog('save_session', `Salvou estatísticas da pelada de ${selectedDate}`);
      toast.success('Pelada salva com sucesso!');
    } catch (e) {
      handleFirestoreError(e, 'write', 'sessoes');
    }
  };
  
  const handleDeleteSessao = async () => {
    if (!groupId || !sessao) return;
    
    try {
      await deleteDoc(doc(db, 'grupos', groupId, 'sessoes', selectedDate));
      await addAuditLog('delete_session', `Excluiu permanentemente a pelada de ${selectedDate}`);
      toast.success('Pelada excluída com sucesso!');
      setShowDeleteConfirm(false);
    } catch (e) {
      handleFirestoreError(e, 'delete', 'sessoes');
    }
  };

  const handleSyncAttendance = async () => {
    if (!groupId || !selectedDate) {
      toast.error("Por favor, selecione uma data primeiro.");
      return;
    }

    // 1. Get current "Vem" (present) players
    const currentPresent = jogadores.filter(p => p.present).map(p => p.id);

    // 2. Get players from Financeiro (Ledger) for this date
    const ledgerPlayers = ledger
      .filter(e => e.sessionRef === selectedDate || e.date === selectedDate)
      .filter(e => e.playerId)
      .map(e => e.playerId as string);

    // 3. Get players who already have stats for this date
    const statsPlayers = sessao?.stats ? Object.keys(sessao.stats) : [];

    // Merge all
    const allPresent = Array.from(new Set([...currentPresent, ...ledgerPlayers, ...statsPlayers]));

    if (allPresent.length === 0) {
      toast.info("Nenhum jogador encontrado para sincronizar nesta data.");
      return;
    }

    const newAttendance = { ...sessionAttendance };
    allPresent.forEach(pid => {
      newAttendance[pid] = true;
    });

    setSessionAttendance(newAttendance);
    
    // Save to Firestore
    try {
      const updates = sanitizeEventPayload({
        attendance: newAttendance,
        date: selectedDate,
        score: sessao?.score || { A: 0, B: 0, C: 0 },
        note: sessao?.note || '',
        teamSnapshot: sessao?.teamSnapshot || {},
        stats: sessao?.stats || {}
      });
      await setDoc(doc(db, 'grupos', groupId, 'sessoes', selectedDate), updates, { merge: true });
      toast.success(`Sincronizado! ${allPresent.length} jogadores marcados como presentes.`);
      await addAuditLog('sync_attendance', `Sincronizou presenças para ${selectedDate}`);
    } catch (e) {
      handleFirestoreError(e, 'write', 'sessoes');
    }
  };

  const updatePlayerStat = (pid: string, field: string, value: any) => {
    if (!groupId) return;
    
    // Ensure player is in session attendance if we are recording stats for them
    if (!sessionAttendance[pid]) {
      setSessionAttendance(prev => ({ ...prev, [pid]: true }));
    }

    const currentStats = sessao?.stats || {};
    const playerStat = currentStats[pid] || { goals: 0, assists: 0, saves: 0, yellowCards: 0, dribbles: 0, rating: 0, comment: '' };
    const oldValue = playerStat[field as keyof typeof playerStat];
    
    const updates = sanitizeEventPayload({
      [`stats.${pid}`]: { ...playerStat, [field]: value },
      [`teamSnapshot.${pid}`]: sessao?.teamSnapshot?.[pid] || jogadores.find(p => p.id === pid)?.team || 'bench'
    });

    updateDoc(doc(db, 'grupos', groupId, 'sessoes', selectedDate), updates).then(() => {
      if (sessao?.live) {
        if (field === 'goals' && value > oldValue) {
          addGameEvent('goal', pid, sessao?.teamSnapshot?.[pid] || jogadores.find(p => p.id === pid)?.team);
        } else if (field === 'assists' && value > oldValue) {
          addGameEvent('assist', pid, sessao?.teamSnapshot?.[pid] || jogadores.find(p => p.id === pid)?.team);
        }
      }
    }).catch(e => {
      // If doc doesn't exist, we need to create it first
      handleSaveSessao();
    });
  };

  const handleSort = (key: string) => {
    if (sortBy === key) {
      setSortDirection(prev => prev === 'desc' ? 'asc' : 'desc');
    } else {
      setSortBy(key);
      setSortDirection('desc');
    }
  };

  const openRankDashboard = () => {
    if (isPreviewEnv()) {
      setShowRankModal(true);
    } else {
      const url = window.location.origin + window.location.pathname + '?dash=ranking&gid=' + encodeURIComponent(groupId || '');
      window.open(url, '_blank', 'width=1200,height=800');
    }
  };

  return (
    <div className="space-y-6">
      {showRankModal && (
        <DashRanking isModal onClose={() => setShowRankModal(false)} />
      )}
      {showLiveMode && (
        <LiveMode date={selectedDate} onClose={() => setShowLiveMode(false)} />
      )}
      
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-bg-main border border-border-color rounded-2xl shadow-2xl max-w-md w-full overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6 text-center">
              <div className="w-16 h-16 bg-brand-danger/10 text-brand-danger rounded-full flex items-center justify-center mx-auto mb-4">
                <Trash2 size={32} />
              </div>
              <h3 className="text-xl font-black text-text-main mb-2 uppercase tracking-tight">Confirmar Exclusão</h3>
              <p className="text-text-secondary text-sm leading-relaxed">
                Tem certeza que deseja excluir permanentemente todos os dados da pelada do dia <span className="font-bold text-text-main">{format(parseISO(selectedDate), 'dd/MM/yyyy')}</span>?
                <br />
                <span className="text-brand-danger font-bold mt-2 block">Esta ação não pode ser desfeita.</span>
              </p>
            </div>
            <div className="flex border-t border-border-color">
              <button 
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 px-6 py-4 text-sm font-bold text-text-secondary hover:bg-bg-secondary transition-colors border-r border-border-color"
              >
                Cancelar
              </button>
              <button 
                onClick={handleDeleteSessao}
                className="flex-1 px-6 py-4 text-sm font-bold text-brand-danger hover:bg-brand-danger/10 transition-colors"
              >
                Sim, Excluir
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="flex bg-bg-secondary p-1 rounded-lg w-fit border border-border-color">
            <button 
              onClick={() => setActiveSubTab('ranking')}
              className={clsx(
                "px-4 py-2 rounded-md text-sm font-bold transition-all", 
                activeSubTab === 'ranking' ? "bg-bg-tertiary shadow-sm text-brand-primary" : "text-text-secondary hover:text-text-main"
              )}
            >Classificação</button>
            <button 
              onClick={() => setActiveSubTab('lancamentos')}
              className={clsx(
                "px-4 py-2 rounded-md text-sm font-bold transition-all", 
                activeSubTab === 'lancamentos' ? "bg-bg-tertiary shadow-sm text-brand-primary" : "text-text-secondary hover:text-text-main"
              )}
            >Lançar Pelada</button>
          </div>
          {sessao?.live && (
            <div className="live-badge">
              <span className="w-2 h-2 bg-brand-danger rounded-full pulse" />
              AO VIVO
            </div>
          )}
        </div>
        <div className="toolbar justify-end">
          <button onClick={openRankDashboard} className="btn btn-outline btn-sm action-btn flex-1 sm:flex-none">
            <LayoutDashboard size={16} />
            🏆 Dash Ranking
          </button>
          <div className="flex gap-2 flex-1 sm:flex-none">
            {activeSubTab === 'ranking' ? (
              <div className="flex gap-2 flex-1">
                <select 
                  className="form-input py-1 text-sm action-btn flex-1" 
                  value={selectedYear}
                  onChange={e => setSelectedYear(e.target.value)}
                >
                  {availableYears.map(year => (
                    <option key={year} value={year}>{year}</option>
                  ))}
                </select>
                <select 
                  className="form-input py-1 text-sm action-btn flex-1" 
                  value={selectedMonth}
                  onChange={e => setSelectedMonth(e.target.value)}
                >
                  {months.map(m => (
                    <option key={m.value} value={m.value}>{m.label}</option>
                  ))}
                </select>
              </div>
            ) : (
              <input 
                type="date" 
                className="form-input py-1 text-sm action-btn flex-1" 
                value={selectedDate}
                onChange={e => setSelectedDate(e.target.value)}
              />
            )}
            {canManage && (
              <>
                <button 
                  onClick={() => window.print()}
                  className="btn btn-outline btn-sm action-btn !flex-none w-10 sm:w-auto px-0 sm:px-3"
                >
                  <Printer size={16} />
                </button>
                <button 
                  className="btn btn-outline btn-sm action-btn !flex-none w-10 sm:w-auto px-0 sm:px-3"
                >
                  <Download size={16} />
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {activeSubTab === 'ranking' ? (
        <div className="card overflow-hidden p-0">
          <div className="p-4 border-b border-border-color flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <h3 className="text-sm font-black uppercase tracking-widest text-text-main">Classificação Geral</h3>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-black text-text-secondary uppercase tracking-widest mr-1">Ordenar por:</span>
              {[
                { key: 'goals', label: 'Gols', icon: <Goal size={12} /> },
                { key: 'assists', label: 'Assists', icon: <Handshake size={12} /> },
                { key: 'saves', label: 'Defesas', icon: <Shield size={12} /> },
                { key: 'dribbles', label: 'Dribles', icon: <Sparkles size={12} /> },
                { key: 'yellowCards', label: 'Cartões', icon: <AlertTriangle size={12} /> },
                { key: 'wins', label: 'Vitórias', icon: <Trophy size={12} /> },
                { key: 'losses', label: 'Derrotas', icon: <X size={12} /> },
                { key: 'games', label: 'Jogos', icon: <Users size={12} /> },
                { key: 'avgRating', label: 'Notas', icon: <Star size={12} /> },
              ].map(btn => (
                <button
                  key={btn.key}
                  onClick={() => handleSort(btn.key)}
                  className={clsx(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all border",
                    sortBy === btn.key 
                      ? "bg-brand-primary/10 border-brand-primary text-brand-primary shadow-sm" 
                      : "bg-bg-tertiary border-border-main text-text-secondary hover:text-text-main hover:border-text-secondary"
                  )}
                >
                  {btn.icon}
                  {btn.label}
                  {sortBy === btn.key && (
                    sortDirection === 'desc' ? <ChevronDown size={10} /> : <ChevronUp size={10} />
                  )}
                </button>
              ))}
            </div>
          </div>
          <div className="table-wrap">
            <table className="finance-table">
              <thead>
                <tr>
                  <th className="w-12 text-center">#</th>
                  <th>Jogador</th>
                  <th className="text-center">Jogos</th>
                  <th className="text-center">V</th>
                  <th className="text-center">E</th>
                  <th className="text-center">D</th>
                  <th className="text-center">Gols</th>
                  <th className="text-center">Assists</th>
                  <th className="text-center">Defesas</th>
                  <th className="text-center">Dribles</th>
                  <th className="text-center">Cartões</th>
                  <th className="text-center">Vitórias %</th>
                  <th className="text-center">Nota</th>
                </tr>
              </thead>
              <tbody>
                {stats.map((s, i) => (
                  <tr key={s.id}>
                    <td className="text-center font-bold text-text-secondary">{i + 1}</td>
                    <td>
                      <div className="flex items-center gap-3">
                        <img 
                          src={s.photoUrl || FALLBACK_AVATAR} 
                          alt={s.name} 
                          className="w-8 h-8 rounded-full object-cover border border-border-color" 
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            const target = e.target as HTMLImageElement;
                            if (target.src !== FALLBACK_AVATAR) {
                              target.src = FALLBACK_AVATAR;
                            }
                          }}
                        />
                        <span className="font-bold text-sm text-text-main">{s.name}</span>
                      </div>
                    </td>
                    <td className="text-center text-text-main">{s.games}</td>
                    <td className="text-center font-bold text-text-main">{s.wins}</td>
                    <td className="text-center text-text-secondary">{s.draws}</td>
                    <td className="text-center text-brand-danger">{s.losses}</td>
                    <td className="text-center font-bold text-brand-info">{s.goals}</td>
                    <td className="text-center font-bold text-brand-primary">{s.assists}</td>
                    <td className="text-center font-bold text-emerald-600">{s.saves}</td>
                    <td className="text-center font-bold text-purple-600">{s.dribbles}</td>
                    <td className="text-center font-bold text-brand-accent">{s.yellowCards}</td>
                    <td className="text-center">
                      <div className="flex flex-col items-center">
                        <span className="text-xs font-bold text-text-main">{s.winRate.toFixed(0)}%</span>
                        <div className="w-12 h-1 bg-bg-tertiary rounded-full mt-1 overflow-hidden">
                          <div className="h-full bg-brand-primary" style={{ width: `${s.winRate}%` }} />
                        </div>
                      </div>
                    </td>
                    <td className="text-center">
                      <div className="flex items-center justify-center gap-1 text-brand-accent font-bold">
                        <Star size={14} fill="currentColor" />
                        {s.avgRating.toFixed(1)}
                      </div>
                    </td>
                  </tr>
                ))}
                {stats.length === 0 && (
                  <tr>
                    <td colSpan={13} className="text-center py-12 text-text-secondary">Nenhum dado para este mês.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="card md:col-span-2">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold flex items-center gap-2 text-text-main">
                  <Goal size={18} className="text-brand-primary" />
                  Placar da Pelada
                </h3>
                <button 
                  onClick={() => {
                    if (!selectedDate) {
                      toast.error("Por favor, selecione uma data primeiro.");
                      return;
                    }
                    setShowLiveMode(true);
                  }}
                  disabled={!selectedDate}
                  className={clsx(
                    "btn btn-sm",
                    sessao?.live ? "btn-danger" : "btn-primary",
                    !selectedDate && "opacity-50 cursor-not-allowed"
                  )}
                >
                  {sessao?.live ? (
                    <>
                      <Radio size={14} className="animate-pulse" />
                      Continuar Ao Vivo
                    </>
                  ) : (
                    <>
                      <Play size={14} fill="currentColor" />
                      {selectedDate ? "Iniciar Modo Ao Vivo" : "Selecione uma Data"}
                    </>
                  )}
                </button>
                {sessao && canManage && (
                  <button 
                    onClick={() => setShowDeleteConfirm(true)}
                    className="btn btn-sm bg-brand-danger/10 text-brand-danger hover:bg-brand-danger/20 border-none"
                    title="Excluir esta pelada"
                  >
                    <Trash2 size={14} />
                    Excluir
                  </button>
                )}
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 sm:gap-8 py-4">
                {/* Time A */}
                <div className={clsx(
                  "flex items-center justify-between sm:flex-col gap-3 p-3 sm:p-0 bg-bg-secondary sm:bg-transparent rounded-xl border border-border-color sm:border-0 transition-all",
                  flashTeam === 'A' && "score-flash"
                )}>
                  <span className="text-sm sm:text-xs font-black text-brand-primary uppercase tracking-wider w-16 sm:w-auto">Time A</span>
                  <input 
                    type="number" 
                    className="w-14 h-14 sm:w-20 sm:h-20 text-2xl sm:text-4xl font-black text-center border-2 border-border-color rounded-xl sm:rounded-2xl focus:border-brand-primary outline-none bg-bg-tertiary text-text-main" 
                    value={sessao?.score?.A || 0}
                    disabled={!canManage}
                    onChange={e => updateScore('A', parseInt(e.target.value) || 0, true)}
                  />
                  {canManage && (
                    <div className="flex gap-1">
                      <button 
                        onClick={() => updateScore('A', -1)}
                        className="w-10 h-10 flex items-center justify-center bg-bg-tertiary border border-border-color rounded-lg text-text-secondary hover:text-text-main hover:bg-bg-secondary active:scale-95 transition-all"
                      >
                        <Minus size={16} />
                      </button>
                      <button 
                        onClick={() => updateScore('A', 1)}
                        className="w-10 h-10 flex items-center justify-center bg-bg-tertiary border border-border-color rounded-lg text-text-secondary hover:text-text-main hover:bg-bg-secondary active:scale-95 transition-all"
                      >
                        <Plus size={16} />
                      </button>
                    </div>
                  )}
                </div>

                <div className="hidden sm:block text-4xl font-black text-border-color">X</div>

                {/* Time B */}
                <div className={clsx(
                  "flex items-center justify-between sm:flex-col gap-3 p-3 sm:p-0 bg-bg-secondary sm:bg-transparent rounded-xl border border-border-color sm:border-0 transition-all",
                  flashTeam === 'B' && "score-flash"
                )}>
                  <span className="text-sm sm:text-xs font-black text-brand-info uppercase tracking-wider w-16 sm:w-auto">Time B</span>
                  <input 
                    type="number" 
                    className="w-14 h-14 sm:w-20 sm:h-20 text-2xl sm:text-4xl font-black text-center border-2 border-border-color rounded-xl sm:rounded-2xl focus:border-brand-info outline-none bg-bg-tertiary text-text-main" 
                    value={sessao?.score?.B || 0}
                    disabled={!canManage}
                    onChange={e => updateScore('B', parseInt(e.target.value) || 0, true)}
                  />
                  {canManage && (
                    <div className="flex gap-1">
                      <button 
                        onClick={() => updateScore('B', -1)}
                        className="w-10 h-10 flex items-center justify-center bg-bg-tertiary border border-border-color rounded-lg text-text-secondary hover:text-text-main hover:bg-bg-secondary active:scale-95 transition-all"
                      >
                        <Minus size={16} />
                      </button>
                      <button 
                        onClick={() => updateScore('B', 1)}
                        className="w-10 h-10 flex items-center justify-center bg-bg-tertiary border border-border-color rounded-lg text-text-secondary hover:text-text-main hover:bg-bg-secondary active:scale-95 transition-all"
                      >
                        <Plus size={16} />
                      </button>
                    </div>
                  )}
                </div>

                {config.teamsCount === 3 && (
                  <>
                    <div className="hidden sm:block text-4xl font-black text-border-color">X</div>

                    {/* Time C */}
                    <div className={clsx(
                      "flex items-center justify-between sm:flex-col gap-3 p-3 sm:p-0 bg-bg-secondary sm:bg-transparent rounded-xl border border-border-color sm:border-0 transition-all",
                      flashTeam === 'C' && "score-flash"
                    )}>
                      <span className="text-sm sm:text-xs font-black text-brand-accent uppercase tracking-wider w-16 sm:w-auto">Time C</span>
                      <input 
                        type="number" 
                        className="w-14 h-14 sm:w-20 sm:h-20 text-2xl sm:text-4xl font-black text-center border-2 border-border-color rounded-xl sm:rounded-2xl focus:border-brand-accent outline-none bg-bg-tertiary text-text-main" 
                        value={sessao?.score?.C || 0}
                        disabled={!canManage}
                        onChange={e => updateScore('C', parseInt(e.target.value) || 0, true)}
                      />
                      {canManage && (
                        <div className="flex gap-1">
                          <button 
                            onClick={() => updateScore('C', -1)}
                            className="w-10 h-10 flex items-center justify-center bg-bg-tertiary border border-border-color rounded-lg text-text-secondary hover:text-text-main hover:bg-bg-secondary active:scale-95 transition-all"
                          >
                            <Minus size={16} />
                          </button>
                          <button 
                            onClick={() => updateScore('C', 1)}
                            className="w-10 h-10 flex items-center justify-center bg-bg-tertiary border border-border-color rounded-lg text-text-secondary hover:text-text-main hover:bg-bg-secondary active:scale-95 transition-all"
                          >
                            <Plus size={16} />
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>

              <div className="form-group mt-4">
                <label className="form-label">Observações</label>
                <textarea 
                  className="form-input h-20 resize-none" 
                  placeholder="Ex: Jogo muito disputado, goleiro do time B brilhou."
                  value={sessao?.note || ''}
                  disabled={!canManage}
                  onChange={e => {
                    if (!groupId) return;
                    const updates = sanitizeEventPayload({ note: e.target.value });
                    updateDoc(doc(db, 'grupos', groupId, 'sessoes', selectedDate), updates);
                  }}
                />
              </div>
            </div>

            <div className="card">
              <h3 className="text-lg font-bold mb-4 flex items-center gap-2 text-text-main">
                <HistoryIcon size={18} className="text-brand-primary" />
                Eventos da Partida
              </h3>
              <div className="space-y-3 max-h-[300px] overflow-y-auto pr-2 custom-scrollbar">
                {sessao?.events?.map(event => {
                  const player = jogadores.find(p => p.id === event.playerId);
                  const target = event.targetPlayerId ? jogadores.find(p => p.id === event.targetPlayerId) : null;
                  return (
                    <div key={event.id} className="flex items-start gap-3 p-2 bg-bg-secondary rounded-lg border border-border-color">
                      <div className="mt-1">
                        {event.type === 'goal' && <Goal size={14} className="text-brand-primary" />}
                        {event.type === 'own_goal' && <Goal size={14} className="text-brand-danger" />}
                        {event.type === 'assist' && <Handshake size={14} className="text-brand-info" />}
                        {event.type === 'save' && <Shield size={14} className="text-brand-primary" />}
                        {event.type === 'yellow' && <AlertTriangle size={14} className="text-brand-accent" />}
                        {event.type === 'nutmeg' && <Sparkles size={14} className="text-brand-accent" />}
                        {event.type === 'lob' && <Sparkles size={14} className="text-brand-accent" />}
                        {event.type === 'skill' && <Sparkles size={14} className="text-brand-info" />}
                        {event.type === 'start' && <Play size={14} className="text-brand-primary" />}
                        {event.type === 'end' && <Square size={14} className="text-brand-danger" />}
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-text-main">
                            {event.type === 'goal' && 'GOL!'}
                            {event.type === 'own_goal' && 'GOL CONTRA!'}
                            {event.type === 'assist' && 'Assistência'}
                            {event.type === 'save' && 'Defesa'}
                            {event.type === 'yellow' && 'Cartão Amarelo'}
                            {event.type === 'nutmeg' && 'Caneta'}
                            {event.type === 'lob' && 'Chapéu'}
                            {event.type === 'skill' && 'Jogada Bonita'}
                            {event.type === 'start' && 'Pelada Iniciada'}
                            {event.type === 'end' && 'Pelada Encerrada'}
                          </span>
                          <span className="text-[10px] text-text-secondary flex items-center gap-1">
                            <Clock size={10} />
                            {event.minute}'
                          </span>
                        </div>
                        {player && (
                          <p className="text-[10px] text-text-secondary">
                            <span className="font-bold text-text-main">{player.name}</span>
                            {event.team ? ` (Time ${event.team})` : ''}
                            {target && (
                              <>
                                <span className="mx-1 text-text-secondary">em</span>
                                <span className="font-bold text-text-main">{target.name}</span>
                              </>
                            )}
                          </p>
                        )}
                        {!player && event.team && (
                          <p className="text-[10px] text-text-secondary">
                            Time {event.team}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
                {(!sessao?.events || sessao.events.length === 0) && (
                  <div className="text-center py-8 text-text-secondary text-xs italic">
                    Nenhum evento registrado ainda.
                  </div>
                )}
              </div>
            </div>
          </div>

          {canManage && (
              <div className="card">
                <h3 className="text-lg font-bold mb-4 flex items-center gap-2 text-text-main">
                  <CheckCircle2 size={18} className="text-brand-primary" />
                  Confirmar Pelada
                </h3>
                <p className="text-sm text-text-secondary mb-6">Certifique-se de que todos os gols e assistências foram lançados antes de salvar.</p>
                <button onClick={handleSaveSessao} className="btn btn-primary w-full py-4">
                  <Save size={20} />
                  Salvar Estatísticas
                </button>
              </div>
            )}

            <div className="card">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-6 gap-4">
                <h3 className="text-lg font-bold text-text-main flex items-center gap-2">
                  <User size={18} className="text-brand-primary" />
                  Estatísticas Individuais
                </h3>
              {canManage && (
                <button 
                  onClick={() => setShowAddPlayer(!showAddPlayer)}
                  className="btn btn-outline py-2 text-xs flex items-center gap-2"
                >
                  <Users size={16} />
                  {showAddPlayer ? 'Fechar Lista' : 'Adicionar Jogador'}
                </button>
              )}
            </div>

            {showAddPlayer && canManage && (
              <div className="mb-8 p-6 bg-bg-tertiary rounded-2xl border border-border-main animate-in fade-in slide-in-from-top-4">
                <h4 className="text-[10px] font-black uppercase tracking-widest text-text-secondary mb-4">Todos os Jogadores</h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                  {jogadores
                    .filter(p => !sessionAttendance[p.id])
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map(p => (
                      <button
                        key={p.id}
                        onClick={() => setSessionAttendance(prev => ({ ...prev, [p.id]: true }))}
                        className="flex items-center gap-3 p-3 bg-bg-primary rounded-xl border border-border-main hover:border-brand-primary hover:shadow-lg transition-all text-left group"
                      >
                        <div className="w-8 h-8 rounded-full bg-brand-primary/10 flex items-center justify-center text-xs font-black text-brand-primary group-hover:bg-brand-primary group-hover:text-white transition-colors">
                          {p.name[0]}
                        </div>
                        <span className="text-xs font-bold truncate">{p.name}</span>
                      </button>
                    ))
                  }
                </div>
              </div>
            )}

            <div className="table-wrap">
              <table className="finance-table">
                <thead>
                  <tr>
                    <th>Jogador</th>
                    <th className="text-center">Gols</th>
                    <th className="text-center">Assists</th>
                    <th className="text-center">Defesas</th>
                    <th className="text-center">Dribles</th>
                    <th className="text-center">Cartões</th>
                    <th className="text-center">Nota</th>
                    <th>Comentário</th>
                    {canManage && <th className="text-center">Ações</th>}
                  </tr>
                </thead>
                <tbody>
                  {playersInSession.map(p => {
                    const pStat = sessao?.stats?.[p.id] || { goals: 0, assists: 0, saves: 0, yellowCards: 0, dribbles: 0, rating: 0, comment: '' };
                    const displayTeam = sessao?.teamSnapshot?.[p.id] || p.team;
                    return (
                      <tr key={p.id}>
                        <td>
                          <div className="flex items-center gap-2">
                            <span className={clsx(
                              "w-2 h-2 rounded-full",
                              displayTeam === 'A' ? "bg-brand-primary" : displayTeam === 'B' ? "bg-brand-info" : displayTeam === 'C' ? "bg-brand-accent" : "bg-text-muted"
                            )} />
                            <span className="font-bold text-sm text-text-main">{p.name}</span>
                          </div>
                        </td>
                        <td className="text-center">
                          <input 
                            type="number" 
                            className="w-12 text-center form-input p-1" 
                            value={pStat.goals}
                            disabled={!canManage}
                            onChange={e => updatePlayerStat(p.id, 'goals', parseInt(e.target.value) || 0)}
                          />
                        </td>
                        <td className="text-center">
                          <input 
                            type="number" 
                            className="w-12 text-center form-input p-1" 
                            value={pStat.assists}
                            disabled={!canManage}
                            onChange={e => updatePlayerStat(p.id, 'assists', parseInt(e.target.value) || 0)}
                          />
                        </td>
                        <td className="text-center">
                          <input 
                            type="number" 
                            className="w-12 text-center form-input p-1" 
                            value={pStat.saves || 0}
                            disabled={!canManage}
                            onChange={e => updatePlayerStat(p.id, 'saves', parseInt(e.target.value) || 0)}
                          />
                        </td>
                        <td className="text-center">
                          <input 
                            type="number" 
                            className="w-12 text-center form-input p-1" 
                            value={pStat.dribbles || 0}
                            disabled={!canManage}
                            onChange={e => updatePlayerStat(p.id, 'dribbles', parseInt(e.target.value) || 0)}
                          />
                        </td>
                        <td className="text-center">
                          <input 
                            type="number" 
                            className="w-12 text-center form-input p-1" 
                            value={pStat.yellowCards || 0}
                            disabled={!canManage}
                            onChange={e => updatePlayerStat(p.id, 'yellowCards', parseInt(e.target.value) || 0)}
                          />
                        </td>
                        <td className="text-center">
                          <div className="flex items-center justify-center gap-1">
                            {[1, 2, 3, 4, 5].map(star => (
                              <button 
                                key={star}
                                onClick={() => canManage && updatePlayerStat(p.id, 'rating', star)}
                                className={clsx("transition-colors", star <= pStat.rating ? "text-brand-accent" : "text-bg-tertiary", !canManage && "cursor-default")}
                              >
                                <Star size={14} fill={star <= pStat.rating ? "currentColor" : "none"} />
                              </button>
                            ))}
                          </div>
                        </td>
                        <td>
                          <input 
                            type="text" 
                            className="w-full text-xs form-input p-1" 
                            placeholder="Comentário..."
                            value={pStat.comment}
                            disabled={!canManage}
                            onChange={e => updatePlayerStat(p.id, 'comment', e.target.value)}
                          />
                        </td>
                        {canManage && (
                          <td className="text-center">
                            <button
                              onClick={() => {
                                setSessionAttendance(prev => {
                                  const next = { ...prev };
                                  delete next[p.id];
                                  return next;
                                });
                              }}
                              className="p-1.5 text-text-secondary hover:text-brand-accent transition-colors"
                              title="Remover da Pelada"
                            >
                              <X size={16} />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                  {playersInSession.length === 0 && (
                    <tr>
                      <td colSpan={canManage ? 9 : 8} className="text-center py-8 text-text-secondary">Nenhum jogador na pelada. Use o botão acima para adicionar.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
