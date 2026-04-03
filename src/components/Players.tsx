/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useCallback, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { db, handleFirestoreError } from '../firebase';
import { collection, addDoc, updateDoc, deleteDoc, doc } from 'firebase/firestore';
import { Jogador, Position, BillingType } from '../types';
import { Plus, Edit2, Trash2, UserPlus, Download, Upload, Check, X, User, Camera } from 'lucide-react';
import { motion } from 'motion/react';
import { toast } from 'sonner';
import { SYSTEM_LOGO } from '../constants/system';
import clsx from 'clsx';
import { compressImage } from '../lib/imageUtils';

const POSITIONS: Position[] = ["Goleiro", "Zagueiro", "Lateral", "Volante", "Meia", "Atacante"];
const BILLING_TYPES: BillingType[] = ["mensalista", "avulso", "goleiro"];

const FALLBACK_AVATAR = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' rx='50' fill='%23122a36'/%3E%3Ccircle cx='50' cy='35' r='16' fill='%23cce0ec'/%3E%3Crect x='22' y='58' width='56' rx='12' height='24' fill='%23cce0ec'/%3E%3C/svg%3E";

const imgSrc = (player: Jogador) => {
  return player.photoUrl?.trim() ? player.photoUrl : FALLBACK_AVATAR;
};

