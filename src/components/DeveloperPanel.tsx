/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { collection, onSnapshot, doc, setDoc, deleteDoc, query, getDoc, where } from 'firebase/firestore';
import { db, handleFirestoreError } from '../firebase';
import { Shield, UserPlus, Trash2, Mail, Check, AlertCircle, Upload } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from 'sonner';
import { compressImage } from '../lib/imageUtils';

interface AuthorizedCreator {
  email: string;
  addedAt: string;
}

interface UserInfo {
  uid: string;
  email: string;
  name?: string;
  groupId?: string;
  role?: string;
  status?: string;
}

const DeveloperPanel: React.FC = () => {
  const { user } = useApp();
  const [creators, setCreators] = useState<AuthorizedCreator[]>([]);
  const [admins, setAdmins] = useState<UserInfo[]>([]);
  const [newEmail, setNewEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'creators' | 'system'>('creators');
  const [systemLogoInput, setSystemLogoInput] = useState('');
  const [uploading, setUploading] = useState(false);

  // Only the main developer can access this
  const handleSystemLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      // Compress to a reasonable size for a logo
      const base64 = await compressImage(file, 400, 400, 0.8);
      setSystemLogoInput(base64);
      toast.success('Imagem carregada com sucesso! Clique em Salvar para aplicar.');
    } catch (err) {
      console.error('Erro ao processar imagem:', err);
      toast.error('Erro ao processar imagem. Tente outro arquivo.');
    } finally {
      setUploading(false);
    }
  };

  if (user?.email !== 'fernandocxa27@gmail.com') {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center">
        <AlertCircle size={48} className="text-brand-danger mb-4" />
        <h2 className="text-xl font-bold text-text-main">Acesso Negado</h2>
        <p className="text-text-muted">Apenas o desenvolvedor principal pode acessar este painel.</p>
      </div>
    );
  }

  useEffect(() => {
    const unsubCreators = onSnapshot(collection(db, 'authorized_creators'), (snapshot) => {
      const list = snapshot.docs.map(d => d.data() as AuthorizedCreator);
      setCreators(list);
    }, (e) => handleFirestoreError(e, 'list', 'authorized_creators'));

    const unsubAdmins = onSnapshot(query(collection(db, 'users'), where('role', '==', 'admin')), (snapshot) => {
      const list = snapshot.docs.map(d => ({ uid: d.id, ...d.data() } as UserInfo));
      setAdmins(list);
    }, (e) => handleFirestoreError(e, 'list', 'users'));

    const unsubSystem = onSnapshot(doc(db, 'system', 'config'), (snapshot) => {
      if (snapshot.exists()) {
        setSystemLogoInput(snapshot.data().logoUrl || '');
      }
    });

    return () => {
      unsubCreators();
      unsubAdmins();
      unsubSystem();
    };
  }, []);

  const handleAddCreator = async () => {
    if (!newEmail || !newEmail.includes('@')) return;
    setLoading(true);
    try {
      const email = newEmail.toLowerCase().trim();
      await setDoc(doc(db, 'authorized_creators', email), {
        email,
        addedAt: new Date().toISOString()
      });
      setNewEmail('');
      toast.success('Organizador autorizado com sucesso!');
    } catch (e) {
      handleFirestoreError(e, 'write', 'authorized_creators');
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveCreator = async (email: string) => {
    if (!window.confirm(`Remover autorização de ${email}?`)) return;
    try {
      await deleteDoc(doc(db, 'authorized_creators', email));
      toast.success('Autorização removida.');
    } catch (e) {
      handleFirestoreError(e, 'delete', 'authorized_creators');
    }
  };

  return (
    <div className="space-y-6">
      <div className="card bg-brand-primary text-white p-8 relative overflow-hidden">
        <div className="relative z-10">
          <h2 className="text-2xl font-black uppercase tracking-tight">Painel do Desenvolvedor</h2>
          <p className="opacity-80 text-sm">Gerencie o licenciamento, grupos e usuários do servidor.</p>
        </div>
        <Shield size={120} className="absolute -bottom-4 -right-4 opacity-10" />
      </div>

      {/* Tabs */}
      <div className="flex gap-2 p-1 bg-bg-tertiary rounded-xl border border-border-main w-fit overflow-x-auto max-w-full">
        <button 
          onClick={() => setActiveTab('creators')}
          className={`px-6 py-2 rounded-lg text-xs font-bold uppercase whitespace-nowrap transition-all ${activeTab === 'creators' ? 'bg-brand-primary text-white shadow-lg' : 'text-text-muted hover:text-text-main'}`}
        >
          Licenciamento
        </button>
        <button 
          onClick={() => setActiveTab('system')}
          className={`px-6 py-2 rounded-lg text-xs font-bold uppercase whitespace-nowrap transition-all ${activeTab === 'system' ? 'bg-brand-primary text-white shadow-lg' : 'text-text-muted hover:text-text-main'}`}
        >
          Configuração do Sistema
        </button>
      </div>

      <AnimatePresence mode="wait">
        {activeTab === 'creators' && (
          <motion.div 
            key="creators"
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            className="space-y-6"
          >
            <div className="card p-6">
              <h3 className="text-sm font-bold text-text-main uppercase tracking-widest mb-4 flex items-center gap-2">
                <UserPlus size={16} /> Autorizar Novo Organizador
              </h3>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" size={18} />
                  <input 
                    type="email" 
                    className="form-input pl-10" 
                    placeholder="E-mail do cliente/organizador"
                    value={newEmail}
                    onChange={e => setNewEmail(e.target.value)}
                  />
                </div>
                <button 
                  onClick={handleAddCreator}
                  disabled={loading || !newEmail}
                  className="btn btn-primary px-6"
                >
                  {loading ? '...' : 'Autorizar'}
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-bold text-text-muted uppercase tracking-widest px-1">Organizadores Licenciados ({creators.length})</h3>
              <div className="grid gap-2">
                {creators.map((creator) => (
                  <motion.div
                    key={creator.email}
                    layout
                    className="card p-4 flex items-center justify-between group hover:border-brand-primary/30 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-bg-tertiary flex items-center justify-center text-brand-primary">
                        <Check size={16} />
                      </div>
                      <div>
                        <p className="font-bold text-sm text-text-main">{creator.email}</p>
                        <p className="text-[10px] text-text-muted">Autorizado em: {new Date(creator.addedAt).toLocaleDateString()}</p>
                        {admins.find(a => a.email.toLowerCase() === creator.email.toLowerCase())?.groupId && (
                          <p className="text-[10px] text-brand-primary font-mono font-bold mt-1">GRUPO ID: {admins.find(a => a.email.toLowerCase() === creator.email.toLowerCase())?.groupId}</p>
                        )}
                      </div>
                    </div>
                    <button 
                      onClick={() => handleRemoveCreator(creator.email)}
                      className="p-2 text-text-muted hover:text-brand-danger hover:bg-brand-danger/10 rounded-lg transition-all"
                    >
                      <Trash2 size={16} />
                    </button>
                  </motion.div>
                ))}
              </div>
            </div>
          </motion.div>
        )}

        {activeTab === 'system' && (
          <motion.div 
            key="system"
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            className="space-y-6"
          >
            <div className="card p-6">
              <h3 className="text-sm font-bold text-text-main uppercase tracking-widest mb-4 flex items-center gap-2">
                <Shield size={16} /> Configurações Globais
              </h3>
              <div className="space-y-4">
                <div>
                  <label className="text-[10px] font-bold text-text-muted uppercase mb-1 block">Logo do Sistema (Login)</label>
                  <div className="flex flex-col gap-4">
                    <div className="flex gap-2">
                      <input 
                        type="url" 
                        className="form-input" 
                        placeholder="URL da logo ou use o botão de upload"
                        value={systemLogoInput}
                        onChange={e => setSystemLogoInput(e.target.value)}
                      />
                      <button 
                        onClick={async () => {
                          setLoading(true);
                          try {
                            await setDoc(doc(db, 'system', 'config'), { logoUrl: systemLogoInput }, { merge: true });
                            toast.success('Configuração do sistema atualizada!');
                          } catch (e) {
                            handleFirestoreError(e, 'write', 'system/config');
                          } finally {
                            setLoading(false);
                          }
                        }}
                        disabled={loading || uploading}
                        className="btn btn-primary px-6"
                      >
                        Salvar
                      </button>
                    </div>

                    <div className="flex items-center gap-4">
                      <label className="flex items-center gap-2 px-4 py-2 bg-bg-tertiary border border-border-main rounded-lg cursor-pointer hover:bg-bg-secondary transition-colors text-xs font-bold text-text-main">
                        <Upload size={16} />
                        {uploading ? 'Processando...' : 'Fazer Upload de Arquivo'}
                        <input 
                          type="file" 
                          accept="image/*" 
                          className="hidden" 
                          onChange={handleSystemLogoUpload}
                          disabled={uploading}
                        />
                      </label>
                      <span className="text-[10px] text-text-muted italic">
                        Recomendado: Imagem quadrada (PNG ou WEBP)
                      </span>
                    </div>
                  </div>
                  <p className="text-[10px] text-text-muted mt-2 italic">
                    Esta logo será exibida na tela de entrada principal do App, antes da seleção de grupo.
                  </p>
                </div>

                {systemLogoInput && (
                  <div className="p-4 bg-bg-tertiary rounded-xl border border-border-main flex items-center justify-center relative overflow-hidden">
                    {/* Transparency Grid Pattern */}
                    <div className="absolute inset-0 opacity-10" style={{ 
                      backgroundImage: 'radial-gradient(#000 10%, transparent 10%), radial-gradient(#000 10%, transparent 10%)',
                      backgroundPosition: '0 0, 4px 4px',
                      backgroundSize: '8px 8px'
                    }} />
                    <img src={systemLogoInput} alt="Preview" className="h-20 object-contain relative z-10" />
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default DeveloperPanel;
