import React, { useEffect, useMemo, useRef, useState } from "react";

// Clicker Supremo — Single-file React component
// Foco: progressão clara, upgrades variados, prestígio, salvamento automático e offline progress
// Controles: clique no grande botão/tecla Espaço; setas para navegar na loja; Enter compra
// UI: Tailwind-friendly classes; sem dependências

export default function ClickerSupremo() {
  // ---------- helpers ----------
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fmt = (n) => {
    if (n < 1000) return n.toFixed(0);
    const units = ["K","M","B","T","Qa","Qi","Sx","Sp","Oc","No","De"];
    let u = -1; let x = n;
    while (x >= 1000 && u < units.length-1) { x/=1000; u++; }
    return x.toFixed(2)+units[u];
  };

  // ---------- persistent state ----------
  const [state, setState] = useState(() => {
    const saved = localStorage.getItem("clicker_supremo_save_v1");
    if (saved) return JSON.parse(saved);
    return {
      money: 0,
      totalClicks: 0,
      clickPower: 1,
      critChance: 0.05,
      critMult: 3,
      cps: 0, // ganho por segundo (auto)
      mult: 1, // multiplicador global
      gems: 0, // moeda de prestígio
      prestigeCount: 0,
      lastSave: Date.now(),
      lastTick: Date.now(),
      settings: { sfx: true },
      inv: {
        autoclick: 0,
        factory: 0,
        lab: 0,
      },
      achievements: {},
    };
  });

  // audio (micro sfx)
  const audioRef = useRef(null);
  const initAudio = () => { if (!audioRef.current) audioRef.current = new (window.AudioContext || window.webkitAudioContext)(); };
  const sfx = (f=880, t=0.04) => { const ac = audioRef.current; if (!ac || !state.settings.sfx) return; const now = ac.currentTime; const o = ac.createOscillator(); const g = ac.createGain(); o.type='triangle'; o.frequency.setValueAtTime(f, now); g.gain.setValueAtTime(0.001, now); g.gain.exponentialRampToValueAtTime(0.3, now+0.005); g.gain.exponentialRampToValueAtTime(0.001, now+t); o.connect(g).connect(ac.destination); o.start(now); o.stop(now+t+0.01); };

  // ---------- derived data ----------
  const shop = useMemo(() => ([
    { id: 'click1', name: '+1 Poder de Clique', type: 'click', base: 10, grow: 1.25, effect: 1 },
    { id: 'crit1', name: '+2% Chance Crítica', type: 'crit', base: 50, grow: 1.35, effect: 0.02 },
    { id: 'multi1', name: 'x1.25 Multiplicador', type: 'mult', base: 200, grow: 1.6, effect: 1.25 },
    { id: 'auto1', name: 'Autoclicker', type: 'auto', base: 25, grow: 1.22, effect: 0.2 },
    { id: 'factory', name: 'Fábrica', type: 'auto', base: 250, grow: 1.25, effect: 2 },
    { id: 'lab', name: 'Laboratório', type: 'auto', base: 2000, grow: 1.28, effect: 12 },
  ]), []);

  // track quantities purchased
  const [owned, setOwned] = useState({ click1:0, crit1:0, multi1:0, auto1:0, factory:0, lab:0 });
  const [selected, setSelected] = useState(0); // cursor na loja
  const [floating, setFloating] = useState([]); // texto de dano flutuante

  // ---------- keyboard shortcuts ----------
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === ' ') { e.preventDefault(); handleClick(); initAudio(); }
      if (e.key === 'ArrowDown') setSelected((i)=> clamp(i+1, 0, shop.length-1));
      if (e.key === 'ArrowUp') setSelected((i)=> clamp(i-1, 0, shop.length-1));
      if (e.key === 'Enter') buy(shop[selected]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shop, selected, state]);

  // ---------- offline progress ----------
  useEffect(() => {
    const now = Date.now();
    const delta = Math.max(0, (now - state.lastTick) / 1000);
    if (delta > 2) {
      const gained = state.cps * delta * state.mult;
      setState((s)=> ({ ...s, money: s.money + gained, lastTick: now }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- autosave + passive tick ----------
  useEffect(() => {
    const t = setInterval(() => {
      setState((s)=>{
        const now = Date.now();
        const dt = Math.min(1, (now - s.lastTick)/1000);
        const pass = s.cps * dt * s.mult;
        const ns = { ...s, money: s.money + pass, lastTick: now };
        localStorage.setItem('clicker_supremo_save_v1', JSON.stringify(ns));
        return ns;
      });
    }, 250);
    return () => clearInterval(t);
  }, []);

  // ---------- click handler ----------
  const handleClick = () => {
    // crit roll
    const crit = Math.random() < state.critChance;
    const gainBase = state.clickPower * state.mult * (crit ? state.critMult : 1);
    const gain = gainBase;
    const x = gain;
    setState((s)=> ({ ...s, money: s.money + x, totalClicks: s.totalClicks + 1 }));
    sfx(crit ? 1400 : 900, 0.05);
    // floating text
    const id = Math.random().toString(36).slice(2);
    setFloating((f)=> [...f, { id, x: Math.random()*260-130, y: 0, life: 1.2, text: crit? `CRIT +${fmt(gain)}` : `+${fmt(gain)}` }]);
    setTimeout(()=> setFloating((f)=> f.filter(t=> t.id!==id)), 1200);

    // achievements
    unlockIf('click_10', state.totalClicks+1 >= 10, '10 cliques!');
    unlockIf('click_100', state.totalClicks+1 >= 100, '100 cliques!');
    unlockIf('money_1k', state.money + x >= 1000, 'Primeiro K!');
  };

  const unlockIf = (key, cond, label) => {
    if (!cond) return;
    setState((s)=> ({ ...s, achievements: { ...s.achievements, [key]: true } }));
  };

  // ---------- buy / costs ----------
  const costOf = (item) => {
    const n = owned[item.id];
    return item.base * Math.pow(item.grow, n);
  };

  const buy = (item) => {
    if (!item) return;
    const price = costOf(item);
    if (state.money < price) return;
    setOwned((o)=> ({ ...o, [item.id]: o[item.id] + 1 }));
    if (item.type === 'click') setState((s)=> ({ ...s, money: s.money - price, clickPower: s.clickPower + item.effect }));
    if (item.type === 'crit') setState((s)=> ({ ...s, money: s.money - price, critChance: clamp(s.critChance + item.effect, 0, 0.5) }));
    if (item.type === 'mult') setState((s)=> ({ ...s, money: s.money - price, mult: s.mult * item.effect }));
    if (item.type === 'auto') setState((s)=> ({ ...s, money: s.money - price, cps: s.cps + item.effect }));
    sfx(600, 0.06);
  };

  // ---------- prestige ----------
  const prestigeGain = useMemo(() => {
    // converte parte do patrimônio em gemas: ~sqrt(money/1e5)
    return Math.floor(Math.sqrt(Math.max(0, state.money) / 100000));
  }, [state.money]);

  const doPrestige = () => {
    if (prestigeGain <= 0) return;
    const extraMult = 1 + prestigeGain * 0.2; // cada gema dá +20% permanente
    setState((s)=> ({
      money: 0,
      totalClicks: 0,
      clickPower: 1,
      critChance: 0.05,
      critMult: 3,
      cps: 0,
      mult: s.mult * extraMult,
      gems: s.gems + prestigeGain,
      prestigeCount: s.prestigeCount + 1,
      lastSave: Date.now(),
      lastTick: Date.now(),
      settings: s.settings,
      inv: { autoclick:0, factory:0, lab:0 },
      achievements: s.achievements,
    }));
    setOwned({ click1:0, crit1:0, multi1:0, auto1:0, factory:0, lab:0 });
    sfx(300, 0.2);
  };

  // ---------- UI bits ----------
  const canBuy = (item) => state.money >= costOf(item);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 to-zinc-900 text-white">
      <div className="max-w-5xl mx-auto p-6">
        <header className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-2xl font-bold">Clicker Supremo</h1>
            <p className="text-sm text-slate-300">Clique para gerar moedas, compre upgrades, faça prestígio e evolua mais rápido.</p>
          </div>
          <div className="text-right">
            <div className="text-sm text-slate-300">Dinheiro</div>
            <div className="text-3xl font-extrabold tabular-nums">{fmt(state.money)}</div>
            <div className="text-xs text-slate-400">+{fmt(state.cps * state.mult)}/s</div>
          </div>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Coluna 1: Botão principal */}
          <div className="md:col-span-2 bg-white/5 rounded-2xl p-6 relative overflow-hidden">
            <div className="absolute inset-0 pointer-events-none opacity-20"
                 style={{ background: 'radial-gradient(circle at 50% 0%, rgba(59,130,246,0.3), transparent 60%)' }} />
            <div className="relative z-10 flex flex-col items-center">
              <button
                className="select-none active:scale-95 transition-transform shadow-2xl rounded-full w-64 h-64 bg-gradient-to-b from-blue-500 to-indigo-600 border-8 border-blue-300/30 flex items-center justify-center text-4xl font-extrabold"
                onMouseDown={() => { initAudio(); handleClick(); }}
              >
                CLIQUE!
              </button>
              <div className="mt-4 grid grid-cols-3 gap-3 text-center text-xs text-slate-300">
                <div>Power: <span className="text-white font-semibold">{fmt(state.clickPower)}</span></div>
                <div>Crit: <span className="text-white font-semibold">{Math.round(state.critChance*100)}%</span></div>
                <div>Mult: <span className="text-white font-semibold">x{state.mult.toFixed(2)}</span></div>
              </div>

              {/* floating texts */}
              <div className="relative w-64 h-32 mt-2 overflow-visible">
                {floating.map(f => (
                  <span key={f.id} className="absolute left-1/2 -translate-x-1/2 text-sm font-bold"
                        style={{ transform: `translate(-50%, -${f.life*60}px)`, opacity: clamp(f.life, 0, 1) }}>
                    {f.text}
                  </span>
                ))}
              </div>

              <div className="mt-4 text-xs text-slate-400">Dica: pressione <kbd className="px-1.5 py-0.5 bg-white/10 rounded">Espaço</kbd> para clicar; ↑↓/Enter para comprar.</div>
            </div>
          </div>

          {/* Coluna 2: Loja */}
          <div className="bg-white/5 rounded-2xl p-4">
            <h2 className="text-lg font-semibold mb-2">Loja de Upgrades</h2>
            <ul className="flex flex-col gap-2 max-h-96 overflow-auto pr-2">
              {shop.map((it, idx) => {
                const price = costOf(it);
                const affordable = canBuy(it);
                const sel = idx === selected;
                return (
                  <li key={it.id}
                      className={`rounded-xl p-3 border ${sel? 'border-blue-400 bg-blue-400/10' : 'border-white/10'} ${affordable? 'hover:bg-white/10 cursor-pointer' : 'opacity-60'} transition`}
                      onClick={() => setSelected(idx)}
                      onDoubleClick={() => buy(it)}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-semibold">{it.name}</div>
                        <div className="text-xs text-slate-400">Preço: {fmt(price)}</div>
                      </div>
                      <div className="text-right">
                        <button className={`px-3 py-1.5 rounded-md text-sm ${affordable? 'bg-emerald-500 text-emerald-950' : 'bg-white/10 text-white/80'}`} onClick={() => buy(it)}>
                          Comprar
                        </button>
                        <div className="text-[10px] text-slate-400 mt-1">Possui: {owned[it.id] || 0}</div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
          {/* Stats */}
          <div className="bg-white/5 rounded-2xl p-4">
            <h3 className="font-semibold mb-2">Estatísticas</h3>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
              <div className="text-slate-400">Cliques</div><div className="text-right">{state.totalClicks}</div>
              <div className="text-slate-400">Gemas</div><div className="text-right">{state.gems}</div>
              <div className="text-slate-400">Prestígios</div><div className="text-right">{state.prestigeCount}</div>
              <div className="text-slate-400">CPS</div><div className="text-right">{fmt(state.cps*state.mult)}</div>
            </div>
            <div className="mt-3 flex items-center gap-2 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={state.settings.sfx} onChange={(e)=> setState(s=> ({...s, settings:{...s.settings, sfx:e.target.checked}}))}/> SFX</label>
              <button className="ml-auto px-3 py-1.5 rounded bg-white/10" onClick={()=>{ localStorage.removeItem('clicker_supremo_save_v1'); window.location.reload(); }}>Zerar Jogo</button>
            </div>
          </div>

          {/* Achievements */}
          <div className="bg-white/5 rounded-2xl p-4">
            <h3 className="font-semibold mb-2">Conquistas</h3>
            <ul className="text-sm grid grid-cols-1 gap-1">
              {[
                {id:'click_10', name:'10 cliques'},
                {id:'click_100', name:'100 cliques'},
                {id:'money_1k', name:'Primeiro 1K'},
              ].map(a => (
                <li key={a.id} className={`px-3 py-2 rounded border ${state.achievements[a.id] ? 'border-emerald-400 bg-emerald-400/10' : 'border-white/10 bg-white/5'}`}>
                  {a.name} {state.achievements[a.id] ? '✔' : ''}
                </li>
              ))}
            </ul>
          </div>

          {/* Prestige */}
          <div className="bg-white/5 rounded-2xl p-4">
            <h3 className="font-semibold mb-2">Prestígio</h3>
            <p className="text-sm text-slate-300">Reinicia o progresso por <span className="font-semibold">Gemas</span> que aumentam permanentemente o multiplicador.</p>
            <div className="mt-2 text-sm">Gemas ao prestigiar agora: <span className="font-semibold">{prestigeGain}</span></div>
            <button className={`mt-3 px-3 py-2 rounded-md ${prestigeGain>0? 'bg-fuchsia-500 text-fuchsia-950' : 'bg-white/10 text-white/70 cursor-not-allowed'}`} disabled={prestigeGain<=0} onClick={doPrestige}>Fazer Prestígio</button>
            <div className="text-xs text-slate-400 mt-2">Regra: 1 gema ≈ √(dinheiro / 100k). Cada gema concede +20% multiplicador permanente.</div>
          </div>
        </div>

        <footer className="mt-6 text-xs text-slate-400">Dica: jogue alguns minutos, prestigie e repita. O progresso offline está ativo.</footer>
      </div>
    </div>
  );
}
