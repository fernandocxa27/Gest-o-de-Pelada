/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { db, handleFirestoreError } from '../firebase';
import { collection, addDoc, doc, setDoc, writeBatch, deleteDoc, getDocs, updateDoc } from 'firebase/firestore';
import { Download, Upload, Share2, Trash2, AlertTriangle, FileJson, History } from 'lucide-react';
import { format } from 'date-fns';

import { SYSTEM_NAME } from '../constants/system';

export default function Backup() {
  const { jogadores, sessoes, ledger, auditLog, config, addAuditLog, groupId } = useApp();
  const [loading, setLoading] = useState(false);

  const exportBackup = () => {
    const backup = {
      _meta: {
        app: SYSTEM_NAME,
        version: 1,
        exportedAt: new Date().toISOString()
      },
      data: {
        jogadores,
        sessoes,
        ledger,
        config,
        auditLog
      }
    };

    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ft_backup_${format(new Date(), 'yyyy-MM-dd_HH-mm-ss')}.json`;
    link.click();
    addAuditLog('export_backup', 'Exportou backup JSON');
  };

  const shareBackup = async () => {
    const backup = {
      _meta: { app: SYSTEM_NAME, version: 1, exportedAt: new Date().toISOString() },
      data: { jogadores, sessoes, ledger, config, auditLog }
    };
    const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
    const file = new File([blob], `ft_backup_${format(new Date(), 'yyyy-MM-dd')}.json`, { type: 'application/json' });
    
    if (navigator.share) {
      try {
        await navigator.share({
          files: [file],
          title: `Backup ${SYSTEM_NAME}`,
          text: 'Arquivo de backup do grupo.'
        });
      } catch (e) {
        console.error('Erro ao compartilhar:', e);
      }
    } else {
      exportBackup();
    }
  };

  const importBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLoading(true);
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const backup = JSON.parse(event.target?.result as string);
        if (!backup.data) throw new Error('Formato de backup inválido');

        if (!groupId) return;
        const batch = writeBatch(db);

        // This is a complex operation, we'd need to clear existing data first
        // For simplicity in this MVP, we'll just add/overwrite
        
        // 1. Config
        if (backup.data.config) {
          batch.set(doc(db, 'grupos', groupId, 'config', 'main'), backup.data.config);
        }

        // 2. Jogadores
        for (const p of backup.data.jogadores) {
          const { id, ...data } = p;
          batch.set(doc(db, 'grupos', groupId, 'jogadores', id), data);
        }

        // 3. Sessoes
        for (const [date, s] of Object.entries(backup.data.sessoes)) {
          batch.set(doc(db, 'grupos', groupId, 'sessoes', date), s);
        }

        // 4. Ledger
        for (const entry of backup.data.ledger) {
          const { id, ...data } = entry;
          batch.set(doc(db, 'grupos', groupId, 'ledger', id), data);
        }

        await batch.commit();
        await addAuditLog('import_backup', 'Restaurou backup JSON');
        window.location.reload();
      } catch (err) {
        console.error('Erro ao restaurar backup:', err);
      } finally {
        setLoading(false);
      }
    };
    reader.readAsText(file);
  };

  const clearHistory = async () => {
    if (!groupId) return;
    const snapshot = await getDocs(collection(db, 'grupos', groupId, 'auditLog'));
    const batch = writeBatch(db);
    snapshot.docs.forEach(d => batch.delete(d.ref));
    await batch.commit();
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="card border-l-4 border-blue-primary">
          <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
            <Download size={18} />
            Exportar Dados
          </h3>
          <p className="text-sm text-gray-500 mb-6">Baixe um arquivo JSON com todos os dados do grupo (jogadores, financeiro, histórico) para backup ou migração.</p>
          <div className="action-bar">
            <button onClick={exportBackup} className="btn btn-primary flex-1 action-btn">
              <FileJson size={18} />
              Baixar Backup
            </button>
            <button onClick={shareBackup} className="btn btn-outline action-btn">
              <Share2 size={18} />
            </button>
          </div>
        </div>

        <div className="card border-l-4 border-orange-500">
          <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
            <Upload size={18} />
            Restaurar Dados
          </h3>
          <p className="text-sm text-gray-500 mb-6">Importe um arquivo de backup (.json) para restaurar os dados do grupo. Isso substituirá os dados atuais.</p>
          <label className="btn btn-outline w-full cursor-pointer">
            <Upload size={18} />
            {loading ? 'Restaurando...' : 'Selecionar Arquivo'}
            <input type="file" accept=".json" onChange={importBackup} className="hidden" disabled={loading} />
          </label>
        </div>
      </div>

      <div className="card">
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-lg font-bold flex items-center gap-2">
            <History size={18} />
            Histórico de Auditoria
          </h3>
          <button onClick={clearHistory} className="btn btn-outline btn-sm text-danger">
            <Trash2 size={16} /> Limpar Log
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="finance-table">
            <thead>
              <tr>
                <th>Data/Hora</th>
                <th>Operação</th>
                <th>Detalhes</th>
              </tr>
            </thead>
            <tbody>
              {auditLog.map(log => (
                <tr key={log.id}>
                  <td className="whitespace-nowrap text-[10px] text-gray-400">
                    {format(new Date(log.at), 'dd/MM/yy HH:mm')}
                  </td>
                  <td>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 uppercase">
                      {log.type.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="text-xs">{log.details}</td>
                </tr>
              ))}
              {auditLog.length === 0 && (
                <tr>
                  <td colSpan={3} className="text-center py-8 text-gray-400">Nenhum registro no histórico.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card bg-red-50 border-red-200 p-6 flex items-start gap-4">
        <AlertTriangle className="text-danger shrink-0" size={24} />
        <div>
          <h4 className="font-bold text-danger text-sm mb-1">Zona de Perigo</h4>
          <p className="text-xs text-red-600 leading-relaxed">
            Tenha cuidado ao restaurar backups ou limpar o histórico. Estas ações são irreversíveis e podem causar perda de dados se não houver um backup recente salvo fora do app.
          </p>
        </div>
      </div>
    </div>
  );
}
