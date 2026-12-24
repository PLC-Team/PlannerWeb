'use client';
import React, { useState, useEffect } from 'react';

const EMOJIS = ['🤖', '⚙️', '🚀', '💡', '🔋', '🔌', '💻', '📡'];

interface Card {
  id: number;
  emoji: string;
  isFlipped: boolean;
  isMatched: boolean;
}

const MemoryMatch = React.memo(({ onComplete }: { onComplete: (score: number, timeSeconds: number) => void }) => {
  const [cards, setCards] = useState<Card[]>([]);
  const [flippedIds, setFlippedIds] = useState<number[]>([]);
  const [matches, setMatches] = useState(0);
  const [moves, setMoves] = useState(0);
  const [startTime] = useState(Date.now());
  const [status, setStatus] = useState<'playing' | 'won'>('playing');
  const [timeElapsed, setTimeElapsed] = useState(0);

  useEffect(() => {
    if (status !== 'playing') return;
    const interval = setInterval(() => {
      setTimeElapsed(Math.floor((Date.now() - startTime) / 1000));
    }, 1000);
    return () => clearInterval(interval);
  }, [status, startTime]);

  useEffect(() => {
    const shuffled = [...EMOJIS, ...EMOJIS]
      .sort(() => Math.random() - 0.5)
      .map((emoji, idx) => ({ id: idx, emoji, isFlipped: false, isMatched: false }));
    setCards(shuffled);
  }, []);

  useEffect(() => {
    if (flippedIds.length === 2) {
      const [firstId, secondId] = flippedIds;
      const firstCard = cards.find(c => c.id === firstId);
      const secondCard = cards.find(c => c.id === secondId);

      if (firstCard && secondCard && firstCard.emoji === secondCard.emoji) {
        setCards(prev => prev.map(c => c.emoji === firstCard.emoji ? { ...c, isMatched: true } : c));
        setMatches(m => m + 1);
        setFlippedIds([]);
      } else {
        setTimeout(() => {
          setCards(prev => prev.map(c => (c.id === firstId || c.id === secondId) ? { ...c, isFlipped: false } : c));
          setFlippedIds([]);
        }, 1000);
      }
      setMoves(m => m + 1);
    }
  }, [flippedIds, cards]);

  useEffect(() => {
    if (matches === EMOJIS.length && matches > 0 && status === 'playing') {
      setStatus('won');
      const score = Math.max(100 - moves * 2, 10);
      onComplete(score, Math.floor((Date.now() - startTime) / 1000));
    }
  }, [matches, moves, status, startTime, onComplete]);

  const handleFlip = (id: number) => {
    if (flippedIds.length === 2 || cards.find(c => c.id === id)?.isFlipped || status !== 'playing') return;
    setCards(prev => prev.map(c => c.id === id ? { ...c, isFlipped: true } : c));
    setFlippedIds(prev => [...prev, id]);
  };

  return (
    <div className="flex flex-col items-center gap-4 max-w-sm mx-auto p-6 bg-white rounded-2xl border border-slate-200 shadow-sm">
      <h3 className="text-xl font-bold text-slate-900 font-heading tracking-widest">MEMORY MATCH</h3>
      <div className="flex justify-between w-full text-xs text-amber-700 font-bold font-mono px-2">
        <span>MOVES: {moves}</span>
        <span>TIME: {Math.floor(timeElapsed / 60).toString().padStart(2, '0')}:{(timeElapsed % 60).toString().padStart(2, '0')}</span>
        <span>MATCHES: {matches}/{EMOJIS.length}</span>
      </div>

      <div className="grid grid-cols-4 gap-3 w-full">
        {cards.map(card => (
          <div 
            key={card.id} 
            onClick={() => handleFlip(card.id)}
            className={`aspect-square flex items-center justify-center text-3xl rounded-xl cursor-pointer transition-all duration-300 transform preserve-3d ${
              card.isFlipped || card.isMatched ? 'rotate-y-180 bg-amber-50 border-2 border-amber-300' : 'bg-slate-100 border border-slate-200 hover:border-amber-400 hover:bg-amber-50/50'
            }`}
          >
            <span className={card.isFlipped || card.isMatched ? 'opacity-100' : 'opacity-0'}>
              {card.emoji}
            </span>
          </div>
        ))}
      </div>

      {status === 'won' && (
        <div className="mt-2 text-center animate-fade-in text-emerald-700 font-bold flex flex-col items-center">
          <span>Awesome Memory!</span>
          <span className="text-sm mt-1 text-emerald-600 font-mono">Time: {Math.floor(timeElapsed / 60).toString().padStart(2, '0')}:{(timeElapsed % 60).toString().padStart(2, '0')}</span>
        </div>
      )}
    </div>
  );
});

export default MemoryMatch;
