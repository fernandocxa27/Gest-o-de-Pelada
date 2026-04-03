/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { Trophy, Star, Goal, Handshake, Calendar, User, Printer, Search, ChevronUp, ChevronDown, X, Filter, Medal, Users, TrendingUp, Shield, Sparkles, AlertTriangle } from 'lucide-react';
import { format, parseISO, getYear, getMonth } from 'date-fns';
import { ptBR } from 'date-fns/locale';

const FALLBACK_AVATAR = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' rx='50' fill='%23122a36'/%3E%3Ccircle cx='50' cy='35' r='16' fill='%23cce0ec'/%3E%3Crect x='22' y='58' width='56' rx='12' height='24' fill='%23cce0ec'/%3E%3C/svg%3E";

import { db, auth } from '../firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, getDocs, doc, getDoc } from 'firebase/firestore';
import { Sessao, Jogador } from '../types';
import clsx from 'clsx';

import { SYSTEM_NAME, SYSTEM_LOGO } from '../constants/system';

interface DashRankingProps {
  isModal?: boolean;
  onClose?: () => void;
}

export default function DashRanking({ isModal, onClose }: DashRankingProps) {
  const context = useApp();
  const canManage = context.userRole === 'admin' || context.userRole === 'treasurer';
  
  const urlParams = new URLSearchParams(window.location.search);
  const dashGroupId = urlParams.get('gid');

  const [standaloneData, setStandaloneData] = useState<{
    sessoes: { [id: string]: Sessao };
    jogadores: Jogador[];
    ledger: any[];
    config: any;
    loading: boolean;
  } | null>(dashGroupId && !isModal ? { sessoes: {}, jogadores: [], ledger: [], config: null, loading: true } : null);

  const [authStatus, setAuthStatus] = useState<'loading' | 'authenticated' | 'unauthenticated'>('loading');
  const [fetchError, setFetchError] = useState<string | null>(null);

  useEffect(() => {
    if (!dashGroupId || isModal) {
      setAuthStatus('authenticated');
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        setAuthStatus('authenticated');
      } else {
        setAuthStatus('unauthenticated');
      }
    });
    return () => unsubscribe();
  }, [dashGroupId, isModal]);

  useEffect(() => {
    if (dashGroupId && !isModal && authStatus === 'authenticated') {
      const fetchData = async () => {
        try {
          const timeout = new Promise((_, reject) => 
            setTimeout(() => reject(new Error('Tempo limite de 10 segundos excedido')), 10000)
          );

          const load = async () => {
            // Fetch config
            const configDoc = await getDoc(doc(db, 'grupos', dashGroupId));
            const configData = configDoc.exists() ? configDoc.data() : null;

            // Fetch players
            const playersSnap = await getDocs(collection(db, 'grupos', dashGroupId, 'jogadores'));
            const playersData = playersSnap.docs.map(d => ({ id: d.id, ...d.data() } as Jogador));

            // Fetch sessions
            const sessionsSnap = await getDocs(collection(db, 'grupos', dashGroupId, 'sessoes'));
            const sessionsData: { [id: string]: Sessao } = {};
            sessionsSnap.docs.forEach(d => {
              sessionsData[d.id] = d.data() as Sessao;
            });

            // Fetch ledger
            const ledgerSnap = await getDocs(collection(db, 'grupos', dashGroupId, 'ledger'));
            const ledgerData = ledgerSnap.docs.map(d => ({ id: d.id, ...d.data() }));

            return {
              sessoes: sessionsData,
              jogadores: playersData,
              ledger: ledgerData,
              config: configData,
              loading: false
            };
          };

          const data = await Promise.race([load(), timeout]) as any;
          setStandaloneData(data);
        } catch (error: any) {
          console.error("Error fetching standalone dashboard data:", error);
          setFetchError(error.message);
        }
      };
      fetchData();
    }
  }, [dashGroupId, isModal, authStatus]);

  const sessoes = standaloneData?.sessoes || context.sessoes;
  const jogadores = standaloneData?.jogadores || context.jogadores;
  const ledger = standaloneData?.ledger || context.ledger;
  const config = standaloneData?.config || context.config;
  const loading = standaloneData ? standaloneData.loading : context.loading;
  
  // Filter states
  const [filterYear, setFilterYear] = useState<string>(new Date().getFullYear().toString());
  const [filterMonth, setFilterMonth] = useState<string>('all'); // 1-12, or 'all'
  const [searchQuery, setSearchQuery] = useState('');
  const [sortConfig, setSortConfig] = useState<{ key: string, direction: 'asc' | 'desc' }>({ key: 'goals', direction: 'desc' });

  // Available years from sessions
  const availableYears = useMemo(() => {
    const years = new Set<number>();
    years.add(new Date().getFullYear());
    Object.values(sessoes).forEach(s => {
      years.add(getYear(parseISO(s.date)));
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [sessoes]);

  const months = [
    { value: 'all', label: 'Ano Todo' },
    { value: '1', label: 'Janeiro' },
    { value: '2', label: 'Fevereiro' },
    { value: '3', label: 'Março' },
    { value: '4', label: 'Abril' },
    { value: '5', label: 'Maio' },
    { value: '6', label: 'Junho' },
    { value: '7', label: 'Julho' },
    { value: '8', label: 'Agosto' },
    { value: '9', label: 'Setembro' },
    { value: '10', label: 'Outubro' },
    { value: '11', label: 'Novembro' },
    { value: '12', label: 'Dezembro' },
  ];

  const stats = useMemo(() => {
    const FALLBACK_AVATAR = config?.logoUrl || SYSTEM_LOGO;

    // 1. Acumulador seguro para todos os jogadores
    let agg: { [id: string]: any } = {};
    jogadores.forEach(p => {
      agg[p.id] = { 
        id: p.id, 
        name: p.name, 
        photo: p.photoUrl || FALLBACK_AVATAR, 
        pres: 0, 
        goals: 0, 
        assists: 0, 
        saves: 0,
        yellowCards: 0,
        dribbles: 0,
        wins: 0, 
        losses: 0,
        draws: 0,
        ratingSum: 0, 
        ratingCount: 0 
      };
    });

    let totalGoals = 0;
    const sessionDates = new Set<string>();

    // 2. Loop nas Sessões e Mapeamento Direto
    Object.values(sessoes).forEach(s => {
      if (!s || !s.date) return;
      
      // REGRA DE OURO: Ignorar jogos em andamento (não salvos)
      if (!s.statsConfirmedAt) return;

      // Filtro de data do Dashboard (Ano e Mês)
      const sDate = parseISO(s.date);
      const sYear = getYear(sDate).toString();
      const sMonth = (getMonth(sDate) + 1).toString();

      const yearMatch = sYear === filterYear;
      const monthMatch = filterMonth === 'all' || sMonth === filterMonth;

      if (!yearMatch || !monthMatch) return;

      sessionDates.add(s.date.substring(0, 10));
      const stats = s.stats || {};
      
      // Determina vencedor para o cálculo de vitórias (wins)
      const winner = s.score.A > s.score.B && s.score.A > (s.score.C || 0) ? 'A' :
                     s.score.B > s.score.A && s.score.B > (s.score.C || 0) ? 'B' :
                     (s.score.C || 0) > s.score.A && (s.score.C || 0) > s.score.B ? 'C' : null;

      jogadores.forEach(p => {
        const present = s.attendance && s.attendance[p.id];
        const pStats = stats[p.id];
        
        if (present || pStats) {
           agg[p.id].pres += 1;
           
           // Cálculo de vitórias, empates e derrotas
           const team = s.teamSnapshot?.[p.id];
           if (team) {
             if (winner) {
               if (team === winner) {
                 agg[p.id].wins += 1;
               } else {
                 agg[p.id].losses += 1;
               }
             } else {
               agg[p.id].draws += 1;
             }
           }
        }
        
        if (pStats) {
           agg[p.id].goals += Number(pStats.goals || 0);
           agg[p.id].assists += Number(pStats.assists || 0);
           agg[p.id].saves += Number(pStats.saves || 0);
           agg[p.id].yellowCards += Number(pStats.yellowCards || 0);
           agg[p.id].dribbles += Number(pStats.dribbles || 0);
           totalGoals += Number(pStats.goals || 0);
           if (pStats.rating > 0) {
               agg[p.id].ratingSum += Number(pStats.rating);
               agg[p.id].ratingCount += 1;
           }
        }
      });
    });

    // 3. Converte o objeto agg em um Array e calcula médias
    const arr = Object.values(agg).map((item: any) => ({
      ...item,
      games: item.pres,
      winRate: item.pres > 0 ? (item.wins / item.pres) * 100 : 0,
      avgRating: item.ratingCount > 0 ? item.ratingSum / item.ratingCount : 0,
      player: jogadores.find(p => p.id === item.id)
    }));

    // 4. Filtro de busca e Ordenação
    const allStats = [...arr];
    let ranking = arr.filter(item => item.name.toLowerCase().includes(searchQuery.toLowerCase()));

    ranking.sort((a, b) => {
      const valA = (a as any)[sortConfig.key];
      const valB = (b as any)[sortConfig.key];
      
      if (valA !== valB) {
        if (sortConfig.direction === 'asc') return valA > valB ? 1 : -1;
        return valA < valB ? 1 : -1;
      }
      
      // Fallback to goals if values are equal and not already sorting by goals
      if (sortConfig.key !== 'goals') {
        const goalsA = (a as any).goals || 0;
        const goalsB = (b as any).goals || 0;
        if (goalsA !== goalsB) return goalsB - goalsA;
      }
      
      // Secondary fallback to assists
      if (sortConfig.key !== 'assists') {
        const assistsA = (a as any).assists || 0;
        const assistsB = (b as any).assists || 0;
        if (assistsA !== assistsB) return assistsB - assistsA;
      }

      return 0;
    });

    const totalGames = sessionDates.size;
    const activePlayers = allStats.filter(r => r.games > 0).length;

    // Top 5 lists
    const top5Gols = [...allStats]
      .filter(r => r.goals > 0)
      .sort((a, b) => b.goals - a.goals || b.assists - a.assists)
      .slice(0, 5);

    const top5Assists = [...allStats]
      .filter(r => r.assists > 0)
      .sort((a, b) => b.assists - a.assists || b.goals - a.goals)
      .slice(0, 5);

    const top5Rating = [...allStats]
      .filter(r => r.avgRating > 0)
      .sort((a, b) => b.avgRating - a.avgRating || b.goals - a.goals)
      .slice(0, 5);

    // Mensalistas Count
    let mensalistasCount = 0;
    let mensalistasLabel = "";

    if (filterMonth !== 'all') {
      const monthKey = `${filterYear}-${filterMonth.padStart(2, '0')}`;
      const unique: { [id: string]: number } = {};
      ledger.forEach(e => {
        if (e.kind === 'charge' && e.category === 'mensalidade' && e.monthRef === monthKey) {
          unique[e.playerId] = 1;
        }
      });
      mensalistasCount = Object.keys(unique).length;
      mensalistasLabel = `Mensalistas (${months.find(m => m.value === filterMonth)?.label})`;
    } else {
      const unique: { [id: string]: number } = {};
      ledger.forEach(e => {
        if (e.kind === 'charge' && e.category === 'mensalidade') {
          const yr = String(e.monthRef || '').slice(0, 4);
          if (yr === filterYear) {
            unique[e.playerId] = 1;
          }
        }
      });
      mensalistasCount = Object.keys(unique).length;
      mensalistasLabel = `Mensalistas em ${filterYear}`;
    }

    return { ranking, allStats, totalGoals, totalGames, activePlayers, top5Gols, top5Assists, top5Rating, mensalistasCount, mensalistasLabel };
  }, [sessoes, jogadores, ledger, filterYear, filterMonth, searchQuery, sortConfig, config?.logoUrl]);

  const handleSort = (key: string) => {
    setSortConfig(prev => ({
      key,
      direction: prev.key === key && prev.direction === 'desc' ? 'asc' : 'desc'
    }));
  };

  const periodLabel = useMemo(() => {
    const monthLabel = months.find(m => m.value === filterMonth)?.label;
    return filterMonth === 'all' ? `Ano de ${filterYear}` : `${monthLabel} ${filterYear}`;
  }, [filterYear, filterMonth]);

  if (dashGroupId && !isModal) {
    if (authStatus === 'loading' || (authStatus === 'authenticated' && loading)) {
      return (
        <div className="min-h-screen bg-bg-primary flex flex-col items-center justify-center text-text-main gap-4 font-sans">
          <div className="text-5xl animate-bounce">⚽</div>
          <div className="text-lg font-bold">Carregando Dashboard...</div>
        </div>
      );
    }

    if (authStatus === 'unauthenticated') {
      return (
        <div className="min-h-screen bg-bg-primary flex flex-col items-center justify-center text-text-main gap-4 font-sans p-4 text-center">
          <div className="text-5xl">⚽</div>
          <div className="text-xl font-black">Faça login para ver o Dashboard</div>
          <button 
            onClick={() => window.close()}
            className="btn btn-primary px-8"
          >
            Fechar
          </button>
        </div>
      );
    }

    if (fetchError) {
      return (
        <div className="min-h-screen bg-bg-primary flex flex-col items-center justify-center text-text-main gap-4 font-sans p-4 text-center">
          <div className="text-5xl">⚠️</div>
          <div className="text-lg font-black">Erro ao carregar Dashboard</div>
          <div className="text-sm text-text-secondary">{fetchError}</div>
          <button 
            onClick={() => window.location.reload()}
            className="btn btn-primary px-8"
          >
            Tentar novamente
          </button>
        </div>
      );
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-bg-primary flex items-center justify-center text-text-main">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand-primary"></div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen bg-bg-primary text-text-main font-sans ${isModal ? 'fixed inset-0 z-[100] overflow-y-auto' : ''}`}>
      <style>{`
        @media print {
          .no-print { display: none !important; }
          body { background: white !important; color: black !important; }
          .card { border: 1px solid #eee !important; box-shadow: none !important; color: black !important; background: white !important; }
          .text-text-main { color: black !important; }
          .bg-bg-primary { background: white !important; }
          .bg-bg-secondary { background: white !important; border: 1px solid #eee !important; }
        }
        .btn-touch { min-height: 44px; }
        .text-base-mobile { font-size: 13px; }
        @media (min-width: 768px) {
          .text-base-mobile { font-size: 14px; }
        }
      `}</style>

      <div className="max-w-7xl mx-auto p-4 sm:p-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-10 gap-8">
          <div className="flex items-center gap-5">
            {isModal && (
              <button onClick={onClose} className="no-print p-2.5 hover:bg-bg-secondary rounded-xl border border-border-main/50 transition-all active:scale-90 mr-2">
                <X size={20} />
              </button>
            )}
            <div className="relative group">
              <img 
                src={config?.logoUrl || SYSTEM_LOGO} 
                alt="Logo" 
                className="relative w-14 h-14 sm:w-20 sm:h-20 object-contain"
                referrerPolicy="no-referrer"
                onError={(e) => {
                  const target = e.target as HTMLImageElement;
                  if (target.src !== SYSTEM_LOGO) {
                    target.src = SYSTEM_LOGO;
                  }
                }}
              />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tighter uppercase flex items-center gap-3 text-text-main">
                Ranking <div className="p-1.5 bg-brand-accent/10 rounded-lg"><Trophy size={24} className="text-brand-accent" /></div>
              </h1>
              <div className="flex items-center gap-3 mt-2">
                <span className="px-2.5 py-1 bg-brand-primary/20 text-brand-primary text-[10px] font-black rounded-md uppercase tracking-[0.2em] border border-brand-primary/20">
                  {periodLabel}
                </span>
                <p className="text-text-muted text-[10px] sm:text-xs font-bold uppercase tracking-[0.15em] opacity-70">{config?.name}</p>
              </div>
            </div>
          </div>
          
          <div className="flex flex-wrap items-center gap-3 no-print w-full sm:w-auto px-[10px] sm:px-0">
            <div className="relative flex-1 sm:flex-none">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary" size={16} />
              <input 
                type="text"
                placeholder="Buscar jogador..."
                className="form-input pl-10 w-full sm:w-48"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
              />
            </div>
            {canManage && (
              <button 
                onClick={() => window.print()} 
                className="btn btn-primary flex-auto sm:flex-none"
              >
                <Printer size={18} />
                <span className="hidden sm:inline">Imprimir / PDF</span>
              </button>
            )}
          </div>
        </div>

        {/* Filters Section */}
        <div className="no-print bg-bg-secondary p-4 rounded-xl border border-border-color mb-8">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 items-end">
            <div className="space-y-1.5">
              <label className="text-[10px] font-black text-text-secondary uppercase tracking-widest ml-1">Ano</label>
              <select 
                className="form-input w-full"
                value={filterYear}
                onChange={e => setFilterYear(e.target.value)}
              >
                {availableYears.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-black text-text-secondary uppercase tracking-widest ml-1">Mês</label>
              <select 
                className="form-input w-full"
                value={filterMonth}
                onChange={e => setFilterMonth(e.target.value)}
              >
                {months.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </div>
            <div className="col-span-2 sm:col-span-2">
              <button className="w-full btn btn-outline">
                <Filter size={16} />
                Aplicar Filtros
              </button>
            </div>
          </div>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-8">
          <div className="card p-3 sm:p-6">
            <div className="flex items-center justify-between mb-2 sm:mb-3">
              <span className="text-[9px] sm:text-[10px] font-black text-text-secondary uppercase tracking-widest">Partidas</span>
              <Calendar size={14} className="text-brand-primary sm:w-4 sm:h-4" />
            </div>
            <div className="text-xl sm:text-3xl font-black">{stats.totalGames}</div>
            <div className="mt-1 text-[9px] sm:text-[10px] text-text-secondary font-bold uppercase">No período</div>
          </div>
          <div className="card p-3 sm:p-6">
            <div className="flex items-center justify-between mb-2 sm:mb-3">
              <span className="text-[9px] sm:text-[10px] font-black text-text-secondary uppercase tracking-widest">Total Gols</span>
              <Goal size={14} className="text-brand-primary sm:w-4 sm:h-4" />
            </div>
            <div className="text-xl sm:text-3xl font-black text-brand-primary">{stats.totalGoals}</div>
            <div className="mt-1 text-[9px] sm:text-[10px] text-text-secondary font-bold uppercase">Bolas na rede</div>
          </div>
          <div className="card p-3 sm:p-6">
            <div className="flex items-center justify-between mb-2 sm:mb-3">
              <span className="text-[9px] sm:text-[10px] font-black text-text-secondary uppercase tracking-widest">Média Gols</span>
              <TrendingUp size={14} className="text-brand-accent sm:w-4 sm:h-4" />
            </div>
            <div className="text-xl sm:text-3xl font-black text-brand-accent">{(stats.totalGoals / (stats.totalGames || 1)).toFixed(1)}</div>
            <div className="mt-1 text-[9px] sm:text-[10px] text-text-secondary font-bold uppercase">Por partida</div>
          </div>
          <div className="card p-3 sm:p-6">
            <div className="flex items-center justify-between mb-2 sm:mb-3">
              <span className="text-[9px] sm:text-[10px] font-black text-text-secondary uppercase tracking-widest">Mensalistas</span>
              <Users size={14} className="text-brand-info sm:w-4 sm:h-4" />
            </div>
            <div className="text-xl sm:text-3xl font-black text-brand-info">{stats.mensalistasCount}</div>
            <div className="mt-1 text-[9px] sm:text-[10px] text-text-secondary font-bold uppercase truncate">{stats.mensalistasLabel}</div>
          </div>
        </div>

        {/* Top 3 Section */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
          {/* Artilheiro */}
          <div className="card overflow-hidden flex flex-col p-0">
            <div className="p-4 bg-brand-primary/10 border-b border-border-color flex items-center justify-between">
              <h3 className="text-[10px] font-black uppercase tracking-widest text-brand-primary">🦁 Artilharia (Gols)</h3>
              <Medal size={16} className="text-brand-accent" />
            </div>
            <div className="p-4 flex-1 space-y-3">
              {stats.top5Gols.length > 0 ? stats.top5Gols.map((item, idx) => (
                <div key={item.id} className={`flex items-center justify-between p-2 rounded-lg ${idx === 0 ? 'bg-brand-accent/10 border border-brand-accent/20' : 'hover:bg-bg-tertiary/30'}`}>
                  <div className="flex items-center gap-3">
                    <span className={`w-6 text-center font-black ${idx === 0 ? 'text-brand-accent' : idx === 1 ? 'text-gray-300' : idx === 2 ? 'text-orange-400' : 'text-text-secondary'}`}>
                      {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}.`}
                    </span>
                    {item.player?.photoUrl ? (
                      <img src={item.player.photoUrl} alt={item.name} className="w-8 h-8 rounded-full object-cover border border-border-color" referrerPolicy="no-referrer" />
                    ) : (
                      <img src={FALLBACK_AVATAR} alt={item.name} className="w-8 h-8 rounded-full object-cover border border-border-color" />
                    )}
                    <span className={`text-sm font-bold truncate max-w-[120px] ${idx === 0 ? 'text-brand-accent' : 'text-text-main'}`}>{item.name}</span>
                  </div>
                  <span className="text-sm font-black text-brand-primary">{item.goals} <span className="text-[10px] font-bold text-text-secondary">GOLS</span></span>
                </div>
              )) : (
                <div className="text-center py-8 text-text-secondary text-xs font-bold uppercase tracking-widest">Nenhum gol registrado</div>
              )}
            </div>
          </div>

          {/* Assistências */}
          <div className="card overflow-hidden flex flex-col p-0">
            <div className="p-4 bg-brand-info/10 border-b border-border-color flex items-center justify-between">
              <h3 className="text-[10px] font-black uppercase tracking-widest text-brand-info">🎯 Rei das Assistências</h3>
              <Medal size={16} className="text-gray-400" />
            </div>
            <div className="p-4 flex-1 space-y-3">
              {stats.top5Assists.length > 0 ? stats.top5Assists.map((item, idx) => (
                <div key={item.id} className={`flex items-center justify-between p-2 rounded-lg ${idx === 0 ? 'bg-brand-info/10 border border-brand-info/20' : 'hover:bg-bg-tertiary/30'}`}>
                  <div className="flex items-center gap-3">
                    <span className={`w-6 text-center font-black ${idx === 0 ? 'text-brand-info' : idx === 1 ? 'text-gray-300' : idx === 2 ? 'text-orange-400' : 'text-text-secondary'}`}>
                      {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}.`}
                    </span>
                    {item.player?.photoUrl ? (
                      <img src={item.player.photoUrl} alt={item.name} className="w-8 h-8 rounded-full object-cover border border-border-color" referrerPolicy="no-referrer" />
                    ) : (
                      <img src={FALLBACK_AVATAR} alt={item.name} className="w-8 h-8 rounded-full object-cover border border-border-color" />
                    )}
                    <span className={`text-sm font-bold truncate max-w-[120px] ${idx === 0 ? 'text-brand-info' : 'text-text-main'}`}>{item.name}</span>
                  </div>
                  <span className="text-sm font-black text-brand-info">{item.assists} <span className="text-[10px] font-bold text-text-secondary">ASSIST</span></span>
                </div>
              )) : (
                <div className="text-center py-8 text-text-secondary text-xs font-bold uppercase tracking-widest">Nenhuma assistência</div>
              )}
            </div>
          </div>

          {/* Craque */}
          <div className="card overflow-hidden flex flex-col p-0">
            <div className="p-4 bg-brand-accent/10 border-b border-border-color flex items-center justify-between">
              <h3 className="text-[10px] font-black uppercase tracking-widest text-brand-accent">⭐ Craque (Maior Nota)</h3>
              <Medal size={16} className="text-orange-400" />
            </div>
            <div className="p-4 flex-1 space-y-3">
              {stats.top5Rating.length > 0 ? stats.top5Rating.map((item, idx) => (
                <div key={item.id} className={`flex items-center justify-between p-2 rounded-lg ${idx === 0 ? 'bg-brand-accent/10 border border-brand-accent/20' : 'hover:bg-bg-tertiary/30'}`}>
                  <div className="flex items-center gap-3">
                    <span className={`w-6 text-center font-black ${idx === 0 ? 'text-brand-accent' : idx === 1 ? 'text-gray-300' : idx === 2 ? 'text-orange-400' : 'text-text-secondary'}`}>
                      {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}.`}
                    </span>
                    {item.player?.photoUrl ? (
                      <img src={item.player.photoUrl} alt={item.name} className="w-8 h-8 rounded-full object-cover border border-border-color" referrerPolicy="no-referrer" />
                    ) : (
                      <img src={FALLBACK_AVATAR} alt={item.name} className="w-8 h-8 rounded-full object-cover border border-border-color" />
                    )}
                    <span className={`text-sm font-bold truncate max-w-[120px] ${idx === 0 ? 'text-brand-accent' : 'text-text-main'}`}>{item.name}</span>
                  </div>
                  <span className="text-sm font-black text-brand-accent">{item.avgRating.toFixed(1)} <span className="text-[10px] font-bold text-text-secondary">NOTA</span></span>
                </div>
              )) : (
                <div className="text-center py-8 text-text-secondary text-xs font-bold uppercase tracking-widest">Nenhuma nota registrada</div>
              )}
            </div>
          </div>
        </div>

        {/* Ranking Table / Mobile Cards */}
        <div className="card overflow-hidden p-0">
          <div className="p-6 border-b border-border-color flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-col">
              <h3 className="font-black uppercase tracking-widest text-sm text-text-main">Ranking Geral</h3>
              <span className="text-[10px] text-text-secondary font-bold uppercase">{stats.ranking.length} Jogadores</span>
            </div>
            
            <div className="flex flex-wrap items-center gap-2 no-print">
              <span className="text-[9px] font-black text-text-secondary uppercase tracking-widest mr-1">Ordenar por:</span>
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
                    sortConfig.key === btn.key 
                      ? "bg-brand-primary/10 border-brand-primary text-brand-primary shadow-sm" 
                      : "bg-bg-tertiary border-border-main text-text-secondary hover:text-text-main hover:border-text-secondary"
                  )}
                >
                  {btn.icon}
                  {btn.label}
                  {sortConfig.key === btn.key && (
                    sortConfig.direction === 'desc' ? <ChevronDown size={10} /> : <ChevronUp size={10} />
                  )}
                </button>
              ))}
            </div>
          </div>
          
          {/* Desktop Table */}
          <div className="hidden md:block table-wrap">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-[10px] uppercase font-black text-text-secondary tracking-widest border-b border-border-color">
                  <th className="px-6 py-4 cursor-pointer hover:text-text-main" onClick={() => handleSort('name')}>Jogador</th>
                  <th className="px-6 py-4 text-center cursor-pointer hover:text-text-main" onClick={() => handleSort('games')}>Presenças</th>
                  <th className="px-6 py-4 text-center cursor-pointer hover:text-text-main" onClick={() => handleSort('wins')}>V</th>
                  <th className="px-6 py-4 text-center cursor-pointer hover:text-text-main" onClick={() => handleSort('draws')}>E</th>
                  <th className="px-6 py-4 text-center cursor-pointer hover:text-text-main" onClick={() => handleSort('losses')}>D</th>
                  <th className="px-6 py-4 text-center cursor-pointer hover:text-text-main" onClick={() => handleSort('winRate')}>% Vitórias</th>
                  <th className="px-6 py-4 text-center cursor-pointer hover:text-text-main" onClick={() => handleSort('goals')}>Gols</th>
                  <th className="px-6 py-4 text-center cursor-pointer hover:text-text-main" onClick={() => handleSort('assists')}>Assist</th>
                  <th className="px-6 py-4 text-center cursor-pointer hover:text-text-main" onClick={() => handleSort('saves')}>Defesas</th>
                  <th className="px-6 py-4 text-center cursor-pointer hover:text-text-main" onClick={() => handleSort('dribbles')}>Dribles</th>
                  <th className="px-6 py-4 text-center cursor-pointer hover:text-text-main" onClick={() => handleSort('yellowCards')}>Cartões</th>
                  <th className="px-6 py-4 text-center cursor-pointer hover:text-text-main" onClick={() => handleSort('avgRating')}>Nota Média</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-color">
                {stats.ranking.map((s, i) => (
                  <tr key={s.id} className="hover:bg-bg-tertiary/50 transition-colors group">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-black text-text-secondary w-4">{i + 1}</span>
                        {s.player?.photoUrl ? (
                          <img src={s.player.photoUrl} alt={s.player.name} className="w-10 h-10 rounded-full object-cover border border-border-color" referrerPolicy="no-referrer" />
                        ) : (
                          <img src={FALLBACK_AVATAR} alt={s.player?.name} className="w-10 h-10 rounded-full object-cover border border-border-color" />
                        )}
                        <div className="flex flex-col">
                          <span className="font-bold text-sm text-text-main group-hover:text-brand-primary transition-colors">{s.player?.name}</span>
                          <span className="text-[10px] text-text-secondary uppercase font-black">{s.player?.position}</span>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-center font-bold text-text-main">{s.games}</td>
                    <td className="px-6 py-4 text-center font-bold text-text-main">{s.wins}</td>
                    <td className="px-6 py-4 text-center text-text-secondary">{s.draws}</td>
                    <td className="px-6 py-4 text-center text-brand-danger">{s.losses}</td>
                    <td className="px-6 py-4 text-center">
                      <span className="px-2 py-0.5 bg-brand-info/10 text-brand-info text-[10px] font-black rounded">{s.winRate.toFixed(0)}%</span>
                    </td>
                    <td className="px-6 py-4 text-center font-black text-brand-primary">{s.goals}</td>
                    <td className="px-6 py-4 text-center font-black text-brand-info">{s.assists}</td>
                    <td className="px-6 py-4 text-center font-black text-emerald-600">{s.saves}</td>
                    <td className="px-6 py-4 text-center font-black text-purple-600">{s.dribbles}</td>
                    <td className="px-6 py-4 text-center font-black text-brand-accent">{s.yellowCards}</td>
                    <td className="px-6 py-4 text-center">
                      <div className="flex items-center justify-center gap-1 text-brand-accent font-black">
                        <Star size={12} fill="currentColor" />
                        {s.avgRating.toFixed(1)}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden divide-y divide-border-color">
            {stats.ranking.map((s, i) => (
              <div key={s.id} className="p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-black text-text-secondary">{i + 1}º</span>
                    {s.player?.photoUrl ? (
                      <img src={s.player.photoUrl} alt={s.player.name} className="w-10 h-10 rounded-full object-cover border border-border-color" referrerPolicy="no-referrer" />
                    ) : (
                      <img src={FALLBACK_AVATAR} alt={s.player?.name} className="w-10 h-10 rounded-full object-cover border border-border-color" />
                    )}
                    <div className="flex flex-col">
                      <span className="font-bold text-base-mobile text-text-main">{s.player?.name}</span>
                      <span className="text-[10px] text-text-secondary uppercase font-black">{s.player?.position}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-brand-accent font-black">
                    <Star size={14} fill="currentColor" />
                    {s.avgRating.toFixed(1)}
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  <div className="bg-bg-tertiary p-2 rounded-lg text-center">
                    <p className="text-[9px] font-black text-text-secondary uppercase mb-1">Jogos</p>
                    <p className="text-sm font-black text-text-main">{s.games}</p>
                  </div>
                  <div className="bg-bg-tertiary p-2 rounded-lg text-center">
                    <p className="text-[9px] font-black text-text-secondary uppercase mb-1">Gols</p>
                    <p className="text-sm font-black text-brand-primary">{s.goals}</p>
                  </div>
                  <div className="bg-bg-tertiary p-2 rounded-lg text-center">
                    <p className="text-[9px] font-black text-text-secondary uppercase mb-1">Defesas</p>
                    <p className="text-sm font-black text-emerald-600">{s.saves}</p>
                  </div>
                  <div className="bg-bg-tertiary p-2 rounded-lg text-center">
                    <p className="text-[9px] font-black text-text-secondary uppercase mb-1">Dribles</p>
                    <p className="text-sm font-black text-purple-600">{s.dribbles}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {stats.ranking.length === 0 && (
            <div className="p-12 text-center text-text-secondary text-sm italic">
              Nenhum jogador encontrado com os filtros aplicados.
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="mt-12 text-center no-print">
          <p className="text-text-secondary text-[10px] font-bold uppercase tracking-widest mb-4">Estatísticas Oficiais • {SYSTEM_NAME} © 2026</p>
          {canManage && (
            <button 
              onClick={() => window.print()} 
              className="btn btn-outline inline-flex"
            >
              <Printer size={18} />
              Gerar Relatório Completo (PDF)
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
