import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CineVaultSettings, MediaItem } from "../../types/media";
import type { CuratedList } from "../../data/curatedLists";
import type { MediaFilterState } from "../../data/filterAndSort";
import { formatRating } from "../../data/rating";
import {
	buildConnectionsGraph,
	computeGraphBounds,
	DEFAULT_CONNECTIONS_OPTIONS,
	getRelatedMediaForNode,
	GRAPH_KIND_COLORS,
	searchGraphNodes,
	stepForceSimulation,
	type ConnectionsGraphOptions,
	type GraphEdgeKind,
	type GraphNode,
	type GraphNodeKind,
} from "../../data/connectionsGraph";
import { useI18n } from "../../i18n/react";
import {
	ChevronLeftIcon,
	ChevronRightIcon,
	CloseIcon,
	ExternalLinkIcon,
	HeartIcon,
	NetworkIcon,
	RefreshIcon,
	SearchIcon,
	TicketIcon,
} from "../icons/MediaIcons";

export interface ConnectionsViewProps {
	items: MediaItem[];
	lists: CuratedList[];
	settings: CineVaultSettings;
	initialFocusNodeId: string | null;
	onFocusNodeChange?: (nodeId: string | null) => void;
	onSelectItem: (item: MediaItem) => void;
	onApplyLibraryFilter: (patch: Partial<MediaFilterState>) => void;
}

interface CameraState {
	x: number;
	y: number;
	zoom: number;
}

interface LabelBox {
	x1: number;
	y1: number;
	x2: number;
	y2: number;
}

function boxesOverlap(a: LabelBox, b: LabelBox): boolean {
	return !(a.x2 < b.x1 || a.x1 > b.x2 || a.y2 < b.y1 || a.y1 > b.y2);
}

function clamp(v: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, v));
}

function drawRoundedRect(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	r: number
): void {
	const radius = Math.min(r, w / 2, h / 2);
	ctx.beginPath();
	ctx.moveTo(x + radius, y);
	ctx.arcTo(x + w, y, x + w, y + h, radius);
	ctx.arcTo(x + w, y + h, x, y + h, radius);
	ctx.arcTo(x, y + h, x, y, radius);
	ctx.arcTo(x, y, x + w, y, radius);
	ctx.closePath();
}

