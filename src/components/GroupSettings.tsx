/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { db, handleFirestoreError } from '../firebase';
import { doc, updateDoc } from 'firebase/firestore';
import { THEMES, getTheme } from '../constants/themes';
import { SYSTEM_LOGO } from '../constants/system';
import { Settings, Palette, Save, Check, Image as ImageIcon, Type, DollarSign, Users } from 'lucide-react';
import { motion } from 'motion/react';
import { toast } from 'sonner';
import clsx from 'clsx';
import { compressImage } from '../lib/imageUtils';

const GroupSettings: React.FC = () => {
  const { config, groupId, addAuditLog } = useApp();
  const [name, setName] = useState(config?.name || '');
  const [logoUrl, setLogoUrl] = useState(config?.logoUrl || '');
  const [themeId, setThemeId] = useState(config?.themeId || 'default');
  const [teamsCount, setTeamsCount] = useState(config?.teamsCount || 3);
  const [feeMonthly, setFeeMonthly] = useState(config?.feeMonthly || 0);
  const [feeSingle, setFeeSingle] = useState(config?.feeSingle || 0);
  const [chargeGoalkeeperFee, setChargeGoalkeeperFee] = useState(config?.chargeGoalkeeperFee || false);
  const [feeGoalkeeper, setFeeGoalkeeper] = useState(config?.feeGoalkeeper || 0);
  const [autoAvulso, setAutoAvulso] = useState(config?.autoAvulso || false);
  const [teamNameA, setTeamNameA] = useState(config?.teamNameA || 'Time A');
  const [teamNameB, setTeamNameB] = useState(config?.teamNameB || 'Time B');
  const [teamNameC, setTeamNameC] = useState(config?.teamNameC || 'Time C');
  const [youtubeUrl, setYoutubeUrl] = useState(config?.youtubeUrl || '');
  const [instagramUrl, setInstagramUrl] = useState(config?.instagramUrl || '');
  
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [success, setSuccess] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      const base64 = await compressImage(file, 200, 200, 0.9);
      setLogoUrl(base64);
    } catch (err) {
      console.error('Erro ao processar imagem:', err);
      toast.error('Erro ao processar imagem.');
    } finally {
      setUploading(false);
    }
  };

  const handleThemeChange = (id: string) => {
    setThemeId(id);
    const theme = getTheme(id);
    const root = document.documentElement;
    root.style.setProperty('--theme-primary', theme.primary);
    root.style.setProperty('--theme-accent', theme.accent);
    root.style.setProperty('--theme-bg-primary', theme.bgPrimary);
    root.style.setProperty('--theme-bg-secondary', theme.bgSecondary);
    root.style.setProperty('--theme-bg-tertiary', theme.bgTertiary);
    root.style.setProperty('--theme-border', theme.border);
    root.style.setProperty('--theme-text-main', theme.textMain);
    root.style.setProperty('--theme-text-muted', theme.textMuted);
  };

  const handleSave = async () => {
    if (!groupId) return;
    setLoading(true);
    try {
      await updateDoc(doc(db, 'grupos', groupId, 'config', 'main'), {
        name,
        logoUrl,
        themeId,
        teamsCount,
        feeMonthly,
        feeSingle,
        chargeGoalkeeperFee,
        feeGoalkeeper,
        autoAvulso,
        teamNameA,
        teamNameB,
        teamNameC,
        youtubeUrl,
        instagramUrl
      });
      await addAuditLog('update_config', `Atualizou configurações do grupo: ${name}`);
      setSuccess(true);
      setTimeout(() => setSuccess(false), 3000);
    } catch (e) {
      handleFirestoreError(e, 'update', 'config');
    } finally {
      setLoading(false);
    }
  };

  const selectedTheme = getTheme(themeId);

  return (
    <div className="space-y-8 pb-12">
      <div className="flex items-center gap-3">
        <div className="w-12 h-12 bg-brand-primary/10 text-brand-primary rounded-2xl flex items-center justify-center">
          <Settings size={28} />
        </div>
        <div>
          <h2 className="text-2xl font-black text-text-main tracking-tight uppercase">Configurações do Grupo</h2>
          <p className="text-text-muted text-sm">Personalize a identidade visual e informações do seu grupo.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Basic Info */}
        <div className="lg:col-span-2 space-y-6">
          <div className="card space-y-6">
            <h3 className="text-sm font-black uppercase tracking-widest text-text-muted flex items-center gap-2">
              <Type size={16} /> Informações Básicas
            </h3>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="form-group">
                <label className="form-label">Nome do Grupo</label>
                <input 
                  type="text" 
                  value={name} 
                  onChange={e => setName(e.target.value)} 
                  className="form-input text-lg font-bold" 
                  placeholder="Ex: Pelada Pro"
                />
              </div>

              <div className="form-group">
                <label className="form-label">Quantidade de Times</label>
                <select 
                  className="form-input"
                  value={teamsCount}
                  onChange={e => setTeamsCount(parseInt(e.target.value) || 3)}
                >
                  <option value={2}>2 Times (A e B)</option>
                  <option value={3}>3 Times (A, B e C)</option>
                </select>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Logo do Grupo</label>
              <div className="flex items-center gap-6">
                <div className="relative w-24 h-24 rounded-2xl overflow-hidden border-2 border-brand-primary/30 bg-bg-tertiary group">
                  <img 
                    src={logoUrl || SYSTEM_LOGO} 
                    alt="Logo Preview" 
                    className="w-full h-full object-contain p-2"
                    onError={(e) => {
                      const target = e.target as HTMLImageElement;
                      if (target.src !== SYSTEM_LOGO) {
                        target.src = SYSTEM_LOGO;
                      }
                    }}
                  />
                  <label className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer">
                    <ImageIcon className="text-white" size={24} />
                    <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" disabled={uploading} />
                  </label>
                  {uploading && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/60">
                      <div className="w-6 h-6 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    </div>
                  )}
                </div>
                <div className="flex-1">
                  <p className="text-xs text-text-muted mb-2">Recomendado: Imagem quadrada (PNG ou JPG) com fundo transparente ou sólido.</p>
                  <button 
                    onClick={() => document.querySelector<HTMLInputElement>('input[type="file"]')?.click()}
                    className="btn btn-outline text-xs py-2"
                  >
                    Alterar Logo
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Finance Settings */}
          <div className="card space-y-6">
            <h3 className="text-sm font-black uppercase tracking-widest text-text-muted flex items-center gap-2">
              <DollarSign size={16} /> Configurações Financeiras
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="form-group">
                <label className="form-label">Valor Mensalidade (R$)</label>
                <input 
                  type="number" 
                  value={feeMonthly} 
                  onChange={e => setFeeMonthly(parseFloat(e.target.value) || 0)} 
                  className="form-input" 
                />
              </div>
              <div className="form-group">
                <label className="form-label">Valor Avulso (R$)</label>
                <input 
                  type="number" 
                  value={feeSingle} 
                  onChange={e => setFeeSingle(parseFloat(e.target.value) || 0)} 
                  className="form-input" 
                />
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-center gap-3 p-4 bg-bg-tertiary rounded-xl border border-border-main">
                <input 
                  type="checkbox" 
                  id="chargeGoalkeeperFee"
                  checked={chargeGoalkeeperFee} 
                  onChange={e => setChargeGoalkeeperFee(e.target.checked)} 
                  className="w-5 h-5 rounded border-border-main text-brand-primary focus:ring-brand-primary bg-bg-secondary"
                />
                <label htmlFor="chargeGoalkeeperFee" className="text-sm font-bold text-text-main cursor-pointer">
                  Cobrar valor de mensalidade opcional para goleiro
                </label>
              </div>
              
              {chargeGoalkeeperFee && (
                <motion.div 
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  className="pl-8 space-y-2"
                >
                  <label className="form-label text-xs">Valor Mensalidade Goleiro (R$)</label>
                  <input 
                    type="number" 
                    value={feeGoalkeeper} 
                    onChange={e => setFeeGoalkeeper(parseFloat(e.target.value) || 0)} 
                    className="form-input py-2" 
                    placeholder="Ex: 30"
                  />
                </motion.div>
              )}

              <div className="flex items-center gap-3 p-4 bg-bg-tertiary rounded-xl border border-border-main">
                <input 
                  type="checkbox" 
                  id="autoAvulso"
                  checked={autoAvulso} 
                  onChange={e => setAutoAvulso(e.target.checked)} 
                  className="w-5 h-5 rounded border-border-main text-brand-primary focus:ring-brand-primary bg-bg-secondary"
                />
                <label htmlFor="autoAvulso" className="text-sm font-bold text-text-main cursor-pointer">
                  Lançar cobrança avulsa automaticamente ao marcar presença
                </label>
              </div>
            </div>
          </div>

          {/* Team Names */}
          <div className="card space-y-6">
            <h3 className="text-sm font-black uppercase tracking-widest text-text-muted flex items-center gap-2">
              <Users size={16} /> Nomes dos Times
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="form-group">
                <label className="form-label">Time A</label>
                <input 
                  type="text" 
                  value={teamNameA} 
                  onChange={e => setTeamNameA(e.target.value)} 
                  className="form-input" 
                />
              </div>
              <div className="form-group">
                <label className="form-label">Time B</label>
                <input 
                  type="text" 
                  value={teamNameB} 
                  onChange={e => setTeamNameB(e.target.value)} 
                  className="form-input" 
                />
              </div>
              {teamsCount === 3 && (
                <div className="form-group">
                  <label className="form-label">Time C</label>
                  <input 
                    type="text" 
                    value={teamNameC} 
                    onChange={e => setTeamNameC(e.target.value)} 
                    className="form-input" 
                  />
                </div>
              )}
            </div>
          </div>

          {/* Social Media */}
          <div className="card space-y-6">
            <h3 className="text-sm font-black uppercase tracking-widest text-text-muted flex items-center gap-2">
              <ImageIcon size={16} /> Redes Sociais
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="form-group">
                <label className="form-label">Link do YouTube</label>
                <input 
                  type="url" 
                  value={youtubeUrl} 
                  onChange={e => setYoutubeUrl(e.target.value)} 
                  className="form-input" 
                  placeholder="https://youtube.com/..."
                />
              </div>
              <div className="form-group">
                <label className="form-label">Link do Instagram</label>
                <input 
                  type="url" 
                  value={instagramUrl} 
                  onChange={e => setInstagramUrl(e.target.value)} 
                  className="form-input" 
                  placeholder="https://instagram.com/..."
                />
              </div>
            </div>
          </div>

          {/* Theme Selection */}
          <div className="card space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black uppercase tracking-widest text-text-muted flex items-center gap-2">
                <Palette size={16} /> Identidade Visual (Paleta de Cores)
              </h3>
              {themeId === 'default' && (
                <span className="px-2 py-0.5 bg-brand-primary/10 text-brand-primary text-[9px] font-black uppercase rounded-full">
                  Padrão Sistema
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {THEMES.map((theme) => (
                <button
                  key={theme.id}
                  onClick={() => handleThemeChange(theme.id)}
                  className={clsx(
                    "relative p-3 rounded-xl border-2 transition-all text-left group",
                    themeId === theme.id 
                      ? "border-brand-primary bg-brand-primary/5" 
                      : "border-border-main bg-bg-tertiary hover:border-text-muted/30"
                  )}
                  style={themeId === theme.id ? { borderColor: theme.primary, backgroundColor: `${theme.primary}10` } : {}}
                >
                  <div className="flex gap-1 mb-2">
                    <div className="w-3 h-3 rounded-full" style={{ backgroundColor: theme.primary }} />
                    <div className="w-3 h-3 rounded-full" style={{ backgroundColor: theme.accent }} />
                    <div className="w-3 h-3 rounded-full" style={{ backgroundColor: theme.info }} />
                  </div>
                  <span className={clsx(
                    "text-[10px] font-bold uppercase tracking-tight block truncate",
                    themeId === theme.id ? "text-brand-primary" : "text-text-muted"
                  )} style={themeId === theme.id ? { color: theme.primary } : {}}>
                    {theme.name}
                  </span>
                  {themeId === theme.id && (
                    <div className="absolute top-2 right-2" style={{ color: theme.primary }}>
                      <Check size={14} />
                    </div>
                  )}
                </button>
              ))}
            </div>
            
            <p className="text-[10px] text-text-muted italic">
              * O tema "Padrão Sistema" é a identidade original do Futerca e não pode ser alterado.
            </p>
          </div>
        </div>

        {/* Preview & Save */}
        <div className="space-y-6">
          <div className="card sticky top-24 space-y-6">
            <h3 className="text-sm font-black uppercase tracking-widest text-text-muted">Atmosfera do Sistema</h3>
            
            <div className="space-y-4">
              <div className="p-4 rounded-xl border-2 space-y-4 transition-all duration-500" style={{ backgroundColor: selectedTheme.bgSecondary, borderColor: selectedTheme.border }}>
                {/* Header Highlight Preview */}
                <div className="flex items-center justify-between pb-2 border-b" style={{ borderColor: selectedTheme.border }}>
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-lg" style={{ backgroundColor: selectedTheme.primary }} />
                    <div className="h-2 w-16 rounded-full" style={{ backgroundColor: `${selectedTheme.textMuted}30` }} />
                  </div>
                  <div className="w-8 h-2 rounded-full" style={{ backgroundColor: selectedTheme.accent }} />
                </div>

                {/* Dashboard Card Preview */}
                <div className="p-3 rounded-lg border" style={{ backgroundColor: selectedTheme.bgTertiary, borderColor: selectedTheme.border }}>
                  <div className="h-2 w-12 rounded-full mb-3" style={{ backgroundColor: `${selectedTheme.textMuted}40` }} />
                  <div className="h-1 w-full rounded-full mb-1" style={{ backgroundColor: `${selectedTheme.textMuted}20` }} />
                  <div className="h-1 w-2/3 rounded-full mb-3" style={{ backgroundColor: `${selectedTheme.textMuted}20` }} />
                  <div className="h-10 w-full rounded-lg flex items-center justify-center text-white text-[10px] font-black uppercase tracking-widest shadow-lg" style={{ backgroundColor: selectedTheme.primary, boxShadow: `0 10px 15px -3px ${selectedTheme.primary}40` }}>
                    Botão de Ação
                  </div>
                </div>

                {/* Semantic Consistency Preview */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="h-8 rounded-lg flex items-center justify-center bg-brand-success/10 border border-brand-success/20 text-brand-success text-[8px] font-black uppercase">
                    Confirmar
                  </div>
                  <div className="h-8 rounded-lg flex items-center justify-center bg-brand-danger/10 border border-brand-danger/20 text-brand-danger text-[8px] font-black uppercase">
                    Excluir
                  </div>
                </div>
              </div>
              <p className="text-[10px] text-text-muted text-center italic">
                Ao clicar nas paletas, você verá que **todo o fundo, bordas e painéis** do sistema se adaptam para criar uma experiência imersiva e única para o seu grupo.
              </p>
            </div>

            <button
              onClick={handleSave}
              disabled={loading || uploading}
              className={clsx(
                "w-full btn py-4 flex items-center justify-center gap-2 text-sm font-black uppercase tracking-widest transition-all",
                success ? "bg-brand-success text-white" : "btn-primary"
              )}
              style={!success ? { backgroundColor: selectedTheme.primary } : {}}
            >
              {loading ? (
                <div className="w-5 h-5 border-2 border-bg-primary border-t-transparent rounded-full animate-spin" />
              ) : success ? (
                <><Check size={20} /> Salvo!</>
              ) : (
                <><Save size={20} /> Salvar Alterações</>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default GroupSettings;
