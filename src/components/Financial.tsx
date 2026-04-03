/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { db, handleFirestoreError } from '../firebase';
import { collection, addDoc, updateDoc, deleteDoc, doc, writeBatch, query, where, getDocs } from 'firebase/firestore';
import { LedgerEntry, LedgerKind, LedgerCategory } from '../types';
import { Plus, Minus, DollarSign, TrendingUp, TrendingDown, Trash2, Check, X, Filter, Download, Printer, Settings, AlertCircle, LayoutDashboard } from 'lucide-react';
import { format, parseISO, startOfMonth, endOfMonth, isWithinInterval } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { toast } from 'sonner';
import DashFinancial from './DashFinancial';
import { isPreviewEnv } from '../lib/utils';
import { motion } from 'motion/react';
import clsx from 'clsx';

const CATEGORIES: LedgerCategory[] = ["mensalidade", "avulso", "rateio", "ajuste_caixa", "bola", "quadra", "outros"];

const getCategoryLabel = (cat: LedgerCategory) => {
  switch (cat) {
    case 'mensalidade': return 'Mensal';
    case 'avulso': return 'Avulso';
    case 'rateio': return 'Rateio';
    case 'ajuste_caixa': return 'Ajuste';
    case 'bola': return 'Bola';
    case 'quadra': return 'Quadra';
    default: return cat;
  }
};

const getMonthLabel = (monthRef: string | null) => {
  if (!monthRef) return '';
  try {
    const date = parseISO(`${monthRef}-01`);
    const label = format(date, 'MMM', { locale: ptBR });
    return label.charAt(0).toUpperCase() + label.slice(1);
  } catch (e) {
    return monthRef;
  }
};

