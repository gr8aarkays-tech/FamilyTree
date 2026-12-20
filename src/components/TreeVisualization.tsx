import { useEffect, useRef, useState, useCallback, useMemo, type WheelEvent, type MouseEvent, type TouchEvent } from 'react';
import type { Person, Relationship } from '../types';
import { useTranslation } from '../i18n';
import { getRelationMeta } from '../services/relationshipEngine';
import { computeTreeLayout, NODE_W, NODE_H } from '../services/treeLayout';
import type { LayoutNode } from '../services/treeLayout';
import { useSettings } from '../contexts/SettingsContext';
import { svgElementToPng, downloadDataUrl, pngDataUrlToPdf } from '../services/treeExport';

/* ─── Gender icon helpers ────────────────────────────────────── */
/** SVG symbol for the gender icon embedded inside the avatar circle */
function GenderSymbol({ gender, cx, cy }: { gender: string; cx: number; cy: number }) {
  if (gender === 'male') {
    // ♂ Mars symbol
    return (
      <g transform={`translate(${cx}, ${cy})`}>
        <circle r={5.5} fill="none" stroke="white" strokeWidth={1.5} />
        <line x1={3.8} y1={-3.8} x2={7} y2={-7} stroke="white" strokeWidth={1.5} />
        <line x1={4.5} y1={-7} x2={7} y2={-7} stroke="white" strokeWidth={1.5} />
        <line x1={7} y1={-7} x2={7} y2={-4.5} stroke="white" strokeWidth={1.5} />
      </g>
    );
  }
  if (gender === 'female') {
    // ♀ Venus symbol
    return (
      <g transform={`translate(${cx}, ${cy})`}>
        <circle r={5.5} fill="none" stroke="white" strokeWidth={1.5} />
        <line x1={0} y1={5.5} x2={0} y2={9} stroke="white" strokeWidth={1.5} />
        <line x1={-3} y1={7} x2={3} y2={7} stroke="white" strokeWidth={1.5} />
      </g>
    );
  }
  // other / unknown
  return (
    <text x={cx} y={cy + 4} textAnchor="middle" fill="white" fontSize={10} fontWeight="bold">?</text>
  );
}

/* ─── Types ──────────────────────────────────────────────────── */
interface TreeVisualizationProps {
  persons: Person[];
  relationships: Relationship[];
  anchorPersonId?: string;
  selectedPersonId?: string;
  exportName?: string;
  onPersonClick: (personId: string) => void;
}

/* ─── Edge routing ──────────────────────────────────────────── */
/** Orthogonal connector from parent card to child card. Routes vertically when
 *  the two cards are mostly stacked, horizontally when they are side-by-side —
 *  so it works for the vertical, horizontal, radial and timeline layouts. */
function parentChildPath(a: LayoutNode, b: LayoutNode): string {
  const ax = a.x + NODE_W / 2;
  const ay = a.y + NODE_H / 2;
  const bx = b.x + NODE_W / 2;
  const by = b.y + NODE_H / 2;

  if (Math.abs(bx - ax) >= Math.abs(by - ay)) {
    const dir = bx >= ax ? 1 : -1;
    const x1 = ax + dir * (NODE_W / 2);
    const x2 = bx - dir * (NODE_W / 2);
    const midX = (x1 + x2) / 2;
    return `M ${x1} ${ay} L ${midX} ${ay} L ${midX} ${by} L ${x2} ${by}`;
  }
  const dir = by >= ay ? 1 : -1;
  const y1 = ay + dir * (NODE_H / 2);
  const y2 = by - dir * (NODE_H / 2);
  const midY = (y1 + y2) / 2;
  return `M ${ax} ${y1} L ${ax} ${midY} L ${bx} ${midY} L ${bx} ${y2}`;
}

