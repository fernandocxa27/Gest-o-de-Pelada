/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { DollarSign, TrendingUp, TrendingDown, AlertCircle, Printer, Users, X, Filter, Calendar, ArrowUpCircle, ArrowDownCircle, Wallet } from 'lucide-react';
import { format, parseISO, getYear, getMonth } from 'date-fns';
import { ptBR } from 'date-fns/locale';

const FALLBACK_AVATAR = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' rx='50' fill='%23122a36'/%3E%3Ccircle cx='50' cy='35' r='16' fill='%23cce0ec'/%3E%3Crect x='22' y='58' width='56' rx='12' height='24' fill='%23cce0ec'/%3E%3C/svg%3E";

import { db, auth } from '../firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, getDocs, doc, getDoc } from 'firebase/firestore';
import { LedgerEntry, Jogador } from '../types';

import { SYSTEM_NAME, SYSTEM_LOGO } from '../constants/system';

interface DashFinancialProps {
  isModal?: boolean;
  onClose?: () => void;
}

export default function DashFinancial({ isModal, onClose }: DashFinancialProps) {
  const context = useApp();
  const canManage = context.userRole === 'admin' || context.userRole === 'treasurer';
  const { setActiveTab } = context;

  const urlParams = new URLSearchParams(window.location.search);
  const dashGroupId = urlParams.get('gid');

  const [standaloneData, setStandaloneData] = useState<{
    ledger: LedgerEntry[];
    jogadores: Jogador[];
    config: any;
    loading: boolean;
  } | null>(dashGroupId && !isModal ? { ledger: [], jogadores: [], config: null, loading: true } : null);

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

            // Fetch ledger
            const ledgerSnap = await getDocs(collection(db, 'grupos', dashGroupId, 'ledger'));
            const ledgerData = ledgerSnap.docs.map(d => ({ id: d.id, ...d.data() } as LedgerEntry));

            return {
              ledger: ledgerData,
              jogadores: playersData,
              config: configData,
              loading: false
            };
          };

          const data = await Promise.race([load(), timeout]) as any;
          setStandaloneData(data);
        } catch (error: any) {
          console.error("Error fetching standalone financial dashboard data:", error);
          setFetchError(error.message);
        }
      };
      fetchData();
    }
  }, [dashGroupId, isModal, authStatus]);

  const ledger = standaloneData?.ledger || context.ledger;
  const jogadores = standaloneData?.jogadores || context.jogadores;
  const config = standaloneData?.config || context.config;
  const loading = standaloneData ? standaloneData.loading : context.loading;
  
  // Filter states
  const [filterYear, setFilterYear] = useState<string>(new Date().getFullYear().toString());
  const [filterMonth, setFilterMonth] = useState<string>('all'); // 1-12, or 'all'

  // Available years from ledger
  const availableYears = useMemo(() => {
    const years = new Set<number>();
    years.add(new Date().getFullYear());
    ledger.forEach(e => {
      years.add(getYear(parseISO(e.date)));
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [ledger]);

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
    // Global Stats (Always total)
    const globalIncome = ledger.filter(e => e.kind === 'payment' || (e.kind === 'adjustment' && e.amount > 0)).reduce((acc, e) => acc + e.amount, 0);
    const globalExpenses = ledger.filter(e => e.kind === 'expense' || (e.kind === 'adjustment' && e.amount < 0)).reduce((acc, e) => acc + Math.abs(e.amount), 0);
    const globalBalance = globalIncome - globalExpenses;

    const playerBalances: { [id: string]: number } = {};
    jogadores.forEach(p => playerBalances[p.id] = 0);
    ledger.forEach(e => {
      if (e.playerId && playerBalances[e.playerId] !== undefined) {
        if (e.kind === 'payment') playerBalances[e.playerId] += e.amount;
        if (e.kind === 'charge') playerBalances[e.playerId] -= e.amount;
      }
    });
    const totalToReceive = Object.values(playerBalances).filter(b => b < 0).reduce((acc, b) => acc + Math.abs(b), 0);
    const totalMonthlyPlayers = jogadores.filter(p => p.billingType === 'mensalista').length;

    // Period Stats
    const periodEntries = ledger.filter(e => {
      const date = parseISO(e.date);
      const sYear = getYear(date).toString();
      const sMonth = (getMonth(date) + 1).toString();
      const yearMatch = sYear === filterYear;
      const monthMatch = filterMonth === 'all' || sMonth === filterMonth;
      return yearMatch && monthMatch;
    });

    const periodIncome = periodEntries.filter(e => e.kind === 'payment' || (e.kind === 'adjustment' && e.amount > 0)).reduce((acc, e) => acc + e.amount, 0);
    const periodExpenses = periodEntries.filter(e => e.kind === 'expense' || (e.kind === 'adjustment' && e.amount < 0)).reduce((acc, e) => acc + Math.abs(e.amount), 0);
    const periodBalance = periodIncome - periodExpenses;

    const debtors = Object.entries(playerBalances)
      .filter(([_, balance]) => balance < 0)
      .map(([id, balance]) => ({
        player: jogadores.find(p => p.id === id),
        balance: Math.abs(balance)
      }))
      .sort((a, b) => b.balance - a.balance);

    const periodLedger = [...periodEntries].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20);

    return { 
      globalBalance, totalToReceive, totalMonthlyPlayers,
      periodIncome, periodExpenses, periodBalance,
      debtors, periodLedger
    };
  }, [ledger, jogadores, filterYear, filterMonth]);

  const periodLabel = useMemo(() => {
    const monthLabel = months.find(m => m.value === filterMonth)?.label;
    return filterMonth === 'all' ? `Ano de ${filterYear}` : `${monthLabel} ${filterYear}`;
  }, [filterYear, filterMonth]);

  if (dashGroupId && !isModal) {    if (authStatus === 'loading' || (authStatus === 'authenticated' && loading)) {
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
            className="btn btn-primary px-8 py-3 rounded-full"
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
          <div className="text-sm text-text-muted">{fetchError}</div>
          <button 
            onClick={() => window.location.reload()}
            className="btn btn-primary px-8 py-3 rounded-full"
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

  const getBadgeColor = (kind: string, category: string) => {
    if (category === 'mensalidade') return 'bg-brand-info/20 text-brand-info border-brand-info/30';
    if (category === 'rateio') return 'bg-brand-accent/20 text-brand-accent border-brand-accent/30';
    if (kind === 'payment') return 'bg-brand-primary/20 text-brand-primary border-brand-primary/30';
    if (kind === 'expense') return 'bg-brand-danger/20 text-brand-danger border-brand-danger/30';
    return 'bg-text-muted/20 text-text-muted border-text-muted/30';
  };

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
          table { width: 100% !important; border-collapse: collapse !important; }
          th, td { border: 1px solid #eee !important; padding: 8px !important; text-align: left !important; }
        }
        .btn-touch { min-height: 44px; }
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
                Financeiro <div className="p-1.5 bg-brand-primary/10 rounded-lg"><DollarSign size={24} className="text-brand-primary" /></div>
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
            {canManage && (
              <button 
                onClick={() => window.print()} 
                className="w-full sm:w-auto btn btn-primary flex items-center justify-center gap-2 shadow-lg shadow-brand-primary/20 flex-auto sm:flex-none"
              >
                <Printer size={18} />
                Imprimir / PDF
              </button>
            )}
          </div>
        </div>

        {/* Filters Section */}
        <div className="no-print bg-bg-secondary p-4 rounded-xl border border-border-main mb-8">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 items-end">
            <div className="space-y-1.5">
              <label className="text-[10px] font-black text-text-muted uppercase tracking-widest ml-1">Ano</label>
              <select 
                className="form-input w-full bg-bg-primary border-border-main"
                value={filterYear}
                onChange={e => setFilterYear(e.target.value)}
              >
                {availableYears.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-black text-text-muted uppercase tracking-widest ml-1">Mês</label>
              <select 
                className="form-input w-full bg-bg-primary border-border-main"
                value={filterMonth}
                onChange={e => setFilterMonth(e.target.value)}
              >
                {months.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </div>
            <div className="col-span-2 sm:col-span-2">
              <button className="btn btn-outline w-full flex items-center justify-center gap-2">
                <Filter size={16} />
                Aplicar Filtro
              </button>
            </div>
          </div>
        </div>

        {/* KPIs Group 1: Global */}
        <div className="mb-8">
          <h3 className="text-[10px] font-black text-text-muted uppercase tracking-widest mb-4 ml-1">Grupo 1 — Visão Geral</h3>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            <div className="bg-bg-secondary p-3 sm:p-6 rounded-xl border border-border-main shadow-sm">
              <div className="flex items-center justify-between mb-2 sm:mb-3">
                <span className="text-[9px] sm:text-[10px] font-black text-text-muted uppercase tracking-widest">Caixa Atual</span>
                <Wallet size={14} className="text-brand-info sm:w-4 sm:h-4" />
              </div>
              <div className={`text-lg sm:text-2xl font-black ${stats.globalBalance >= 0 ? 'text-brand-primary' : 'text-brand-danger'}`}>
                R$ {stats.globalBalance.toFixed(2)}
              </div>
              <div className="mt-1 text-[9px] sm:text-[10px] text-text-muted font-bold uppercase">Saldo total</div>
            </div>
            <div className="bg-bg-secondary p-3 sm:p-6 rounded-xl border border-border-main shadow-sm">
              <div className="flex items-center justify-between mb-2 sm:mb-3">
                <span className="text-[9px] sm:text-[10px] font-black text-text-muted uppercase tracking-widest">A Receber</span>
                <AlertCircle size={14} className="text-brand-accent sm:w-4 sm:h-4" />
              </div>
              <div className="text-lg sm:text-2xl font-black text-brand-accent">R$ {stats.totalToReceive.toFixed(2)}</div>
              <div className="mt-1 text-[9px] sm:text-[10px] text-text-muted font-bold uppercase">Dívidas ativas</div>
            </div>
            <div className="bg-bg-secondary p-3 sm:p-6 rounded-xl border border-border-main shadow-sm col-span-2 lg:col-span-1">
              <div className="flex items-center justify-between mb-2 sm:mb-3">
                <span className="text-[9px] sm:text-[10px] font-black text-text-muted uppercase tracking-widest">Mensalistas</span>
                <Users size={14} className="text-brand-info sm:w-4 sm:h-4" />
              </div>
              <div className="text-lg sm:text-2xl font-black text-brand-info">{stats.totalMonthlyPlayers}</div>
              <div className="mt-1 text-[9px] sm:text-[10px] text-text-muted font-bold uppercase">Total ativos</div>
            </div>
          </div>
        </div>

        {/* KPIs Group 2: Period */}
        <div className="mb-8">
          <h3 className="text-[10px] font-black text-text-muted uppercase tracking-widest mb-4 ml-1">Grupo 2 — Período Selecionado</h3>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            <div className="bg-bg-secondary p-3 sm:p-6 rounded-xl border border-border-main shadow-sm">
              <div className="flex items-center justify-between mb-2 sm:mb-3">
                <span className="text-[9px] sm:text-[10px] font-black text-text-muted uppercase tracking-widest">Entradas</span>
                <ArrowUpCircle size={14} className="text-brand-primary sm:w-4 sm:h-4" />
              </div>
              <div className="text-lg sm:text-2xl font-black text-brand-primary">R$ {stats.periodIncome.toFixed(2)}</div>
              <div className="mt-1 text-[9px] sm:text-[10px] text-text-muted font-bold uppercase">No período</div>
            </div>
            <div className="bg-bg-secondary p-3 sm:p-6 rounded-xl border border-border-main shadow-sm">
              <div className="flex items-center justify-between mb-2 sm:mb-3">
                <span className="text-[9px] sm:text-[10px] font-black text-text-muted uppercase tracking-widest">Saídas</span>
                <ArrowDownCircle size={14} className="text-brand-danger sm:w-4 sm:h-4" />
              </div>
              <div className="text-lg sm:text-2xl font-black text-brand-danger">R$ {stats.periodExpenses.toFixed(2)}</div>
              <div className="mt-1 text-[9px] sm:text-[10px] text-text-muted font-bold uppercase">No período</div>
            </div>
            <div className="bg-bg-secondary p-3 sm:p-6 rounded-xl border border-border-main shadow-sm col-span-2 lg:col-span-1">
              <div className="flex items-center justify-between mb-2 sm:mb-3">
                <span className="text-[9px] sm:text-[10px] font-black text-text-muted uppercase tracking-widest">Saldo Período</span>
                <TrendingUp size={14} className="text-brand-accent sm:w-4 sm:h-4" />
              </div>
              <div className={`text-lg sm:text-2xl font-black ${stats.periodBalance >= 0 ? 'text-brand-primary' : 'text-brand-danger'}`}>
                R$ {stats.periodBalance.toFixed(2)}
              </div>
              <div className="mt-1 text-[9px] sm:text-[10px] text-text-muted font-bold uppercase">Resultado</div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Debtors Section */}
          <div className="bg-bg-secondary rounded-xl border border-border-main overflow-hidden shadow-sm">
            <div className="p-6 border-b border-border-main flex items-center justify-between">
              <h3 className="font-black uppercase tracking-widest text-sm">Jogadores com pendências</h3>
              <span className="text-[10px] text-brand-accent font-bold uppercase">{stats.debtors.length} Pendentes</span>
            </div>
            
            {/* Desktop Table */}
            <div className="hidden md:block table-wrap">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-bg-primary text-text-muted text-[10px] font-black uppercase tracking-widest border-b border-border-main">
                    <th className="px-6 py-4">Jogador</th>
                    <th className="px-6 py-4">Valor devido</th>
                    <th className="px-6 py-4 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-main">
                  {stats.debtors.map(({ player, balance }) => (
                    <tr key={player?.id} className="hover:bg-bg-primary transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          {player?.photoUrl ? (
                            <img src={player.photoUrl} alt={player.name} className="w-8 h-8 rounded-full object-cover border border-border-main" referrerPolicy="no-referrer" />
                          ) : (
                            <img src={FALLBACK_AVATAR} alt={player?.name} className="w-8 h-8 rounded-full object-cover border border-border-main" />
                          )}
                          <span className="font-bold text-sm">{player?.name}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 font-black text-brand-danger">R$ {balance.toFixed(2)}</td>
                      <td className="px-6 py-4 text-right">
                        <button 
                          onClick={() => {
                            if (isModal && onClose) onClose();
                            setActiveTab('financeiro');
                          }}
                          className="btn btn-primary btn-sm text-[10px] uppercase"
                        >
                          Receber
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-border-main">
              {stats.debtors.map(({ player, balance }) => (
                <div key={player?.id} className="p-4 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    {player?.photoUrl ? (
                      <img src={player.photoUrl} alt={player.name} className="w-10 h-10 rounded-full object-cover border border-border-main" referrerPolicy="no-referrer" />
                    ) : (
                      <img src={FALLBACK_AVATAR} alt={player?.name} className="w-10 h-10 rounded-full object-cover border border-border-main" />
                    )}
                    <div className="flex flex-col">
                      <span className="font-bold text-sm">{player?.name}</span>
                      <span className="text-xs font-black text-brand-danger">R$ {balance.toFixed(2)}</span>
                    </div>
                  </div>
                  <button 
                    onClick={() => {
                      if (isModal && onClose) onClose();
                      setActiveTab('financeiro');
                    }}
                    className="btn btn-primary btn-sm text-[10px] uppercase"
                  >
                    Receber
                  </button>
                </div>
              ))}
            </div>

            {stats.debtors.length === 0 && (
              <div className="p-12 text-center text-brand-primary font-black text-sm uppercase tracking-widest">
                ✅ Todos em dia!
              </div>
            )}
          </div>

          {/* Ledger Section */}
          {canManage && (
            <div className="bg-bg-secondary rounded-xl border border-border-main overflow-hidden shadow-sm">
              <div className="p-6 border-b border-border-main flex items-center justify-between">
                <h3 className="font-black uppercase tracking-widest text-sm">Últimos lançamentos</h3>
                <span className="text-[10px] text-text-muted font-bold uppercase">{stats.periodLedger.length} Registros</span>
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block table-wrap">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="text-[10px] uppercase font-black text-text-muted tracking-widest border-b border-border-main">
                      <th className="px-6 py-4">Data</th>
                      <th className="px-6 py-4">Tipo</th>
                      <th className="px-6 py-4">Jogador/Obs</th>
                      <th className="px-6 py-4">Valor</th>
                      <th className="px-6 py-4">Categoria</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-main">
                    {stats.periodLedger.map(entry => (
                      <tr key={entry.id} className="hover:bg-bg-primary transition-colors">
                        <td className="px-6 py-4 text-xs text-text-muted">{format(parseISO(entry.date), 'dd/MM/yy')}</td>
                        <td className="px-6 py-4">
                          <span className={`px-2 py-0.5 border text-[9px] font-black rounded uppercase tracking-tighter ${getBadgeColor(entry.kind, entry.category)}`}>
                            {entry.kind === 'payment' ? 'Pagamento' : entry.kind === 'expense' ? 'Despesa' : entry.kind === 'charge' ? 'Cobrança' : 'Ajuste'}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex flex-col">
                            <span className="font-bold text-xs">{entry.playerId ? jogadores.find(p => p.id === entry.playerId)?.name : entry.note}</span>
                            {entry.playerId && entry.note && <span className="text-[9px] text-text-muted italic">{entry.note}</span>}
                          </div>
                        </td>
                        <td className={`px-6 py-4 font-black text-xs ${entry.kind === 'payment' ? 'text-brand-primary' : entry.kind === 'expense' ? 'text-brand-danger' : 'text-text-muted'}`}>
                          {entry.kind === 'expense' ? '-' : ''}R$ {entry.amount.toFixed(2)}
                        </td>
                        <td className="px-6 py-4 text-[10px] font-black text-text-muted uppercase">{entry.category}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden divide-y divide-border-main">
                {stats.periodLedger.map(entry => (
                  <div key={entry.id} className="p-4 space-y-2">
                    <div className="flex justify-between items-start">
                      <div className="flex flex-col">
                        <span className="text-[10px] text-text-muted font-black uppercase">{format(parseISO(entry.date), 'dd/MM/yyyy')}</span>
                        <span className="font-bold text-sm">{entry.playerId ? jogadores.find(p => p.id === entry.playerId)?.name : entry.note}</span>
                      </div>
                      <span className={`px-2 py-0.5 border text-[9px] font-black rounded uppercase ${getBadgeColor(entry.kind, entry.category)}`}>
                        {entry.kind}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[10px] font-black text-text-muted uppercase">{entry.category}</span>
                      <span className={`font-black text-sm ${entry.kind === 'payment' ? 'text-brand-primary' : entry.kind === 'expense' ? 'text-brand-danger' : 'text-text-muted'}`}>
                        {entry.kind === 'expense' ? '-' : ''}R$ {entry.amount.toFixed(2)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {stats.periodLedger.length === 0 && (
                <div className="p-12 text-center text-text-muted text-sm italic">
                  Nenhum lançamento encontrado para este período.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="mt-12 text-center no-print">
          <p className="text-text-muted text-[10px] font-bold uppercase tracking-widest mb-4">Relatório Contábil • {SYSTEM_NAME} © 2026</p>
          {canManage && (
            <button 
              onClick={() => window.print()} 
              className="btn btn-outline inline-flex items-center gap-2"
            >
              <Printer size={18} />
              Imprimir / Salvar PDF
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
