/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { signInWithGoogle, logout, db, auth } from './firebase';
import { doc, getDoc } from 'firebase/firestore';
import { Users, Layout, FileJson, DollarSign, BarChart3, Trophy, HelpCircle, LogOut, LogIn, Youtube, Instagram, Copy, Check, Plus, Shield, Clock, AlertCircle, Settings } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

// Components (to be implemented)
import Players from './components/Players';
import Field from './components/Field';
import Financial from './components/Financial';
import Ranking from './components/Ranking';
import Story from './components/Story';
import Help from './components/Help';
import Backup from './components/Backup';
import Members from './components/Members';
import GroupSettings from './components/GroupSettings';
import DashFinancial from './components/DashFinancial';
import DashRanking from './components/DashRanking';
import LiveBroadcast from './components/LiveBroadcast';
import DeveloperPanel from './components/DeveloperPanel';

import { SYSTEM_NAME, SYSTEM_LOGO, SYSTEM_DESCRIPTION } from './constants/system';
import { getTheme } from './constants/themes';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const NavItem = ({ id, icon: Icon, label, active, onClick }: { id: string, icon: any, label: string, active: boolean, onClick: () => void }) => (
  <button
    onClick={onClick}
    className={cn(
      "flex flex-col items-center gap-1 px-3 sm:px-4 py-2 transition-all min-w-[70px] sm:min-w-[80px] border-b-2 shrink-0",
      active ? "border-brand-primary text-brand-primary" : "border-transparent text-text-muted hover:text-text-main"
    )}
  >
    <Icon size={18} className="sm:w-5 sm:h-5" />
    <span className="text-[9px] sm:text-[10px] uppercase font-bold tracking-wider whitespace-nowrap">{label}</span>
  </button>
);

