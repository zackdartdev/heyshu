import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Plus, Search, Trash2, Sparkles } from 'lucide-react';
import { MemoryItem } from '../types';

interface MemoryGraphProps {
  memories: MemoryItem[];
  userName: string;
  accentColor: string;
  onAddMemory: (text: string, category: string) => void;
  onDeleteMemory: (id: string) => void;
}

const CATEGORY_COLORS: Record<string, string> = {
  setup: '#38BDF8',
  ferramentas: '#A78BFA',
  shu: '#34D399',
  rotina: '#FBBF24',
  pessoas: '#FB7185',
  projetos: '#60A5FA',
  geral: '#94A3B8',
};

export const MemoryGraph: React.FC<MemoryGraphProps> = ({
  memories,
  userName,
  accentColor,
  onAddMemory,
  onDeleteMemory,
}) => {
  const [query, setQuery] = useState('');
  const [newText, setNewText] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (!query.trim()) return memories;
    const q = query.toLowerCase();
    return memories.filter((m) => m.text.toLowerCase().includes(q) || m.category.toLowerCase().includes(q));
  }, [memories, query]);

  // Deterministic radial Obsidian-style layout
  const graph = useMemo(() => {
    const cx = 290;
    const cy = 135;
    const categories = Array.from(new Set(filtered.map((m) => m.category || 'geral')));

    const catNodes = categories.map((cat, idx) => {
      const angle = (idx / Math.max(1, categories.length)) * Math.PI * 2 - Math.PI / 2;
      return {
        id: `cat_${cat}`,
        label: cat,
        x: cx + Math.cos(angle) * 86,
        y: cy + Math.sin(angle) * 60,
        color: CATEGORY_COLORS[cat] || accentColor,
        angle,
      };
    });

    const memNodes = filtered.map((m, idx) => {
      const catNode = catNodes.find((c) => c.label === (m.category || 'geral')) || {
        x: cx,
        y: cy,
        angle: idx,
        color: accentColor,
      };
      const siblings = filtered.filter((x) => (x.category || 'geral') === (m.category || 'geral'));
      const sibIndex = siblings.findIndex((x) => x.id === m.id);
      const spread = (sibIndex - (siblings.length - 1) / 2) * 0.58;
      const a = catNode.angle + spread;
      const dist = 62 + (sibIndex % 2) * 18;
      return {
        ...m,
        parentX: catNode.x,
        parentY: catNode.y,
        x: Math.max(46, Math.min(534, catNode.x + Math.cos(a) * dist)),
        y: Math.max(26, Math.min(242, catNode.y + Math.sin(a) * dist * 0.72)),
        color: catNode.color,
      };
    });

    return { cx, cy, catNodes, memNodes };
  }, [filtered, accentColor]);

  const selectedMem = memories.find((m) => m.id === selectedId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newText.trim()) return;
    const lower = newText.toLowerCase();
    const cat = /notion|app|pc|ferramenta|codigo|vs code/i.test(lower)
      ? 'ferramentas'
      : /projeto|trabalho|meta|entrega/i.test(lower)
      ? 'projetos'
      : /amigo|familia|namorad|pessoa|equipe/i.test(lower)
      ? 'pessoas'
      : 'rotina';
    onAddMemory(newText.trim(), cat);
    setNewText('');
  };

  return (
    <div className="flex flex-col h-full gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-emerald-400" />
          <span className="text-sm font-semibold text-white">Memória da Shu</span>
          <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/8 text-white/60">
            {memories.length} conexões
          </span>
        </div>
        <div className="relative w-44">
          <Search className="w-3.5 h-3.5 text-white/40 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Procurar memória..."
            className="w-full bg-white/6 border border-white/10 rounded-lg pl-8 pr-2.5 py-1 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-cyan-400/50"
          />
        </div>
      </div>

      {/* Obsidian-style Force/Radial Knowledge Graph */}
      <div className="relative flex-1 rounded-2xl bg-[var(--shu-surface1)] border border-white/8 overflow-hidden min-h-[220px]">
        <svg viewBox="0 0 580 270" className="w-full h-full">
          {/* Center -> Category Edges */}
          {graph.catNodes.map((c) => (
            <line
              key={`edge_${c.id}`}
              x1={graph.cx}
              y1={graph.cy}
              x2={c.x}
              y2={c.y}
              stroke={c.color}
              strokeOpacity="0.28"
              strokeWidth="1.4"
            />
          ))}

          {/* Category -> Memory Edges */}
          {graph.memNodes.map((m) => (
            <line
              key={`medge_${m.id}`}
              x1={m.parentX}
              y1={m.parentY}
              x2={m.x}
              y2={m.y}
              stroke={m.color}
              strokeOpacity={selectedId === m.id ? '0.85' : '0.26'}
              strokeWidth={selectedId === m.id ? '2' : '1.1'}
            />
          ))}

          {/* Root User Node */}
          <g>
            <circle cx={graph.cx} cy={graph.cy} r="22" fill={accentColor} fillOpacity="0.16" />
            <circle cx={graph.cx} cy={graph.cy} r="10" fill={accentColor} />
            <text
              x={graph.cx}
              y={graph.cy + 24}
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="10.5"
              fontWeight="600"
            >
              {userName}
            </text>
          </g>

          {/* Category Nodes */}
          {graph.catNodes.map((c) => (
            <g key={c.id}>
              <circle cx={c.x} cy={c.y} r="7" fill={c.color} fillOpacity="0.85" />
              <text
                x={c.x}
                y={c.y - 11}
                textAnchor="middle"
                fill="rgba(255,255,255,0.68)"
                fontSize="9.5"
                fontWeight="500"
              >
                {c.label}
              </text>
            </g>
          ))}

          {/* Memory Leaf Nodes */}
          {graph.memNodes.map((m) => {
            const isSel = selectedId === m.id;
            return (
              <motion.g
                key={m.id}
                className="cursor-pointer"
                onClick={() => setSelectedId(isSel ? null : m.id)}
                whileHover={{ scale: 1.08 }}
                style={{ originX: `${m.x}px`, originY: `${m.y}px` }}
              >
                <circle
                  cx={m.x}
                  cy={m.y}
                  r={isSel ? 8 : 5.5}
                  fill={isSel ? '#FFFFFF' : m.color}
                  stroke={m.color}
                  strokeWidth={isSel ? 2.5 : 1}
                />
                <text
                  x={m.x}
                  y={m.y + 15}
                  textAnchor="middle"
                  fill={isSel ? '#FFFFFF' : 'rgba(255,255,255,0.58)'}
                  fontSize="8.8"
                >
                  {m.text.length > 26 ? `${m.text.slice(0, 25)}…` : m.text}
                </text>
              </motion.g>
            );
          })}
        </svg>

        {selectedMem && (
          <div className="absolute bottom-2.5 left-2.5 right-2.5 bg-black/85 backdrop-blur-md border border-white/15 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[10px] uppercase tracking-wider text-cyan-400 font-semibold">
                {selectedMem.category}
              </span>
              <p className="text-xs text-white truncate">{selectedMem.text}</p>
            </div>
            <button
              onClick={() => {
                onDeleteMemory(selectedMem.id);
                setSelectedId(null);
              }}
              className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-400 transition-colors cursor-pointer"
              title="Esquecer memória"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Quick Remember Input */}
      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          value={newText}
          onChange={(e) => setNewText(e.target.value)}
          placeholder="Guardar algo importante (ex: minha meta desse mês é...)"
          className="flex-1 bg-white/6 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-cyan-400/50"
        />
        <button
          type="submit"
          className="px-3 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/30 text-cyan-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Guardar
        </button>
      </form>
    </div>
  );
};
