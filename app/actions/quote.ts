'use server';

import { getSupabaseAdminClient } from '@/lib/serverDb';
import { getIstNowParts } from '@/lib/utilization';

export interface DailyQuote {
  text: string;
  author: string;
  dateStr: string;
}

const DAILY_THOUGHT_ACTION = 'DAILY_THOUGHT';

const DAILY_THOUGHTS: ReadonlyArray<{ text: string; author: string }> = [
  { text: 'Quality is never an accident; it is always the result of intelligent effort.', author: 'John Ruskin' },
  { text: 'Simplicity is the soul of efficiency.', author: 'Austin Freeman' },
  { text: 'Great things are done by a series of small things brought together.', author: 'Vincent van Gogh' },
  { text: 'Excellence is not an act, but a habit.', author: 'Aristotle' },
  { text: 'Plans are nothing; planning is everything.', author: 'Dwight D. Eisenhower' },
  { text: 'Precision and discipline turn ambitious designs into reliable systems.', author: 'Unknown' },
  { text: 'Success is the sum of small efforts, repeated day in and day out.', author: 'Robert Collier' },
  { text: 'What gets measured gets improved.', author: 'Peter Drucker' },
  { text: 'Teamwork makes the dream work, but vision becomes reality when everyone owns the detail.', author: 'Unknown' },
  { text: 'Do what you can, with what you have, where you are.', author: 'Theodore Roosevelt' },
  { text: 'It does not matter how slowly you go as long as you do not stop.', author: 'Confucius' },
  { text: 'Well done is better than well said.', author: 'Benjamin Franklin' },
  { text: 'The best way to predict the future is to build it.', author: 'Alan Kay' },
  { text: 'Strive not to be a success, but rather to be of value.', author: 'Albert Einstein' },
  { text: 'A goal without a plan is just a wish.', author: 'Antoine de Saint-Exupery' },
  { text: 'Focus on being productive instead of busy.', author: 'Tim Ferriss' },
  { text: 'Coming together is a beginning, staying together is progress, working together is success.', author: 'Henry Ford' },
  { text: 'Opportunities do not happen. You create them.', author: 'Chris Grosser' },
  { text: 'The secret of getting ahead is getting started.', author: 'Mark Twain' },
  { text: 'Innovation distinguishes between a leader and a follower.', author: 'Steve Jobs' },
  { text: 'Details make perfection, and perfection is not a detail.', author: 'Leonardo da Vinci' },
  { text: 'Hard work beats talent when talent does not work hard.', author: 'Tim Notke' },
  { text: 'Either you run the day, or the day runs you.', author: 'Jim Rohn' },
  { text: 'Continuous improvement is better than delayed perfection.', author: 'Mark Twain' },
  { text: 'Your work is going to fill a large part of your life; do what you believe is great work.', author: 'Steve Jobs' },
  { text: 'Small daily improvements over time lead to stunning results.', author: 'Robin Sharma' },
  { text: 'Take pride in how far you have come and have faith in how far you can go.', author: 'Christian Larson' },
  { text: 'Discipline is the bridge between goals and accomplishment.', author: 'Jim Rohn' },
  { text: 'Action is the foundational key to all success.', author: 'Pablo Picasso' },
  { text: 'Strength lies in differences, not in similarities.', author: 'Stephen R. Covey' },
  { text: 'If everyone is moving forward together, then success takes care of itself.', author: 'Henry Ford' },
  { text: 'Don’t watch the clock; do what it does. Keep going.', author: 'Sam Levenson' },
  { text: 'Quality means doing it right when no one is looking.', author: 'Henry Ford' },
  { text: 'The only way to do great work is to love what you do.', author: 'Steve Jobs' },
  { text: 'Make each day your masterpiece.', author: 'John Wooden' },
  { text: 'Believe you can and you are halfway there.', author: 'Theodore Roosevelt' },
  { text: 'Efficiency is doing things right; effectiveness is doing the right things.', author: 'Peter Drucker' },
  { text: 'Consistency compounds faster than intensity.', author: 'Unknown' },
  { text: 'Every expert was once a beginner who refused to quit.', author: 'Helen Hayes' },
  { text: 'Clarity precedes mastery.', author: 'Robin Sharma' },
  { text: 'Great engineering is solving complex problems in the simplest reliable way.', author: 'Unknown' },
  { text: 'Knowledge speaks, but wisdom listens.', author: 'Jimi Hendrix' },
  { text: 'Success usually comes to those who are too busy to be looking for it.', author: 'Henry David Thoreau' },
  { text: 'Start where you are. Use what you have. Do what you can.', author: 'Arthur Ashe' },
  { text: 'The difference between ordinary and extraordinary is that little extra.', author: 'Jimmy Johnson' },
  { text: 'Do not wait to strike till the iron is hot; make it hot by striking.', author: 'William Butler Yeats' },
  { text: 'Leadership is lifting a person’s vision to high sights and raising performance to a higher standard.', author: 'Peter Drucker' },
  { text: 'Where focus goes, energy flows.', author: 'Tony Robbins' },
  { text: 'Preparation today prevents downtime tomorrow.', author: 'Unknown' },
  { text: 'Progress is impossible without change.', author: 'George Bernard Shaw' },
  { text: 'Accountability breeds response-ability.', author: 'Stephen R. Covey' },
  { text: 'Dream big, start small, act now.', author: 'Robin Sharma' },
  { text: 'Think twice, engineer once.', author: 'Unknown' },
  { text: 'Good communication turns individual talent into collective momentum.', author: 'Unknown' },
  { text: 'Patience and perseverance have a magical effect before which difficulties disappear.', author: 'John Quincy Adams' },
  { text: 'Be stronger than your strongest excuse.', author: 'Unknown' },
  { text: 'True reliability is built step by step on the shop floor and in code.', author: 'Unknown' },
  { text: 'Learn from yesterday, live for today, hope for tomorrow.', author: 'Albert Einstein' },
  { text: 'What you do today can improve all your tomorrows.', author: 'Ralph Marston' },
  { text: 'Commitment unlocks the doors of imagination, allows vision, and gives the right stuff to turn dreams into reality.', author: 'James Womack' },
];

