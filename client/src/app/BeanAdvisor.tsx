import { useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useLang } from '../i18n';
import type { Coffee } from '../types';

// A tiny, fully rule-based "advisor" for coffee newcomers - deliberately
// NOT an LLM chatbot: it only ever recommends real, currently-sellable
// beans from the live catalog by matching two click-only questions
// (roast, flavor) against each coffee's own roast/notes fields, so it can
// never hallucinate a bean that doesn't exist or is out of stock. Chat
// bubbles are just presentation - the "conversation" has no free text
// input at all, only tap targets, by design (simple and newcomer-proof).

const ANY = '__any__';
const ROAST_ORDER = ['淺焙', '中焙', '中深焙', '深焙'];
const MAX_FLAVOR_OPTIONS = 5;
const MAX_RESULTS = 3;

function roastOptionsFrom(coffees: Coffee[]): string[] {
  const present = new Set(coffees.map(c => c.roast).filter(Boolean));
  const ordered = ROAST_ORDER.filter(r => present.has(r));
  // A roast label that doesn't match the familiar progression (an unusual
  // admin-typed value) still gets offered, just appended after the ones
  // customers would expect to see in order.
  const rest = [...present].filter(r => !ROAST_ORDER.includes(r));
  return [...ordered, ...rest];
}

function flavorOptionsFrom(coffees: Coffee[]): string[] {
  const counts = new Map<string, number>();
  for (const c of coffees) for (const n of c.notes) counts.set(n, (counts.get(n) ?? 0) + 1);
  // Most-common tags first - these are the flavors customers are actually
  // likely to find on sale right now, not an arbitrary fixed list that
  // might not match anything in the current catalog.
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, MAX_FLAVOR_OPTIONS).map(([tag]) => tag);
}

// Roast match and flavor match are weighted above the rating tiebreaker so
// an actual preference match always outranks a merely well-rated bean;
// the rating term (score is roughly 0-100) only ever nudges ties, never
// overrides a real match/mismatch.
function scoreCoffee(c: Coffee, roast: string, flavor: string): number {
  let s = 0;
  if (roast !== ANY && c.roast === roast) s += 3;
  if (flavor !== ANY && c.notes.includes(flavor)) s += 3;
  s += (c.score ?? 0) / 100;
  return s;
}

function BotBubble({ children }: { children: ReactNode }) {
  return (
    <div style={{
      alignSelf: 'flex-start', maxWidth: '88%', background: '#fff', border: '1px solid #e9e2d3',
      borderRadius: '4px 14px 14px 14px', padding: '10px 14px', font: "500 13px/1.5 'Iansui'", color: '#1a1714',
    }}>
      {children}
    </div>
  );
}

function UserBubble({ children }: { children: ReactNode }) {
  return (
    <div style={{
      alignSelf: 'flex-end', maxWidth: '88%', background: '#1a1714', color: '#faf8f3',
      borderRadius: '14px 4px 14px 14px', padding: '10px 14px', font: "600 13px 'Iansui'",
    }}>
      {children}
    </div>
  );
}

function OptionRow({ options, labelFor, onPick }: { options: string[]; labelFor: (o: string) => string; onPick: (o: string) => void }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignSelf: 'flex-start' }}>
      {options.map(o => (
        <div
          key={o}
          onClick={() => onPick(o)}
          className="press"
          style={{ cursor: 'pointer', padding: '9px 14px', borderRadius: 18, background: '#fff', border: '1px solid #e4ddcd', font: "600 13px 'Iansui'", color: '#4a3c2e' }}
        >
          {labelFor(o)}
        </div>
      ))}
    </div>
  );
}