export default function Financial() {
  const { ledger, jogadores, config, addAuditLog, groupId, userRole } = useApp();
  const [selectedMonth, setSelectedMonth] = useState(format(new Date(), 'yyyy-MM'));
  const [filterCategory, setFilterCategory] = useState<LedgerCategory | 'all'>('all');
  const [filterPlayer, setFilterPlayer] = useState<string | 'all'>('all');
  const [isAdding, setIsAdding] = useState(false);
  const [showFinModal, setShowFinModal] = useState(false);
  
  const canManage = userRole === 'admin' || userRole === 'treasurer';
  
  // Custom Modal States
  const [activeActionModal, setActiveActionModal] = useState<'mensalidade' | 'rateio' | 'rateio_custom' | 'delete_entry' | 'receive_payment' | null>(null);
  const [entryToDelete, setEntryToDelete] = useState<LedgerEntry | null>(null);
  const [receivingPlayerId, setReceivingPlayerId] = useState<string | null>(null);
  const [rateioAmount, setRateioAmount] = useState('');
  const [rateioNote, setRateioNote] = useState('Rateio Quadra');
  const [rateioTarget, setRateioTarget] = useState<'present' | 'all'>('present');
  const [customRateioPlayers, setCustomRateioPlayers] = useState<{ [id: string]: string }>({});
  const [isProcessing, setIsProcessing] = useState(false);

  // Form states
  const [kind, setKind] = useState<LedgerKind>('payment');
  const [category, setCategory] = useState<LedgerCategory>('mensalidade');
  const [playerId, setPlayerId] = useState<string>('');
  const [amount, setAmount] = useState<number>(0);
  const [note, setNote] = useState('');
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'));

  const filteredLedger = useMemo(() => {
    return ledger.filter(entry => {
      const matchesCategory = filterCategory === 'all' || entry.category === filterCategory;
      const matchesPlayer = filterPlayer === 'all' || entry.playerId === filterPlayer;
      const entryMonth = entry.date.substring(0, 7);
      const matchesMonth = entryMonth === selectedMonth;
      return matchesCategory && matchesPlayer && matchesMonth;
    });
  }, [ledger, filterCategory, filterPlayer, selectedMonth]);

  const stats = useMemo(() => {
    const income = ledger.filter(e => e.kind === 'payment' || (e.kind === 'adjustment' && e.amount > 0)).reduce((acc, e) => acc + e.amount, 0);
    const expenses = ledger.filter(e => e.kind === 'expense' || (e.kind === 'adjustment' && e.amount < 0)).reduce((acc, e) => acc + Math.abs(e.amount), 0);
    const balance = income - expenses;
    
    // Player balances
    const playerBalances: { [id: string]: number } = {};
    jogadores.forEach(p => playerBalances[p.id] = 0);
    ledger.forEach(e => {
      if (e.playerId && playerBalances[e.playerId] !== undefined) {
        if (e.kind === 'payment') playerBalances[e.playerId] += e.amount;
        if (e.kind === 'charge') playerBalances[e.playerId] -= e.amount;
      }
    });

    const totalToReceive = Object.values(playerBalances).filter(b => b < 0).reduce((acc, b) => acc + Math.abs(b), 0);

    return { income, expenses, balance, totalToReceive, playerBalances };
  }, [ledger, jogadores]);

  const playerBreakdown = useMemo(() => {
    if (!receivingPlayerId) return [];
    const breakdown: { [key: string]: { category: LedgerCategory, monthRef: string | null, amount: number } } = {};
    ledger.forEach(e => {
      if (e.playerId === receivingPlayerId) {
        const key = `${e.category}_${e.monthRef || 'none'}`;
        if (!breakdown[key]) {
          breakdown[key] = { category: e.category, monthRef: e.monthRef, amount: 0 };
        }
        if (e.kind === 'charge') breakdown[key].amount += e.amount;
        if (e.kind === 'payment') breakdown[key].amount -= e.amount;
      }
    });
    return Object.values(breakdown)
      .filter(item => item.amount > 0.01)
      .sort((a, b) => {
        if (a.monthRef && b.monthRef) return a.monthRef.localeCompare(b.monthRef);
        if (a.monthRef) return -1;
        if (b.monthRef) return 1;
        return a.category.localeCompare(b.category);
      });
  }, [ledger, receivingPlayerId]);

  const handleReceivePayment = async (cat: LedgerCategory | 'all', amount: number, monthRef: string | null = null) => {
    if (!groupId || !receivingPlayerId) return;
    setIsProcessing(true);
    try {
      const today = format(new Date(), 'yyyy-MM-dd');
      const playerName = jogadores.find(p => p.id === receivingPlayerId)?.name || 'Jogador';
      
      if (cat === 'all') {
        const batch = writeBatch(db);
        playerBreakdown.forEach(item => {
          const newDoc = doc(collection(db, 'grupos', groupId, 'ledger'));
          batch.set(newDoc, {
            kind: 'payment',
            category: item.category,
            playerId: receivingPlayerId,
            amount: item.amount,
            date: today,
            note: `Recebimento Total (${getCategoryLabel(item.category)}${item.monthRef ? ` ${getMonthLabel(item.monthRef)}` : ''})`,
            refId: null,
            sessionRef: null,
            monthRef: item.monthRef
          });
        });
        await batch.commit();
        await addAuditLog('financial_entry', `Recebeu pagamento total de ${playerName}`);
      } else {
        await addDoc(collection(db, 'grupos', groupId, 'ledger'), {
          kind: 'payment',
          category: cat,
          playerId: receivingPlayerId,
          amount: amount,
          date: today,
          note: `Recebimento: ${getCategoryLabel(cat)}${monthRef ? ` ${getMonthLabel(monthRef)}` : ''}`,
          refId: null,
          sessionRef: null,
          monthRef: monthRef
        });
        await addAuditLog('financial_entry', `Recebeu R$ ${amount.toFixed(2)} (${getCategoryLabel(cat)}${monthRef ? ` ${getMonthLabel(monthRef)}` : ''}) de ${playerName}`);
      }
    } catch (e) {
      handleFirestoreError(e, 'write', 'ledger');
    } finally {
      setIsProcessing(false);
      setActiveActionModal(null);
      setReceivingPlayerId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupId) return;

    // Blindagem: Check for duplicate monthly charge
    if (kind === 'charge' && category === 'mensalidade' && playerId) {
      const monthRef = date.substring(0, 7);
      const exists = ledger.some(e => 
        e.playerId === playerId && 
        e.category === 'mensalidade' && 
        e.monthRef === monthRef &&
        e.kind === 'charge'
      );

      if (exists) {
        toast.error(`Já existe uma mensalidade lançada para este jogador em ${monthRef}.`);
        return;
      }
    }

    try {
      await addDoc(collection(db, 'grupos', groupId, 'ledger'), {
        kind, category, playerId: playerId || null, amount, date, note,
        refId: null, sessionRef: null, monthRef: category === 'mensalidade' ? date.substring(0, 7) : null
      });
      await addAuditLog('financial_entry', `Registrou ${kind} de R$ ${amount} (${category})`);
      setIsAdding(false);
      setAmount(0);
      setNote('');
    } catch (e) {
      handleFirestoreError(e, 'write', 'ledger');
    }
  };

  const generateMonthlyCharges = async () => {
    if (!groupId) return;
    setIsProcessing(true);
    
    try {
      const batch = writeBatch(db);
      const mensalistas = jogadores.filter(p => p.billingType?.toLowerCase() === 'mensalista');
      const goalkeepers = config?.chargeGoalkeeperFee 
        ? jogadores.filter(p => p.billingType?.toLowerCase() === 'goleiro')
        : [];
      
      const targetPlayers = [...mensalistas, ...goalkeepers];
      
      if (targetPlayers.length === 0) {
        toast.error('Nenhum jogador elegível para mensalidade encontrado.');
        setIsProcessing(false);
        setActiveActionModal(null);
        return;
      }

      let count = 0;
      for (const p of targetPlayers) {
        const exists = ledger.some(e => 
          e.playerId === p.id && 
          e.category === 'mensalidade' && 
          e.monthRef === selectedMonth &&
          e.kind === 'charge'
        );

        if (!exists) {
          const isGoalkeeper = p.billingType?.toLowerCase() === 'goleiro';
          const fee = isGoalkeeper 
            ? (config?.feeGoalkeeper || 0) 
            : (config?.feeMonthly || 50);

          const newDoc = doc(collection(db, 'grupos', groupId, 'ledger'));
          batch.set(newDoc, {
            kind: 'charge',
            category: 'mensalidade',
            playerId: p.id,
            amount: fee,
            date: `${selectedMonth}-01`,
            note: `Mensalidade ${selectedMonth}`,
            refId: null,
            sessionRef: null,
            monthRef: selectedMonth
          });
          count++;
        }
      }
      
      if (count === 0) {
        toast.info('Todas as mensalidades para este mês já foram geradas.');
        setIsProcessing(false);
        setActiveActionModal(null);
        return;
      }

      await batch.commit();
      await addAuditLog('generate_monthly', `Gerou ${count} cobranças de mensalidade para ${selectedMonth}`);
      toast.success(`${count} cobranças geradas com sucesso!`);
    } catch (e) {
      handleFirestoreError(e, 'write', 'ledger');
    } finally {
      setIsProcessing(false);
      setActiveActionModal(null);
    }
  };

  const handleRateio = async () => {
    if (!groupId) return;
    const amount = parseFloat(rateioAmount.replace(',', '.'));
    if (isNaN(amount) || amount <= 0) {
      toast.error("Informe um valor válido.");
      return;
    }

    setIsProcessing(true);
    try {
      const targetPlayers = rateioTarget === 'present' ? jogadores.filter(p => p.present) : jogadores;
      
      if (targetPlayers.length === 0) {
        toast.error("Nenhum jogador encontrado para o rateio.");
        setIsProcessing(false);
        return;
      }

      const share = amount / targetPlayers.length;
      const batch = writeBatch(db);
      const today = format(new Date(), 'yyyy-MM-dd');
      const currentMonth = format(new Date(), 'yyyy-MM');
      
      for (const p of targetPlayers) {
        const newDoc = doc(collection(db, 'grupos', groupId, 'ledger'));
        batch.set(newDoc, {
          kind: 'charge',
          category: 'rateio',
          playerId: p.id,
          amount: share,
          date: today,
          note: rateioNote,
          refId: null,
          sessionRef: null,
          monthRef: currentMonth
        });
      }

      await batch.commit();
      await addAuditLog('rateio_despesa', `Rateou R$ ${amount} entre ${targetPlayers.length} jogadores`);
      toast.success(`Rateio de R$ ${amount.toFixed(2)} concluído!`);
      setRateioAmount('');
    } catch (e) {
      handleFirestoreError(e, 'write', 'ledger');
    } finally {
      setIsProcessing(false);
      setActiveActionModal(null);
    }
  };

  const handleCustomRateio = async () => {
    if (!groupId) return;
    
    const entries = Object.entries(customRateioPlayers).filter(([_, val]) => parseFloat(val) > 0);
    if (entries.length === 0) {
      toast.error("Informe valores para pelo menos um jogador.");
      return;
    }

    setIsProcessing(true);
    try {
      const batch = writeBatch(db);
      const today = format(new Date(), 'yyyy-MM-dd');
      const currentMonth = format(new Date(), 'yyyy-MM');
      
      for (const [pId, val] of entries) {
        const amount = parseFloat(val.replace(',', '.'));
        const newDoc = doc(collection(db, 'grupos', groupId, 'ledger'));
        batch.set(newDoc, {
          kind: 'charge',
          category: 'rateio',
          playerId: pId,
          amount: amount,
          date: today,
          note: rateioNote,
          refId: null,
          sessionRef: null,
          monthRef: currentMonth
        });
      }

      await batch.commit();
      await addAuditLog('rateio_custom', `Rateio personalizado para ${entries.length} jogadores`);
      toast.success(`Rateio personalizado concluído!`);
      setCustomRateioPlayers({});
    } catch (e) {
      handleFirestoreError(e, 'write', 'ledger');
    } finally {
      setIsProcessing(false);
      setActiveActionModal(null);
    }
  };

  const deleteEntry = async () => {
    if (!entryToDelete || !groupId) return;
    setIsProcessing(true);
    try {
      await deleteDoc(doc(db, 'grupos', groupId, 'ledger', entryToDelete.id));
      await addAuditLog('delete_entry', `Excluiu entrada ${entryToDelete.kind} de R$ ${entryToDelete.amount}`);
    } catch (e) {
      handleFirestoreError(e, 'delete', 'ledger');
    } finally {
      setIsProcessing(false);
      setActiveActionModal(null);
      setEntryToDelete(null);
    }
  };

  const openDeleteModal = (entry: LedgerEntry) => {
    setEntryToDelete(entry);
    setActiveActionModal('delete_entry');
  };

  const openFinDashboard = () => {
    if (isPreviewEnv()) {
      setShowFinModal(true);
    } else {
      const url = window.location.origin + window.location.pathname + '?dash=financial&gid=' + encodeURIComponent(groupId || '');
      window.open(url, '_blank', 'width=1200,height=800');
    }
  };

  return (
    <div className="space-y-6">
      {/* Action Modals */}
      {activeActionModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="card max-w-sm w-full p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-text-main">
                {activeActionModal === 'mensalidade' ? 'Gerar Mensalidades' : 
                 activeActionModal === 'rateio' ? 'Ratear Despesa' : 
                 activeActionModal === 'rateio_custom' ? 'Rateio Personalizado' : 
                 activeActionModal === 'receive_payment' ? 'Receber Pendência' : 'Confirmar Exclusão'}
              </h3>
              <button onClick={() => setActiveActionModal(null)} className="p-1 hover:bg-bg-tertiary rounded-full">
                <X size={20} />
              </button>
            </div>

            {activeActionModal === 'mensalidade' ? (
              <div className="space-y-4">
                <p className="text-sm text-text-muted">
                  Deseja gerar as cobranças de mensalidade para o mês de <strong>{selectedMonth}</strong>?
                </p>
                <p className="text-xs text-brand-info font-medium bg-brand-info/10 p-3 rounded-lg">
                  Isso criará uma pendência para todos os jogadores cadastrados como "Mensalista".
                </p>
                <div className="flex gap-2">
                  <button 
                    onClick={generateMonthlyCharges}
                    disabled={isProcessing}
                    className="btn btn-primary flex-1"
                  >
                    {isProcessing ? 'Processando...' : 'Sim, Gerar'}
                  </button>
                  <button onClick={() => setActiveActionModal(null)} className="btn btn-outline flex-1">Cancelar</button>
                </div>
              </div>
            ) : activeActionModal === 'rateio' ? (
              <div className="space-y-4">
                <div className="form-group">
                  <label className="form-label">Valor Total da Despesa</label>
                  <input 
                    type="number" 
                    step="0.01"
                    className="form-input" 
                    placeholder="Ex: 150.00"
                    value={rateioAmount}
                    onChange={e => setRateioAmount(e.target.value)}
                    autoFocus
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Descrição</label>
                  <input 
                    type="text" 
                    className="form-input" 
                    placeholder="Ex: Quadra, Churrasco..."
                    value={rateioNote}
                    onChange={e => setRateioNote(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Dividir entre:</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button 
                      onClick={() => setRateioTarget('present')}
                      className={clsx("btn btn-xs", rateioTarget === 'present' ? "btn-primary" : "btn-outline")}
                    >Apenas Presentes</button>
                    <button 
                      onClick={() => setRateioTarget('all')}
                      className={clsx("btn btn-xs", rateioTarget === 'all' ? "btn-primary" : "btn-outline")}
                    >Todos Jogadores</button>
                  </div>
                </div>
                <div className="flex gap-2 pt-2">
                  <button 
                    onClick={handleRateio}
                    disabled={isProcessing || !rateioAmount}
                    className="btn btn-primary flex-1"
                  >
                    {isProcessing ? 'Processando...' : 'Confirmar Rateio'}
                  </button>
                  <button onClick={() => setActiveActionModal(null)} className="btn btn-outline flex-1">Cancelar</button>
                </div>
              </div>
            ) : activeActionModal === 'rateio_custom' ? (
              <div className="space-y-4">
                <div className="form-group">
                  <label className="form-label">Descrição</label>
                  <input 
                    type="text" 
                    className="form-input" 
                    placeholder="Ex: Rateio Especial"
                    value={rateioNote}
                    onChange={e => setRateioNote(e.target.value)}
                  />
                </div>
                <div className="max-h-[300px] overflow-y-auto space-y-2 pr-2">
                  {jogadores.map(p => (
                    <div key={p.id} className="flex items-center justify-between gap-3 p-2 bg-bg-tertiary/30 rounded-lg border border-border-main/50">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-6 h-6 rounded-full bg-brand-primary/10 flex items-center justify-center text-[10px] font-bold text-brand-primary">
                          {p.name[0]}
                        </div>
                        <span className="text-xs font-bold truncate text-text-main">{p.name}</span>
                      </div>
                      <input 
                        type="number" 
                        step="0.01"
                        placeholder="0.00"
                        className="form-input text-xs py-1 w-20 text-right"
                        value={customRateioPlayers[p.id] || ''}
                        onChange={e => setCustomRateioPlayers(prev => ({ ...prev, [p.id]: e.target.value }))}
                      />
                    </div>
                  ))}
                </div>
                <div className="flex gap-2 pt-2">
                  <button 
                    onClick={handleCustomRateio}
                    disabled={isProcessing}
                    className="btn btn-primary flex-1"
                  >
                    {isProcessing ? 'Processando...' : 'Confirmar Rateio'}
                  </button>
                  <button onClick={() => setActiveActionModal(null)} className="btn btn-outline flex-1">Cancelar</button>
                </div>
              </div>
            ) : activeActionModal === 'receive_payment' ? (
              <div className="space-y-4">
                <div className="flex items-center gap-3 p-3 bg-bg-tertiary/50 rounded-xl border border-border-main/50">
                  <div className="w-10 h-10 rounded-full bg-brand-primary/10 flex items-center justify-center text-brand-primary font-bold">
                    {jogadores.find(p => p.id === receivingPlayerId)?.name[0]}
                  </div>
                  <div>
                    <div className="font-bold text-text-main">{jogadores.find(p => p.id === receivingPlayerId)?.name}</div>
                    <div className="text-xs text-text-muted">Selecione o que deseja receber:</div>
                  </div>
                </div>

                <div className="space-y-2">
                  {playerBreakdown.map((item) => (
                    <button
                      key={`${item.category}_${item.monthRef}`}
                      onClick={() => handleReceivePayment(item.category, item.amount, item.monthRef)}
                      disabled={isProcessing}
                      className="w-full flex items-center justify-between p-3 bg-bg-tertiary hover:bg-bg-tertiary/80 rounded-lg border border-border-main/50 transition-colors group"
                    >
                      <div className="flex flex-col items-start">
                        <span className="text-sm font-bold text-text-main group-hover:text-brand-primary transition-colors uppercase tracking-wider">
                          {getCategoryLabel(item.category)} {getMonthLabel(item.monthRef)}
                        </span>
                        <span className="text-[10px] text-text-muted">Clique para liquidar esta pendência</span>
                      </div>
                      <div className="text-sm font-bold text-brand-primary">
                        R$ {item.amount.toFixed(2)}
                      </div>
                    </button>
                  ))}

                  {playerBreakdown.length > 1 && (
                    <button
                      onClick={() => handleReceivePayment('all', playerBreakdown.reduce((acc, i) => acc + i.amount, 0))}
                      disabled={isProcessing}
                      className="w-full flex items-center justify-between p-3 bg-brand-primary/10 hover:bg-brand-primary/20 rounded-lg border border-brand-primary/20 transition-colors group"
                    >
                      <div className="flex flex-col items-start">
                        <span className="text-sm font-bold text-brand-primary uppercase tracking-wider">
                          Receber Tudo
                        </span>
                        <span className="text-[10px] text-brand-primary/70">Liquidar todas as pendências de uma vez</span>
                      </div>
                      <div className="text-sm font-black text-brand-primary">
                        R$ {playerBreakdown.reduce((acc, i) => acc + i.amount, 0).toFixed(2)}
                      </div>
                    </button>
                  )}
                </div>

                <div className="pt-2">
                  <button onClick={() => setActiveActionModal(null)} className="btn btn-outline w-full">Cancelar</button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 bg-brand-danger/10 border border-brand-danger/20 rounded-xl space-y-3">
                  <div className="flex items-center gap-2 text-brand-danger font-bold">
                    <AlertCircle size={20} />
                    <span>Atenção!</span>
                  </div>
                  <p className="text-sm text-text-main">
                    Você está prestes a excluir um lançamento de <strong>R$ {entryToDelete?.amount.toFixed(2)}</strong> ({entryToDelete?.category}).
                  </p>
                  <div className="text-xs text-text-muted space-y-1">
                    <p className="font-bold text-text-main">Impacto desta ação:</p>
                    {entryToDelete?.kind === 'payment' && (
                      <p>• O saldo do caixa diminuirá.<br/>• O jogador voltará a ter esta pendência em aberto.</p>
                    )}
                    {entryToDelete?.kind === 'charge' && (
                      <p>• A pendência do jogador será removida.<br/>• O valor "A Receber" do grupo diminuirá.</p>
                    )}
                    {entryToDelete?.kind === 'expense' && (
                      <p>• O saldo do caixa aumentará (o valor gasto será "devolvido").</p>
                    )}
                    {entryToDelete?.kind === 'adjustment' && (
                      <p>• O saldo do caixa será recalculado removendo este ajuste.</p>
                    )}
                  </div>
                </div>
                <p className="text-xs text-text-muted text-center italic">Esta ação não pode ser desfeita.</p>
                <div className="flex gap-2">
                  <button 
                    onClick={deleteEntry}
                    disabled={isProcessing}
                    className="btn btn-danger flex-1"
                  >
                    {isProcessing ? 'Excluindo...' : 'Confirmar Exclusão'}
                  </button>
                  <button onClick={() => setActiveActionModal(null)} className="btn btn-outline flex-1">Cancelar</button>
                </div>
              </div>
            )}
          </motion.div>
        </div>
      )}

      {showFinModal && (
        <DashFinancial isModal onClose={() => setShowFinModal(false)} />
      )}
      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="card border-l-4 border-brand-info p-3 sm:p-4">
          <div className="flex items-center justify-between mb-1 sm:mb-2">
            <span className="text-[10px] sm:text-xs font-bold text-text-muted uppercase">Saldo</span>
            <DollarSign size={14} className="text-brand-info sm:w-4 sm:h-4" />
          </div>
          <div className="text-lg sm:text-2xl font-bold truncate text-text-main">R$ {stats.balance.toFixed(2)}</div>
        </div>
        <div className="card border-l-4 border-brand-primary p-3 sm:p-4">
          <div className="flex items-center justify-between mb-1 sm:mb-2">
            <span className="text-[10px] sm:text-xs font-bold text-text-muted uppercase">Entradas</span>
            <TrendingUp size={14} className="text-brand-primary sm:w-4 sm:h-4" />
          </div>
          <div className="text-lg sm:text-2xl font-bold text-brand-primary truncate">R$ {stats.income.toFixed(2)}</div>
        </div>
        <div className="card border-l-4 border-brand-danger p-3 sm:p-4">
          <div className="flex items-center justify-between mb-1 sm:mb-2">
            <span className="text-[10px] sm:text-xs font-bold text-text-muted uppercase">Saídas</span>
            <TrendingDown size={14} className="text-brand-danger sm:w-4 sm:h-4" />
          </div>
          <div className="text-lg sm:text-2xl font-bold text-brand-danger truncate">R$ {stats.expenses.toFixed(2)}</div>
        </div>
        <div className="card border-l-4 border-brand-accent p-3 sm:p-4">
          <div className="flex items-center justify-between mb-1 sm:mb-2">
            <span className="text-[10px] sm:text-xs font-bold text-text-muted uppercase">A Receber</span>
            <AlertCircle size={14} className="text-brand-accent sm:w-4 sm:h-4" />
          </div>
          <div className="text-lg sm:text-2xl font-bold text-brand-accent truncate">R$ {stats.totalToReceive.toFixed(2)}</div>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-6">
        {/* Left: Actions & Filters */}
        {canManage && (
          <div className="lg:w-1/3 space-y-6">
            <div className="card">
              <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                <Plus size={18} />
                Nova Operação
              </h3>
              <form onSubmit={handleSubmit} className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setKind('payment')} className={clsx("btn btn-sm", kind === 'payment' ? "btn-primary" : "btn-outline")}>Entrada</button>
                  <button type="button" onClick={() => setKind('expense')} className={clsx("btn btn-sm", kind === 'expense' ? "btn-danger" : "btn-outline")}>Saída</button>
                </div>
                <div className="form-group">
                  <label className="form-label">Categoria</label>
                  <select value={category} onChange={e => setCategory(e.target.value as LedgerCategory)} className="form-input">
                    {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Jogador (Opcional)</label>
                  <select value={playerId} onChange={e => setPlayerId(e.target.value)} className="form-input">
                    <option value="">Nenhum</option>
                    {jogadores.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Valor (R$)</label>
                  <input type="number" step="0.01" required value={amount} onChange={e => setAmount(parseFloat(e.target.value))} className="form-input" />
                </div>
                <div className="form-group">
                  <label className="form-label">Data</label>
                  <input type="date" required value={date} onChange={e => setDate(e.target.value)} className="form-input" />
                </div>
                <div className="form-group">
                  <label className="form-label">Observação</label>
                  <input value={note} onChange={e => setNote(e.target.value)} className="form-input" placeholder="Ex: Pagamento mensalidade" />
                </div>
                <button type="submit" className="btn btn-primary w-full">Registrar</button>
              </form>
            </div>

            <div className="card">
              <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                <Settings size={18} />
                Ações Rápidas
              </h3>
              <div className="space-y-2">
                <button onClick={() => setActiveActionModal('mensalidade')} className="btn btn-outline w-full text-sm">
                  Gerar Mensalidades ({selectedMonth})
                </button>
                <button onClick={() => setActiveActionModal('rateio')} className="btn btn-outline w-full text-sm">
                  Ratear Despesa Pendente
                </button>
                <button onClick={() => {
                  setActiveActionModal('rateio_custom');
                  setRateioNote('Rateio Personalizado');
                }} className="btn btn-outline w-full text-sm">
                  Rateio Personalizado
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Right: Ledger Table or Dashboard Button for Members */}
        <div className={clsx("space-y-6", canManage ? "lg:w-2/3" : "w-full")}>
          {!canManage ? (
            <div className="card text-center py-12 flex flex-col items-center gap-6 bg-bg-secondary/50 backdrop-blur-sm border-2 border-dashed border-border-main/50">
              <div className="p-4 bg-brand-primary/10 rounded-2xl text-brand-primary">
                <LayoutDashboard size={48} />
              </div>
              <div className="space-y-2">
                <h3 className="text-xl font-bold text-text-main">Dashboard Financeiro</h3>
                <p className="text-sm text-text-muted max-w-xs mx-auto">
                  Acesse o dashboard para visualizar o resumo financeiro, estatísticas e pendências do grupo.
                </p>
              </div>
              <button 
                onClick={openFinDashboard} 
                className="btn btn-primary px-8 py-3 rounded-xl shadow-lg shadow-brand-primary/20 hover:shadow-xl hover:-translate-y-0.5 transition-all flex items-center gap-2"
              >
                <LayoutDashboard size={20} />
                VER DASHBOARD COMPLETO
              </button>
            </div>
          ) : (
            <div className="card">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
              <h3 className="text-lg font-bold">Livro-Caixa</h3>
              <div className="toolbar justify-end">
                <button onClick={openFinDashboard} className="btn btn-outline btn-sm action-btn flex-1 sm:flex-none">
                  <LayoutDashboard size={16} />
                  💰 Dash Financeiro
                </button>
                <div className="flex gap-2 flex-1 sm:flex-none">
                  <input 
                    type="month" 
                    className="form-input py-1 text-sm action-btn flex-1" 
                    value={selectedMonth}
                    onChange={e => setSelectedMonth(e.target.value)}
                  />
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

            <div className="table-wrap">
              <table className="finance-table">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Descrição</th>
                    <th>Jogador</th>
                    <th>Valor</th>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLedger.map(entry => (
                    <tr key={entry.id}>
                      <td className="whitespace-nowrap">{format(parseISO(entry.date), 'dd/MM')}</td>
                      <td>
                        <div className="flex flex-col">
                          <span className="font-medium text-text-main">{entry.note || entry.category}</span>
                          <span className="text-[10px] text-text-muted uppercase tracking-wider font-bold">{entry.kind}</span>
                        </div>
                      </td>
                      <td className="text-text-main">{jogadores.find(p => p.id === entry.playerId)?.name || '-'}</td>
                      <td className={clsx(
                        "font-bold",
                        entry.kind === 'payment' ? "text-brand-primary" : 
                        entry.kind === 'expense' ? "text-brand-danger" : "text-text-muted"
                      )}>
                        {entry.kind === 'expense' ? '-' : ''}R$ {entry.amount.toFixed(2)}
                      </td>
                      <td>
                        {canManage && (
                          <button onClick={() => openDeleteModal(entry)} className="p-1 text-text-muted hover:text-brand-danger transition-colors">
                            <Trash2 size={16} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredLedger.length === 0 && (
                    <tr>
                      <td colSpan={5} className="text-center py-8 text-text-muted">Nenhuma entrada encontrada para este mês.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

          {/* Debtors Table */}
          {canManage && (
            <div className="card">
              <h3 className="text-lg font-bold mb-4 text-text-main">Pendências (Devendo)</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {Object.entries(stats.playerBalances)
                  .filter(([_, balance]) => balance < 0)
                  .map(([id, balance]) => {
                    const player = jogadores.find(p => p.id === id);
                    return (
                      <div key={id} className="flex items-center justify-between p-3 border border-brand-danger/20 bg-brand-danger/5 rounded-lg">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-brand-danger/10 flex items-center justify-center text-brand-danger font-bold text-xs">
                            {player?.name[0]}
                          </div>
                          <div>
                            <div className="font-bold text-sm text-text-main">{player?.name}</div>
                            <div className="text-xs text-brand-danger font-bold">Deve R$ {Math.abs(balance).toFixed(2)}</div>
                          </div>
                        </div>
                        {canManage && (
                          <button 
                            onClick={() => {
                              setReceivingPlayerId(id);
                              setActiveActionModal('receive_payment');
                            }}
                            className="btn btn-primary btn-sm text-xs"
                          >Receber</button>
                        )}
                      </div>
                    );
                  })
                }
                {Object.values(stats.playerBalances).every(b => b >= 0) && (
                  <div className="col-span-2 text-center py-4 text-text-muted text-sm">Nenhuma pendência encontrada! 🎉</div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