function GroupSelection() {
  const { user, canCreateGroup, createGroup, joinGroup, systemLogo } = useApp();
  const [mode, setMode] = useState<'initial' | 'create' | 'join'>('initial');
  const [groupName, setGroupName] = useState('');
  const [joinId, setJoinId] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [isInviteMode, setIsInviteMode] = useState(false);
  const [invitedGroup, setInvitedGroup] = useState<{ name: string, logoUrl?: string, themeId?: string } | null>(null);

  // Update favicon and title for invited group
  useEffect(() => {
    if (invitedGroup?.name) {
      document.title = invitedGroup.name;
    } else {
      document.title = SYSTEM_NAME;
    }
    const favicon = document.getElementById('favicon') as HTMLLinkElement;
    if (favicon) {
      favicon.href = invitedGroup?.logoUrl || systemLogo;
    }

    // Apply Theme
    const theme = getTheme(invitedGroup?.themeId);
    const root = document.documentElement;
    root.style.setProperty('--theme-primary', theme.primary);
    root.style.setProperty('--theme-accent', theme.accent);
    root.style.setProperty('--theme-bg-primary', theme.bgPrimary);
    root.style.setProperty('--theme-bg-secondary', theme.bgSecondary);
    root.style.setProperty('--theme-bg-tertiary', theme.bgTertiary);
    root.style.setProperty('--theme-border', theme.border);
    root.style.setProperty('--theme-text-main', theme.textMain);
    root.style.setProperty('--theme-text-muted', theme.textMuted);
  }, [invitedGroup?.name, invitedGroup?.logoUrl, invitedGroup?.themeId]);

  useEffect(() => {
    const fetchGroupInfo = async (id: string) => {
      console.log("Fetching group info for:", id);
      try {
        const configRef = doc(db, 'grupos', id, 'config', 'main');
        const configSnap = await getDoc(configRef);
        if (configSnap.exists()) {
          console.log("Group info found:", configSnap.data());
          setInvitedGroup(configSnap.data() as any);
        } else {
          console.log("Group info not found for ID:", id);
        }
      } catch (e) {
        console.error("Error fetching group info:", e);
      }
    };

    const params = new URLSearchParams(window.location.search);
    const joinParam = params.get('join');
    if (joinParam) {
      setJoinId(joinParam);
      setMode('join');
      setIsInviteMode(true);
      fetchGroupInfo(joinParam);
    }
  }, []);

  const handleCreate = async () => {
    if (!canCreateGroup) {
      setError('Apenas usuários autorizados podem criar novos grupos. Entre em contato com o desenvolvedor.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await createGroup(groupName);
    } catch (e) {
      setError('Erro ao criar grupo.');
    } finally {
      setLoading(false);
    }
  };

  const handleJoin = async () => {
    setError('');
    setLoading(true);
    try {
      await joinGroup(joinId);
    } catch (e: any) {
      setError(e.message || 'Erro ao entrar no grupo.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg-primary flex items-center justify-center p-4 relative overflow-hidden">
      {/* Background Decorative Elements */}
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-brand-primary/5 blur-[120px] rounded-full pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-brand-info/5 blur-[120px] rounded-full pointer-events-none" />
      
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="card max-w-md w-full p-8 relative z-10"
      >
        <div className="text-center mb-8">
          {invitedGroup?.logoUrl ? (
            <div className="w-20 h-20 mx-auto mb-4 relative">
              <img 
                src={invitedGroup.logoUrl} 
                alt={invitedGroup.name}
                className="w-full h-full object-cover rounded-2xl shadow-lg border-2 border-brand-primary/20"
                referrerPolicy="no-referrer"
              />
              <div className="absolute -bottom-1 -right-1 bg-brand-primary text-white p-1 rounded-lg shadow-md">
                <Users size={14} />
              </div>
            </div>
          ) : (
            <div className="w-20 h-20 mx-auto mb-4 relative">
              <img 
                src={systemLogo} 
                alt="Logo"
                className="w-full h-full object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
          )}
          <h1 className="text-2xl font-bold text-text-main">
            {invitedGroup?.name || SYSTEM_NAME}
          </h1>
          <p className="text-text-muted text-sm">
            {isInviteMode 
              ? "Você foi convidado para participar deste grupo." 
              : "Para começar, crie um novo grupo ou entre em um existente."}
          </p>
        </div>

        {error && (
          <div className="bg-brand-danger/10 text-brand-danger p-3 rounded-lg text-xs mb-6 font-medium border border-brand-danger/20">
            {error}
          </div>
        )}

        <AnimatePresence mode="wait">
          {mode === 'initial' && (
            <motion.div 
              key="initial"
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
              className="space-y-4"
            >
              {!isInviteMode && canCreateGroup && (
                <button 
                  onClick={() => setMode('create')}
                  className="w-full btn btn-primary py-4 flex items-center justify-center gap-2"
                >
                  <Plus size={20} />
                  Criar Novo Grupo
                </button>
              )}
              {!isInviteMode && !canCreateGroup && (
                <div className="bg-bg-tertiary p-4 rounded-xl border border-border-main text-center">
                  <p className="text-xs text-text-muted">
                    A criação de novos grupos está restrita a organizadores licenciados.
                  </p>
                </div>
              )}
              <button 
                onClick={() => setMode('join')}
                className="w-full btn btn-outline py-4 flex items-center justify-center gap-2"
              >
                <Users size={20} />
                {isInviteMode ? 'Prosseguir com Convite' : 'Entrar em Grupo Existente'}
              </button>
              <button 
                onClick={logout}
                className="w-full text-text-muted text-xs hover:text-text-main transition-colors"
              >
                Sair da conta
              </button>
              <p className="text-[10px] text-text-muted text-center opacity-30 mt-4">v1.2.1</p>
            </motion.div>
          )}

          {mode === 'create' && (
            <motion.div 
              key="create"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-4"
            >
              <div className="form-group">
                <label className="form-label">Nome do Grupo</label>
                <input 
                  type="text" 
                  className="form-input" 
                  placeholder="Ex: Amigos do Futebol"
                  value={groupName}
                  onChange={e => setGroupName(e.target.value)}
                  autoFocus
                />
              </div>
              <button 
                onClick={handleCreate}
                disabled={loading || !groupName}
                className="w-full btn btn-primary py-4"
              >
                {loading ? 'Criando...' : 'Confirmar e Criar'}
              </button>
              <button 
                onClick={() => setMode('initial')}
                className="w-full text-text-muted text-xs hover:text-text-main transition-colors"
              >
                Voltar
              </button>
            </motion.div>
          )}

          {mode === 'join' && (
            <motion.div 
              key="join"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-4"
            >
              <div className="form-group">
                <label className="form-label">Código do Grupo</label>
                <input 
                  type="text" 
                  className="form-input" 
                  placeholder="Cole o código aqui"
                  value={joinId}
                  onChange={e => setJoinId(e.target.value)}
                  autoFocus
                  disabled={isInviteMode}
                />
              </div>
              
              {isInviteMode && (
                <div className="bg-brand-info/10 text-brand-info p-4 rounded-xl border border-brand-info/20 mb-4">
                  <div className="flex items-start gap-3">
                    <Shield size={18} className="shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-xs font-bold uppercase tracking-wider">Aviso de Segurança</p>
                      <p className="text-[11px] leading-relaxed opacity-90">
                        Ao solicitar entrada, você precisará aguardar a aprovação do administrador para acessar os dados do grupo.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <button 
                onClick={handleJoin}
                disabled={loading || !joinId}
                className="w-full btn btn-primary py-4"
              >
                {loading ? 'Enviando Solicitação...' : 'Solicitar Entrada'}
              </button>
              
              {!isInviteMode && (
                <button 
                  onClick={() => setMode('initial')}
                  className="w-full text-text-muted text-xs hover:text-text-main transition-colors"
                >
                  Voltar
                </button>
              )}
              
              {isInviteMode && (
                <button 
                  onClick={logout}
                  className="w-full text-text-muted text-xs hover:text-text-main transition-colors"
                >
                  Sair da conta
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}

function PendingApproval() {
  const { groupId } = useApp();
  return (
    <div className="min-h-screen bg-bg-primary flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-brand-primary/5 blur-[120px] rounded-full pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-brand-info/5 blur-[120px] rounded-full pointer-events-none" />
      
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="card max-w-md w-full p-8 relative z-10 text-center"
      >
        <div className="w-16 h-16 bg-brand-warning/10 text-brand-warning rounded-2xl flex items-center justify-center mx-auto mb-4">
          <Clock size={32} />
        </div>
        <h1 className="text-2xl font-bold text-text-main">Aguardando Aprovação</h1>
        <p className="text-text-muted text-sm mt-2">
          Sua solicitação para entrar no grupo <strong>{groupId}</strong> foi enviada. 
          Um administrador precisa aprovar seu acesso.
        </p>
        <div className="mt-8 space-y-4">
          <p className="text-[10px] text-text-muted uppercase tracking-widest font-bold">O que fazer agora?</p>
          <p className="text-xs text-text-muted">Entre em contato com o organizador do grupo e informe que você solicitou acesso.</p>
          <button 
            onClick={logout}
            className="w-full btn btn-outline py-3 flex items-center justify-center gap-2 mt-4"
          >
            <LogOut size={18} />
            Sair ou Trocar de Conta
          </button>
        </div>
      </motion.div>
    </div>
  );
}

function RejectedAccess() {
  const { groupId } = useApp();
  return (
    <div className="min-h-screen bg-bg-primary flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-brand-danger/5 blur-[120px] rounded-full pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-brand-info/5 blur-[120px] rounded-full pointer-events-none" />
      
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="card max-w-md w-full p-8 relative z-10 text-center"
      >
        <div className="w-16 h-16 bg-brand-danger/10 text-brand-danger rounded-2xl flex items-center justify-center mx-auto mb-4">
          <Shield size={32} />
        </div>
        <h1 className="text-2xl font-bold text-text-main">Acesso Rejeitado</h1>
        <p className="text-text-muted text-sm mt-2">
          Sua solicitação para entrar no grupo <strong>{groupId}</strong> foi rejeitada pelo administrador.
        </p>
        <div className="mt-8 space-y-4">
          <button 
            onClick={logout}
            className="w-full btn btn-primary py-3 flex items-center justify-center gap-2 mt-4"
          >
            <LogOut size={18} />
            Sair ou Tentar Outro Grupo
          </button>
        </div>
      </motion.div>
    </div>
  );
}

const AppContent = () => {
  const { user, userRole, userStatus, loading, activeTab, setActiveTab, config, groupId, members, canCreateGroup, systemLogo } = useApp();

  // Update favicon and title dynamically
  useEffect(() => {
    if (config?.name) {
      document.title = config.name;
    } else {
      document.title = SYSTEM_NAME;
    }
    const favicon = document.getElementById('favicon') as HTMLLinkElement;
    if (favicon) {
      favicon.href = config?.logoUrl || SYSTEM_LOGO;
    }

    // Apply Theme
    const theme = getTheme(config?.themeId);
    const root = document.documentElement;
    root.style.setProperty('--theme-primary', theme.primary);
    root.style.setProperty('--theme-accent', theme.accent);
    root.style.setProperty('--theme-bg-primary', theme.bgPrimary);
    root.style.setProperty('--theme-bg-secondary', theme.bgSecondary);
    root.style.setProperty('--theme-bg-tertiary', theme.bgTertiary);
    root.style.setProperty('--theme-border', theme.border);
    root.style.setProperty('--theme-text-main', theme.textMain);
    root.style.setProperty('--theme-text-muted', theme.textMuted);
  }, [config?.name, config?.logoUrl, config?.themeId]);

  const pendingCount = members.filter(m => m.status === 'pending').length;

  // Check for dashboard routing
  const urlParams = new URLSearchParams(window.location.search);
  const dash = urlParams.get('dash');
  const transmit = urlParams.get('transmit');
  const date = urlParams.get('date') || new Date().toISOString().split('T')[0];

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-bg-primary">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand-primary"></div>
      </div>
    );
  }

  if (transmit) return <LiveBroadcast groupId={transmit} date={date} />;
  if (dash === 'financial') return <DashFinancial />;
  if (dash === 'ranking') return <DashRanking />;

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-bg-primary p-4 relative overflow-hidden">
        {/* Background Decorative Elements */}
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-brand-primary/5 blur-[120px] rounded-full pointer-events-none" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-brand-info/5 blur-[120px] rounded-full pointer-events-none" />

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="card max-w-md w-full text-center p-8 relative z-10"
        >
          <img
            src={systemLogo}
            alt="Logo"
            className="w-32 h-32 mx-auto mb-6 object-contain"
            referrerPolicy="no-referrer"
          />
          <h1 className="text-3xl font-bold mb-2 text-text-main">{SYSTEM_NAME}</h1>
          <p className="text-text-muted mb-8">{SYSTEM_DESCRIPTION}</p>
          <button
            onClick={signInWithGoogle}
            className="btn btn-primary w-full py-3 text-lg"
          >
            <LogIn size={20} />
            Entrar com Google
          </button>
        </motion.div>
      </div>
    );
  }

  if (!groupId) {
    return <GroupSelection />;
  }

  if (userStatus === 'banned') {
    return (
      <div className="min-h-screen bg-bg-primary flex items-center justify-center p-6 text-center">
        <div className="card max-w-md p-12 space-y-6">
          <div className="w-20 h-20 bg-brand-danger/10 text-brand-danger rounded-full flex items-center justify-center mx-auto">
            <AlertCircle size={40} />
          </div>
          <h2 className="text-2xl font-black uppercase tracking-tight text-text-main">Acesso Bloqueado</h2>
          <p className="text-text-muted">Sua conta foi suspensa por violar as diretrizes do servidor. Entre em contato com o administrador principal para mais informações.</p>
          <button 
            onClick={() => auth.signOut()}
            className="btn btn-primary w-full"
          >
            Sair da Conta
          </button>
        </div>
      </div>
    );
  }

  if (userStatus === 'pending') {
    return <PendingApproval />;
  }

  if (userStatus === 'rejected') {
    return <RejectedAccess />;
  }

  const renderTab = () => {
    switch (activeTab) {
      case 'jogadores': return <Players />;
      case 'campo': return <Field />;
      case 'financeiro': return <Financial />;
      case 'ranking': return <Ranking />;
      case 'placar': return <Story />;
      case 'membros': return <Members />;
      case 'ajuda': return <Help />;
      case 'backup': return <Backup />;
      case 'config': return <GroupSettings />;
      case 'developer': return <DeveloperPanel />;
      default: return <Players />;
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-bg-primary">
      {/* Header */}
      <header className="bg-bg-secondary/95 backdrop-blur-md border-b border-border-main sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 h-20 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="relative group">
              <img
                src={config?.logoUrl || SYSTEM_LOGO}
                alt="Logo"
                className="relative w-12 h-12 object-contain transition-transform group-hover:scale-105"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="flex flex-col">
              <h1 className="text-xl sm:text-2xl font-black text-text-main leading-none tracking-tighter">
                {config?.name || SYSTEM_NAME}
              </h1>
              {groupId && (
                <div className="flex items-center gap-2 mt-1.5">
                  <div className="flex items-center gap-1.5 px-2 py-0.5 bg-bg-tertiary/50 border border-border-main/50 rounded-md text-[10px] font-mono text-text-muted uppercase tracking-widest" translate="no">
                    <span className="opacity-40">ID:</span>
                    <span className="font-bold text-brand-accent">{groupId}</span>
                  </div>
                </div>
              )}
            </div>
          </div>
          
          <div className="flex items-center gap-4 sm:gap-8">
            <div className="hidden lg:flex items-center gap-5 text-text-muted border-r border-border-main/50 pr-8">
              <a href={config?.youtubeUrl || "https://youtube.com"} target="_blank" className="hover:text-brand-danger transition-all transform hover:scale-110 active:scale-90">
                <Youtube size={20} />
              </a>
              <a href={config?.instagramUrl || "https://instagram.com/futerca2024"} target="_blank" className="hover:text-pink-500 transition-all transform hover:scale-110 active:scale-90">
                <Instagram size={20} />
              </a>
            </div>
            
            <div className="flex items-center gap-4">
              <div className="flex flex-col items-end hidden sm:flex">
                <span className="text-sm font-bold text-text-main leading-none">{user.displayName}</span>
                <span className="text-[10px] text-brand-primary leading-none mt-1.5 uppercase tracking-[0.15em] font-black opacity-80">
                  {userRole === 'admin' ? 'Organizador' : userRole === 'treasurer' ? 'Tesoureiro' : 'Membro'}
                </span>
              </div>
              <div className="relative group cursor-pointer">
                <div className="absolute -inset-0.5 bg-brand-primary rounded-full blur opacity-0 group-hover:opacity-30 transition duration-500"></div>
                <img 
                  src={user.photoURL || ""} 
                  alt="User" 
                  className="relative w-10 h-10 rounded-full ring-2 ring-bg-tertiary shadow-md object-cover transition-transform group-hover:scale-105" 
                  referrerPolicy="no-referrer" 
                />
                <div className="absolute bottom-0 right-0 w-3 h-3 bg-brand-primary border-2 border-bg-secondary rounded-full shadow-sm"></div>
              </div>
              <button 
                onClick={logout} 
                className="p-2.5 text-text-muted hover:text-brand-danger hover:bg-brand-danger/10 rounded-xl transition-all active:scale-90" 
                title="Sair"
              >
                <LogOut size={20} />
              </button>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="bg-bg-secondary border-t border-border-main overflow-x-auto scrollbar-hide flex justify-start sm:justify-center">
          <div className="flex">
            <NavItem id="jogadores" icon={Users} label="Jogadores" active={activeTab === 'jogadores'} onClick={() => setActiveTab('jogadores')} />
            <NavItem id="campo" icon={Layout} label="Campo" active={activeTab === 'campo'} onClick={() => setActiveTab('campo')} />
            <NavItem id="financeiro" icon={DollarSign} label="Financeiro" active={activeTab === 'financeiro'} onClick={() => setActiveTab('financeiro')} />
            <NavItem id="ranking" icon={Trophy} label="Ranking" active={activeTab === 'ranking'} onClick={() => setActiveTab('ranking')} />
            <NavItem id="placar" icon={BarChart3} label="Placar" active={activeTab === 'placar'} onClick={() => setActiveTab('placar')} />
            {(userRole === 'admin' || userRole === 'treasurer') && (
              <div className="relative">
                <NavItem id="membros" icon={Shield} label="Membros" active={activeTab === 'membros'} onClick={() => setActiveTab('membros')} />
                {userRole === 'admin' && pendingCount > 0 && (
                  <span className="absolute top-1 right-2 w-4 h-4 bg-brand-danger text-white text-[10px] font-bold rounded-full flex items-center justify-center border-2 border-bg-secondary animate-pulse">
                    {pendingCount}
                  </span>
                )}
              </div>
            )}
            {userRole === 'admin' && (
              <NavItem id="backup" icon={FileJson} label="Backup" active={activeTab === 'backup'} onClick={() => setActiveTab('backup')} />
            )}
            {userRole === 'admin' && (
              <NavItem id="config" icon={Settings} label="Config" active={activeTab === 'config'} onClick={() => setActiveTab('config')} />
            )}
            <NavItem id="ajuda" icon={HelpCircle} label="Ajuda" active={activeTab === 'ajuda'} onClick={() => setActiveTab('ajuda')} />
            {user?.email === 'fernandocxa27@gmail.com' && (
              <NavItem id="developer" icon={Shield} label="Admin Geral" active={activeTab === 'developer'} onClick={() => setActiveTab('developer')} />
            )}
          </div>
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 pb-20">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -10 }}
            transition={{ duration: 0.2 }}
          >
            {renderTab()}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
};

import ErrorBoundary from './components/ErrorBoundary';

import { Toaster } from 'sonner';

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <Toaster position="top-center" richColors closeButton />
        <AppContent />
      </AppProvider>
    </ErrorBoundary>
  );
}
