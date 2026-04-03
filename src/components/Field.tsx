/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { db, handleFirestoreError } from '../firebase';
import { doc, updateDoc, setDoc } from 'firebase/firestore';
import { Jogador, Team } from '../types';
import { motion, useMotionValue, useDragControls } from 'motion/react';
import { SYSTEM_LOGO } from '../constants/system';
import { Shuffle, RefreshCw, Trash2, CheckCircle2, XCircle, User, Calendar, Layout, Trophy } from 'lucide-react';
import clsx from 'clsx';
import { toast } from 'sonner';

const TEAM_COLORS = {
  A: 'bg-brand-accent shadow-[0_0_10px_rgba(254,202,87,0.5)]',
  B: 'bg-brand-info shadow-[0_0_10px_rgba(72,219,251,0.5)]',
  C: 'bg-brand-primary shadow-[0_0_10px_rgba(0,184,148,0.5)]',
  bench: 'bg-text-muted'
};

const FALLBACK_AVATAR = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' rx='50' fill='%23122a36'/%3E%3Ccircle cx='50' cy='35' r='16' fill='%23cce0ec'/%3E%3Crect x='22' y='58' width='56' rx='12' height='24' fill='%23cce0ec'/%3E%3C/svg%3E";

const imgSrc = (player: Jogador) => {
  return player.photoUrl?.trim() ? player.photoUrl : FALLBACK_AVATAR;
};

const PlayerCard = ({ player, onMove, onDragStart, onDragEnd, numTeams, fieldSize, canManage }: { 
  player: Jogador, 
  onMove: (id: string, x: number, y: number, team: Team) => void,
  onDragStart: (id: string) => void,
  onDragEnd: () => void,
  numTeams: number,
  fieldSize: { width: number, height: number },
  canManage: boolean
}) => {
  // Convert normalized coordinates (0-1000) to pixels for display
  const displayX = fieldSize.width ? (player.x ?? 0) * fieldSize.width / 1000 : (player.x ?? 0);
  const displayY = fieldSize.height ? (player.y ?? 0) * fieldSize.height / 1000 : (player.y ?? 0);

  return (
    <motion.div
      drag={canManage}
      dragMomentum={false}
      onDragStart={(e: any) => {
        if (e.dataTransfer) {
          e.dataTransfer.setData('playerId', player.id);
        }
        onDragStart(player.id);
      }}
      onDragEnd={(e, info) => {
        if (!fieldSize.width || !fieldSize.height) return;

        // Convert pixel offset to normalized units (0-1000)
        const normalizedOffsetX = (info.offset.x / fieldSize.width) * 1000;
        const normalizedOffsetY = (info.offset.y / fieldSize.height) * 1000;
        
        const newX = (player.x ?? 0) + normalizedOffsetX;
        const newY = (player.y ?? 0) + normalizedOffsetY;
        
        // Determine team based on normalized position
        let newTeam: Team = player.team;
        
        // Middle of the field is always 500 in normalized units
        const centerY = 500;
        const teamCBoundary = 667; // Team C is the right 1/3 (approx 667/1000)
        
        // Use the center of the player icon for more accurate boundary detection
        // Icon is approx 44px (h-11), which is roughly 44/fieldHeight * 1000 in normalized units
        // But for simplicity and consistency with LiveMode, we can use the point directly or a small offset
        const playerCenterY = newY + (22 / fieldSize.height * 1000);
        const playerCenterX = newX + (22 / fieldSize.width * 1000);
        
        if (numTeams === 3 && playerCenterX > teamCBoundary) {
          newTeam = 'C';
        } else if (playerCenterY < centerY) {
          newTeam = 'A';
        } else {
          newTeam = 'B';
        }

        onMove(player.id, newX, newY, newTeam);
        onDragEnd();
      }}
      initial={{ x: displayX, y: displayY, scale: 0.9, opacity: 0 }}
      animate={{ x: displayX, y: displayY, scale: 1, opacity: 1 }}
      whileHover={{ scale: 1.1, zIndex: 50 }}
      whileDrag={{ scale: 1.2, zIndex: 100 }}
      className="absolute cursor-grab active:cursor-grabbing flex flex-col items-center gap-1.5 z-10"
    >
      <div className="relative group">
        <div className={clsx(
          "absolute inset-0 rounded-full blur-sm opacity-40 group-hover:opacity-100 transition-opacity",
          TEAM_COLORS[player.team as keyof typeof TEAM_COLORS]
        )} />
        <img 
          src={imgSrc(player)} 
          alt={player.name} 
          onError={(e) => {
            const target = e.target as HTMLImageElement;
            if (target.src !== FALLBACK_AVATAR) {
              target.src = FALLBACK_AVATAR;
            }
          }}
          className="w-9 h-9 sm:w-11 sm:h-11 rounded-full border-2 border-white shadow-lg object-cover relative z-10" 
          referrerPolicy="no-referrer" 
        />
        <div className={clsx(
          "absolute -bottom-1 -right-1 w-4 h-4 sm:w-5 sm:h-5 rounded-full border-2 border-white flex items-center justify-center text-[7px] sm:text-[9px] font-black z-20 shadow-sm",
          player.team === 'bench' ? 'text-text-muted' : 'text-slate-950',
          TEAM_COLORS[player.team as keyof typeof TEAM_COLORS]
        )}>
          {player.position[0]}
        </div>
      </div>
      <div className="px-2 py-0.5 bg-bg-primary/80 backdrop-blur-sm rounded-full shadow-lg border border-white/20 relative z-10">
        <span className="text-[8px] sm:text-[10px] font-bold text-text-main whitespace-nowrap tracking-tight">
          {player.name.split(' ')[0]}
        </span>
      </div>
    </motion.div>
  );
};