export const ConnectionsView: React.FC<ConnectionsViewProps> = ({
	items,
	lists,
	settings,
	initialFocusNodeId,
	onFocusNodeChange,
	onSelectItem,
	onApplyLibraryFilter,
}) => {
	const { t } = useI18n();

	const [options, setOptions] = useState<ConnectionsGraphOptions>(() => ({
		...DEFAULT_CONNECTIONS_OPTIONS,
		layers: initialFocusNodeId
			? {
					...DEFAULT_CONNECTIONS_OPTIONS.layers,
					cast: true,
				}
			: { ...DEFAULT_CONNECTIONS_OPTIONS.layers },
		focusNodeId: initialFocusNodeId,
		focusDepth: initialFocusNodeId?.startsWith("media:") ? 2 : 1,
	}));

	const [selectedNodeId, setSelectedNodeId] = useState<string | null>(initialFocusNodeId);
	const [inspectorOpen, setInspectorOpen] = useState<boolean>(true);
	const [searchQuery, setSearchQuery] = useState<string>("");
	const [searchFocused, setSearchFocused] = useState<boolean>(false);
	const [layoutSeed, setLayoutSeed] = useState<number>(0);

	// Sync when user enters Connections via Ficha Studio "Conexões" button or history back/forward
	useEffect(() => {
		setOptions((prev) => {
			if (prev.focusNodeId === initialFocusNodeId) return prev;
			return {
				...prev,
				layers: initialFocusNodeId
					? { ...prev.layers, franchise: true, director: true, cast: true, list: true }
					: prev.layers,
				focusNodeId: initialFocusNodeId,
				focusDepth: initialFocusNodeId?.startsWith("media:") ? 2 : 1,
			};
		});
		if (initialFocusNodeId) {
			setSelectedNodeId(initialFocusNodeId);
			setInspectorOpen(true);
		}
	}, [initialFocusNodeId]);

	const graph = useMemo(() => {
		void layoutSeed;
		const built = buildConnectionsGraph(items, lists, options);
		// Pre-settle synchronously so the first painted frame is already calm and airy
		const preTicks = built.focusResolvedId ? 44 : built.nodes.length > 500 ? 22 : 34;
		let a = 0.72;
		for (let i = 0; i < preTicks; i += 1) {
			stepForceSimulation(built, a, Boolean(built.focusResolvedId));
			a *= 0.96;
		}
		return built;
	}, [items, lists, options, layoutSeed]);

	// Keep selectedNodeId valid when graph rebuilds
	useEffect(() => {
		if (selectedNodeId && !graph.nodeById.has(selectedNodeId)) {
			setSelectedNodeId(graph.focusResolvedId);
		}
	}, [graph, selectedNodeId]);

	const searchResults = useMemo(
		() => searchGraphNodes(graph, searchQuery, 10),
		[graph, searchQuery]
	);

	// Canvas & interactive refs (60fps without React re-render per frame)
	const wrapRef = useRef<HTMLDivElement | null>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const graphRef = useRef(graph);
	graphRef.current = graph;

	const selectedIdRef = useRef<string | null>(selectedNodeId);
	selectedIdRef.current = selectedNodeId;
	const hoveredIdRef = useRef<string | null>(null);

	const camRef = useRef<CameraState>({ x: 0, y: 0, zoom: 0.7 });
	const targetCamRef = useRef<CameraState | null>(null);
	const alphaRef = useRef<number>(0.42);
	const rafRef = useRef<number | null>(null);
	const sizeRef = useRef<{ w: number; h: number; dpr: number }>({ w: 960, h: 640, dpr: 1 });

	const dragRef = useRef<{
		mode: "none" | "pan" | "node";
		nodeId: string | null;
		startScreenX: number;
		startScreenY: number;
		startCamX: number;
		startCamY: number;
		moved: boolean;
	}>({
		mode: "none",
		nodeId: null,
		startScreenX: 0,
		startScreenY: 0,
		startCamX: 0,
		startCamY: 0,
		moved: false,
	});

	const kindLabel = useCallback(
		(kind: GraphNodeKind): string => {
			switch (kind) {
				case "media":
					return t("connections.kind.media");
				case "franchise":
					return t("connections.kind.franchise");
				case "director":
					return t("connections.kind.director");
				case "cast":
					return t("connections.kind.cast");
				case "list":
					return t("connections.kind.list");
				case "genre":
					return t("connections.kind.genre");
			}
		},
		[t]
	);

	const fitCameraToGraph = useCallback((animate = true) => {
		const g = graphRef.current;
		const { w, h } = sizeRef.current;
		if (w <= 0 || h <= 0) return;
		const bounds = computeGraphBounds(g.nodes);
		const pad = g.focusResolvedId ? 135 : 72;
		const scaleX = (w - pad * 2) / Math.max(120, bounds.width);
		const scaleY = (h - pad * 2) / Math.max(120, bounds.height);
		// In global graphs with hundreds of tiny peripheral pairs, keep a lush opening zoom centered on the main galaxy
		const minZoom = g.focusResolvedId ? 0.25 : g.nodes.length > 250 ? 0.42 : 0.22;
		const zoom = clamp(Math.min(scaleX, scaleY), minZoom, g.focusResolvedId ? 1.25 : 1.05);
		const nextCam: CameraState = {
			x: g.focusResolvedId ? bounds.cx : 0,
			y: g.focusResolvedId ? bounds.cy : 0,
			zoom,
		};
		if (animate) {
			targetCamRef.current = nextCam;
		} else {
			camRef.current = nextCam;
			targetCamRef.current = null;
		}
	}, []);

	const flyToNode = useCallback((node: GraphNode, minZoom = 1.05) => {
		targetCamRef.current = {
			x: node.x,
			y: node.y,
			zoom: Math.max(camRef.current.zoom, minZoom),
		};
	}, []);

	const screenToWorld = useCallback((sx: number, sy: number): { x: number; y: number } => {
		const { w, h } = sizeRef.current;
		const cam = camRef.current;
		return {
			x: (sx - w / 2) / cam.zoom + cam.x,
			y: (sy - h / 2) / cam.zoom + cam.y,
		};
	}, []);

	const findNodeAtScreen = useCallback(
		(sx: number, sy: number): GraphNode | null => {
			const g = graphRef.current;
			const cam = camRef.current;
			const { x: wx, y: wy } = screenToWorld(sx, sy);
			const hitPad = 6 / cam.zoom;
			let best: GraphNode | null = null;
			let bestDist = Infinity;
			for (let i = g.nodes.length - 1; i >= 0; i -= 1) {
				const n = g.nodes[i];
				const dx = wx - n.x;
				const dy = wy - n.y;
				const r = n.radius + hitPad;
				const dSq = dx * dx + dy * dy;
				if (dSq <= r * r && dSq < bestDist) {
					best = n;
					bestDist = dSq;
				}
			}
			return best;
		},
		[screenToWorld]
	);

	const drawFrame = useCallback(() => {
		const canvas = canvasRef.current;
		const wrap = wrapRef.current;
		if (!canvas || !wrap) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		const { w, h, dpr } = sizeRef.current;
		if (w <= 0 || h <= 0) return;

		const g = graphRef.current;
		const cam = camRef.current;
		const hoveredId = hoveredIdRef.current;
		const selectedId = selectedIdRef.current;
		// In Focus Mode, when viewing the focused root itself without hovering a branch,
		// keep the entire focused constellation bright & readable instead of dimming 2nd-hop works!
		const suppressDimForFocusRoot =
			Boolean(g.focusResolvedId) && !hoveredId && selectedId === g.focusResolvedId;
		const activeId = suppressDimForFocusRoot ? null : hoveredId ?? selectedId;
		const activeNeighbors = activeId ? g.adjacency.get(activeId) ?? null : null;

		const cs = getComputedStyle(wrap);
		const textNormal = cs.getPropertyValue("--text-normal").trim() || "#e2e8f0";
		const bgPrimary = cs.getPropertyValue("--background-primary").trim() || "#14161b";
		const isLightTheme = document.body.classList.contains("theme-light");

		ctx.save();
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, w, h);

		// Subtle world transform
		ctx.save();
		ctx.translate(w / 2, h / 2);
		ctx.scale(cam.zoom, cam.zoom);
		ctx.translate(-cam.x, -cam.y);

		// Visible world viewport bounds for fast culling
		const halfW = w / 2 / cam.zoom + 120;
		const halfH = h / 2 / cam.zoom + 120;
		const vMinX = cam.x - halfW;
		const vMaxX = cam.x + halfW;
		const vMinY = cam.y - halfH;
		const vMaxY = cam.y + halfH;

		// 1. Edges
		ctx.lineCap = "round";
		for (const e of g.edges) {
			const a = g.nodeById.get(e.source);
			const b = g.nodeById.get(e.target);
			if (!a || !b) continue;
			if (
				(a.x < vMinX && b.x < vMinX) ||
				(a.x > vMaxX && b.x > vMaxX) ||
				(a.y < vMinY && b.y < vMinY) ||
				(a.y > vMaxY && b.y > vMaxY)
			) {
				continue;
			}

			const isHighlighted =
				(activeId !== null && (e.source === activeId || e.target === activeId)) ||
				(suppressDimForFocusRoot &&
					(e.source === g.focusResolvedId || e.target === g.focusResolvedId));

			ctx.strokeStyle = GRAPH_KIND_COLORS[e.kind];
			if (isHighlighted) {
				ctx.globalAlpha = 0.88;
				ctx.lineWidth = Math.max(1.4, 2.2 / Math.sqrt(cam.zoom));
			} else if (activeId) {
				ctx.globalAlpha = isLightTheme ? 0.08 : 0.06;
				ctx.lineWidth = Math.max(0.7, 0.9 / Math.sqrt(cam.zoom));
			} else {
				ctx.globalAlpha = isLightTheme ? 0.36 : 0.34;
				ctx.lineWidth = Math.max(0.95, 1.35 / Math.sqrt(cam.zoom));
			}

			ctx.beginPath();
			ctx.moveTo(a.x, a.y);
			ctx.lineTo(b.x, b.y);
			ctx.stroke();
		}

		// 2. Nodes (draw media first, then hubs on top)
		const drawNode = (n: GraphNode) => {
			if (n.x < vMinX || n.x > vMaxX || n.y < vMinY || n.y > vMaxY) return;

			const isHovered = n.id === hoveredId;
			const isSelected = n.id === selectedId;
			const isFocused = n.id === g.focusResolvedId;
			const isNeighbor = activeNeighbors?.has(n.id) ?? false;
			const isDimmed = Boolean(activeId) && !isHovered && !isSelected && !isNeighbor;

			ctx.globalAlpha = isDimmed ? 0.16 : 1;

			// Soft glow halo for hubs, focused, selected, or hovered nodes
			if ((n.kind !== "media" && !isDimmed) || isHovered || isSelected || isFocused) {
				const glowR = n.radius + (isHovered || isSelected || isFocused ? 9 : 4.5);
				ctx.beginPath();
				ctx.arc(n.x, n.y, glowR, 0, Math.PI * 2);
				ctx.fillStyle = n.color;
				ctx.globalAlpha = isHovered || isSelected || isFocused ? 0.28 : 0.14;
				ctx.fill();
				ctx.globalAlpha = isDimmed ? 0.16 : 1;
			}

			if (n.kind === "franchise") {
				// Crisp rotated diamond silhouette for franchises/sagas
				const r = n.radius * 1.12;
				ctx.beginPath();
				ctx.moveTo(n.x, n.y - r);
				ctx.lineTo(n.x + r, n.y);
				ctx.lineTo(n.x, n.y + r);
				ctx.lineTo(n.x - r, n.y);
				ctx.closePath();
				ctx.fillStyle = n.color;
				ctx.fill();
				ctx.lineWidth = isSelected || isHovered || isFocused ? 2.4 : 1.4;
				ctx.strokeStyle =
					isSelected || isHovered || isFocused ? "#ffffff" : bgPrimary;
				ctx.stroke();
			} else if (n.kind !== "media") {
				// Distinct double-ring hub for Directors, Cast, Lists, Genres
				ctx.beginPath();
				ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
				ctx.fillStyle = bgPrimary;
				ctx.fill();
				ctx.lineWidth = isSelected || isHovered || isFocused ? 3 : 2.2;
				ctx.strokeStyle = n.color;
				ctx.stroke();

				ctx.beginPath();
				ctx.arc(n.x, n.y, Math.max(2.5, n.radius * 0.48), 0, Math.PI * 2);
				ctx.fillStyle = n.color;
				ctx.fill();
			} else {
				// Media circle node
				ctx.beginPath();
				ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
				ctx.fillStyle = n.color;
				ctx.fill();
				if (isSelected || isHovered || isFocused) {
					ctx.lineWidth = 2.4;
					ctx.strokeStyle = "#e5a94c";
					ctx.stroke();
				} else {
					ctx.lineWidth = 1;
					ctx.strokeStyle = bgPrimary;
					ctx.stroke();
				}
			}
		};

		for (const n of g.nodes) {
			if (n.kind === "media") drawNode(n);
		}
		for (const n of g.nodes) {
			if (n.kind !== "media") drawNode(n);
		}

		ctx.restore();

		// 3. Crisp Screen-Space Labels with LOD & Collision Avoidance
		const placedBoxes: LabelBox[] = [];
		const candidates: Array<{ node: GraphNode; priority: number; pill: boolean }> = [];
		const smallGraph = g.nodes.length <= 75;

		for (const n of g.nodes) {
			const sx = (n.x - cam.x) * cam.zoom + w / 2;
			const sy = (n.y - cam.y) * cam.zoom + h / 2;
			if (sx < -120 || sx > w + 120 || sy < -40 || sy > h + 40) continue;

			const isHovered = n.id === hoveredId;
			const isSelected = n.id === selectedId;
			const isFocused = n.id === g.focusResolvedId;
			const isNeighbor = activeNeighbors?.has(n.id) ?? false;

			if (isHovered) {
				candidates.push({ node: n, priority: 1000, pill: true });
			} else if (isSelected) {
				candidates.push({ node: n, priority: 950, pill: true });
			} else if (isFocused) {
				candidates.push({ node: n, priority: 920, pill: true });
			} else if (isNeighbor) {
				candidates.push({ node: n, priority: 700 + n.degree, pill: true });
			} else if (activeId) {
				// Skip dimmed labels when hovering/selecting something specific
				continue;
			} else if (n.kind !== "media") {
				if (smallGraph || cam.zoom >= 0.48 || n.degree >= 4) {
					candidates.push({ node: n, priority: 400 + n.degree * 6, pill: false });
				}
			} else if (smallGraph || cam.zoom >= 0.95) {
				candidates.push({ node: n, priority: 150 + n.degree * 5, pill: false });
			}
		}

		candidates.sort((a, b) => b.priority - a.priority);

		ctx.textAlign = "center";
		ctx.textBaseline = "middle";

		for (const cand of candidates) {
			const n = cand.node;
			const sx = (n.x - cam.x) * cam.zoom + w / 2;
			const sy = (n.y - cam.y) * cam.zoom + h / 2;
			const screenR = n.radius * cam.zoom;
			const labelText =
				n.label.length > 30 ? `${n.label.slice(0, 29).trimEnd()}…` : n.label;
			const isHub = n.kind !== "media";
			const fontSize = cand.pill ? 12 : isHub ? 11.5 : 10.5;
			ctx.font = `${isHub || cand.pill ? "600" : "500"} ${fontSize}px var(--font-interface, Inter, system-ui, sans-serif)`;

			const textW = ctx.measureText(labelText).width;
			const padX = cand.pill ? 7 : 3;
			const boxW = textW + padX * 2;
			const boxH = fontSize + (cand.pill ? 8 : 4);
			const ly = sy + screenR + boxH / 2 + 5;
			const box: LabelBox = {
				x1: sx - boxW / 2,
				y1: ly - boxH / 2,
				x2: sx + boxW / 2,
				y2: ly + boxH / 2,
			};

			// Priority >= 900 (hovered/selected/focused) always renders
			if (cand.priority < 900 && placedBoxes.some((b) => boxesOverlap(b, box))) {
				continue;
			}
			placedBoxes.push(box);

			if (cand.pill) {
				ctx.globalAlpha = 0.94;
				drawRoundedRect(ctx, box.x1, box.y1, boxW, boxH, 6);
				ctx.fillStyle = isLightTheme ? "rgba(255, 255, 255, 0.94)" : "rgba(14, 16, 22, 0.92)";
				ctx.fill();
				ctx.lineWidth = 1;
				ctx.strokeStyle = n.color;
				ctx.stroke();

				ctx.globalAlpha = 1;
				ctx.fillStyle = textNormal;
				ctx.fillText(labelText, sx, ly + 0.5);
			} else {
				ctx.globalAlpha = isHub ? 0.92 : 0.78;
				ctx.fillStyle = isLightTheme ? "rgba(255,255,255,0.72)" : "rgba(10,12,18,0.68)";
				drawRoundedRect(ctx, box.x1, box.y1, boxW, boxH, 4);
				ctx.fill();

				ctx.globalAlpha = isHub ? 0.96 : 0.85;
				ctx.fillStyle = isHub ? n.color : textNormal;
				ctx.fillText(labelText, sx, ly + 0.5);
			}
		}

		ctx.restore();
	}, []);

	const kickLoop = useCallback(() => {
		if (rafRef.current !== null) return;

		const tick = () => {
			rafRef.current = null;
			let keepRunning = false;

			// 1. Physics step
			if (alphaRef.current > 0.008) {
				stepForceSimulation(
					graphRef.current,
					alphaRef.current,
					Boolean(graphRef.current.focusResolvedId)
				);
				alphaRef.current *= 0.965;
				keepRunning = true;
			}

			// 2. Smooth camera lerp
			const target = targetCamRef.current;
			if (target) {
				const cam = camRef.current;
				const lerp = 0.16;
				cam.x += (target.x - cam.x) * lerp;
				cam.y += (target.y - cam.y) * lerp;
				cam.zoom += (target.zoom - cam.zoom) * lerp;
				if (
					Math.abs(target.x - cam.x) < 0.4 &&
					Math.abs(target.y - cam.y) < 0.4 &&
					Math.abs(target.zoom - cam.zoom) < 0.004
				) {
					camRef.current = { ...target };
					targetCamRef.current = null;
				} else {
					keepRunning = true;
				}
			}

			drawFrame();

			if (keepRunning) {
				rafRef.current = window.requestAnimationFrame(tick);
			}
		};

		rafRef.current = window.requestAnimationFrame(tick);
	}, [drawFrame]);

	// ResizeObserver to keep HiDPI canvas sharp (deferred to rAF to avoid RO loop warning)
	useEffect(() => {
		const wrap = wrapRef.current;
		const canvas = canvasRef.current;
		if (!wrap || !canvas) return;

		let resizeRaf: number | null = null;
		const updateSize = () => {
			resizeRaf = null;
			const rect = wrap.getBoundingClientRect();
			const dpr = Math.min(2, window.devicePixelRatio || 1);
			const w = Math.max(1, Math.floor(rect.width));
			const h = Math.max(1, Math.floor(rect.height));
			if (
				sizeRef.current.w === w &&
				sizeRef.current.h === h &&
				sizeRef.current.dpr === dpr
			) {
				return;
			}
			sizeRef.current = { w, h, dpr };
			canvas.width = Math.floor(w * dpr);
			canvas.height = Math.floor(h * dpr);
			drawFrame();
		};

		const scheduleUpdate = () => {
			if (resizeRaf !== null) return;
			resizeRaf = window.requestAnimationFrame(updateSize);
		};

		updateSize();
		const ro = new ResizeObserver(scheduleUpdate);
		ro.observe(wrap);
		return () => {
			ro.disconnect();
			if (resizeRaf !== null) window.cancelAnimationFrame(resizeRaf);
		};
	}, [drawFrame]);

	// Re-settle & fit camera whenever graph changes
	useEffect(() => {
		alphaRef.current = graph.focusResolvedId ? 0.36 : 0.42;
		fitCameraToGraph(false);
		kickLoop();
	}, [graph, fitCameraToGraph, kickLoop]);

	// Redraw immediately on selection change
	useEffect(() => {
		drawFrame();
	}, [selectedNodeId, drawFrame]);

	// Cleanup RAF on unmount
	useEffect(() => {
		return () => {
			if (rafRef.current !== null) {
				window.cancelAnimationFrame(rafRef.current);
				rafRef.current = null;
			}
		};
	}, []);

	// Non-passive wheel zoom listener so scrolling zooms smoothly without scrolling the page
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;

		const onWheel = (e: WheelEvent) => {
			e.preventDefault();
			const rect = canvas.getBoundingClientRect();
			const sx = e.clientX - rect.left;
			const sy = e.clientY - rect.top;
			const before = screenToWorld(sx, sy);

			const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
			const cam = camRef.current;
			const nextZoom = clamp(cam.zoom * factor, 0.14, 3.6);
			const { w, h } = sizeRef.current;
			targetCamRef.current = null;
			camRef.current = {
				zoom: nextZoom,
				x: before.x - (sx - w / 2) / nextZoom,
				y: before.y - (sy - h / 2) / nextZoom,
			};
			drawFrame();
		};

		canvas.addEventListener("wheel", onWheel, { passive: false });
		return () => canvas.removeEventListener("wheel", onWheel);
	}, [drawFrame, screenToWorld]);

	const enterFocusOnNode = useCallback(
		(node: GraphNode) => {
			const nextDepth: 1 | 2 = node.kind === "media" ? 2 : 1;
			setOptions((prev) => ({
				...prev,
				layers:
					node.kind === "media"
						? { ...prev.layers, franchise: true, director: true, cast: true, list: true }
						: { ...prev.layers, [node.kind]: true },
				focusNodeId: node.id,
				focusDepth: nextDepth,
			}));
			setSelectedNodeId(node.id);
			setInspectorOpen(true);
			onFocusNodeChange?.(node.id);
		},
		[onFocusNodeChange]
	);

	const exitFocusMode = useCallback(() => {
		setOptions((prev) => ({ ...prev, focusNodeId: null }));
		onFocusNodeChange?.(null);
	}, [onFocusNodeChange]);

	const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
		if (e.button !== 0) return;
		const rect = e.currentTarget.getBoundingClientRect();
		const sx = e.clientX - rect.left;
		const sy = e.clientY - rect.top;
		const hit = findNodeAtScreen(sx, sy);

		e.currentTarget.setPointerCapture(e.pointerId);
		targetCamRef.current = null;

		if (hit) {
			hit.pinned = true;
			dragRef.current = {
				mode: "node",
				nodeId: hit.id,
				startScreenX: sx,
				startScreenY: sy,
				startCamX: camRef.current.x,
				startCamY: camRef.current.y,
				moved: false,
			};
		} else {
			dragRef.current = {
				mode: "pan",
				nodeId: null,
				startScreenX: sx,
				startScreenY: sy,
				startCamX: camRef.current.x,
				startCamY: camRef.current.y,
				moved: false,
			};
		}
	};

	const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
		const rect = e.currentTarget.getBoundingClientRect();
		const sx = e.clientX - rect.left;
		const sy = e.clientY - rect.top;
		const drag = dragRef.current;

		if (drag.mode === "node" && drag.nodeId) {
			const node = graphRef.current.nodeById.get(drag.nodeId);
			if (node) {
				if (
					Math.abs(sx - drag.startScreenX) > 3 ||
					Math.abs(sy - drag.startScreenY) > 3
				) {
					drag.moved = true;
				}
				const world = screenToWorld(sx, sy);
				node.x = world.x;
				node.y = world.y;
				node.vx = 0;
				node.vy = 0;
				alphaRef.current = Math.max(alphaRef.current, 0.16);
				kickLoop();
			}
			return;
		}

		if (drag.mode === "pan") {
			const dx = sx - drag.startScreenX;
			const dy = sy - drag.startScreenY;
			if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
				drag.moved = true;
			}
			camRef.current = {
				...camRef.current,
				x: drag.startCamX - dx / camRef.current.zoom,
				y: drag.startCamY - dy / camRef.current.zoom,
			};
			drawFrame();
			return;
		}

		// Hover hit-test
		const hit = findNodeAtScreen(sx, sy);
		const nextHoverId = hit?.id ?? null;
		if (nextHoverId !== hoveredIdRef.current) {
			hoveredIdRef.current = nextHoverId;
			e.currentTarget.style.cursor = nextHoverId ? "pointer" : "grab";
			drawFrame();
		}
	};

	const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
		const drag = dragRef.current;
		if (drag.mode === "node" && drag.nodeId) {
			const node = graphRef.current.nodeById.get(drag.nodeId);
			if (node && node.id !== graphRef.current.focusResolvedId) {
				node.pinned = false;
			}
			if (!drag.moved && node) {
				setSelectedNodeId(node.id);
				setInspectorOpen(true);
			}
		} else if (drag.mode === "pan" && !drag.moved) {
			setSelectedNodeId(null);
		}
		dragRef.current = {
			mode: "none",
			nodeId: null,
			startScreenX: 0,
			startScreenY: 0,
			startCamX: 0,
			startCamY: 0,
			moved: false,
		};
		if (e.currentTarget.hasPointerCapture(e.pointerId)) {
			e.currentTarget.releasePointerCapture(e.pointerId);
		}
	};

	const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
		const rect = e.currentTarget.getBoundingClientRect();
		const hit = findNodeAtScreen(e.clientX - rect.left, e.clientY - rect.top);
		if (hit) {
			enterFocusOnNode(hit);
		}
	};

	const toggleLayer = (layer: GraphEdgeKind) => {
		setOptions((prev) => ({
			...prev,
			layers: { ...prev.layers, [layer]: !prev.layers[layer] },
		}));
	};

	const selectedNode = selectedNodeId ? graph.nodeById.get(selectedNodeId) ?? null : null;
	const focusedNode = graph.focusResolvedId
		? graph.nodeById.get(graph.focusResolvedId) ?? null
		: null;

	const selectedDirectNeighbors = useMemo(() => {
		if (!selectedNode) return [];
		const ids = Array.from(graph.adjacency.get(selectedNode.id) ?? []);
		return ids
			.map((id) => graph.nodeById.get(id))
			.filter((n): n is GraphNode => Boolean(n))
			.sort((a, b) => {
				if (a.kind !== b.kind) return a.kind.localeCompare(b.kind);
				return (b.avgRating ?? 0) - (a.avgRating ?? 0) || b.degree - a.degree;
			});
	}, [graph, selectedNode]);

	const selectedRelatedMedia = useMemo(() => {
		if (!selectedNode || selectedNode.kind !== "media") return [];
		return getRelatedMediaForNode(graph, selectedNode.id, 10);
	}, [graph, selectedNode]);

	const handleOpenHubInLibrary = (hub: GraphNode) => {
		if (hub.kind === "franchise" && hub.hubKey) {
			onApplyLibraryFilter({ franchise: hub.hubKey, sortBy: "year_asc" });
			return;
		}
		if (hub.kind === "genre" && hub.hubKey) {
			onApplyLibraryFilter({ genre: hub.hubKey });
			return;
		}
		onApplyLibraryFilter({ searchQuery: hub.label });
	};

	const layerButtons: Array<{ id: GraphEdgeKind; label: string }> = [
		{ id: "franchise", label: t("connections.layer.franchise") },
		{ id: "director", label: t("connections.layer.director") },
		{ id: "cast", label: t("connections.layer.cast") },
		{ id: "list", label: t("connections.layer.list") },
		{ id: "genre", label: t("connections.layer.genre") },
	];

	return (
		<div className="cvh-connections-view">
			{/* Top Control Bar */}
			<div className="cvh-connections-bar">
				<div className="cvh-connections-bar-row">
					<div className="cvh-connections-search-wrap">
						<SearchIcon size={14} className="cvh-connections-search-icon" />
						<input
							type="text"
							className="cvh-connections-search-input"
							placeholder={t("connections.searchPlaceholder")}
							value={searchQuery}
							onFocus={() => setSearchFocused(true)}
							onBlur={() => window.setTimeout(() => setSearchFocused(false), 160)}
							onChange={(e) => setSearchQuery(e.target.value)}
						/>
						{searchQuery && (
							<button
								type="button"
								className="cvh-connections-search-clear"
								onClick={() => setSearchQuery("")}
							>
								<CloseIcon size={12} />
							</button>
						)}
						{searchFocused && searchResults.length > 0 && (
							<div className="cvh-connections-search-menu">
								{searchResults.map((node) => (
									<button
										key={node.id}
										type="button"
										className="cvh-connections-search-item"
										onMouseDown={(e) => e.preventDefault()}
										onClick={() => {
											setSelectedNodeId(node.id);
											setInspectorOpen(true);
											setSearchQuery("");
											setSearchFocused(false);
											flyToNode(node, 1.15);
											kickLoop();
										}}
									>
										<span
											className="cvh-connections-dot"
											style={{ backgroundColor: node.color }}
										/>
										<span className="cvh-connections-search-label">
											{node.label}
										</span>
										<span className="cvh-connections-search-kind">
											{kindLabel(node.kind)} · {node.degree}
										</span>
									</button>
								))}
							</div>
						)}
					</div>

					<div className="cvh-connections-layers">
						{layerButtons.map((layer) => {
							const active = options.layers[layer.id];
							const count = graph.stats.hubCounts[layer.id];
							return (
								<button
									key={layer.id}
									type="button"
									className={`cvh-connections-layer-pill ${active ? "is-active" : ""}`}
									style={
										{
											"--cvh-layer-color": GRAPH_KIND_COLORS[layer.id],
										} as React.CSSProperties
									}
									onClick={() => toggleLayer(layer.id)}
								>
									<span className="cvh-connections-layer-dot" />
									<span>{layer.label}</span>
									{active && (
										<span className="cvh-connections-layer-count">{count}</span>
									)}
								</button>
							);
						})}

						{options.layers.cast && !options.focusNodeId && (
							<div className="cvh-connections-cast-min">
								<span>{t("connections.castMinLabel")}</span>
								{([2, 3, 5] as const).map((minVal) => (
									<button
										key={minVal}
										type="button"
										className={`cvh-connections-mini-btn ${options.castMinConnections === minVal ? "is-active" : ""}`}
										onClick={() =>
											setOptions((prev) => ({
												...prev,
												castMinConnections: minVal,
											}))
										}
									>
										{minVal}+
									</button>
								))}
							</div>
						)}
					</div>

					<div className="cvh-connections-quick-filters">
						<div className="cvh-connections-seg">
							<button
								type="button"
								className={`cvh-connections-seg-btn ${options.scope === "all" ? "is-active" : ""}`}
								onClick={() => setOptions((prev) => ({ ...prev, scope: "all" }))}
							>
								{t("connections.scope.all")}
							</button>
							<button
								type="button"
								className={`cvh-connections-seg-btn ${options.scope === "watched" ? "is-active" : ""}`}
								onClick={() =>
									setOptions((prev) => ({ ...prev, scope: "watched" }))
								}
							>
								{t("connections.scope.watched")}
							</button>
						</div>

						<button
							type="button"
							className={`cvh-connections-filter-chip ${options.minRating >= 8 ? "is-active" : ""}`}
							onClick={() =>
								setOptions((prev) => ({
									...prev,
									minRating: prev.minRating >= 8 ? 0 : 8,
								}))
							}
						>
							{t("connections.filter.fourPlus")}
						</button>
						<button
							type="button"
							className={`cvh-connections-filter-chip is-fav ${options.onlyFavorites ? "is-active" : ""}`}
							title={t("connections.filter.favorites")}
							onClick={() =>
								setOptions((prev) => ({
									...prev,
									onlyFavorites: !prev.onlyFavorites,
								}))
							}
						>
							<HeartIcon filled={options.onlyFavorites} size={12} />
							<span>{t("connections.filter.favorites")}</span>
						</button>
						<button
							type="button"
							className={`cvh-connections-filter-chip is-cinema ${options.onlyCinema ? "is-active" : ""}`}
							title={t("connections.filter.cinema")}
							onClick={() =>
								setOptions((prev) => ({
									...prev,
									onlyCinema: !prev.onlyCinema,
								}))
							}
						>
							<TicketIcon size={12} />
							<span>{t("connections.filter.cinema")}</span>
						</button>
					</div>
				</div>
			</div>

			{/* Full-Bleed Canvas Observatory + Collapsible Inspector */}
			<div className="cvh-connections-stage">
				<div ref={wrapRef} className="cvh-connections-canvas-wrap">
					{graph.nodes.length === 0 ? (
						<div className="cvh-connections-empty">
							<NetworkIcon size={30} className="cvh-muted" />
							<h3>{t("connections.emptyTitle")}</h3>
							<p className="cvh-muted">{t("connections.emptyDesc")}</p>
							<button
								type="button"
								className="cvh-btn-primary cvh-btn-sm"
								onClick={() => {
									setOptions({ ...DEFAULT_CONNECTIONS_OPTIONS });
									onFocusNodeChange?.(null);
								}}
							>
								{t("connections.resetFilters")}
							</button>
						</div>
					) : (
						<canvas
							ref={canvasRef}
							className="cvh-connections-canvas"
							onPointerDown={handlePointerDown}
							onPointerMove={handlePointerMove}
							onPointerUp={handlePointerUp}
							onPointerCancel={handlePointerUp}
							onDoubleClick={handleDoubleClick}
						/>
					)}

					{/* Floating Focus Mode Banner */}
					{focusedNode && (
						<div className="cvh-connections-focus-pill">
							<span
								className="cvh-connections-dot"
								style={{ backgroundColor: focusedNode.color }}
							/>
							<span className="cvh-connections-focus-label">
								<strong>{t("connections.focusBanner")}</strong> {focusedNode.label}
							</span>
							<div className="cvh-connections-focus-hops">
								<button
									type="button"
									className={`cvh-connections-mini-btn ${options.focusDepth === 1 ? "is-active" : ""}`}
									onClick={() =>
										setOptions((prev) => ({ ...prev, focusDepth: 1 }))
									}
								>
									{t("connections.focusHop1")}
								</button>
								<button
									type="button"
									className={`cvh-connections-mini-btn ${options.focusDepth === 2 ? "is-active" : ""}`}
									onClick={() =>
										setOptions((prev) => ({ ...prev, focusDepth: 2 }))
									}
								>
									{t("connections.focusHop2")}
								</button>
							</div>
							<button
								type="button"
								className="cvh-connections-focus-exit"
								onClick={exitFocusMode}
							>
								<CloseIcon size={12} />
								<span>{t("connections.exitFocus")}</span>
							</button>
						</div>
					)}

					{/* Floating Bottom-Left Camera Controls & Stats */}
					<div className="cvh-connections-hud-left">
						<div className="cvh-connections-zoom-bar">
							<button
								type="button"
								className="cvh-connections-hud-btn"
								title={t("connections.zoomIn")}
								onClick={() => {
									targetCamRef.current = {
										...camRef.current,
										zoom: clamp(camRef.current.zoom * 1.28, 0.14, 3.6),
									};
									kickLoop();
								}}
							>
								+
							</button>
							<button
								type="button"
								className="cvh-connections-hud-btn"
								title={t("connections.zoomOut")}
								onClick={() => {
									targetCamRef.current = {
										...camRef.current,
										zoom: clamp(camRef.current.zoom / 1.28, 0.14, 3.6),
									};
									kickLoop();
								}}
							>
								−
							</button>
							<button
								type="button"
								className="cvh-connections-hud-btn is-text"
								onClick={() => {
									fitCameraToGraph(true);
									kickLoop();
								}}
							>
								{t("connections.centerView")}
							</button>
							<button
								type="button"
								className="cvh-connections-hud-btn is-text"
								title={t("connections.relayout")}
								onClick={() => setLayoutSeed((s) => s + 1)}
							>
								<RefreshIcon size={12} />
								<span>{t("connections.relayout")}</span>
							</button>
						</div>
						<span className="cvh-connections-stats-pill">
							{t("connections.stats", {
								media: graph.stats.mediaNodes,
								hubs: graph.stats.hubNodes,
								edges: graph.stats.edgeCount,
							})}
						</span>
					</div>

					{/* Floating Bottom-Right Hint */}
					<div className="cvh-connections-hud-right">
						<span className="cvh-connections-hint-pill">{t("connections.hint")}</span>
					</div>

					{/* Toggle Inspector Drawer Button when collapsed */}
					{!inspectorOpen && (
						<button
							type="button"
							className="cvh-connections-drawer-reopen"
							title={t("connections.inspector.showPanel")}
							onClick={() => setInspectorOpen(true)}
						>
							<ChevronLeftIcon size={14} />
							<span>{t("connections.inspector.showPanel")}</span>
						</button>
					)}
				</div>

				{/* Collapsible Right Inspector Drawer */}
				{inspectorOpen && (
					<aside className="cvh-connections-inspector">
						<div className="cvh-connections-inspector-head">
							<span className="cvh-panel-kicker">
								<NetworkIcon size={12} />
								<span>
									{selectedNode
										? kindLabel(selectedNode.kind)
										: t("connections.inspector.topHubs")}
								</span>
							</span>
							<button
								type="button"
								className="cvh-icon-btn"
								title={t("connections.inspector.hidePanel")}
								onClick={() => setInspectorOpen(false)}
							>
								<ChevronRightIcon size={14} />
							</button>
						</div>

						<div className="cvh-connections-inspector-body">
							{!selectedNode ? (
								<>
									<p className="cvh-connections-inspector-desc">
										{t("connections.inspector.topHubsDesc")}
									</p>
									<div className="cvh-connections-hub-list">
										{graph.stats.topHubs.map((hub) => (
											<button
												key={hub.id}
												type="button"
												className="cvh-connections-hub-row"
												onClick={() => {
													setSelectedNodeId(hub.id);
													flyToNode(hub, 1.0);
													kickLoop();
												}}
												onDoubleClick={() => enterFocusOnNode(hub)}
											>
												<span
													className="cvh-connections-dot"
													style={{ backgroundColor: hub.color }}
												/>
												<div className="cvh-connections-hub-meta">
													<span className="cvh-connections-hub-name">
														{hub.label}
													</span>
													<span className="cvh-connections-hub-sub">
														{kindLabel(hub.kind)} ·{" "}
														{t("connections.inspector.worksCount", {
															count: hub.degree,
														})}
														{hub.avgRating !== null
															? ` · ${formatRating(hub.avgRating, settings.ratingDisplayMode)}`
															: ""}
													</span>
												</div>
											</button>
										))}
									</div>
								</>
							) : selectedNode.kind === "media" && selectedNode.mediaItem ? (
								<>
									<div className="cvh-connections-media-head">
										{selectedNode.mediaItem.posterUrl && (
											<img
												src={selectedNode.mediaItem.posterUrl}
												alt={selectedNode.label}
												className="cvh-connections-mini-poster"
											/>
										)}
										<div className="cvh-connections-media-info">
											<h4>{selectedNode.label}</h4>
											<div className="cvh-connections-media-meta">
												{selectedNode.mediaItem.year && (
													<span>{selectedNode.mediaItem.year}</span>
												)}
												{selectedNode.mediaItem.rating !== undefined && (
													<span className="cvh-connections-star-pill">
														{formatRating(
															selectedNode.mediaItem.rating,
															settings.ratingDisplayMode
														)}
													</span>
												)}
											</div>
											<div className="cvh-connections-media-badges">
												{selectedNode.mediaItem.favorite && (
													<span className="cvh-pill cvh-pill-fav">
														<HeartIcon filled size={10} />
													</span>
												)}
												{selectedNode.mediaItem.seenInCinema && (
													<span className="cvh-pill cvh-pill-cinema">
														<TicketIcon size={10} />
													</span>
												)}
											</div>
										</div>
									</div>

									<div className="cvh-connections-action-stack">
										<button
											type="button"
											className="cvh-btn-primary cvh-btn-sm"
											onClick={() => onSelectItem(selectedNode.mediaItem!)}
										>
											<ExternalLinkIcon size={13} />
											<span>{t("connections.openDetail")}</span>
										</button>
										<button
											type="button"
											className="cvh-btn-secondary cvh-btn-sm"
											onClick={() =>
												graph.focusResolvedId === selectedNode.id
													? exitFocusMode()
													: enterFocusOnNode(selectedNode)
											}
										>
											<NetworkIcon size={13} />
											<span>
												{graph.focusResolvedId === selectedNode.id
													? t("connections.exitFocus")
													: t("connections.focusConstellation")}
											</span>
										</button>
									</div>

									{selectedDirectNeighbors.length > 0 && (
										<div className="cvh-connections-section">
											<span className="cvh-panel-kicker">
												{t("connections.inspector.directLinks")} (
												{selectedDirectNeighbors.length})
											</span>
											<div className="cvh-connections-chip-wrap">
												{selectedDirectNeighbors.map((nb) => (
													<button
														key={nb.id}
														type="button"
														className="cvh-connections-link-chip"
														style={
															{
																"--cvh-layer-color": nb.color,
															} as React.CSSProperties
														}
														onClick={() => {
															setSelectedNodeId(nb.id);
															flyToNode(nb, 1.05);
															kickLoop();
														}}
													>
														<span className="cvh-connections-layer-dot" />
														<span>{nb.label}</span>
														<span className="cvh-muted">
															{nb.degree}
														</span>
													</button>
												))}
											</div>
										</div>
									)}

									{selectedRelatedMedia.length > 0 && (
										<div className="cvh-connections-section">
											<span className="cvh-panel-kicker">
												{t("connections.inspector.relatedWorks")} (
												{selectedRelatedMedia.length})
											</span>
											<div className="cvh-connections-works-list">
												{selectedRelatedMedia.map(({ node, sharedHubs }) => (
													<button
														key={node.id}
														type="button"
														className="cvh-connections-work-row"
														onClick={() => {
															setSelectedNodeId(node.id);
															flyToNode(node, 1.1);
															kickLoop();
														}}
														onDoubleClick={() => {
															if (node.mediaItem) {
																onSelectItem(node.mediaItem);
															}
														}}
													>
														{node.mediaItem?.posterUrl ? (
															<img
																src={node.mediaItem.posterUrl}
																alt=""
																className="cvh-connections-row-thumb"
															/>
														) : (
															<span className="cvh-connections-row-thumb is-placeholder" />
														)}
														<div className="cvh-connections-hub-meta">
															<span className="cvh-connections-hub-name">
																{node.label}
															</span>
															<span className="cvh-connections-hub-sub">
																{node.mediaItem?.year
																	? `${node.mediaItem.year} · `
																	: ""}
																{t(
																	"connections.inspector.sharedLinks",
																	{ count: sharedHubs.length }
																)}
															</span>
														</div>
														{node.mediaItem?.rating !== undefined && (
															<span className="cvh-connections-row-rating">
																{formatRating(
																	node.mediaItem.rating,
																	settings.ratingDisplayMode
																)}
															</span>
														)}
													</button>
												))}
											</div>
										</div>
									)}
								</>
							) : (
								<>
									<div className="cvh-connections-hub-hero">
										<span
											className="cvh-connections-kind-pill"
											style={
												{
													"--cvh-layer-color": selectedNode.color,
												} as React.CSSProperties
											}
										>
											<span className="cvh-connections-layer-dot" />
											<span>{kindLabel(selectedNode.kind)}</span>
										</span>
										<h4>{selectedNode.label}</h4>
										<div className="cvh-connections-kpi-strip">
											<span>
												{t("connections.inspector.worksCount", {
													count: selectedNode.degree,
												})}
											</span>
											{selectedNode.avgRating !== null && (
												<span className="cvh-connections-star-pill">
													{t("connections.inspector.avgRating", {
														rating: formatRating(
															selectedNode.avgRating,
															settings.ratingDisplayMode
														),
													})}
												</span>
											)}
											<span>
												{t("connections.inspector.watchedCount", {
													count: selectedNode.watchedCount,
												})}
											</span>
										</div>
									</div>

									<div className="cvh-connections-action-stack">
										<button
											type="button"
											className="cvh-btn-primary cvh-btn-sm"
											onClick={() =>
												graph.focusResolvedId === selectedNode.id
													? exitFocusMode()
													: enterFocusOnNode(selectedNode)
											}
										>
											<NetworkIcon size={13} />
											<span>
												{graph.focusResolvedId === selectedNode.id
													? t("connections.exitFocus")
													: t("connections.focusConstellation")}
											</span>
										</button>
										<button
											type="button"
											className="cvh-btn-secondary cvh-btn-sm"
											onClick={() => handleOpenHubInLibrary(selectedNode)}
										>
											<ExternalLinkIcon size={13} />
											<span>{t("connections.viewInLibrary")}</span>
										</button>
									</div>

									<div className="cvh-connections-section">
										<span className="cvh-panel-kicker">
											{t("connections.inspector.connectedWorks")} (
											{selectedDirectNeighbors.length})
										</span>
										<div className="cvh-connections-works-list">
											{selectedDirectNeighbors.map((work) => (
												<button
													key={work.id}
													type="button"
													className="cvh-connections-work-row"
													onClick={() => {
														setSelectedNodeId(work.id);
														flyToNode(work, 1.15);
														kickLoop();
													}}
													onDoubleClick={() => {
														if (work.mediaItem) {
															onSelectItem(work.mediaItem);
														}
													}}
												>
													{work.mediaItem?.posterUrl ? (
														<img
															src={work.mediaItem.posterUrl}
															alt=""
															className="cvh-connections-row-thumb"
														/>
													) : (
														<span className="cvh-connections-row-thumb is-placeholder" />
													)}
													<div className="cvh-connections-hub-meta">
														<span className="cvh-connections-hub-name">
															{work.label}
														</span>
														<span className="cvh-connections-hub-sub">
															{work.mediaItem?.year ?? "—"}
														</span>
													</div>
													{work.mediaItem?.rating !== undefined && (
														<span className="cvh-connections-row-rating">
															{formatRating(
																work.mediaItem.rating,
																settings.ratingDisplayMode
															)}
														</span>
													)}
												</button>
											))}
										</div>
									</div>
								</>
							)}
						</div>
					</aside>
				)}
			</div>
		</div>
	);
};
