'use client';
import React, { useState, useEffect } from 'react';

const QUESTIONS = [
  { q: "What does PLC stand for?", opts: ["Programmable Logic Controller", "Private Local Connection", "Public Line Center", "Personal Logic Computer"], a: 0 },
  { q: "In what year was the first PLC invented?", opts: ["1955", "1968", "1982", "1995"], a: 1 },
  { q: "Which company is credited with inventing the first PLC?", opts: ["Siemens", "Allen-Bradley", "Modicon (Bedford Associates)", "General Electric"], a: 2 },
  { q: "Which protocol is commonly used for industrial networking?", opts: ["HTTP", "Modbus", "FTP", "SMTP"], a: 1 }
];

export default function TriviaGame({ onComplete }: { onComplete: (score: number, timeSeconds: number) => void }) {
  const [question, setQuestion] = useState(QUESTIONS[0]);
  const [selected, setSelected] = useState<number | null>(null);
  const [status, setStatus] = useState<'playing' | 'answered'>('playing');
  const [startTime] = useState(Date.now());

  useEffect(() => {
    const dayOfYear = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0).getTime()) / 1000 / 60 / 60 / 24);
    setQuestion(QUESTIONS[dayOfYear % QUESTIONS.length]);
  }, []);

  const handleSelect = (idx: number) => {
    if (status !== 'playing') return;
    setSelected(idx);
    setStatus('answered');
    const isCorrect = idx === question.a;
    const timeTaken = Math.floor((Date.now() - startTime) / 1000);
    onComplete(isCorrect ? 100 : 0, timeTaken);
  };

  return (
    <div className="flex flex-col items-center gap-6 max-w-sm mx-auto p-6 bg-white rounded-2xl border border-slate-200 shadow-sm">
      <h3 className="text-xl font-bold text-slate-900 font-heading tracking-widest text-center">DAILY TRIVIA</h3>
      <p className="text-slate-800 text-center font-medium leading-relaxed">
        {question.q}
      </p>
      <div className="flex flex-col gap-3 w-full">
        {question.opts.map((opt, idx) => {
          let btnClass = 'bg-slate-50 border border-slate-200 hover:border-amber-400 hover:bg-amber-50/60 text-slate-800';
          if (status === 'answered') {
            if (idx === question.a) btnClass = 'bg-emerald-50 border border-emerald-300 text-emerald-800';
            else if (idx === selected) btnClass = 'bg-red-50 border border-red-300 text-red-700';
            else btnClass = 'bg-slate-50 border border-slate-200 opacity-50 text-slate-400';
          }

          return (
            <button
              key={idx}
              onClick={() => handleSelect(idx)}
              disabled={status !== 'playing'}
              className={`p-4 rounded-xl text-sm font-semibold transition-all duration-200 ${btnClass} text-left`}
            >
              {opt}
            </button>
          );
        })}
      </div>
      {status === 'answered' && (
        <p className={`font-bold ${selected === question.a ? 'text-emerald-700' : 'text-red-700'}`}>
          {selected === question.a ? '+100 Points!' : 'Incorrect!'}
        </p>
      )}
    </div>
  );
}
