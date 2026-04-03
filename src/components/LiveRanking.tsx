import React, { useMemo } from 'react';
import { GameEvent, Jogador } from '../types';
import clsx from 'clsx';
import { motion, AnimatePresence } from 'motion/react';

interface LiveRankingProps {
  events: GameEvent[];
  jogadores: Jogador[];
  title?: string;
  isBroadcast?: boolean;
}

interface PlayerStats {
  playerId: string;
  name: string;
  photo: string;
  team: string;
  goals: number;
  assists: number;
  saves: number;
  skills: number;
  points: number;
}

export default function LiveRanking({ events, jogadores, title = "⚡ Ranking ao Vivo", isBroadcast = false }: LiveRankingProps) {
  const stats = useMemo(() => {
    const playerMap: { [key: string]: PlayerStats } = {};

    (events || []).forEach(ev => {
      if (!ev.playerId) return;
      
      if (!playerMap[ev.playerId]) {
        const p = jogadores.find(j => j.id === ev.playerId);
        playerMap[ev.playerId] = {
          playerId: ev.playerId,
          name: p?.name || '---',
          photo: p?.photoUrl || '',
          team: p?.team || ev.team || '',
          goals: 0,
          assists: 0,
          saves: 0,
          skills: 0,
          points: 0
        };
      }

      const s = playerMap[ev.playerId];
      if (ev.type === 'goal') s.goals += 1;
      if (ev.type === 'assist') s.assists += 1;
      if (ev.type === 'save') s.saves += 1;
      if (ev.type === 'skill' || ev.type === 'nutmeg' || ev.type === 'lob') s.skills += 1;
      
      // Calculate points for "Highlights"
      // Goal = 5, Assist = 3, Save = 2, Skill = 1
      s.points = (s.goals * 5) + (s.assists * 3) + (s.saves * 2) + (s.skills * 1);
    });

    return Object.values(playerMap);
  }, [events, jogadores]);

  const topScorers = useMemo(() => 
    [...stats].filter(s => s.goals > 0).sort((a, b) => b.goals - a.goals || b.assists - a.assists).slice(0, 5)
  , [stats]);

  const topAssists = useMemo(() => 
    [...stats].filter(s => s.assists > 0).sort((a, b) => b.assists - a.assists || b.goals - a.goals).slice(0, 5)
  , [stats]);

  const topHighlights = useMemo(() => 
    [...stats].sort((a, b) => b.points - a.points).slice(0, 5)
  , [stats]);

  if (events.length === 0) return null;

  const renderRankRow = (player: PlayerStats, index: number, value: number) => {
    const medal = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : `${index + 1}`;
    const teamColor = player.team === 'A' ? 'text-yellow-400' : player.team === 'B' ? 'text-blue-400' : player.team === 'C' ? 'text-green-400' : 'text-white';

    return (
      <motion.div 
        layout
        key={player.playerId}
        className="flex items-center gap-3 py-2 border-b border-white/5 last:border-0 group"
      >
        <span className="text-[10px] font-black text-slate-500 w-5 text-center">{medal}</span>
        <div className="relative">
          {player.photo ? (
            <img src={player.photo} alt="" className="w-8 h-8 rounded-xl object-cover border border-white/10 shadow-sm" referrerPolicy="no-referrer" />
          ) : (
            <div className="w-8 h-8 rounded-xl bg-slate-800 flex items-center justify-center text-[10px] font-black text-slate-400 border border-white/5">
              {player.name[0]}
            </div>
          )}
          <div className={clsx(
            "absolute -bottom-1 -right-1 w-3 h-3 rounded-full border-2 border-slate-900 shadow-sm",
            player.team === 'A' ? 'bg-yellow-500' : player.team === 'B' ? 'bg-blue-500' : 'bg-green-500'
          )} />
        </div>
        <span className={clsx("text-xs font-bold flex-1 truncate group-hover:translate-x-1 transition-transform", teamColor)}>
          {player.name}
        </span>
        <span className="text-sm font-black text-emerald-400 tabular-nums">
          {value}
        </span>
      </motion.div>
    );
  };

  return (
    <div className={clsx("space-y-4", isBroadcast ? "w-full" : "mt-8")}>
      <div className="flex items-center gap-3 px-1">
        <div className="h-px flex-1 bg-gradient-to-r from-transparent via-slate-700 to-transparent opacity-30" />
        <span className="text-[10px] font-black uppercase tracking-[0.3em] text-slate-500 whitespace-nowrap">{title}</span>
        <div className="h-px flex-1 bg-gradient-to-r from-transparent via-slate-700 to-transparent opacity-30" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Artilheiros */}
        <div className="bg-white/5 backdrop-blur-md rounded-[2rem] p-6 border border-white/10 shadow-2xl relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/5 blur-3xl rounded-full -mr-12 -mt-12 group-hover:bg-emerald-500/10 transition-colors" />
          <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-4 flex items-center gap-2">
            <span className="p-1.5 bg-emerald-500/20 rounded-lg text-emerald-400">⚽</span>
            Artilheiros
          </h4>
          <div className="space-y-1">
            <AnimatePresence mode="popLayout">
              {topScorers.map((p, i) => renderRankRow(p, i, p.goals))}
            </AnimatePresence>
            {topScorers.length === 0 && (
              <p className="text-[10px] text-slate-600 italic py-4 text-center">Nenhum gol ainda</p>
            )}
          </div>
        </div>

        {/* Assistências */}
        <div className="bg-white/5 backdrop-blur-md rounded-[2rem] p-6 border border-white/10 shadow-2xl relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-blue-500/5 blur-3xl rounded-full -mr-12 -mt-12 group-hover:bg-blue-500/10 transition-colors" />
          <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-4 flex items-center gap-2">
            <span className="p-1.5 bg-blue-500/20 rounded-lg text-blue-400">🎯</span>
            Assistências
          </h4>
          <div className="space-y-1">
            <AnimatePresence mode="popLayout">
              {topAssists.map((p, i) => renderRankRow(p, i, p.assists))}
            </AnimatePresence>
            {topAssists.length === 0 && (
              <p className="text-[10px] text-slate-600 italic py-4 text-center">Nenhuma assistência</p>
            )}
          </div>
        </div>

        {/* Destaques */}
        <div className="bg-white/5 backdrop-blur-md rounded-[2rem] p-6 border border-white/10 shadow-2xl relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-amber-500/5 blur-3xl rounded-full -mr-12 -mt-12 group-hover:bg-amber-500/10 transition-colors" />
          <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-4 flex items-center gap-2">
            <span className="p-1.5 bg-amber-500/20 rounded-lg text-amber-400">⭐</span>
            Destaques
          </h4>
          <div className="space-y-1">
            <AnimatePresence mode="popLayout">
              {topHighlights.map((p, i) => renderRankRow(p, i, p.points))}
            </AnimatePresence>
            {topHighlights.length === 0 && (
              <p className="text-[10px] text-slate-600 italic py-4 text-center">Aguardando lances</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