export function BeanAdvisor({ coffees }: { coffees: Coffee[] | null }) {
  const navigate = useNavigate();
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const [roast, setRoast] = useState<string | null>(null);
  const [flavor, setFlavor] = useState<string | null>(null);

  // Only ever recommends beans actually for sale right now - a drip-only
  // coffee on the menu isn't something a "which bag should I buy" advisor
  // should suggest.
  const candidates = useMemo(() => (coffees ?? []).filter(c => c.sellsBeans), [coffees]);
  const roastOptions = useMemo(() => roastOptionsFrom(candidates), [candidates]);
  const flavorOptions = useMemo(() => flavorOptionsFrom(candidates), [candidates]);

  const recommendations = useMemo(() => {
    if (roast === null || flavor === null) return [];
    return [...candidates]
      .map(c => ({ c, s: scoreCoffee(c, roast, flavor) }))
      .sort((a, b) => b.s - a.s)
      .slice(0, MAX_RESULTS)
      .map(x => x.c);
  }, [candidates, roast, flavor]);

  const restart = () => { setRoast(null); setFlavor(null); };

  // Nothing worth asking about if the shop has no beans on sale at all.
  if (candidates.length === 0) return null;

  return (
    <>
      {/* Portaled to document.body (not just left as a plain child) - every
          screen's root div carries a "screen-in" entrance animation that
          touches `transform`, and because its fill-mode is "both" the
          browser treats that div as a permanent containing block for any
          position:fixed descendant, even once the animation has long
          finished (the computed transform settles to an identity matrix,
          not the "none" keyword). Left un-portaled, this button would be
          fixed to the scrolling page content instead of the viewport -
          scrolling away instead of floating in place. */}
      {!open && createPortal(
        <div
          onClick={() => setOpen(true)}
          className="press"
          title={t('beanAdvisor.openTitle')}
          style={{
            position: 'fixed', right: 20, bottom: 24, zIndex: 40,
            width: 56, height: 56, borderRadius: '50%', background: '#fff',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 10px 24px -8px rgba(30,22,16,.5)', cursor: 'pointer', overflow: 'hidden',
          }}
        >
          {/* Same onebox cat photo as the cover screen's tap-to-enter mascot
              (see CoverScreen.tsx) - same multiply blend against a white
              backing so it reads cleanly rather than showing a hard photo
              edge inside a small circle. */}
          <img
            src="/assets/cat-box.jpg"
            alt={t('beanAdvisor.openTitle')}
            style={{ width: 46, height: 46, objectFit: 'contain', mixBlendMode: 'multiply' }}
          />
        </div>,
        document.body,
      )}

      {open && createPortal(
        <div className="mobile-shell mobile-shell-wide" style={{ position: 'fixed', inset: 0, margin: '0 auto', zIndex: 50, overflow: 'hidden' }}>
          <div onClick={() => setOpen(false)} style={{ position: 'absolute', inset: 0, background: 'rgba(26,23,20,.5)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)' }} />
          <div className="rise" style={{
            position: 'absolute', left: 20, right: 20, top: 60, bottom: 24, background: '#faf8f3', borderRadius: 22,
            padding: '20px 18px 16px', boxShadow: '0 30px 60px -20px rgba(30,22,16,.5)',
            display: 'flex', flexDirection: 'column',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flex: 'none' }}>
              <div style={{ font: "700 10px 'Space Mono'", letterSpacing: 2, color: '#c98a2e' }}>{t('beanAdvisor.eyebrow')}</div>
              <div
                onClick={() => setOpen(false)}
                className="press"
                style={{ cursor: 'pointer', width: 28, height: 28, borderRadius: '50%', background: '#f1ece2', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#8a7a68' }}
              >
                ✕
              </div>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <BotBubble>{t('beanAdvisor.intro')}</BotBubble>

              <BotBubble>{t('beanAdvisor.roastQuestion')}</BotBubble>
              {roast === null ? (
                <OptionRow
                  options={[...roastOptions, ANY]}
                  labelFor={r => (r === ANY ? t('beanAdvisor.anyRoast') : r)}
                  onPick={setRoast}
                />
              ) : (
                <UserBubble>{roast === ANY ? t('beanAdvisor.anyRoast') : roast}</UserBubble>
              )}

              {roast !== null && (
                <>
                  <BotBubble>{t('beanAdvisor.flavorQuestion')}</BotBubble>
                  {flavor === null ? (
                    <OptionRow
                      options={[...flavorOptions, ANY]}
                      labelFor={f => (f === ANY ? t('beanAdvisor.anyFlavor') : f)}
                      onPick={setFlavor}
                    />
                  ) : (
                    <UserBubble>{flavor === ANY ? t('beanAdvisor.anyFlavor') : flavor}</UserBubble>
                  )}
                </>
              )}

              {roast !== null && flavor !== null && (
                <>
                  <BotBubble>{t('beanAdvisor.resultIntro')}</BotBubble>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {recommendations.map(c => (
                      <div
                        key={c.id}
                        onClick={() => { setOpen(false); navigate(`/coffee/${c.id}?mode=beans`); }}
                        className="press"
                        style={{ cursor: 'pointer', display: 'flex', gap: 12, alignItems: 'center', background: '#fff', border: '1px solid #e9e2d3', borderRadius: 14, padding: 12 }}
                      >
                        <div style={{ width: 40, height: 40, borderRadius: 10, flex: 'none', background: c.color }} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ font: "600 14px 'Iansui'", color: '#1a1714' }}>{c.name}</div>
                          <div style={{ font: "400 11px 'Iansui'", color: '#9a8a76', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {c.roast}{c.notes.length ? ` · ${c.notes.slice(0, 3).join('、')}` : ''}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div
                    onClick={restart}
                    className="press"
                    style={{ cursor: 'pointer', textAlign: 'center', padding: 12, borderRadius: 12, background: '#f1ece2', color: '#4a3c2e', font: "600 13px 'Iansui'" }}
                  >
                    {t('beanAdvisor.restart')}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
