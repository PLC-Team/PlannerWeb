'use client';

import React from 'react';
import Link from 'next/link';
import { Gamepad2, CheckCircle2, Lock, PlayCircle, Trophy } from 'lucide-react';
import { useBrainBreak } from '@/lib/hooks/useBrainBreak';

export default function DailyChallengeWidget() {
  const { games, points, progress, loading, leaders } = useBrainBreak();

  const formatTime = (ms: number) => {
    const totalSeconds = Math.floor(ms / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 animate-pulse h-[400px]">
        <div className="h-6 w-48 bg-slate-200 rounded mb-6"></div>
        <div className="space-y-4">
          {[1,2,3,4,5].map(i => <div key={i} className="h-10 w-full bg-slate-100 rounded"></div>)}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col h-full relative overflow-hidden">
      {/* Background decoration */}
      <div className="absolute top-0 right-0 p-8 opacity-5 pointer-events-none text-slate-400">
        <Gamepad2 className="w-48 h-48" />
      </div>

      <div className="flex items-center gap-3 mb-6 relative z-10">
        <div className="bg-amber-50 p-2 rounded-xl border border-amber-200">
          <Gamepad2 className="w-5 h-5 text-amber-600" />
        </div>
        <h3 className="text-xl font-bold text-slate-900 font-heading tracking-wider">DAILY CHALLENGES</h3>
      </div>

      <div className="flex-grow space-y-3 relative z-10">
        {games.map((game) => {
          const isCompleted = game.status === 'completed';
          const isAvailable = game.status === 'available';
          const isLocked = game.status === 'locked';

          return (
            <div 
              key={game.id}
              className={`flex flex-col p-3.5 rounded-xl border transition-all ${
                isCompleted ? 'bg-emerald-50/70 border-emerald-200' :
                isAvailable ? 'bg-amber-50/70 border-amber-200 shadow-xs' :
                'bg-slate-50 border-slate-200 opacity-75'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  {isCompleted && <CheckCircle2 className="w-5 h-5 text-emerald-600" />}
                  {isAvailable && <PlayCircle className="w-5 h-5 text-amber-600 animate-pulse" />}
                  {isLocked && <Lock className="w-5 h-5 text-slate-400" />}
                  <span className={`font-semibold text-sm ${isCompleted ? 'text-emerald-900' : isAvailable ? 'text-slate-900' : 'text-slate-500'}`}>
                    {game.name}
                  </span>
                </div>
                
                <div className="text-xs font-mono text-right">
                  {isCompleted && <span className="text-emerald-700 font-bold">Completed</span>}
                  {isAvailable && (
                    <Link href={`/dashboard/brain-break?game=${game.id}`} className="bg-amber-500 hover:bg-amber-400 text-slate-950 px-3 py-1.5 rounded-lg font-bold shadow-xs transition-colors">
                      PLAY NOW
                    </Link>
                  )}
                  {isLocked && (
                    <span className="text-slate-500">
                      {game.timeRemainingMs !== null 
                        ? `Unlocks in ${formatTime(game.timeRemainingMs)}` 
                        : 'Locked'}
                    </span>
                  )}
                </div>
              </div>

              {/* Leaderboard Section */}
              <div className="mt-2 pt-2 border-t border-slate-200/70 flex items-center justify-between text-xs">
                <span className="text-slate-500 uppercase tracking-wider font-bold">Today&apos;s Leader</span>
                {leaders[game.id] ? (
                  <span className="flex items-center gap-1.5 font-medium">
                    <Trophy className="w-3.5 h-3.5 text-amber-500" />
                    <span className="text-slate-800">{leaders[game.id].name}</span>
                    <span className="text-amber-700 font-semibold">({leaders[game.id].time}s)</span>
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 font-medium text-slate-400">
                    <Trophy className="w-3.5 h-3.5 text-amber-400 opacity-60" />
                    No Leader Yet
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-6 pt-6 border-t border-slate-200 flex items-center justify-between relative z-10">
        <div>
          <p className="text-xs text-slate-500 uppercase tracking-widest font-bold mb-1">Today&apos;s Progress</p>
          <div className="flex items-center gap-2">
            <div className="text-2xl font-black text-slate-900">{progress}<span className="text-slate-400 text-lg">/4</span></div>
          </div>
        </div>
        <div className="text-right">
          <p className="text-xs text-slate-500 uppercase tracking-widest font-bold mb-1">Reward Points</p>
          <div className="flex items-center justify-end gap-2 text-amber-700 font-black text-2xl">
            <Trophy className="w-5 h-5 text-amber-500" /> {points}
          </div>
        </div>
      </div>
    </div>
  );
}