const PlayerForm = ({ player, onCancel }: { player?: Jogador, onCancel: () => void }) => {
  const { addAuditLog, groupId } = useApp();
  const [name, setName] = useState(player?.name || '');
  const [position, setPosition] = useState<Position>(player?.position || 'Zagueiro');
  const [billingType, setBillingType] = useState<BillingType>(player?.billingType || 'avulso');
  const [photoUrl, setPhotoUrl] = useState(player?.photoUrl || '');
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      const base64 = await compressImage(file, 200, 200, 0.9);
      setPhotoUrl(base64);
    } catch (err) {
      console.error('Erro ao processar imagem:', err);
      toast.error('Erro ao processar imagem. Tente outro arquivo.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupId) return;
    setLoading(true);
    try {
      if (player) {
        await updateDoc(doc(db, 'grupos', groupId, 'jogadores', player.id), {
          name, position, billingType, photoUrl
        });
        await addAuditLog('update_player', `Editou jogador ${name}`);
      } else {
        await addDoc(collection(db, 'grupos', groupId, 'jogadores'), {
          name, position, billingType, photoUrl, team: 'bench', present: false, x: null, y: null
        });
        await addAuditLog('create_player', `Adicionou jogador ${name}`);
      }
      onCancel();
    } catch (e) {
      handleFirestoreError(e, 'write', 'jogadores');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-6">
        <div className="flex flex-col items-center gap-2">
          <div className="relative w-24 h-24 rounded-full overflow-hidden border-2 border-brand-primary/30 bg-bg-tertiary group">
            <img 
              src={photoUrl || FALLBACK_AVATAR} 
              alt="Preview" 
              className="w-full h-full object-cover"
              onError={(e) => {
                const target = e.target as HTMLImageElement;
                if (target.src !== FALLBACK_AVATAR) {
                  target.src = FALLBACK_AVATAR;
                }
              }}
            />
            <label className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer">
              <Camera className="text-white" size={24} />
              <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" disabled={uploading} />
            </label>
            {uploading && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/60">
                <div className="w-6 h-6 border-2 border-white border-t-transparent rounded-full animate-spin" />
              </div>
            )}
          </div>
          <span className="text-[10px] font-bold uppercase text-text-muted">Foto do Jogador</span>
        </div>

        <div className="flex-1 space-y-4">
          <div className="form-group">
            <label className="form-label">Nome</label>
            <input required value={name} onChange={e => setName(e.target.value)} className="form-input" placeholder="Ex: Fernando" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="form-group">
              <label className="form-label">Posição</label>
              <select value={position} onChange={e => setPosition(e.target.value as Position)} className="form-input">
                {POSITIONS.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Tipo de Cobrança</label>
              <select value={billingType} onChange={e => setBillingType(e.target.value as BillingType)} className="form-input">
                {BILLING_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
          </div>
        </div>
      </div>

      <div className="flex gap-2 pt-2">
        <button type="submit" disabled={loading || uploading} className="btn btn-primary flex-1">
          {loading ? 'Salvando...' : player ? 'Salvar Alterações' : 'Adicionar Jogador'}
        </button>
        <button type="button" onClick={onCancel} className="btn btn-outline">Cancelar</button>
      </div>
    </form>
  );
};


export default function Players() {
  const { jogadores, addAuditLog, groupId, userRole } = useApp();
  const [editingPlayer, setEditingPlayer] = useState<Jogador | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  const canManage = userRole === 'admin' || userRole === 'treasurer';

  const filteredPlayers = jogadores.filter(p => p.name.toLowerCase().includes(searchTerm.toLowerCase()));

  const togglePresence = async (player: Jogador) => {
    if (!groupId) return;
    try {
      await updateDoc(doc(db, 'grupos', groupId, 'jogadores', player.id), {
        present: !player.present
      });
    } catch (e) {
      handleFirestoreError(e, 'update', 'jogadores');
    }
  };

  const [playerToDeleteId, setPlayerToDeleteId] = useState<string | null>(null);

  const closeDeleteModal = useCallback(() => {
    setPlayerToDeleteId(null);
    const modal = document.getElementById('deleteConfirmModal');
    if (modal) modal.style.display = 'none';
  }, []);

  const executePlayerDelete = useCallback(async () => {
    if (!playerToDeleteId || !groupId) return;

    try {
      const ref = doc(db, 'grupos', groupId, 'jogadores', playerToDeleteId);
      await deleteDoc(ref);
      console.log("Jogador excluído com sucesso");
      await addAuditLog('delete_player', `Excluiu jogador ID: ${playerToDeleteId}`);
      closeDeleteModal();
    } catch (e) {
      console.error("Erro ao excluir:", e);
      toast.error("Erro ao excluir jogador. Verifique o console.");
      closeDeleteModal();
    }
  }, [playerToDeleteId, groupId, addAuditLog, closeDeleteModal]);

  const openDeleteModal = useCallback((id: string) => {
    setPlayerToDeleteId(id);
    const modal = document.getElementById('deleteConfirmModal');
    if (modal) modal.style.display = 'flex';
  }, []);

  useEffect(() => {
    console.log("Inicializando funções globais de exclusão");
    (window as any).deletePlayer = openDeleteModal;
    (window as any).closeDeleteModal = closeDeleteModal;
    (window as any).executePlayerDelete = executePlayerDelete;
    return () => {
      delete (window as any).deletePlayer;
      delete (window as any).closeDeleteModal;
      delete (window as any).executePlayerDelete;
    };
  }, [openDeleteModal, closeDeleteModal, executePlayerDelete]);

  const exportCSV = () => {
    const headers = ['id', 'name', 'position', 'billingType', 'photoUrl'];
    const rows = jogadores.map(p => [p.id, p.name, p.position, p.billingType, p.photoUrl].join(','));
    const csvContent = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'jogadores.csv';
    link.click();
  };

  const importCSV = async () => {
    const url = prompt('Cole a URL Raw do CSV no GitHub:');
    if (!url) return;
    try {
      const response = await fetch(url);
      const text = await response.text();
      const lines = text.split('\n').filter(l => l.trim());
      const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
      const data = lines.slice(1).map(line => {
        const values = line.split(',').map(v => v.trim());
        const obj: any = {};
        headers.forEach((h, i) => obj[h] = values[i]);
        return obj;
      });

      const grupoId = groupId;
      if (!grupoId) return;
      for (const p of data) {
        if (p.nome || p.name) {
          await addDoc(collection(db, 'grupos', grupoId, 'jogadores'), {
            name: p.nome || p.name,
            position: p.posicao || p.position || 'Zagueiro',
            billingType: p.cobranca || p.billingtype || 'avulso',
            photoUrl: p.foto || p.photourl || '',
            team: 'bench',
            present: false,
            x: null,
            y: null
          });
        }
      }
      toast.success('Importação concluída!');
    } catch (e) {
      toast.error('Erro ao importar CSV: ' + e);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black uppercase tracking-tight text-text-main">Jogadores</h2>
          <p className="text-text-muted text-[10px] font-bold uppercase tracking-widest">Total: {jogadores.length} cadastrados</p>
        </div>
        <div className="toolbar justify-end">
          {canManage && (
            <button onClick={() => setIsAdding(true)} className="btn btn-primary action-btn flex-1 sm:flex-none">
              <UserPlus size={18} />
              Novo Jogador
            </button>
          )}
          <div className="flex gap-2 flex-1 sm:flex-none">
            {canManage && (
              <>
                <button onClick={exportCSV} className="btn btn-outline action-btn flex-1" title="Exportar CSV">
                  <Download size={18} />
                </button>
                <button onClick={importCSV} className="btn btn-outline action-btn flex-1" title="Importar CSV">
                  <Upload size={18} />
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {(isAdding || editingPlayer) && (
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="card border-brand-primary/30 ring-1 ring-brand-primary/10">
          <h3 className="text-lg font-bold mb-4 text-text-main">{editingPlayer ? 'Editar Jogador' : 'Novo Jogador'}</h3>
          <PlayerForm 
            player={editingPlayer || undefined} 
            onCancel={() => { setIsAdding(false); setEditingPlayer(null); }} 
          />
        </motion.div>
      )}

      <div className="card max-w-[100vw] overflow-x-hidden">
        <div className="mb-4">
          <input 
            type="text" 
            placeholder="Buscar jogador..." 
            className="form-input w-full" 
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
          />
        </div>

        <div className="responsive-grid">
          {filteredPlayers.map(player => (
            <div key={player.id} className="flex items-center justify-between p-3 rounded-xl border border-border-main hover:border-text-muted/30 transition-all bg-bg-tertiary/50 shadow-sm gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="avatar-container shrink-0">
                  <img 
                    src={imgSrc(player)} 
                    alt={player.name} 
                    onError={(e) => {
                      const target = e.target as HTMLImageElement;
                      if (target.src !== FALLBACK_AVATAR) {
                        target.src = FALLBACK_AVATAR;
                      }
                    }}
                    className="card-avatar border-2 border-border-main" 
                    referrerPolicy="no-referrer" 
                  />
                  <div className={clsx(
                    "absolute -bottom-1 -right-1 w-4 h-4 rounded-full border-2 border-bg-secondary",
                    player.present ? "bg-brand-primary" : "bg-text-muted/30"
                  )} />
                </div>
                <div className="min-w-0">
                  <h4 className="font-bold text-sm truncate text-text-main">{player.name}</h4>
                  <div className="flex flex-wrap gap-1 mt-1">
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-bg-tertiary text-text-muted font-bold uppercase tracking-wider">{player.position}</span>
                    <span className={clsx(
                      "text-[9px] px-1.5 py-0.5 rounded font-bold uppercase tracking-wider",
                      player.billingType === 'mensalista' ? "bg-brand-info/10 text-brand-info" : 
                      player.billingType === 'goleiro' ? "bg-brand-primary/10 text-brand-primary" : "bg-brand-accent/10 text-brand-accent"
                    )}>{player.billingType}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button 
                  onClick={() => togglePresence(player)}
                  disabled={!canManage}
                  className={clsx(
                    "p-2 w-[38px] h-[38px] flex items-center justify-center rounded-lg transition-colors",
                    player.present ? "text-brand-primary bg-brand-primary/10 hover:bg-brand-primary/20" : "text-text-muted bg-bg-tertiary hover:bg-bg-tertiary/80",
                    !canManage && "opacity-50 cursor-not-allowed"
                  )}
                  title={player.present ? "Marcar como Falta" : "Marcar como Vem"}
                >
                  {player.present ? <Check size={18} /> : <X size={18} />}
                </button>
                {canManage && (
                  <>
                    <button 
                      onClick={() => setEditingPlayer(player)} 
                      className="p-2 w-[38px] h-[38px] flex items-center justify-center text-brand-info hover:bg-brand-info/10 rounded-lg transition-colors"
                      title="Editar"
                    >
                      <Edit2 size={18} />
                    </button>
                    <button 
                      onClick={() => (window as any).deletePlayer(player.id)} 
                      className="p-2 w-[38px] h-[38px] flex items-center justify-center text-brand-danger hover:bg-brand-danger/10 rounded-lg transition-colors"
                      title="Excluir"
                    >
                      <Trash2 size={18} />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