/** Straight connector between the facing edges of two spouse cards. */
function spousePath(a: LayoutNode, b: LayoutNode): string {
  const ax = a.x + NODE_W / 2;
  const ay = a.y + NODE_H / 2;
  const bx = b.x + NODE_W / 2;
  const by = b.y + NODE_H / 2;

  if (Math.abs(bx - ax) >= Math.abs(by - ay)) {
    const dir = bx >= ax ? 1 : -1;
    return `M ${ax + dir * (NODE_W / 2)} ${ay} L ${bx - dir * (NODE_W / 2)} ${by}`;
  }
  const dir = by >= ay ? 1 : -1;
  return `M ${ax} ${ay + dir * (NODE_H / 2)} L ${bx} ${by - dir * (NODE_H / 2)}`;
}

/* ─── PersonCard (SVG group) ─────────────────────────────────── */
interface CardProps {
  node: LayoutNode;
  isAnchor: boolean;
  isSelected: boolean;
  gColor: string;
  relMeta: ReturnType<typeof getRelationMeta>;
  onClick: () => void;
}

function PersonCardGroup({ node, isAnchor, isSelected, gColor, relMeta, onClick }: CardProps) {
  const p = node.person;
  const opacity = p.isDeceased ? 0.55 : 1;
  const initials = `${p.firstName[0] ?? ''}${p.lastName[0] ?? ''}`.toUpperCase();

  // Card border: selected → blue; anchor → amber; otherwise relation color or gender color
  const cardStroke = isSelected
    ? '#3b82f6'
    : isAnchor
    ? '#f59e0b'
    : relMeta.badgeBorder || gColor;

  const cardStrokeW = isSelected || isAnchor ? 3 : 2;
  const avatarFill = relMeta.badgeBg || gColor;
  const avatarStroke = relMeta.badgeBorder || gColor;
  const textFill = relMeta.badgeText || gColor;

  const badgeLabel = relMeta.shortLabel.length > 16
    ? `${relMeta.shortLabel.slice(0, 15)}…`
    : relMeta.shortLabel;

  return (
    <g
      transform={`translate(${node.x}, ${node.y})`}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      style={{ cursor: 'pointer', opacity }}
      role="button"
      aria-label={`${p.firstName} ${p.lastName}`}
    >
      {/* ── Card shadow (fake with slightly offset rect) ─── */}
      <rect
        x={3} y={3}
        width={NODE_W} height={NODE_H}
        rx={12} ry={12}
        fill="rgba(0,0,0,0.08)"
      />

      {/* ── Card body ─── */}
      <rect
        width={NODE_W} height={NODE_H}
        rx={12} ry={12}
        fill="white"
        stroke={cardStroke}
        strokeWidth={cardStrokeW}
        filter={isSelected ? 'drop-shadow(0 0 8px #3b82f680)' : undefined}
      />

      {/* ── Top color bar ─── */}
      <clipPath id={`clip-top-${p.id}`}>
        <rect width={NODE_W} height={14} rx={12} />
      </clipPath>
      <rect
        width={NODE_W} height={14}
        clipPath={`url(#clip-top-${p.id})`}
        fill={cardStroke}
      />
      {/* fill out the bottom of the top bar (so it's rectangular, not rounded at bottom) */}
      <rect width={NODE_W} height={7} y={7} fill={cardStroke} />

      {/* ── Avatar circle ─── */}
      <circle
        cx={NODE_W / 2} cy={40}
        r={20}
        fill={avatarFill}
        opacity={0.75}
      />
      <circle
        cx={NODE_W / 2} cy={40}
        r={20}
        fill="none"
        stroke={avatarStroke}
        strokeWidth={1.8}
      />

      {/* ── Initials ─── */}
      <text
        x={NODE_W / 2} y={45}
        textAnchor="middle"
        fill={textFill}
        fontSize={13}
        fontWeight="700"
      >
        {initials}
      </text>

      {/* ── Gender symbol (bottom-right of avatar) ─── */}
      <GenderSymbol
        gender={p.gender}
        cx={NODE_W / 2 + 14}
        cy={54}
      />

      {/* ── Full name ─── */}
      <text
        x={NODE_W / 2} y={69}
        textAnchor="middle"
        fill="#1f2937"
        fontSize={10.5}
        fontWeight="600"
      >
        {`${p.firstName} ${p.lastName}`.length > 20
          ? `${p.firstName} ${p.lastName}`.slice(0, 19) + '…'
          : `${p.firstName} ${p.lastName}`}
      </text>

      {/* ── Relation badge ─── */}
      <g transform={`translate(${NODE_W / 2 - 56}, 76)`}>
        <rect
          width={112}
          height={17}
          rx={8.5}
          fill={relMeta.badgeBg || '#f3f4f6'}
          stroke={relMeta.badgeBorder || '#9ca3af'}
          strokeWidth={0.8}
        />
        <text x={9} y={12} fontSize={10}>{relMeta.icon}</text>
        <text
          x={23} y={12}
          fill={relMeta.badgeText || '#4b5563'}
          fontSize={8}
          fontWeight="600"
        >
          {badgeLabel}
        </text>
      </g>

      {/* ── Deceased cross ─── */}
      {p.isDeceased && (
        <text x={8} y={26} fill="#9ca3af" fontSize={12}>✝</text>
      )}

      {/* ── Anchor star badge ─── */}
      {isAnchor && (
        <>
          <circle cx={NODE_W - 13} cy={13} r={10} fill="#fbbf24" stroke="#d97706" strokeWidth={1} />
          <text x={NODE_W - 13} y={17} textAnchor="middle" fill="#78350f" fontSize={9} fontWeight="bold">⭐</text>
        </>
      )}

      {/* ── Gender icon badge (top-left corner, small pill) ─── */}
      <circle
        cx={14} cy={13}
        r={8}
        fill={p.gender === 'male' ? '#3b82f6' : p.gender === 'female' ? '#ec4899' : '#6b7280'}
        opacity={0.9}
      />
      {p.gender === 'male' && (
        <text x={14} y={17} textAnchor="middle" fill="white" fontSize={9} fontWeight="bold">♂</text>
      )}
      {p.gender === 'female' && (
        <text x={14} y={17} textAnchor="middle" fill="white" fontSize={9} fontWeight="bold">♀</text>
      )}
      {p.gender === 'other' && (
        <text x={14} y={17} textAnchor="middle" fill="white" fontSize={8} fontWeight="bold">⚧</text>
      )}
    </g>
  );
}

