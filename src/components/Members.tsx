/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { UserRole } from '../types';
import { Shield, User, Trash2, Crown, DollarSign, Check, X, Copy } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { SYSTEM_LOGO } from '../constants/system';

const FALLBACK_AVATAR = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' rx='50' fill='%23122a36'/%3E%3Ccircle cx='50' cy='35' r='16' fill='%23cce0ec'/%3E%3Crect x='22' y='58' width='56' rx='12' height='24' fill='%23cce0ec'/%3E%3C/svg%3E";

const Members: React.FC = () => {
  const { members, user, userRole, groupId, updateMemberRole, removeMember, approveMember, rejectMember } = useApp();
  const [copied, setCopied] = useState(false);

  const pendingMembers = members.filter(m => m.status === 'pending');
  const approvedMembers = members.filter(m => m.status !== 'pending');

  const handleRoleChange = (uid: string, role: UserRole) => {
    updateMemberRole(uid, role);
  };

  const handleRemove = (uid: string) => {
    removeMember(uid);
  };

  const handleApprove = (uid: string) => {
    approveMember(uid);
  };

  const handleReject = (uid: string) => {
    rejectMember(uid);
  };

  const shareInviteLink = () => {
    const publicUrl = 'https://ais-pre-d5adgfvb2zg5wx3oxyq7s6-138289146825.us-east5.run.app';
    const url = `${publicUrl}?join=${groupId || ''}`;
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const getRoleBadge = (role: UserRole) => {
    switch (role) {
      case 'admin':
        return <span className="px-2 py-0.5 bg-brand-primary/10 text-brand-primary text-[10px] font-bold uppercase rounded-full flex items-center gap-1"><Crown size={10} /> Admin</span>;
      case 'treasurer':
        return <span className="px-2 py-0.5 bg-brand-success/10 text-brand-success text-[10px] font-bold uppercase rounded-full flex items-center gap-1"><DollarSign size={10} /> Tesoureiro</span>;
      default:
        return <span className="px-2 py-0.5 bg-bg-tertiary text-text-muted text-[10px] font-bold uppercase rounded-full flex items-center gap-1"><User size={10} /> Membro</span>;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-black text-text-main tracking-tight uppercase">Gestão de Membros</h2>
          <p className="text-text-muted text-sm">Gerencie quem pode administrar o grupo e as finanças.</p>
        </div>
        {userRole === 'admin' && (
          <button 
            onClick={shareInviteLink}
            className={`btn flex items-center gap-2 text-xs py-2 transition-all ${copied ? 'bg-brand-success text-white border-brand-success' : 'btn-outline'}`}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? 'Link Copiado!' : 'Copiar Link de Convite'}
          </button>
        )}
      </div>

      <div className="grid gap-4">
        {/* Pending Members Section */}
        {userRole === 'admin' && pendingMembers.length > 0 && (
          <div className="space-y-4">
            <h3 className="text-xs font-bold text-brand-warning uppercase tracking-widest flex items-center gap-2">
              <Shield size={14} /> Solicitações Pendentes ({pendingMembers.length})
            </h3>
            <div className="grid gap-3">
              <AnimatePresence mode="popLayout">
                {pendingMembers.map((member) => (
                  <motion.div
                    key={member.uid}
                    layout
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className="card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-l-4 border-brand-warning"
                  >
                    <div className="flex items-center gap-4">
                      <img
                        src={member.photoURL || FALLBACK_AVATAR}
                        alt={member.name || 'User'}
                        className="w-12 h-12 rounded-full object-cover border-2 border-bg-tertiary"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const target = e.target as HTMLImageElement;
                          if (target.src !== FALLBACK_AVATAR) {
                            target.src = FALLBACK_AVATAR;
                          }
                        }}
                      />
                      <div>
                        <h3 className="font-bold text-text-main">{member.name || 'Usuário sem nome'}</h3>
                        <p className="text-xs text-text-muted">{member.email}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleApprove(member.uid)}
                        className="btn btn-primary px-4 py-2 flex items-center gap-2 text-xs"
                      >
                        <Check size={16} /> Aprovar
                      </button>
                      <button
                        onClick={() => handleReject(member.uid)}
                        className="btn btn-outline px-4 py-2 flex items-center gap-2 text-xs text-brand-danger hover:bg-brand-danger/10 hover:border-brand-danger/20"
                      >
                        <X size={16} /> Rejeitar
                      </button>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
            <div className="h-px bg-border-main/50 my-6" />
          </div>
        )}

        <h3 className="text-xs font-bold text-text-muted uppercase tracking-widest">Membros Ativos</h3>
        {approvedMembers.map((member) => (
          <motion.div
            key={member.uid}
            layout
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-center gap-4">
              <img
                src={member.photoURL || FALLBACK_AVATAR}
                alt={member.name || 'User'}
                className="w-12 h-12 rounded-full object-cover border-2 border-bg-tertiary"
                referrerPolicy="no-referrer"
                onError={(e) => {
                  const target = e.target as HTMLImageElement;
                  if (target.src !== FALLBACK_AVATAR) {
                    target.src = FALLBACK_AVATAR;
                  }
                }}
              />
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-text-main">{member.name || 'Usuário sem nome'}</h3>
                  {getRoleBadge(member.role)}
                </div>
                <p className="text-xs text-text-muted">{member.email}</p>
              </div>
            </div>

            {(userRole === 'admin' || userRole === 'treasurer') && member.uid !== user?.uid && (
              <div className="flex items-center gap-2">
                {userRole === 'admin' && (
                  <div className="flex bg-bg-tertiary p-1 rounded-lg">
                    <button
                      onClick={() => handleRoleChange(member.uid, 'user')}
                      className={`px-3 py-1.5 text-[10px] font-bold uppercase rounded-md transition-all ${member.role === 'user' ? 'bg-bg-secondary text-text-main shadow-sm' : 'text-text-muted hover:text-text-main'}`}
                    >
                      Membro
                    </button>
                    <button
                      onClick={() => handleRoleChange(member.uid, 'treasurer')}
                      className={`px-3 py-1.5 text-[10px] font-bold uppercase rounded-md transition-all ${member.role === 'treasurer' ? 'bg-brand-success text-white shadow-sm' : 'text-text-muted hover:text-text-main'}`}
                    >
                      Tesoureiro
                    </button>
                    <button
                      onClick={() => handleRoleChange(member.uid, 'admin')}
                      className={`px-3 py-1.5 text-[10px] font-bold uppercase rounded-md transition-all ${member.role === 'admin' ? 'bg-brand-primary text-white shadow-sm' : 'text-text-muted hover:text-text-main'}`}
                    >
                      Admin
                    </button>
                  </div>
                )}
                <button
                  onClick={() => handleRemove(member.uid)}
                  className="p-2 text-text-muted hover:text-brand-danger hover:bg-brand-danger/10 rounded-lg transition-all"
                  title="Remover do grupo"
                >
                  <Trash2 size={18} />
                </button>
              </div>
            )}

            {member.uid === user?.uid && (
              <span className="text-[10px] font-bold text-brand-primary uppercase tracking-widest bg-brand-primary/5 px-3 py-1 rounded-full">
                Você
              </span>
            )}
          </motion.div>
        ))}
      </div>
    </div>
  );
};

export default Members;