export default function Field() {
  const { jogadores, sessoes, addAuditLog, groupId, userRole } = useApp();
  const [numTeams, setNumTeams] = useState<2 | 3>(2);
  const [playersPerTeam, setPlayersPerTeam] = useState(6);
  const [selectedDate, setSelectedDate] = useState('');
  const [draggedPlayerId, setDraggedPlayerId] = useState<string | null>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const [fieldSize, setFieldSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    if (!fieldRef.current) return;
    const updateSize = () => {
      if (fieldRef.current) {
        setFieldSize({
          width: fieldRef.current.offsetWidth,
          height: fieldRef.current.offsetHeight
        });
      }
    };
    
    const observer = new ResizeObserver(updateSize);
    observer.observe(fieldRef.current);
    updateSize();
    
    return () => observer.disconnect();
  }, []);

  const canManage = userRole === 'admin' || userRole === 'treasurer';

  const presentPlayers = jogadores.filter(p => p.present);
  
  const updatePlayerPos = async (id: string, x: number, y: number, team: Team) => {
    if (!groupId) return;
    try {
      await updateDoc(doc(db, 'grupos', groupId, 'jogadores', id), { x, y, team });
    } catch (e) {
      handleFirestoreError(e, 'update', 'jogadores');
    }
  };

  const shuffleTeams = async () => {
    if (!selectedDate) {
      toast.error("Por favor, selecione a data da pelada primeiro.");
      return;
    }
    const shuffled = [...presentPlayers].sort(() => Math.random() - 0.5);
    if (!groupId) return;
    
    const updates = shuffled.map((p, i) => {
      let team: Team = 'bench';
      if (i < playersPerTeam) team = 'A';
      else if (i < playersPerTeam * 2) team = 'B';
      else if (numTeams === 3 && i < playersPerTeam * 3) team = 'C';
      
      let x: number | null = null, y: number | null = null;
      if (team === 'A') { x = Math.random() * 400 + 100; y = Math.random() * 350 + 50; }
      if (team === 'B') { x = Math.random() * 400 + 100; y = Math.random() * 350 + 600; }
      if (team === 'C') { x = Math.random() * 250 + 700; y = Math.random() * 800 + 100; }

      return updateDoc(doc(db, 'grupos', groupId, 'jogadores', p.id), { team, x, y });
    });

    try {
      await Promise.all(updates);
      await addAuditLog('shuffle_teams', `Embaralhou times para ${presentPlayers.length} jogadores`);
    } catch (e) {
      handleFirestoreError(e, 'update', 'jogadores');
    }
  };

  const clearPresence = async () => {
    if (!groupId) return;
    try {
      const updates = jogadores.map(p => updateDoc(doc(db, 'grupos', groupId, 'jogadores', p.id), { present: false, team: 'bench', x: null, y: null }));
      await Promise.all(updates);
      await addAuditLog('clear_presence', 'Limpou presença de todos');
    } catch (e) {
      handleFirestoreError(e, 'update', 'jogadores');
    }
  };

  const markAllPresent = async () => {
    if (!groupId) return;
    try {
      const updates = jogadores.map(p => updateDoc(doc(db, 'grupos', groupId, 'jogadores', p.id), { present: true }));
      await Promise.all(updates);
      await addAuditLog('mark_all_present', 'Marcou todos como presentes');
    } catch (e) {
      handleFirestoreError(e, 'update', 'jogadores');
    }
  };

  const handleDropToTeam = async (id: string, team: Team) => {
    if (!groupId) return;
    let x: number | null = 0, y: number | null = 0;
    if (team === 'A') { x = 350; y = 200; }
    if (team === 'B') { x = 350; y = 800; }
    if (team === 'C') { x = 850; y = 500; }
    if (team === 'bench') { x = null; y = null; }

    try {
      await updateDoc(doc(db, 'grupos', groupId, 'jogadores', id), { 
        team, 
        x, 
        y, 
        present: true 
      });
    } catch (e) {
      handleFirestoreError(e, 'update', 'jogadores');
    }
  };

  const renderBench = () => {
    const benchPlayers = jogadores.filter(p => p.team === 'bench' && p.present !== false);
    
    return (
      <div 
        id="bench"
        onDragOver={e => e.preventDefault()}
        onDrop={e => {
          e.preventDefault();
          const id = draggedPlayerId || e.dataTransfer.getData('playerId');
          if (id) handleDropToTeam(id, 'bench');
        }}
        className="min-h-[180px] bg-bg-tertiary/30 rounded-2xl p-4 grid grid-cols-[repeat(auto-fill,minmax(75px,1fr))] gap-3 justify-items-center border-2 border-dashed border-border-main"
      >
        {benchPlayers.map(p => (
          <motion.div 
            key={p.id} 
            layoutId={p.id}
            draggable
            onDragStart={(e: any) => {
              if (e.dataTransfer) {
                e.dataTransfer.setData('playerId', p.id);
              }
              setDraggedPlayerId(p.id);
            }}
            onDragEnd={() => setDraggedPlayerId(null)}
            onClick={() => handleDropToTeam(p.id, 'A')}
            whileHover={{ y: -4 }}
            className="flex flex-col items-center justify-center w-full p-2 bg-bg-secondary border border-border-main rounded-2xl shadow-sm cursor-pointer hover:border-brand-primary hover:shadow-md transition-all group"
          >
            <div className="relative">
              <img 
                src={imgSrc(p)} 
                alt={p.name} 
                onError={(e) => {
                  const target = e.target as HTMLImageElement;
                  if (target.src !== FALLBACK_AVATAR) {
                    target.src = FALLBACK_AVATAR;
                  }
                }}
                className="w-12 h-12 rounded-full object-cover shrink-0 border-2 border-bg-tertiary group-hover:border-brand-primary/30"
                referrerPolicy="no-referrer"
              />
              <div className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-bg-tertiary border border-border-main flex items-center justify-center text-[7px] font-black text-text-muted">
                {p.position[0]}
              </div>
            </div>
            <span className="text-[10px] font-bold text-text-main text-center mt-2 leading-tight truncate w-full">
              {p.name.split(' ')[0]}
            </span>
          </motion.div>
        ))}
        {benchPlayers.length === 0 && (
          <div className="w-full col-span-full flex flex-col items-center justify-center py-10 text-text-muted gap-2">
            <User size={24} className="opacity-20" />
            <span className="text-xs font-medium">Nenhum jogador relacionado</span>
          </div>
        )}
      </div>
    );
  };

  const renderField = () => {
    const fieldPlayers = jogadores.filter(p => p.team !== 'bench');
    return (
      <div ref={fieldRef} className="absolute inset-0">
        {fieldPlayers.map(p => (
          <PlayerCard 
            key={p.id} 
            player={p} 
            onMove={updatePlayerPos}
            onDragStart={setDraggedPlayerId}
            onDragEnd={() => setDraggedPlayerId(null)}
            numTeams={numTeams}
            fieldSize={fieldSize}
            canManage={canManage}
          />
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row gap-6">
        {/* Left Side: Controls & Bench */}
        <div className="lg:w-1/3 space-y-6">
          {canManage && (
            <div className="card border-none shadow-lg bg-bg-secondary/80 backdrop-blur-md">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-lg font-bold text-text-main flex items-center gap-2">
                  <div className="p-2 bg-brand-info/10 text-brand-info rounded-lg">
                    <Calendar size={18} />
                  </div>
                  Sessão Ativa
                </h3>
                <span className="px-2 py-1 bg-brand-primary/10 text-brand-primary text-[10px] font-black rounded-full uppercase tracking-wider">Ao Vivo</span>
              </div>
              
              <div className="space-y-4">
                <div className="form-group mb-0">
                  <label className="text-[10px] font-black text-text-muted uppercase tracking-widest mb-1">Data da Partida</label>
                  <div className="flex gap-2">
                    <input 
                      type="date" 
                      className="form-input flex-1 bg-bg-tertiary border-border-main font-semibold text-sm" 
                      value={selectedDate}
                      onChange={e => setSelectedDate(e.target.value)}
                    />
                    <button className="btn btn-primary btn-sm px-4">
                      <RefreshCw size={14} />
                    </button>
                  </div>
                </div>
                
                <div className="grid grid-cols-2 gap-3 pt-2">
                  <button 
                    onClick={markAllPresent} 
                    disabled={!canManage}
                    className={clsx(
                      "btn bg-bg-tertiary text-text-main hover:bg-bg-tertiary/80 text-xs py-3",
                      !canManage && "opacity-50 cursor-not-allowed"
                    )}
                  >
                    <CheckCircle2 size={14} /> Marcar Todos
                  </button>
                  <button 
                    onClick={clearPresence} 
                    disabled={!canManage}
                    className={clsx(
                      "btn bg-brand-danger/10 text-brand-danger hover:bg-brand-danger/20 text-xs py-3",
                      !canManage && "opacity-50 cursor-not-allowed"
                    )}
                  >
                    <Trash2 size={14} /> Limpar Tudo
                  </button>
                </div>
              </div>
            </div>
          )}

          {canManage && (
            <div className="card border-none shadow-lg bg-bg-secondary/80 backdrop-blur-md">
              <h3 className="text-lg font-bold text-text-main mb-6 flex items-center gap-2">
                <div className="p-2 bg-brand-primary/10 text-brand-primary rounded-lg">
                  <Layout size={18} />
                </div>
                Configuração
              </h3>
              
              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <div className="flex flex-col">
                    <span className="text-sm font-bold text-text-main">Times</span>
                    <span className="text-[10px] text-text-muted">Quantidade no campo</span>
                  </div>
                  <div className="flex bg-bg-tertiary p-1 rounded-xl">
                    {[2, 3].map(n => (
                      <button 
                        key={n}
                        onClick={() => setNumTeams(n as 2 | 3)}
                        disabled={!canManage}
                        className={clsx(
                          "px-4 py-1.5 rounded-lg text-sm font-black transition-all", 
                          numTeams === n ? "bg-bg-secondary shadow-sm text-brand-primary" : "text-text-muted hover:text-text-main",
                          !canManage && "opacity-50 cursor-not-allowed"
                        )}
                      >{n}</button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex flex-col">
                    <span className="text-sm font-bold text-text-main">Jogadores</span>
                    <span className="text-[10px] text-text-muted">Por cada equipe</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <button 
                      onClick={() => setPlayersPerTeam(Math.max(1, playersPerTeam - 1))}
                      disabled={!canManage}
                      className="w-8 h-8 flex items-center justify-center rounded-full bg-bg-tertiary text-text-main hover:bg-bg-tertiary/80 transition-colors disabled:opacity-50"
                    >-</button>
                    <span className="text-lg font-black text-text-main w-6 text-center">{playersPerTeam}</span>
                    <button 
                      onClick={() => setPlayersPerTeam(playersPerTeam + 1)}
                      disabled={!canManage}
                      className="w-8 h-8 flex items-center justify-center rounded-full bg-bg-tertiary text-text-main hover:bg-bg-tertiary/80 transition-colors disabled:opacity-50"
                    >+</button>
                  </div>
                </div>

                <button 
                  onClick={() => {
                    if (!selectedDate) {
                      toast.error("Por favor, selecione a data da pelada primeiro.");
                      return;
                    }
                    shuffleTeams();
                  }}
                  disabled={!canManage}
                  className={clsx(
                    "w-full py-4 bg-gradient-to-r from-brand-primary to-brand-primary/80 text-bg-primary rounded-2xl font-black text-sm shadow-lg shadow-brand-primary/20 hover:shadow-xl hover:-translate-y-0.5 transition-all flex items-center justify-center gap-2",
                    (!canManage || !selectedDate) && "opacity-50 cursor-not-allowed grayscale"
                  )}
                >
                  <Shuffle size={18} />
                  {selectedDate ? "SORTEAR TIMES" : "SELECIONE UMA DATA"}
                </button>
              </div>
            </div>
          )}

          {canManage && (
            <div className="card border-none shadow-lg bg-bg-secondary/80 backdrop-blur-md">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-text-main">RELACIONADOS PARA A PARTIDA</h3>
                <div className="px-2 py-0.5 bg-bg-tertiary rounded text-[10px] font-black text-text-muted">
                  {jogadores.filter(p => p.team === 'bench').length} JOGADORES
                </div>
              </div>
              {renderBench()}
            </div>
          )}
        </div>

        {/* Right Side: Visual Field */}
        <div className="lg:w-2/3">
          <div className="relative group">
            <div className="card p-0 overflow-hidden bg-[#13381f] relative aspect-[9/16] sm:aspect-[4/3] border-4 sm:border-[12px] border-bg-primary shadow-[0_20px_50px_rgba(0,0,0,0.5)] rounded-3xl sm:rounded-[3rem] w-full max-w-full ring-1 ring-white/20">
              
              {/* Premium Grass Texture */}
              <div className="absolute inset-0 pointer-events-none" 
                style={{
                  backgroundImage: `
                    repeating-linear-gradient(90deg, #1a472a 0%, #1a472a 10%, #163d24 10%, #163d24 20%),
                    radial-gradient(circle at 50% 50%, rgba(255,255,255,0.05) 0%, transparent 100%)
                  `,
                  backgroundSize: '100% 100%, 100% 100%'
                }} 
              />
              
              {/* Subtle Noise/Grain for Texture */}
              <div className="absolute inset-0 opacity-[0.15] pointer-events-none mix-blend-overlay"
                style={{
                  backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.65' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`
                }}
              />
              
              {/* Stadium Lighting Effect (Corners) */}
              <div className="absolute top-0 left-0 w-full h-full bg-[radial-gradient(circle_at_0%_0%,rgba(255,255,255,0.08),transparent_40%)] pointer-events-none" />
              <div className="absolute top-0 right-0 w-full h-full bg-[radial-gradient(circle_at_100%_0%,rgba(255,255,255,0.08),transparent_40%)] pointer-events-none" />
              
              {/* Field Markings - Premium Glow */}
              <div className="absolute inset-4 sm:inset-8 border-[1.5px] border-white/30 pointer-events-none shadow-[inset_0_0_15px_rgba(255,255,255,0.05)]" />
              <div className="absolute top-1/2 left-0 right-0 h-[1.5px] bg-white/30 pointer-events-none" />
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-28 h-28 sm:w-40 sm:h-40 border-[1.5px] border-white/30 rounded-full pointer-events-none shadow-[0_0_20px_rgba(255,255,255,0.05)]" />
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 bg-white/50 rounded-full pointer-events-none" />
              
              {/* Penalty Areas */}
              <div className="absolute top-4 sm:top-8 left-1/2 -translate-x-1/2 w-56 h-28 sm:w-80 sm:h-40 border-[1.5px] border-white/30 pointer-events-none" />
              <div className="absolute top-4 sm:top-8 left-1/2 -translate-x-1/2 w-28 h-10 sm:w-40 sm:h-16 border-[1.5px] border-white/30 border-t-0 pointer-events-none" />
              
              <div className="absolute bottom-4 sm:bottom-8 left-1/2 -translate-x-1/2 w-56 h-28 sm:w-80 sm:h-40 border-[1.5px] border-white/30 pointer-events-none" />
              <div className="absolute bottom-4 sm:bottom-8 left-1/2 -translate-x-1/2 w-28 h-10 sm:w-40 sm:h-16 border-[1.5px] border-white/30 border-b-0 pointer-events-none" />

              {/* Corner Arcs */}
              <div className="absolute top-4 sm:top-8 left-4 sm:left-8 w-8 h-8 sm:w-10 sm:h-10 border-r-[1.5px] border-b-[1.5px] border-white/30 rounded-br-full pointer-events-none" />
              <div className="absolute top-4 sm:top-8 right-4 sm:right-8 w-8 h-8 sm:w-10 sm:h-10 border-l-[1.5px] border-b-[1.5px] border-white/30 rounded-bl-full pointer-events-none" />
              <div className="absolute bottom-4 sm:bottom-8 left-4 sm:left-8 w-8 h-8 sm:w-10 sm:h-10 border-r-[1.5px] border-t-[1.5px] border-white/30 rounded-tr-full pointer-events-none" />
              <div className="absolute bottom-4 sm:bottom-8 right-4 sm:right-8 w-8 h-8 sm:w-10 sm:h-10 border-l-[1.5px] border-t-[1.5px] border-white/30 rounded-tl-full pointer-events-none" />

              {/* Team Zones Labels - Premium Typography */}
              <div className="absolute top-[15%] left-1/2 -translate-x-1/2 pointer-events-none select-none" translate="no">
                <span className="text-white/[0.07] font-outfit font-black text-5xl sm:text-8xl tracking-[0.25em] uppercase italic">TIME A</span>
              </div>
              <div className="absolute bottom-[15%] left-1/2 -translate-x-1/2 pointer-events-none select-none" translate="no">
                <span className="text-white/[0.07] font-outfit font-black text-5xl sm:text-8xl tracking-[0.25em] uppercase italic">TIME B</span>
              </div>

              {/* Dynamic Geometry Overlays */}
              <div className="absolute top-0 left-0 right-0 h-1/2 bg-gradient-to-b from-brand-accent/5 to-transparent pointer-events-none" />
              <div className="absolute bottom-0 left-0 right-0 h-1/2 bg-gradient-to-t from-brand-info/5 to-transparent pointer-events-none" />

              {/* Drop Zones */}
              <div 
                onDragOver={e => { e.preventDefault(); e.currentTarget.classList.add('bg-white/5'); }}
                onDragLeave={e => e.currentTarget.classList.remove('bg-white/5')}
                onDrop={e => {
                  e.currentTarget.classList.remove('bg-white/5');
                  const id = draggedPlayerId || e.dataTransfer.getData('playerId');
                  if (id) handleDropToTeam(id, 'A');
                }}
                className="absolute top-0 left-0 right-0 h-1/2 transition-colors cursor-crosshair"
              />
              <div 
                onDragOver={e => { e.preventDefault(); e.currentTarget.classList.add('bg-white/5'); }}
                onDragLeave={e => e.currentTarget.classList.remove('bg-white/5')}
                onDrop={e => {
                  e.currentTarget.classList.remove('bg-white/5');
                  const id = draggedPlayerId || e.dataTransfer.getData('playerId');
                  if (id) handleDropToTeam(id, 'B');
                }}
                className="absolute bottom-0 left-0 right-0 h-1/2 transition-colors cursor-crosshair"
              />

              {numTeams === 3 && (
                <div 
                  onDragOver={e => { e.preventDefault(); e.currentTarget.classList.add('bg-white/10'); }}
                  onDragLeave={e => e.currentTarget.classList.remove('bg-white/10')}
                  onDrop={e => {
                    e.currentTarget.classList.remove('bg-white/10');
                    const id = draggedPlayerId || e.dataTransfer.getData('playerId');
                    if (id) handleDropToTeam(id, 'C');
                  }}
                  className="absolute top-0 right-0 bottom-0 w-1/3 bg-black/20 border-l-4 border-white/20 flex items-center justify-center transition-colors"
                >
                  <span className="text-white/10 font-black text-4xl sm:text-6xl tracking-[0.2em] uppercase [writing-mode:vertical-rl] rotate-180">TIME C</span>
                </div>
              )}

              {/* Players on Field */}
              {renderField()}
            </div>

            {/* Field Shadow/Glow */}
            <div className="absolute -inset-4 bg-emerald-500/10 blur-3xl -z-10 rounded-[3rem] opacity-0 group-hover:opacity-100 transition-opacity duration-700" />
          </div>

          <div className="mt-6 flex items-center justify-center gap-8 text-text-muted">
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-brand-accent shadow-[0_0_8px_rgba(254,202,87,0.5)]" />
              <span className="text-[10px] font-black uppercase tracking-widest">Time A</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-brand-info shadow-[0_0_8px_rgba(72,219,251,0.5)]" />
              <span className="text-[10px] font-black uppercase tracking-widest">Time B</span>
            </div>
            {numTeams === 3 && (
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-brand-primary shadow-[0_0_8px_rgba(0,184,148,0.5)]" />
                <span className="text-[10px] font-black uppercase tracking-widest">Time C</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
