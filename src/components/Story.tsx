/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { Download, Camera, Calendar, Trophy, X, Loader2, CheckCircle2 } from 'lucide-react';
import html2canvas from 'html2canvas';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { motion, AnimatePresence } from 'motion/react';
import { SYSTEM_LOGO } from '../constants/system';

const WhatsAppIcon = ({ size = 18 }: { size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    xmlns="http://www.w3.org/2000/svg"
  >
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
  </svg>
);

const Shield = ({ color, children, className = '' }: { color: string; children: React.ReactNode; className?: string }) => (
  <div className={`relative ${className}`}>
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 120" className="absolute inset-0 w-full h-full" preserveAspectRatio="none">
      <path d="M0 0 L100 0 L100 90 L50 120 L0 90 Z" fill={color} />
    </svg>
    <div className="relative z-10 w-full h-full">{children}</div>
  </div>
);

const DEFAULT_LOGO = SYSTEM_LOGO;

const LogoShield = ({ logoUrl }: { logoUrl?: string }) => {
  const finalLogoUrl = logoUrl && logoUrl.trim() ? logoUrl : DEFAULT_LOGO;
  const isBase64 = finalLogoUrl.startsWith('data:');
  
  return (
    <div className="relative w-24 h-24 flex items-center justify-center">
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 120" className="absolute inset-0 w-full h-full" preserveAspectRatio="none">
        <path d="M0 0 L100 0 L100 90 L50 120 L0 90 Z" fill="#facc15" />
        <path d="M4 4 L96 4 L96 88 L50 116 L4 88 Z" fill="#0a192f" />
      </svg>
      <img
        key={finalLogoUrl}
        id="top-logo"
        src={finalLogoUrl}
        alt="Logo"
        className="w-16 h-16 object-contain relative z-10 block"
        referrerPolicy="no-referrer"
        crossOrigin={isBase64 ? undefined : "anonymous"}
        onError={(e) => {
          const target = e.target as HTMLImageElement;
          if (target.src !== DEFAULT_LOGO) {
            target.src = DEFAULT_LOGO;
          }
        }}
      />
    </div>
  );
};

export default function Story() {
  const { sessoes, jogadores, config } = useApp();
  const [selectedDate, setSelectedDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const storyRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [isSharing, setIsSharing] = useState(false);

  const sessao = sessoes[selectedDate];
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; msg: string } | null>(null);

  const generateCanvas = async (element: HTMLElement) => {
    try {
      await document.fonts.ready;

      const images = Array.from(element.getElementsByTagName('img'));
      await Promise.all(
        images.map(async (img) => {
          try {
            if (img.decode) {
              await img.decode();
            } else if (!img.complete) {
              await new Promise<void>((resolve) => {
                img.onload = () => resolve();
                img.onerror = () => resolve();
              });
            }
          } catch {
            // segue mesmo se alguma imagem falhar
          }
        })
      );
    } catch (e) {
      console.warn('Pre-generation checks failed, proceeding anyway', e);
    }

    await new Promise((resolve) => setTimeout(resolve, 150));

    return await html2canvas(element, {
      useCORS: true,
      allowTaint: false,
      imageTimeout: 15000,
      scale: 3,
      backgroundColor: '#0a192f',
      logging: false,
      width: 360,
      height: 640,
      windowWidth: 360,
      windowHeight: 640,
      scrollX: 0,
      scrollY: 0,
      onclone: (clonedDoc) => {
        const clonedElement = clonedDoc.getElementById('story-preview-container') as HTMLElement | null;
        if (!clonedElement) return;

        clonedElement.style.display = 'flex';
        clonedElement.style.width = '360px';
        clonedElement.style.height = '640px';
        clonedElement.style.position = 'relative';
        clonedElement.style.margin = '0';
        clonedElement.style.padding = '24px 24px 16px 24px';
        clonedElement.style.overflow = 'hidden';

        const logo = clonedDoc.getElementById('top-logo') as HTMLImageElement | null;
        if (logo) {
          if (logo.src.startsWith('data:image')) {
            logo.removeAttribute('crossorigin');
          } else {
            logo.setAttribute('crossorigin', 'anonymous');
          }
          logo.style.width = '64px';
          logo.style.height = '64px';
          logo.style.objectFit = 'contain';
          logo.style.display = 'block';
          logo.style.opacity = '1';
          logo.style.visibility = 'visible';
          // Force reload for external images in clone
          if (!logo.src.startsWith('data:image')) {
            logo.src = logo.src + (logo.src.includes('?') ? '&' : '?') + 't=' + Date.now();
          }
        }

        const style = clonedDoc.createElement('style');
        style.innerHTML = `
          * {
            -webkit-font-smoothing: antialiased !important;
            box-sizing: border-box !important;
          }

          #story-preview-container {
            transform: none !important;
            contain: none !important;
          }

          #match-day-header {
            background: none !important;
            -webkit-text-fill-color: #facc15 !important;
            color: #facc15 !important;
            filter: none !important;
            text-shadow: 0 0 10px rgba(254, 202, 87, 0.3) !important;
          }

          #soccer-field {
            transform: none !important;
            perspective: none !important;
            border-radius: 12px !important;
          }

          #team-a-letter, #team-b-letter, #score-a, #score-b {
            line-height: 1 !important;
          }

          #team-a-letter, #team-b-letter {
            transform: translate(-50%, -50%) !important;
            display: block !important;
          }

          #score-a, #score-b {
            position: absolute !important;
            inset: 0 !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            transform: none !important;
          }

          #top-logo {
            width: 64px !important;
            height: 64px !important;
            object-fit: contain !important;
            display: block !important;
            opacity: 1 !important;
            visibility: visible !important;
          }
        `;
        clonedDoc.head.appendChild(style);
      }
    });
  };

  const openPreview = async () => {
    if (!storyRef.current) return;
    setLoading(true);
    setFeedback(null);
    try {
      const canvas = await generateCanvas(storyRef.current);
      const dataUrl = canvas.toDataURL('image/png');
      setPreviewImage(dataUrl);
      setShowPreview(true);
    } catch (error) {
      console.error('Erro ao gerar prévia:', error);
      setFeedback({ type: 'error', msg: 'Erro ao gerar a imagem. Tente novamente.' });
    } finally {
      setLoading(false);
    }
  };

  const downloadStory = async () => {
    if (!previewImage) return;
    try {
      const link = document.createElement('a');
      link.download = `placar-${selectedDate}.png`;
      link.href = previewImage;
      link.click();
      setFeedback({ type: 'success', msg: 'Imagem baixada com sucesso!' });
    } catch (error) {
      console.error('Erro ao baixar:', error);
      setFeedback({ type: 'error', msg: 'Erro ao baixar a imagem.' });
    }
  };

  const shareStory = async () => {
    if (!previewImage) return;
    setIsSharing(true);
    try {
      const response = await fetch(previewImage);
      const blob = await response.blob();
      const shareText = `Confira o placar do jogo de hoje! ⚽\n${format(parseISO(selectedDate), 'dd/MM/yyyy')}`;
      const file = new File([blob], `placar-${selectedDate}.png`, { type: 'image/png' });

      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'Placar do Jogo',
          text: shareText
        });
      } else {
        const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
        window.open(whatsappUrl, '_blank');
        setFeedback({ type: 'success', msg: 'Link enviado! Lembre-se de anexar a imagem.' });
      }
    } catch (error) {
      console.error('Erro ao compartilhar:', error);
      setFeedback({ type: 'error', msg: 'Erro ao compartilhar. Tente baixar a imagem.' });
    } finally {
      setIsSharing(false);
    }
  };

  const goalsByTeam = useMemo(() => {
    const goals: { [team: string]: { name: string; count: number }[] } = { A: [], B: [], C: [] };
    if (!sessao?.stats) return goals;

    Object.entries(sessao.stats).forEach(([pid, stat]) => {
      if (stat.goals > 0) {
        const player = jogadores.find((p) => p.id === pid);
        const team = sessao.teamSnapshot?.[pid] || player?.team;
        if (team && team !== 'bench') {
          goals[team].push({ name: player?.name.split(' ')[0] || '?', count: stat.goals });
        }
      }
    });
    return goals;
  }, [sessao, jogadores]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-end gap-6">
        <div className="flex flex-wrap items-center gap-3">
          {feedback && (
            <span className={`text-xs font-bold ${feedback.type === 'error' ? 'text-[#ef4444]' : 'text-[#10b981]'}`}>
              {feedback.msg}
            </span>
          )}
          <div className="relative group">
            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-[#94a3b8] group-focus-within:text-[#00b894] transition-colors" size={16} />
            <input
              type="date"
              className="pl-10 pr-4 py-2.5 bg-white border border-[#e2e8f0] rounded-xl text-sm font-bold text-[#334155] focus:ring-4 focus:ring-[rgba(0,184,148,0.1)] focus:border-[#00b894] outline-none transition-all shadow-sm"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
            />
          </div>
          <button
            onClick={openPreview}
            disabled={loading}
            className="px-6 py-2.5 bg-[#00b894] text-[#0d1117] rounded-xl font-black uppercase tracking-wider text-xs flex items-center gap-2 shadow-lg shadow-[rgba(0,184,148,0.2)] hover:shadow-xl transition-all active:scale-95 disabled:opacity-50"
          >
            {loading ? <Loader2 size={18} className="animate-spin" /> : <Camera size={18} />}
            {loading ? 'Gerando...' : 'GERAR PLACAR'}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {showPreview && (
          <div 
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowPreview(false);
            }}
          >
            {/* Botão de fechar no canto superior direito da tela */}
            <button 
              onClick={() => setShowPreview(false)}
              className="absolute top-6 right-6 p-3 bg-white/5 hover:bg-white/10 rounded-full text-white/70 hover:text-white transition-all z-[110] border border-white/10"
              title="Fechar"
            >
              <X size={32} />
            </button>

            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-[#0d1117] w-full max-w-md rounded-[2.5rem] border border-[#30363d] overflow-hidden shadow-2xl"
            >
              <div className="p-6 border-b border-[#30363d] flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-[#00b894]/10 flex items-center justify-center">
                    <CheckCircle2 className="text-[#00b894]" size={20} />
                  </div>
                  <div>
                    <h3 className="font-black text-white uppercase tracking-tighter leading-none">Placar Gerado</h3>
                    <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mt-1">Confira a prévia abaixo</p>
                  </div>
                </div>
                <button onClick={() => setShowPreview(false)} className="p-2 hover:bg-white/5 rounded-full transition-colors">
                  <X size={24} className="text-slate-400" />
                </button>
              </div>

              <div className="p-6 flex flex-col items-center">
                <div className="w-full aspect-[9/16] max-h-[500px] rounded-2xl overflow-hidden border border-[#30363d] shadow-inner bg-[#0a192f]">
                  {previewImage && <img src={previewImage} alt="Preview" className="w-full h-full object-contain" />}
                </div>

                <div className="grid grid-cols-2 gap-4 w-full mt-6">
                  <button
                    onClick={downloadStory}
                    className="flex flex-col items-center justify-center gap-2 p-4 bg-white/5 border border-white/10 rounded-2xl hover:bg-white/10 transition-all active:scale-95"
                  >
                    <Download size={24} className="text-[#00b894]" />
                    <span className="text-[10px] font-black uppercase tracking-widest text-white">Baixar PNG</span>
                  </button>
                  <button
                    onClick={shareStory}
                    disabled={isSharing}
                    className="flex flex-col items-center justify-center gap-2 p-4 bg-[#25D366]/10 border border-[#25D366]/20 rounded-2xl hover:bg-[#25D366]/20 transition-all active:scale-95 disabled:opacity-50"
                  >
                    {isSharing ? <Loader2 size={24} className="text-[#25D366] animate-spin" /> : <WhatsAppIcon size={24} />}
                    <span className="text-[10px] font-black uppercase tracking-widest text-[#25D366]">Compartilhar</span>
                  </button>
                </div>
              </div>

              <div className="p-4 bg-[#161b22] text-center">
                <p className="text-[9px] font-bold text-slate-500 uppercase tracking-[0.2em]">Futerka Scoreboard Generator v2.0</p>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <div className="flex justify-center py-8 bg-[rgba(241,245,249,0.5)] rounded-[2.5rem] border-2 border-dashed border-[#e2e8f0]">
        <div
          ref={storyRef}
          id="story-preview-container"
          className="w-[360px] h-[640px] relative overflow-hidden flex flex-col pt-4 px-6 pb-2"
          style={{
            backgroundColor: '#0a192f',
            backgroundImage: 'radial-gradient(circle at 50% 0%, #112240 0%, #0a192f 100%)',
            fontFamily: "'Inter', sans-serif",
            color: '#ffffff',
            boxSizing: 'border-box',
            WebkitFontSmoothing: 'antialiased'
          }}
        >
          <div className="absolute top-[-50px] left-[-50px] w-[200px] h-[200px] bg-[rgba(59,130,246,0.1)] blur-[100px] rounded-full pointer-events-none" />
          <div className="absolute top-[100px] right-[-50px] w-[200px] h-[200px] bg-[rgba(234,179,8,0.1)] blur-[100px] rounded-full pointer-events-none" />

          <div className="relative z-10 flex justify-center mb-1">
            <h2
              id="match-day-header"
              className="text-3xl font-black uppercase tracking-widest text-transparent bg-clip-text"
              style={{
                fontFamily: "'Outfit', sans-serif",
                backgroundImage: 'linear-gradient(to bottom, #fef08a, #ca8a04)',
                WebkitBackgroundClip: 'text',
                filter: 'drop-shadow(0 0 10px rgba(254, 202, 87, 0.3))',
                lineHeight: 1
              }}
              translate="no"
            >
              MATCH DAY
            </h2>
          </div>

          <div className="relative z-10 flex justify-center mb-1">
            <LogoShield logoUrl={config?.logoUrl} />
          </div>

          <div className="relative z-10 text-center mb-2">
            <h1 className="text-2xl font-black uppercase tracking-tighter italic leading-none text-white" style={{ fontFamily: "'Outfit', sans-serif" }}>
              {config?.name || 'FUTEBOL DE TERÇA'}
            </h1>
          </div>

          <div className="relative z-10 mb-2 h-[140px] flex items-center justify-center">
            <div
              id="soccer-field"
              className="absolute inset-0 bg-[#059669] border-2 border-[rgba(255,255,255,0.3)] rounded-lg overflow-hidden"
              style={{
                transform: 'perspective(500px) rotateX(45deg)',
                boxShadow: '0 20px 40px rgba(0,0,0,0.4)',
                backgroundImage:
                  'repeating-linear-gradient(0deg, transparent, transparent 20px, rgba(255,255,255,0.05) 20px, rgba(255,255,255,0.05) 40px)'
              }}
            >
              <div className="absolute inset-2 border border-[rgba(255,255,255,0.4)]" />
              <div className="absolute top-1/2 left-0 right-0 h-px bg-[rgba(255,255,255,0.4)]" />
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-16 h-16 border border-[rgba(255,255,255,0.4)] rounded-full" />
            </div>

            <div className="relative z-20 flex items-center justify-center gap-4 w-full px-4">
              <div className="flex flex-col items-center">
                <Shield color="#facc15" className="w-16 h-20">
                  <div className="relative w-full h-full">
                    <div
                      className="text-[9px] font-black text-[#065f46] uppercase leading-none tracking-tighter"
                      style={{ position: 'absolute', top: '18%', left: '50%', transform: 'translateX(-50%)' }}
                      translate="no"
                    >
                      TIME
                    </div>
                    <div
                      id="team-a-letter"
                      className="text-4xl font-black text-[#065f46] leading-none"
                      style={{ position: 'absolute', top: '58%', left: '50%', transform: 'translate(-50%, -50%)' }}
                      translate="no"
                    >
                      A
                    </div>
                  </div>
                </Shield>
              </div>

              <div className="text-2xl font-black italic text-[rgba(255,255,255,0.8)] drop-shadow-lg" translate="no">VS</div>

              <div className="flex flex-col items-center">
                <Shield color="#60a5fa" className="w-16 h-20">
                  <div className="relative w-full h-full">
                    <div
                      className="text-[9px] font-black text-white uppercase leading-none tracking-tighter"
                      style={{ position: 'absolute', top: '18%', left: '50%', transform: 'translateX(-50%)' }}
                      translate="no"
                    >
                      TIME
                    </div>
                    <div
                      id="team-b-letter"
                      className="text-4xl font-black text-white leading-none"
                      style={{ position: 'absolute', top: '58%', left: '50%', transform: 'translate(-50%, -50%)' }}
                      translate="no"
                    >
                      B
                    </div>
                  </div>
                </Shield>
              </div>
            </div>
          </div>

          <div className="relative z-10 flex items-center justify-center gap-6 mb-1">
            <div className="w-16 h-16 rounded-full bg-[#112240] border-2 border-[rgba(255,255,255,0.1)] relative shadow-2xl">
              <span
                id="score-a"
                className="absolute inset-0 flex items-center justify-center text-4xl font-black text-[#facc15] leading-none"
                style={{ fontFamily: "'Outfit', sans-serif" }}
              >
                {sessao?.score?.A || 0}
              </span>
            </div>

            <div className="flex flex-col items-center opacity-40">
              <div className="w-1 h-1 bg-white rounded-full mb-1" />
              <span className="text-[10px] font-black italic" translate="no">vs</span>
              <div className="w-1 h-1 bg-white rounded-full mt-1" />
            </div>

            <div className="w-16 h-16 rounded-full bg-[#112240] border-2 border-[rgba(255,255,255,0.1)] relative shadow-2xl">
              <span
                id="score-b"
                className="absolute inset-0 flex items-center justify-center text-4xl font-black text-[#60a5fa] leading-none"
                style={{ fontFamily: "'Outfit', sans-serif" }}
              >
                {sessao?.score?.B || 0}
              </span>
            </div>
          </div>

          <div className="relative z-10 text-center mb-2">
            <div className="text-[9px] font-black uppercase tracking-[0.2em] text-[rgba(255,255,255,0.6)] mb-1">PLACAR DA PARTIDA</div>
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-[rgba(255,255,255,0.05)] rounded-full border border-[rgba(255,255,255,0.1)]">
              <Calendar size={10} className="text-[#34d399]" />
              <span className="text-[9px] font-black uppercase tracking-widest">
                {format(parseISO(selectedDate), "dd 'DE' MMMM, yyyy", { locale: ptBR })}
              </span>
            </div>
          </div>

          <div className="relative z-10 flex-1">
            <div style={{ display: 'table', width: '100%', tableLayout: 'fixed' }}>
              <div style={{ display: 'table-cell', width: '50%', verticalAlign: 'top', paddingRight: '10px' }}>
                <div className="text-[10px] font-black text-[#facc15] uppercase tracking-widest mb-3 border-b border-[rgba(250,204,21,0.2)] pb-1" translate="no">GOLS TIME A</div>
                <div className="space-y-2">
                  {goalsByTeam.A.map((g, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <span className="text-[11px] font-bold text-[rgba(255,255,255,0.9)]">{g.name}</span>
                      <div className="flex items-center gap-1">
                        <div className="w-3 h-3 rounded-full bg-[rgba(255,255,255,0.1)] flex items-center justify-center">
                          <div className="w-1.5 h-1.5 bg-white rounded-full" />
                        </div>
                        <span className="text-[9px] font-black text-[rgba(255,255,255,0.6)]">
                          ({g.count} Gol{g.count > 1 ? 's' : ''})
                        </span>
                      </div>
                    </div>
                  ))}
                  {goalsByTeam.A.length === 0 && <div className="text-[10px] italic text-[rgba(255,255,255,0.2)]">Sem gols</div>}
                </div>
              </div>

              <div style={{ display: 'table-cell', width: '50%', verticalAlign: 'top', paddingLeft: '10px', textAlign: 'right' }}>
                <div className="text-[10px] font-black text-[#60a5fa] uppercase tracking-widest mb-3 border-b border-[rgba(96,165,250,0.2)] pb-1" translate="no">GOLS TIME B</div>
                <div className="space-y-2">
                  {goalsByTeam.B.map((g, i) => (
                    <div key={i} className="flex items-center justify-end gap-2">
                      <div className="flex items-center gap-1">
                        <span className="text-[9px] font-black text-[rgba(255,255,255,0.6)]">
                          ({g.count} Gol{g.count > 1 ? 's' : ''})
                        </span>
                        <div className="w-3 h-3 rounded-full bg-[rgba(255,255,255,0.1)] flex items-center justify-center">
                          <div className="w-1.5 h-1.5 bg-white rounded-full" />
                        </div>
                      </div>
                      <span className="text-[11px] font-bold text-[rgba(255,255,255,0.9)]">{g.name}</span>
                    </div>
                  ))}
                  {goalsByTeam.B.length === 0 && <div className="text-[10px] italic text-[rgba(255,255,255,0.2)]">Sem gols</div>}
                </div>
              </div>
            </div>
          </div>

          <div className="relative z-10 mt-auto pt-2 flex flex-col items-center">
            <div className="w-full flex items-center gap-4 mb-2">
              <div className="h-px flex-1" style={{ backgroundImage: 'linear-gradient(to right, transparent, rgba(234,179,8,0.5))' }} />
              <div className="w-6 h-6 rounded-full border border-[rgba(234,179,8,0.5)] flex items-center justify-center">
                <Trophy size={12} className="text-[#eab308]" />
              </div>
              <div className="h-px flex-1" style={{ backgroundImage: 'linear-gradient(to left, transparent, rgba(234,179,8,0.5))' }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