/* ─── Main component ──────────────────────────────────────────── */
export function TreeVisualization({
  persons,
  relationships,
  anchorPersonId,
  selectedPersonId,
  exportName,
  onPersonClick,
}: TreeVisualizationProps) {
  const { settings } = useSettings();
  const { t } = useTranslation();
  const svgRef = useRef<SVGSVGElement>(null);
  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 1 });
  const [isPanning, setIsPanning] = useState(false);
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const fitKey = useRef('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const panStart = useRef({ x: 0, y: 0, tx: 0, ty: 0 });

  const { nodes, couples } = useMemo(
    () => computeTreeLayout(settings.treeViewMode, anchorPersonId, persons, relationships),
    [settings.treeViewMode, anchorPersonId, persons, relationships]
  );

  /* Bounding box of all laid-out content (in untransformed coordinates) */
  const contentBox = useMemo(() => {
    if (nodes.length === 0) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + NODE_W);
      maxY = Math.max(maxY, n.y + NODE_H);
    }
    for (const c of couples) {
      minX = Math.min(minX, c.x);
      minY = Math.min(minY, c.y);
      maxX = Math.max(maxX, c.x + c.width);
      maxY = Math.max(maxY, c.y + c.height);
    }
    return { minX, minY, maxX, maxY };
  }, [nodes, couples]);

  /* Track the canvas size so the tree can be centred in the visible area */
  useEffect(() => {
    if (!container) return;
    const update = () => setSize({ w: container.clientWidth, h: container.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(container);
    return () => ro.disconnect();
  }, [container]);

  /** Scale + translate that centres all content inside the canvas. */
  const computeFit = useCallback(() => {
    if (!contentBox || size.w === 0 || size.h === 0) return null;
    const PAD = 40;
    const cw = contentBox.maxX - contentBox.minX;
    const ch = contentBox.maxY - contentBox.minY;
    const scale = Math.max(0.05, Math.min(1, (size.w - PAD * 2) / cw, (size.h - PAD * 2) / ch));
    return {
      scale,
      x: size.w / 2 - ((contentBox.minX + contentBox.maxX) / 2) * scale,
      y: size.h / 2 - ((contentBox.minY + contentBox.maxY) / 2) * scale,
    };
  }, [contentBox, size]);

  // Re-centre / re-fit when people are added or removed, the anchor or view mode
  // changes, or the canvas becomes visible (e.g. the side panel closes on mobile).
  useEffect(() => {
    if (size.w === 0 || size.h === 0) {
      fitKey.current = '';
      return;
    }
    const key = `${anchorPersonId ?? ''}|${settings.treeViewMode}|${nodes.length}`;
    if (key === fitKey.current) return;
    const fit = computeFit();
    if (!fit) return;
    fitKey.current = key;
    setTransform(fit);
  }, [computeFit, size, nodes.length, anchorPersonId, settings.treeViewMode]);

  /** Zoom keeping the centre of the canvas fixed. */
  const zoomBy = useCallback((factor: number) => {
    setTransform(prev => {
      const scale = Math.max(0.05, Math.min(3, prev.scale * factor));
      const ratio = scale / prev.scale;
      return {
        scale,
        x: size.w / 2 - (size.w / 2 - prev.x) * ratio,
        y: size.h / 2 - (size.h / 2 - prev.y) * ratio,
      };
    });
  }, [size]);

  /* ── Zoom & pan handlers ── */
  const handleWheel = useCallback((e: WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    zoomBy(e.deltaY > 0 ? 0.9 : 1.1);
  }, [zoomBy]);

  const handleMouseDown = (e: MouseEvent<SVGSVGElement>) => {
    setIsPanning(true);
    panStart.current = { x: e.clientX, y: e.clientY, tx: transform.x, ty: transform.y };
  };

  const handleMouseMove = (e: MouseEvent<SVGSVGElement>) => {
    if (!isPanning) return;
    const dx = e.clientX - panStart.current.x;
    const dy = e.clientY - panStart.current.y;
    setTransform(prev => ({ ...prev, x: panStart.current.tx + dx, y: panStart.current.ty + dy }));
  };

  const handleMouseUp = () => setIsPanning(false);

  /* ── Touch handlers ── */
  const touchStart = useRef({ x: 0, y: 0, tx: 0, ty: 0, dist: 0 });

  const handleTouchStart = (e: TouchEvent<SVGSVGElement>) => {
    if (e.touches.length === 1) {
      touchStart.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
        tx: transform.x,
        ty: transform.y,
        dist: 0,
      };
    } else if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      touchStart.current.dist = Math.hypot(dx, dy);
    }
  };

  const handleTouchMove = (e: TouchEvent<SVGSVGElement>) => {
    e.preventDefault();
    if (e.touches.length === 1) {
      const dx = e.touches[0].clientX - touchStart.current.x;
      const dy = e.touches[0].clientY - touchStart.current.y;
      setTransform(prev => ({ ...prev, x: touchStart.current.tx + dx, y: touchStart.current.ty + dy }));
    } else if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const newDist = Math.hypot(dx, dy);
      if (touchStart.current.dist > 0) {
        zoomBy(newDist / touchStart.current.dist);
        touchStart.current.dist = newDist;
      }
    }
  };

  const fitToScreen = () => {
    const fit = computeFit();
    if (fit) setTransform(fit);
  };
  const zoomIn = () => zoomBy(1.2);
  const zoomOut = () => zoomBy(1 / 1.2);

  /* ── Export the whole tree to PNG or PDF ── */
  const handleExport = useCallback(async (kind: 'png' | 'pdf') => {
    if (!svgRef.current || !contentBox) return;
    setExporting(true);
    setExportError(null);
    try {
      const PAD = 40;
      const MAX_DIM = 8000;
      const contentW = (contentBox.maxX - contentBox.minX) + PAD * 2;
      const contentH = (contentBox.maxY - contentBox.minY) + PAD * 2;
      // Keep the raster dimensions within safe canvas limits
      const scale = Math.min(2, MAX_DIM / Math.max(contentW, contentH));
      const tf = `translate(${-contentBox.minX + PAD}, ${-contentBox.minY + PAD})`;
      const png = await svgElementToPng(svgRef.current, contentW, contentH, tf, scale);
      const base = (exportName || 'family-tree').trim().replace(/[^\w.-]+/g, '_') || 'family-tree';
      if (kind === 'png') {
        downloadDataUrl(png, `${base}.png`);
      } else {
        await pngDataUrlToPdf(png, contentW * scale, contentH * scale, `${base}.pdf`);
      }
    } catch (e) {
      console.error('Tree export failed', e);
      setExportError(t('treeView.exportFailed'));
    } finally {
      setExporting(false);
    }
  }, [contentBox, exportName, t]);

  if (persons.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center text-gray-400 dark:text-gray-500">
        <div className="text-center">
          <div className="text-6xl mb-4">🌳</div>
          <p className="text-lg font-medium">{t('treeView.emptyTreeTitle')}</p>
          <p className="text-sm mt-1">{t('treeView.emptyTreeSubtitle')}</p>
        </div>
      </div>
    );
  }

  /* ── Build edges (routing adapts to card positions) ── */
  const nodeMap = new Map(nodes.map(n => [n.person.id, n]));

  interface EdgeDef {
    path: string;
    type: 'parent-child' | 'spouse';
  }

  const edges: EdgeDef[] = [];
  const drawnEdges = new Set<string>();

  for (const rel of relationships) {
    const a = nodeMap.get(rel.personAId);
    const b = nodeMap.get(rel.personBId);
    if (!a || !b) continue;

    const edgeKey = [rel.personAId, rel.personBId].sort().join('|');
    if (drawnEdges.has(edgeKey)) continue;
    drawnEdges.add(edgeKey);

    edges.push({
      path: rel.type === 'spouse' ? spousePath(a, b) : parentChildPath(a, b),
      type: rel.type,
    });
  }

  return (
    <div ref={setContainer} className="relative flex-1 overflow-hidden bg-slate-50 dark:bg-gray-900 tree-canvas">

      {/* ── Zoom controls ── */}
      <div className="absolute top-4 right-4 z-10 flex flex-col gap-2">
        <button
          onClick={zoomIn}
          className="w-9 h-9 rounded-lg bg-white dark:bg-gray-700 shadow border border-gray-200 dark:border-gray-600 flex items-center justify-center text-gray-600 dark:text-gray-300 hover:bg-gray-50 text-xl font-bold"
          aria-label={t('treeView.zoomIn')}
        >+</button>
        <button
          onClick={zoomOut}
          className="w-9 h-9 rounded-lg bg-white dark:bg-gray-700 shadow border border-gray-200 dark:border-gray-600 flex items-center justify-center text-gray-600 dark:text-gray-300 hover:bg-gray-50 text-xl font-bold"
          aria-label={t('treeView.zoomOut')}
        >−</button>
        <button
          onClick={fitToScreen}
          className="w-9 h-9 rounded-lg bg-white dark:bg-gray-700 shadow border border-gray-200 dark:border-gray-600 flex items-center justify-center text-gray-600 dark:text-gray-300 hover:bg-gray-50 text-sm font-bold"
          aria-label={t('treeView.fitToScreen')}
        >⊡</button>
        <button
          onClick={() => handleExport('png')}
          disabled={exporting || !contentBox}
          className="w-9 h-9 rounded-lg bg-white dark:bg-gray-700 shadow border border-gray-200 dark:border-gray-600 flex items-center justify-center text-gray-600 dark:text-gray-300 hover:bg-gray-50 text-base disabled:opacity-50"
          aria-label={t('treeView.exportPng')}
          title={t('treeView.exportPng')}
        >🖼️</button>
        <button
          onClick={() => handleExport('pdf')}
          disabled={exporting || !contentBox}
          className="w-9 h-9 rounded-lg bg-white dark:bg-gray-700 shadow border border-gray-200 dark:border-gray-600 flex items-center justify-center text-gray-600 dark:text-gray-300 hover:bg-gray-50 text-base disabled:opacity-50"
          aria-label={t('treeView.exportPdf')}
          title={t('treeView.exportPdf')}
        >{exporting ? '…' : '📄'}</button>
      </div>

      {exportError && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-10 px-3 py-1.5 rounded-lg bg-red-50 dark:bg-red-900/40 border border-red-200 dark:border-red-700 text-xs text-red-600 dark:text-red-300 shadow">
          {exportError}
        </div>
      )}

      {/* ── Gender legend ── */}
      <div className="absolute bottom-4 left-4 z-10 flex gap-2 p-2 rounded-xl bg-white/90 dark:bg-gray-800/90 backdrop-blur border border-gray-200 dark:border-gray-700 shadow-sm">
        <span className="text-[11px] font-semibold text-gray-500 self-center mr-1">{t('treeView.genderLegend')}</span>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border bg-blue-50 border-blue-300 text-blue-700">
          <span className="text-blue-600 font-bold text-sm">♂</span> {t('person.male')}
        </span>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border bg-pink-50 border-pink-300 text-pink-700">
          <span className="text-pink-500 font-bold text-sm">♀</span> {t('person.female')}
        </span>
      </div>

      <svg
        ref={svgRef}
        className="w-full h-full"
        style={{ cursor: isPanning ? 'grabbing' : 'grab' }}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={() => { touchStart.current.dist = 0; }}
      >
        {/* ── SVG defs (no per-node clipPaths inline to avoid ID conflicts) ── */}
        <defs>
          <filter id="card-shadow" x="-10%" y="-10%" width="120%" height="130%">
            <feDropShadow dx="1" dy="2" stdDeviation="3" floodColor="#00000018" />
          </filter>
        </defs>

        <g data-tree-root="true" transform={`translate(${transform.x}, ${transform.y}) scale(${transform.scale})`}>

          {/* ── Couple highlight boxes (drawn first, behind everything) ── */}
          {couples.map((c, i) => (
            <g key={`couple-box-${i}`}>
              <rect
                x={c.x} y={c.y}
                width={c.width} height={c.height}
                rx={16} ry={16}
                fill="#f59e0b"
                fillOpacity={0.06}
                stroke="#f59e0b"
                strokeWidth={1.5}
                strokeDasharray="5,4"
              />
              {/* 💍 ring icon centred between the two cards */}
              <circle
                cx={c.x + c.width / 2} cy={c.y + c.height / 2}
                r={11}
                fill="#fef3c7"
                stroke="#f59e0b"
                strokeWidth={1}
              />
              <text
                x={c.x + c.width / 2} y={c.y + c.height / 2 + 4}
                textAnchor="middle"
                fontSize={11}
              >💍</text>
            </g>
          ))}

          {/* ── Edges (drawn below cards) ── */}
          {edges.map((e, i) => (
            <path
              key={`edge-${i}`}
              d={e.path}
              fill="none"
              stroke={e.type === 'spouse' ? '#f59e0b' : '#9ca3af'}
              strokeWidth={e.type === 'spouse' ? 2 : 1.8}
              strokeDasharray={e.type === 'spouse' ? '6,3' : undefined}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}

          {/* ── Person cards (drawn on top) ── */}
          {nodes.map(node => {
            const p = node.person;
            const gColor =
              p.gender === 'male'
                ? settings.maleColor
                : p.gender === 'female'
                ? settings.femaleColor
                : settings.otherColor;

            const isSelected = p.id === selectedPersonId;
            const isAnchor = p.id === anchorPersonId;
            const relMeta = getRelationMeta(anchorPersonId, p.id, persons, relationships);

            return (
              <PersonCardGroup
                key={p.id}
                node={node}
                isAnchor={isAnchor}
                isSelected={isSelected}
                gColor={gColor}
                relMeta={relMeta}
                onClick={() => onPersonClick(p.id)}
              />
            );
          })}
        </g>
      </svg>
    </div>
  );
}