const globalForQuotes = globalThis as unknown as {
  __dailyQuoteByIstDate?: Record<string, DailyQuote>;
};

function getCuratedQuoteForDate(
  year: number,
  month: number,
  day: number,
  dateStr: string,
  avoidText?: string
): DailyQuote {
  const dayEpoch = Math.floor(Date.UTC(year, month - 1, day) / 86400000);
  let idx = ((dayEpoch % DAILY_THOUGHTS.length) + DAILY_THOUGHTS.length) % DAILY_THOUGHTS.length;
  if (avoidText && DAILY_THOUGHTS[idx].text === avoidText) {
    idx = (idx + 1) % DAILY_THOUGHTS.length;
  }
  const pick = DAILY_THOUGHTS[idx];
  return {
    text: pick.text,
    author: pick.author,
    dateStr,
  };
}

function getPreviousDateStr(year: number, month: number, day: number): string {
  const prev = new Date(Date.UTC(year, month - 1, day - 1));
  const y = prev.getUTCFullYear();
  const m = String(prev.getUTCMonth() + 1).padStart(2, '0');
  const d = String(prev.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns today's Thought of the Day keyed by Asia/Kolkata calendar date so it refreshes
 * automatically after midnight every day even across serverless cold starts and API limits.
 */
export async function getQuoteOfTheDay(_clientDateStr?: string): Promise<DailyQuote> {
  const { year, month, day, todayStr } = getIstNowParts(new Date());
  if (!globalForQuotes.__dailyQuoteByIstDate) {
    globalForQuotes.__dailyQuoteByIstDate = {};
  }

  const cache = globalForQuotes.__dailyQuoteByIstDate;
  const yesterdayStr = getPreviousDateStr(year, month, day);

  // Drop older entries beyond yesterday to keep memory bounded
  for (const key of Object.keys(cache)) {
    if (key !== todayStr && key !== yesterdayStr) {
      delete cache[key];
    }
  }

  if (cache[todayStr]) {
    return cache[todayStr];
  }

  let yesterdayQuoteText = cache[yesterdayStr]?.text;
  let supabaseAdmin: ReturnType<typeof getSupabaseAdminClient> | null = null;

  try {
    supabaseAdmin = getSupabaseAdminClient();
    const { data: rows } = await supabaseAdmin
      .from('activity_logs')
      .select('details')
      .eq('action', DAILY_THOUGHT_ACTION)
      .order('created_at', { ascending: false })
      .limit(2);

    if (Array.isArray(rows)) {
      for (const row of rows) {
        const d = row?.details as Partial<DailyQuote> | null;
        if (!d?.dateStr || !d?.text) continue;
        if (d.dateStr === todayStr) {
          const stored: DailyQuote = {
            text: String(d.text),
            author: String(d.author || ''),
            dateStr: todayStr,
          };
          cache[todayStr] = stored;
          return stored;
        }
        if (d.dateStr === yesterdayStr && !yesterdayQuoteText) {
          yesterdayQuoteText = String(d.text);
        }
      }
    }
  } catch (err) {
    console.error('Error reading persisted daily quote:', err);
  }

  let resolvedQuote: DailyQuote | null = null;

  try {
    const res = await fetch('https://zenquotes.io/api/today', {
      cache: 'no-store',
      signal: AbortSignal.timeout(3500),
    });

    if (res.ok) {
      const data = await res.json();
      const first = Array.isArray(data) ? data[0] : null;
      const text = typeof first?.q === 'string' ? first.q.trim() : '';
      const author = typeof first?.a === 'string' ? first.a.trim() : '';
      const apiDate = typeof first?.date === 'string' ? first.date.trim().slice(0, 10) : '';

      const isRateLimited =
        text.toLowerCase().includes('too many requests') ||
        author.toLowerCase().includes('zenquotes');
      const isValidDate = !apiDate || apiDate === todayStr;
      const isDifferentFromYesterday = !yesterdayQuoteText || text !== yesterdayQuoteText;

      if (text && author && !isRateLimited && isValidDate && isDifferentFromYesterday) {
        resolvedQuote = { text, author, dateStr: todayStr };
      }
    }
  } catch (err) {
    console.error('Error fetching quote of the day:', err);
  }

  if (!resolvedQuote) {
    resolvedQuote = getCuratedQuoteForDate(year, month, day, todayStr, yesterdayQuoteText);
  }

  cache[todayStr] = resolvedQuote;

  if (supabaseAdmin) {
    try {
      await supabaseAdmin.from('activity_logs').insert({
        action: DAILY_THOUGHT_ACTION,
        details: resolvedQuote,
      });
    } catch {
      // Non-fatal if persistence insert fails
    }
  }

  return resolvedQuote;
}
