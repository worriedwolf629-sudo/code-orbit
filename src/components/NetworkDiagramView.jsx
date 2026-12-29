import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  Search,
  X
} from 'lucide-react';

export default function NetworkDiagramView({
  subject,
  snippets,
  allSubjects = [],
  allSnippets = [],
  subjectSelectSeq = 0,
  onSelectSubject,
  onSelectSnippet
}) {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const rafRef = useRef(null);
  const renderRef = useRef(null);

  // 'local' = ONLY active subject graph (DSA / Java / OOPs isolated)
  // 'vault' = World graph showing all subjects; selecting a subject highlights its cluster
  const [scope, setScope] = useState('local');
  const [worldHighlightId, setWorldHighlightId] = useState(null);
  const [hoveredNodeId, setHoveredNodeId] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [stats, setStats] = useState({ nodes: 0, links: 0 });

  // Sync visual refs so the 60fps canvas loop always reads fresh state without restarting
  const uiRef = useRef({
    scope: 'local',
    worldHighlightId: null,
    hoveredNodeId: null,
    searchQuery: ''
  });

  const simRef = useRef({
    nodes: [],
    links: [],
    transform: { x: 0, y: 0, k: 1 },
    dragNode: null,
    isPanning: false,
    panStart: { x: 0, y: 0 },
    dragOrigin: { x: 0, y: 0 },
    lastPinchDist: null,
    lastPinchMid: null,
    pointerDownTime: 0,
    hasMoved: false,
    width: 360,
    height: 440,
    alpha: 0
  });

  const scheduleFrame = useCallback(() => {
    if (rafRef.current != null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      if (renderRef.current) renderRef.current();
    });
  }, []);

  // Keep uiRef synced
  useEffect(() => {
    uiRef.current = { scope, worldHighlightId, hoveredNodeId, searchQuery };
    scheduleFrame();
  }, [scope, worldHighlightId, hoveredNodeId, searchQuery, scheduleFrame]);

  // When user taps a subject tab (DSA / Java / OOPs) while in World graph:
  // keep the rest of the world graph visible and highlight that subject's cluster!
  const prevSelectSeqRef = useRef(subjectSelectSeq);
  useEffect(() => {
    if (prevSelectSeqRef.current !== subjectSelectSeq) {
      prevSelectSeqRef.current = subjectSelectSeq;
      if (scope === 'vault' && subject?.id) {
        setWorldHighlightId(subject.id);
      }
    }
  }, [subjectSelectSeq, subject?.id, scope]);

  // Fit graph bounding box cleanly into the canvas viewport
  const fitToView = useCallback((padding = 54) => {
    const s = simRef.current;
    if (!s.nodes.length || s.width <= 0 || s.height <= 0) return;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const n of s.nodes) {
      const margin = n.isHub ? 28 : 26;
      minX = Math.min(minX, n.x - margin);
      maxX = Math.max(maxX, n.x + margin);
      minY = Math.min(minY, n.y - 20);
      maxY = Math.max(maxY, n.y + 34); // room for label beneath node
    }

    const gw = Math.max(maxX - minX, 80);
    const gh = Math.max(maxY - minY, 80);
    const availW = Math.max(s.width - padding * 2, 120);
    const availH = Math.max(s.height - padding * 2 - 20, 120);

    const k = Math.max(0.45, Math.min(availW / gw, availH / gh, 1.45));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;

    s.transform = {
      x: s.width / 2 - cx * k,
      y: s.height / 2 + 8 - cy * k,
      k
    };
    scheduleFrame();
  }, [scheduleFrame]);

  // Deterministic Obsidian-style initial layout
  useEffect(() => {
    const s = simRef.current;
    const isVault = scope === 'vault';
    const targetSubjects = isVault
      ? (allSubjects.length ? allSubjects : [subject].filter(Boolean))
      : [subject].filter(Boolean);
    const targetSnippets = isVault
      ? (allSnippets.length ? allSnippets : snippets)
      : snippets.filter((sn) => sn.subjectId === subject?.id);

    const newNodes = [];
    const newLinks = [];
    const hubMap = new Map();
    const subCount = targetSubjects.length;

    // Group snippets by subject (sorted by serial number)
    const grouped = new Map();
    targetSubjects.forEach((sub) => grouped.set(sub.id, []));
    targetSnippets.forEach((snip) => {
      if (!grouped.has(snip.subjectId)) grouped.set(snip.subjectId, []);
      grouped.get(snip.subjectId).push(snip);
    });
    grouped.forEach((list) => list.sort((a, b) => (a.serialNumber || 0) - (b.serialNumber || 0)));

    // 1. Place subject hubs deterministically around world origin (0, 0)
    targetSubjects.forEach((sub, i) => {
      const baseAngle = -Math.PI / 2 + (i / (subCount || 1)) * Math.PI * 2;
      const hubDist = isVault && subCount > 1 ? 155 : 0;

      const hubNode = {
        id: `sub-${sub.id}`,
        isHub: true,
        subjectId: sub.id,
        label: sub.name,
        color: sub.color || '#2dd4bf',
        radius: isVault ? 13 : 16,
        x: Math.cos(baseAngle) * hubDist,
        y: Math.sin(baseAngle) * hubDist,
        vx: 0,
        vy: 0
      };

      hubMap.set(sub.id, { node: hubNode, angle: baseAngle });
      newNodes.push(hubNode);
    });

    // Subtle hub-to-hub links in World mode
    if (isVault && subCount > 1) {
      for (let i = 0; i < subCount; i++) {
        for (let j = i + 1; j < subCount; j++) {
          newLinks.push({
            source: `sub-${targetSubjects[i].id}`,
            target: `sub-${targetSubjects[j].id}`,
            subjectId: null,
            isHubLink: true
          });
        }
      }
    }

    // 2. Place snippet nodes cleanly around their hub (fanning outward in World mode)
    grouped.forEach((list, subId) => {
      const hubInfo = hubMap.get(subId);
      if (!hubInfo) return;
      const { node: hub, angle: hubAngle } = hubInfo;
      const count = list.length;

      list.forEach((snip, idx) => {
        let a;
        let dist;
        if (!isVault || subCount <= 1) {
          // Focused single-subject graph: clean even radial ring around hub
          a = -Math.PI / 2 + (idx / Math.max(count, 1)) * Math.PI * 2;
          dist = count <= 3 ? 115 : count <= 6 ? 130 : 155;
        } else {
          // World graph: fan snippets outward in an arc away from center so clusters never collide
          const spread = Math.min(Math.PI * 1.15, Math.max(0.8, count * 0.45));
          const offset = count === 1 ? 0 : (idx / (count - 1) - 0.5) * spread;
          a = hubAngle + offset;
          dist = 82 + (idx % 2) * 24;
        }

        newNodes.push({
          id: snip.id,
          isHub: false,
          subjectId: snip.subjectId,
          snippetData: snip,
          label: snip.title,
          serialNumber: snip.serialNumber || idx + 1,
          color: hub.color,
          radius: isVault ? 6.5 : 8.5,
          x: hub.x + Math.cos(a) * dist,
          y: hub.y + Math.sin(a) * dist,
          vx: 0,
          vy: 0
        });

        newLinks.push({
          source: hub.id,
          target: snip.id,
          subjectId: subId,
          isHubLink: false,
          isSequential: false
        });
      });

      // Sequential study chain links (#1 -> #2 -> #3)
      for (let i = 0; i < list.length - 1; i++) {
        newLinks.push({
          source: list[i].id,
          target: list[i + 1].id,
          subjectId: subId,
          isHubLink: false,
          isSequential: true
        });
      }
    });

    s.nodes = newNodes;
    s.links = newLinks;

    // Run 40 quick settling steps synchronously so the graph opens crisp & balanced immediately
    const nodeMap = new Map(newNodes.map((n) => [n.id, n]));
    for (let step = 0; step < 40; step++) {
      const aStep = 0.6 * (1 - step / 45);
      for (let i = 0; i < newNodes.length; i++) {
        const a = newNodes[i];
        for (let j = i + 1; j < newNodes.length; j++) {
          const b = newNodes[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const distSq = dx * dx + dy * dy + 16;
          const dist = Math.sqrt(distSq);
          const sameSub = a.subjectId === b.subjectId;
          const rep = (a.isHub && b.isHub) ? 5500 : sameSub ? 1900 : 3200;
          const f = (rep / distSq) * aStep;
          const fx = (dx / dist) * f;
          const fy = (dy / dist) * f;
          a.vx -= fx; a.vy -= fy;
          b.vx += fx; b.vy += fy;
        }
      }
      for (const l of newLinks) {
        const a = nodeMap.get(l.source);
        const b = nodeMap.get(l.target);
        if (!a || !b) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 1;
        const targetDist = l.isHubLink ? (isVault ? 240 : 120) : l.isSequential ? 86 : (isVault ? 92 : 126);
        const kSpring = l.isHubLink ? 0.03 : l.isSequential ? 0.035 : 0.06;
        const f = (dist - targetDist) * kSpring * aStep;
        const fx = (dx / dist) * f;
        const fy = (dy / dist) * f;
        a.vx += fx; a.vy += fy;
        b.vx -= fx; b.vy -= fy;
      }
      for (const n of newNodes) {
        if (!isVault && n.isHub) {
          n.vx += -n.x * 0.15;
          n.vy += -n.y * 0.15;
        } else {
          n.vx += -n.x * 0.008;
          n.vy += -n.y * 0.008;
        }
        n.vx *= 0.8;
        n.vy *= 0.8;
        n.x += n.vx;
        n.y += n.vy;
      }
    }

    s.alpha = 0; // Opened settled and clean; dragging wakes physics gently
    setStats({ nodes: newNodes.length, links: newLinks.length });
    fitToView(isVault ? 48 : 56);
  }, [scope, subject, snippets, allSubjects, allSnippets, fitToView]);

  // Measure container & keep DPR crisp
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateSize = () => {
      const cw = container.clientWidth;
      const ch = container.clientHeight;
      if (cw <= 0 || ch <= 0) return;
      const s = simRef.current;
      if (s.width === cw && s.height === ch && canvasRef.current?.width > 0) return;
      s.width = cw;
      s.height = ch;

      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = window.devicePixelRatio || 1;
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
      }

      if (s.nodes.length > 0) {
        fitToView(uiRef.current.scope === 'vault' ? 44 : 52);
      } else {
        scheduleFrame();
      }
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);
    return () => ro.disconnect();
  }, [fitToView, scheduleFrame]);

  // Cleanup RAF on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Main Obsidian Canvas Renderer
  useEffect(() => {
    renderRef.current = () => {
      const s = simRef.current;
      const ui = uiRef.current;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const w = s.width;
      const h = s.height;
      const nodeMap = new Map(s.nodes.map((n) => [n.id, n]));

      // Gentle live physics when dragging a node
      if (s.alpha > 0.006 || s.dragNode) {
        const aStep = Math.min(Math.max(s.alpha, 0.08), 0.5);
        for (let i = 0; i < s.nodes.length; i++) {
          const a = s.nodes[i];
          for (let j = i + 1; j < s.nodes.length; j++) {
            const b = s.nodes[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const distSq = dx * dx + dy * dy + 25;
            const dist = Math.sqrt(distSq);
            const f = ((a.isHub && b.isHub ? 4800 : 1900) / distSq) * aStep;
            const fx = (dx / dist) * f;
            const fy = (dy / dist) * f;
            if (a !== s.dragNode) { a.vx -= fx; a.vy -= fy; }
            if (b !== s.dragNode) { b.vx += fx; b.vy += fy; }
          }
        }
        for (const l of s.links) {
          const a = nodeMap.get(l.source);
          const b = nodeMap.get(l.target);
          if (!a || !b) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy) || 1;
          const targetDist = l.isHubLink ? 240 : l.isSequential ? 86 : (ui.scope === 'vault' ? 92 : 126);
          const f = (dist - targetDist) * (l.isSequential ? 0.03 : 0.055) * aStep;
          const fx = (dx / dist) * f;
          const fy = (dy / dist) * f;
          if (a !== s.dragNode) { a.vx += fx; a.vy += fy; }
          if (b !== s.dragNode) { b.vx -= fx; b.vy -= fy; }
        }
        for (const n of s.nodes) {
          if (n === s.dragNode) continue;
          n.vx *= 0.82;
          n.vy *= 0.82;
          n.x += n.vx;
          n.y += n.vy;
        }
        if (!s.dragNode) s.alpha *= 0.93;
      }

      const bgColor = '#0b0b0e';
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, w, h);

      ctx.translate(s.transform.x, s.transform.y);
      ctx.scale(s.transform.k, s.transform.k);

      const invScale = 1 / Math.max(s.transform.k, 0.45);
      const isVault = ui.scope === 'vault';
      const activeSubHighlight = isVault ? ui.worldHighlightId : null;
      const hoverId = ui.hoveredNodeId;
      const filterLower = (ui.searchQuery || '').trim().toLowerCase();
      const hasSearch = filterLower.length > 0;

      // 1-hop hover neighborhood
      const hoverNeighbors = new Set();
      if (hoverId) {
        hoverNeighbors.add(hoverId);
        for (const l of s.links) {
          if (l.source === hoverId) hoverNeighbors.add(l.target);
          if (l.target === hoverId) hoverNeighbors.add(l.source);
        }
      }

      // Draw edges (crisp Obsidian hairlines)
      for (const link of s.links) {
        const a = nodeMap.get(link.source);
        const b = nodeMap.get(link.target);
        if (!a || !b) continue;

        const inHighlightedCluster =
          activeSubHighlight != null && link.subjectId === activeSubHighlight;
        const connectedToHover =
          hoverId != null && (a.id === hoverId || b.id === hoverId);

        let stroke = 'rgba(255, 255, 255, 0.13)';
        let width = 1.0 * invScale;

        if (link.isHubLink) {
          stroke = activeSubHighlight
            ? 'rgba(255, 255, 255, 0.04)'
            : 'rgba(255, 255, 255, 0.08)';
          width = 0.9 * invScale;
        } else if (link.isSequential) {
          stroke = 'rgba(255, 255, 255, 0.17)';
        }

        if (activeSubHighlight) {
          if (inHighlightedCluster) {
            stroke = a.isHub ? a.color : b.isHub ? b.color : (a.color || '#2dd4bf');
            width = link.isSequential ? 1.35 * invScale : 1.65 * invScale;
            ctx.globalAlpha = link.isSequential ? 0.72 : 0.85;
          } else {
            ctx.globalAlpha = 0.14;
            stroke = 'rgba(255, 255, 255, 0.25)';
          }
        } else if (hoverId) {
          if (connectedToHover) {
            stroke = a.color || '#2dd4bf';
            width = 1.6 * invScale;
            ctx.globalAlpha = 0.9;
          } else {
            ctx.globalAlpha = 0.16;
          }
        } else if (hasSearch) {
          ctx.globalAlpha = 0.15;
        } else {
          ctx.globalAlpha = 1;
        }

        ctx.strokeStyle = stroke;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Helper for Obsidian bare label with subtle background halo (zero colliding boxes)
      const drawLabel = (text, x, y, font, fill, alpha = 1) => {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = font;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 3.5 * invScale;
        ctx.strokeStyle = bgColor;
        ctx.strokeText(text, x, y);
        ctx.fillStyle = fill;
        ctx.fillText(text, x, y);
        ctx.restore();
      };

      // Draw nodes (snippets first, hubs on top)
      const orderedNodes = [...s.nodes].sort((a, b) => (a.isHub ? 1 : 0) - (b.isHub ? 1 : 0));

      for (const node of orderedNodes) {
        const isHovered = hoverId === node.id;
        const inHoverHood = hoverId != null && hoverNeighbors.has(node.id);
        const inCluster = activeSubHighlight != null && node.subjectId === activeSubHighlight;
        const labelStr = String(node.label || '');
        const matchesSearch = hasSearch && labelStr.toLowerCase().includes(filterLower);

        let alpha = 1;
        if (activeSubHighlight && !inCluster) {
          alpha = 0.18;
        } else if (hoverId && !inHoverHood) {
          alpha = 0.22;
        } else if (hasSearch && !matchesSearch && !(node.isHub && !activeSubHighlight)) {
          alpha = 0.15;
        }

        const r = node.radius + (isHovered ? 2.5 : inCluster && !node.isHub ? 1.2 : 0);

        ctx.save();
        ctx.globalAlpha = alpha;

        if (node.isHub) {
          // Subtle outer ring on active/highlighted hub
          if (inCluster || isHovered || !isVault) {
            ctx.beginPath();
            ctx.arc(node.x, node.y, r + 4.5, 0, Math.PI * 2);
            ctx.strokeStyle = node.color || '#2dd4bf';
            ctx.lineWidth = (inCluster || isHovered ? 2 : 1.2) * invScale;
            ctx.globalAlpha = alpha * (inCluster || isHovered ? 0.85 : 0.45);
            ctx.stroke();
            ctx.globalAlpha = alpha;
          }

          // Solid crisp hub circle
          ctx.beginPath();
          ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
          ctx.fillStyle = node.color || '#2dd4bf';
          ctx.fill();
          ctx.lineWidth = 1.5 * invScale;
          ctx.strokeStyle = bgColor;
          ctx.stroke();

          // Hub label cleanly BELOW the node (Obsidian style, never clipped inside)
          const hubFontSize = Math.max(12, Math.min(15, 13 * invScale));
          drawLabel(
            labelStr,
            node.x,
            node.y + r + 8,
            `700 ${hubFontSize}px "Outfit", sans-serif`,
            inCluster || isHovered || !activeSubHighlight ? '#f4f4f6' : '#a1a1aa',
            alpha
          );
        } else {
          // Snippet node: sleek Obsidian dot
          if (inCluster || isHovered || matchesSearch) {
            ctx.beginPath();
            ctx.arc(node.x, node.y, r + 3.2, 0, Math.PI * 2);
            ctx.strokeStyle = isHovered ? '#ffffff' : node.color;
            ctx.lineWidth = 1.2 * invScale;
            ctx.globalAlpha = alpha * 0.55;
            ctx.stroke();
            ctx.globalAlpha = alpha;
          }

          ctx.beginPath();
          ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
          ctx.fillStyle = isHovered ? '#ffffff' : (node.color || '#2dd4bf');
          ctx.fill();
          ctx.lineWidth = 1.2 * invScale;
          ctx.strokeStyle = bgColor;
          ctx.stroke();

          const showSnippetLabel =
            !isVault ||
            inCluster ||
            isHovered ||
            inHoverHood ||
            matchesSearch ||
            s.transform.k > 1.35;

          if (showSnippetLabel) {
            const maxChars = isVault ? 18 : 20;
            const shortTitle =
              labelStr.length > maxChars ? `${labelStr.slice(0, maxChars - 1)}…` : labelStr;
            const labelFontSize = Math.max(10.5, Math.min(12.5, 11.5 * invScale));
            drawLabel(
              shortTitle,
              node.x,
              node.y + r + 6,
              `${inCluster || isHovered ? 600 : 500} ${labelFontSize}px "Outfit", sans-serif`,
              isHovered || inCluster ? '#f4f4f6' : '#c8c8d2',
              alpha
            );
          }
        }

        ctx.restore();
      }

      ctx.restore();

      if (s.alpha > 0.006 || s.dragNode) {
        scheduleFrame();
      }
    };

    scheduleFrame();
  }, [scheduleFrame]);

  // Coordinate helpers
  const toWorld = useCallback((clientX, clientY) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0, sx: 0, sy: 0 };
    const s = simRef.current;
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      sx,
      sy,
      x: (sx - s.transform.x) / s.transform.k,
      y: (sy - s.transform.y) / s.transform.k
    };
  }, []);

  const findNodeAt = useCallback((wx, wy) => {
    const s = simRef.current;
    const extraHit = 18 / Math.max(s.transform.k, 0.5);
    for (let i = s.nodes.length - 1; i >= 0; i--) {
      const n = s.nodes[i];
      const dx = n.x - wx;
      const dy = n.y - wy;
      const hr = n.radius + extraHit;
      if (dx * dx + dy * dy <= hr * hr) return n;
    }
    return null;
  }, []);

  // Pointer handlers (single finger / mouse)
  const handlePointerDown = (e) => {
    if (e.pointerType === 'touch' && simRef.current.lastPinchDist != null) return;
    const s = simRef.current;
    const { x, y, sx, sy } = toWorld(e.clientX, e.clientY);
    s.hasMoved = false;
    s.pointerDownTime = Date.now();
    s.dragOrigin = { x: sx, y: sy };

    const hit = findNodeAt(x, y);
    if (hit) {
      s.dragNode = hit;
      s.isPanning = false;
      setHoveredNodeId(hit.id);
    } else {
      s.dragNode = null;
      s.isPanning = true;
      s.panStart = { x: sx - s.transform.x, y: sy - s.transform.y };
    }
    e.currentTarget.setPointerCapture?.(e.pointerId);
    scheduleFrame();
  };

  const handlePointerMove = (e) => {
    const s = simRef.current;
    if (e.pointerType === 'touch' && s.lastPinchDist != null) return;
    const { x, y, sx, sy } = toWorld(e.clientX, e.clientY);

    if (!s.dragNode && !s.isPanning) {
      if (e.pointerType === 'mouse') {
        const hit = findNodeAt(x, y);
        const nextId = hit ? hit.id : null;
        if (nextId !== uiRef.current.hoveredNodeId) {
          setHoveredNodeId(nextId);
        }
      }
      return;
    }

    if (Math.hypot(sx - s.dragOrigin.x, sy - s.dragOrigin.y) > 5) {
      s.hasMoved = true;
    }

    if (s.dragNode && s.hasMoved) {
      s.dragNode.x = x;
      s.dragNode.y = y;
      s.dragNode.vx = 0;
      s.dragNode.vy = 0;
      s.alpha = Math.max(s.alpha, 0.35);
      scheduleFrame();
    } else if (s.isPanning && s.hasMoved) {
      s.transform.x = sx - s.panStart.x;
      s.transform.y = sy - s.panStart.y;
      scheduleFrame();
    }
  };

  const handlePointerUp = (e) => {
    const s = simRef.current;
    const dt = Date.now() - s.pointerDownTime;

    if (!s.hasMoved && dt < 400) {
      const { x, y } = toWorld(e.clientX, e.clientY);
      const clicked = findNodeAt(x, y);

      if (clicked) {
        if (clicked.isHub) {
          if (uiRef.current.scope === 'vault') {
            // In World graph: highlight clicked subject cluster while keeping the rest visible
            setWorldHighlightId(clicked.subjectId);
            if (onSelectSubject && clicked.subjectId !== subject?.id) {
              onSelectSubject(clicked.subjectId);
            }
          }
        } else if (clicked.snippetData) {
          onSelectSnippet(clicked.snippetData);
        }
      } else if (uiRef.current.scope === 'vault' && uiRef.current.worldHighlightId != null) {
        // Tap empty canvas in World mode to clear highlight
        setWorldHighlightId(null);
      }
    }

    s.dragNode = null;
    s.isPanning = false;
    if (e.pointerType !== 'mouse') {
      setHoveredNodeId(null);
    }
    scheduleFrame();
  };

  const handlePointerCancel = () => {
    const s = simRef.current;
    s.dragNode = null;
    s.isPanning = false;
    setHoveredNodeId(null);
    scheduleFrame();
  };

  // Mouse wheel zoom centered on pointer
  const handleWheel = (e) => {
    e.preventDefault();
    const s = simRef.current;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const nextK = Math.min(Math.max(s.transform.k * factor, 0.35), 3.2);
    s.transform.x = mx - (mx - s.transform.x) * (nextK / s.transform.k);
    s.transform.y = my - (my - s.transform.y) * (nextK / s.transform.k);
    s.transform.k = nextK;
    scheduleFrame();
  };

  // Touch pinch-to-zoom centered cleanly on pinch midpoint
  const handleTouchStart = (e) => {
    if (e.touches.length === 2) {
      const s = simRef.current;
      s.dragNode = null;
      s.isPanning = false;
      const rect = canvasRef.current?.getBoundingClientRect();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      s.lastPinchDist = Math.hypot(dx, dy);
      s.lastPinchMid = {
        x: (e.touches[0].clientX + e.touches[1].clientX) / 2 - (rect?.left || 0),
        y: (e.touches[0].clientY + e.touches[1].clientY) / 2 - (rect?.top || 0)
      };
    }
  };

  const handleTouchMove = (e) => {
    if (e.touches.length === 2) {
      e.preventDefault();
      const s = simRef.current;
      const rect = canvasRef.current?.getBoundingClientRect();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - (rect?.left || 0);
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - (rect?.top || 0);

      if (s.lastPinchDist && s.lastPinchMid) {
        const factor = dist / s.lastPinchDist;
        const nextK = Math.min(Math.max(s.transform.k * factor, 0.35), 3.2);
        s.transform.x = midX - (s.lastPinchMid.x - s.transform.x) * (nextK / s.transform.k);
        s.transform.y = midY - (s.lastPinchMid.y - s.transform.y) * (nextK / s.transform.k);
        s.transform.k = nextK;
        scheduleFrame();
      }
      s.lastPinchDist = dist;
      s.lastPinchMid = { x: midX, y: midY };
    }
  };

  const handleTouchEnd = (e) => {
    if (e.touches.length < 2) {
      simRef.current.lastPinchDist = null;
      simRef.current.lastPinchMid = null;
    }
  };

  const zoomCenter = (factor) => {
    const s = simRef.current;
    const cx = s.width / 2;
    const cy = s.height / 2;
    const nextK = Math.min(Math.max(s.transform.k * factor, 0.35), 3.2);
    s.transform.x = cx - (cx - s.transform.x) * (nextK / s.transform.k);
    s.transform.y = cy - (cy - s.transform.y) * (nextK / s.transform.k);
    s.transform.k = nextK;
    scheduleFrame();
  };

  const highlightedSub =
    scope === 'vault' && worldHighlightId
      ? allSubjects.find((s) => s.id === worldHighlightId)
      : null;

  return (
    <div ref={containerRef} className="graph-container">
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onWheel={handleWheel}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={{
          position: 'absolute',
          inset: 0,
          display: 'block',
          width: '100%',
          height: '100%',
          touchAction: 'none',
          cursor: 'grab'
        }}
      />

      {/* Minimal top floating bar: Subject vs World toggle + search toggle */}
      <div
        style={{
          position: 'absolute',
          top: '10px',
          left: '10px',
          right: '10px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          pointerEvents: 'none'
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '2px',
            pointerEvents: 'auto',
            background: 'rgba(22, 22, 26, 0.92)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-m)',
            padding: '3px'
          }}
        >
          <button
            onClick={() => {
              setScope('local');
              setWorldHighlightId(null);
            }}
            style={{
              padding: '5px 10px',
              fontSize: '12px',
              fontWeight: scope === 'local' ? 600 : 500,
              background: scope === 'local' ? 'var(--bg-raised)' : 'transparent',
              color: scope === 'local' ? 'var(--text-primary)' : 'var(--text-dim)',
              borderRadius: '6px',
              whiteSpace: 'nowrap'
            }}
          >
            {subject?.name || 'Subject'}
          </button>

          <button
            onClick={() => {
              setScope('vault');
              setWorldHighlightId(null);
            }}
            style={{
              padding: '5px 10px',
              fontSize: '12px',
              fontWeight: scope === 'vault' ? 600 : 500,
              background: scope === 'vault' ? 'var(--bg-raised)' : 'transparent',
              color: scope === 'vault' ? 'var(--text-primary)' : 'var(--text-dim)',
              borderRadius: '6px',
              whiteSpace: 'nowrap'
            }}
          >
            World
          </button>

          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '11px',
              color: 'var(--text-dim)',
              padding: '0 8px 0 6px',
              whiteSpace: 'nowrap'
            }}
          >
            {stats.nodes}·{stats.links}
          </span>
        </div>

        {/* Collapsible graph filter */}
        {searchOpen ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              pointerEvents: 'auto',
              background: 'rgba(22, 22, 26, 0.96)',
              border: '1px solid var(--border-focus)',
              borderRadius: 'var(--radius-m)',
              padding: '4px 8px',
              minWidth: 0,
              flex: '0 1 160px'
            }}
          >
            <Search size={13} color="var(--text-dim)" style={{ flexShrink: 0 }} />
            <input
              type="text"
              placeholder="Filter..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus
              style={{
                background: 'transparent',
                border: 'none',
                outline: 'none',
                color: 'var(--text-primary)',
                fontSize: '12.5px',
                width: '100%',
                minWidth: 0
              }}
            />
            <button
              onClick={() => {
                setSearchQuery('');
                setSearchOpen(false);
              }}
              aria-label="Close filter"
              style={{
                background: 'transparent',
                color: 'var(--text-dim)',
                display: 'flex',
                alignItems: 'center',
                padding: '2px'
              }}
            >
              <X size={14} />
            </button>
          </div>
        ) : (
          <button
            onClick={() => setSearchOpen(true)}
            aria-label="Filter graph nodes"
            style={{
              pointerEvents: 'auto',
              width: '34px',
              height: '34px',
              background: 'rgba(22, 22, 26, 0.92)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-m)',
              color: searchQuery ? 'var(--accent)' : 'var(--text-body)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            <Search size={15} />
          </button>
        )}
      </div>

      {/* Active World highlight pill (tappable to clear) */}
      {highlightedSub && (
        <button
          onClick={() => setWorldHighlightId(null)}
          style={{
            position: 'absolute',
            bottom: '12px',
            left: '12px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '6px 10px',
            background: 'rgba(22, 22, 26, 0.94)',
            border: `1px solid ${highlightedSub.color || 'var(--accent)'}`,
            borderRadius: 'var(--radius-m)',
            color: 'var(--text-primary)',
            fontSize: '12px',
            fontWeight: 500
          }}
        >
          <span
            style={{
              width: '7px',
              height: '7px',
              borderRadius: '50%',
              background: highlightedSub.color || 'var(--accent)'
            }}
          />
          <span>{highlightedSub.name} highlighted</span>
          <X size={13} color="var(--text-dim)" />
        </button>
      )}

      {/* Clean bottom-right zoom & fit controls */}
      <div
        style={{
          position: 'absolute',
          bottom: '12px',
          right: '12px',
          display: 'flex',
          gap: '2px',
          background: 'rgba(22, 22, 26, 0.92)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-m)',
          padding: '3px'
        }}
      >
        <button
          onClick={() => zoomCenter(0.8)}
          title="Zoom out"
          aria-label="Zoom out"
          style={{
            background: 'transparent',
            color: 'var(--text-body)',
            width: '32px',
            height: '32px',
            borderRadius: 'var(--radius-s)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <ZoomOut size={16} />
        </button>

        <button
          onClick={() => zoomCenter(1.25)}
          title="Zoom in"
          aria-label="Zoom in"
          style={{
            background: 'transparent',
            color: 'var(--text-body)',
            width: '32px',
            height: '32px',
            borderRadius: 'var(--radius-s)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <ZoomIn size={16} />
        </button>

        <button
          onClick={() => fitToView(scope === 'vault' ? 48 : 56)}
          title="Fit graph"
          aria-label="Fit graph"
          style={{
            background: 'transparent',
            color: 'var(--text-body)',
            width: '32px',
            height: '32px',
            borderRadius: 'var(--radius-s)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <Maximize2 size={15} />
        </button>
      </div>
    </div>
  );
}
