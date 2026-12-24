import type { MediaItem } from "../types/media";
import type { CuratedList } from "./curatedLists";
import { isItemInListLinks } from "./curatedLists";

export type GraphEdgeKind = "franchise" | "director" | "cast" | "list" | "genre";
export type GraphNodeKind = "media" | GraphEdgeKind;

export interface ConnectionsLayerFlags {
	franchise: boolean;
	director: boolean;
	cast: boolean;
	list: boolean;
	genre: boolean;
}

export interface ConnectionsGraphOptions {
	layers: ConnectionsLayerFlags;
	scope: "all" | "watched";
	onlyFavorites: boolean;
	onlyCinema: boolean;
	minRating: number; // 0 (any) or canonical 0-10 threshold (e.g. 8 = 4★+)
	minHubConnections: number; // minimum works per hub for franchise/director/genre (default 2)
	castMinConnections: number; // minimum works per cast hub in global mode (default 3)
	includeIsolatedMedia: boolean;
	focusNodeId: string | null;
	focusDepth: 1 | 2;
}

export const DEFAULT_CONNECTIONS_OPTIONS: ConnectionsGraphOptions = {
	layers: {
		franchise: true,
		director: true,
		cast: false,
		list: true,
		genre: false,
	},
	scope: "all",
	onlyFavorites: false,
	onlyCinema: false,
	minRating: 0,
	minHubConnections: 2,
	castMinConnections: 3,
	includeIsolatedMedia: false,
	focusNodeId: null,
	focusDepth: 2,
};

export const GRAPH_KIND_COLORS: Record<GraphNodeKind, string> = {
	media: "#e2e8f0",
	franchise: "#e5a94c",
	director: "#38bdf8",
	cast: "#a855f7",
	list: "#fb923c",
	genre: "#34d399",
};

export interface GraphNode {
	id: string;
	kind: GraphNodeKind;
	label: string;
	subtitle?: string;
	degree: number;
	radius: number;
	color: string;
	mediaItem?: MediaItem;
	hubKey?: string;
	connectedMediaIds: string[];
	avgRating: number | null;
	watchedCount: number;
	x: number;
	y: number;
	vx: number;
	vy: number;
	pinned?: boolean;
}

export interface GraphEdge {
	id: string;
	source: string;
	target: string;
	kind: GraphEdgeKind;
}

export interface ConnectionsGraphStats {
	totalNodes: number;
	mediaNodes: number;
	hubNodes: number;
	edgeCount: number;
	hubCounts: Record<GraphEdgeKind, number>;
	topHubs: GraphNode[];
}

export interface ConnectionsGraphData {
	nodes: GraphNode[];
	edges: GraphEdge[];
	nodeById: Map<string, GraphNode>;
	adjacency: Map<string, Set<string>>;
	stats: ConnectionsGraphStats;
	focusResolvedId: string | null;
}

export function makeMediaNodeId(mediaId: string): string {
	return `media:${mediaId}`;
}

export function normalizeEntityKey(raw: string): string {
	return raw
		.trim()
		.toLowerCase()
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/\s+/g, " ");
}

export function makeHubNodeId(kind: GraphEdgeKind, rawKey: string): string {
	return `${kind}:${normalizeEntityKey(rawKey)}`;
}

interface RawHubBucket {
	id: string;
	kind: GraphEdgeKind;
	label: string;
	hubKey: string;
	mediaItems: MediaItem[];
}

function isWatchedItem(item: MediaItem): boolean {
	return item.status === "Assistido" || item.watchCount > 0 || item.watchLog.length > 0;
}

function filterMediaForGraph(
	items: MediaItem[],
	options: ConnectionsGraphOptions
): MediaItem[] {
	return items.filter((item) => {
		if (options.scope === "watched" && !isWatchedItem(item)) return false;
		if (options.onlyFavorites && !item.favorite) return false;
		if (options.onlyCinema && !item.seenInCinema) return false;
		if (options.minRating > 0 && (item.rating ?? 0) < options.minRating) return false;
		return true;
	});
}

function computeAvgRating(items: MediaItem[]): number | null {
	let sum = 0;
	let count = 0;
	for (const item of items) {
		if (item.rating !== undefined && item.rating > 0) {
			sum += item.rating;
			count += 1;
		}
	}
	return count > 0 ? sum / count : null;
}

function computeMediaRadius(item: MediaItem, degree: number): number {
	const base = 5.5;
	const ratingBoost = item.rating !== undefined ? (item.rating / 10) * 2.4 : 0;
	const favBoost = item.favorite ? 1.2 : 0;
	const degBoost = Math.min(3.5, Math.sqrt(Math.max(0, degree)) * 1.15);
	return Number((base + ratingBoost + favBoost + degBoost).toFixed(2));
}

function computeHubRadius(kind: GraphEdgeKind, degree: number): number {
	const base = kind === "franchise" || kind === "list" ? 9.5 : 8.5;
	const boost = Math.min(13, Math.sqrt(Math.max(1, degree)) * 2.55);
	return Number((base + boost).toFixed(2));
}

function getMediaNodeColor(item: MediaItem): string {
	if (item.favorite) return "#f43f5e";
	if (item.seenInCinema) return "#c084fc";
	if (isWatchedItem(item)) return "#e2e8f0";
	return "#64748b";
}

function collectRawHubs(
	items: MediaItem[],
	lists: CuratedList[],
	layers: ConnectionsLayerFlags
): Map<string, RawHubBucket> {
	const hubs = new Map<string, RawHubBucket>();

	const addToHub = (kind: GraphEdgeKind, displayLabel: string, hubKey: string, item: MediaItem) => {
		const cleanLabel = displayLabel.trim();
		if (!cleanLabel) return;
		const id = kind === "list" ? `list:${hubKey}` : makeHubNodeId(kind, hubKey);
		let bucket = hubs.get(id);
		if (!bucket) {
			bucket = {
				id,
				kind,
				label: cleanLabel,
				hubKey: kind === "list" ? hubKey : cleanLabel,
				mediaItems: [],
			};
			hubs.set(id, bucket);
		}
		if (!bucket.mediaItems.some((m) => m.id === item.id)) {
			bucket.mediaItems.push(item);
		}
	};

	for (const item of items) {
		if (layers.franchise && item.franchise?.trim()) {
			addToHub("franchise", item.franchise, item.franchise, item);
		}
		if (layers.director) {
			for (const dir of item.directors) {
				if (dir.trim()) addToHub("director", dir, dir, item);
			}
		}
		if (layers.cast) {
			for (const actor of item.cast) {
				if (actor.trim()) addToHub("cast", actor, actor, item);
			}
		}
		if (layers.genre) {
			for (const genre of item.genres) {
				if (genre.trim()) addToHub("genre", genre, genre, item);
			}
		}
	}

	if (layers.list) {
		for (const list of lists) {
			const matched = items.filter((item) => isItemInListLinks(list.itemLinks, item));
			for (const item of matched) {
				addToHub("list", list.title, list.id, item);
			}
		}
	}

	return hubs;
}

/**
 * Computes deterministic initial positions:
 * - In Focus mode: radial rings centered on the focused node (0 -> ring 1 -> ring 2 sectors).
 * - In Global mode: detects connected components and lays them out in a clean golden-angle spiral
 *   so independent constellations never pile up at the origin.
 */
function assignInitialLayout(
	nodes: GraphNode[],
	adjacency: Map<string, Set<string>>,
	focusResolvedId: string | null
): void {
	if (nodes.length === 0) return;

	const byId = new Map<string, GraphNode>();
	for (const n of nodes) byId.set(n.id, n);

	if (focusResolvedId && byId.has(focusResolvedId)) {
		const center = byId.get(focusResolvedId)!;
		center.x = 0;
		center.y = 0;
		center.pinned = true;

		const ring1Ids = Array.from(adjacency.get(focusResolvedId) ?? []);
		// Sort ring1 by kind then degree for clean visual grouping
		ring1Ids.sort((a, b) => {
			const na = byId.get(a);
			const nb = byId.get(b);
			if (!na || !nb) return 0;
			if (na.kind !== nb.kind) return na.kind.localeCompare(nb.kind);
			return nb.degree - na.degree;
		});

		const r1 = Math.max(150, Math.min(260, 110 + ring1Ids.length * 10));
		const angleByNode = new Map<string, number>();

		ring1Ids.forEach((id, idx) => {
			const node = byId.get(id);
			if (!node) return;
			const angle = (idx / Math.max(1, ring1Ids.length)) * Math.PI * 2 - Math.PI / 2;
			node.x = Math.cos(angle) * r1;
			node.y = Math.sin(angle) * r1;
			angleByNode.set(id, angle);
		});

		const placed = new Set<string>([focusResolvedId, ...ring1Ids]);
		const ring2ByParent = new Map<string, string[]>();

		for (const pId of ring1Ids) {
			const neighbors = adjacency.get(pId) ?? new Set<string>();
			for (const nId of neighbors) {
				if (placed.has(nId)) continue;
				placed.add(nId);
				const list = ring2ByParent.get(pId) ?? [];
				list.push(nId);
				ring2ByParent.set(pId, list);
			}
		}

		const sectorStep = (Math.PI * 2) / Math.max(1, ring1Ids.length);
		for (const [pId, children] of ring2ByParent.entries()) {
			const baseAngle = angleByNode.get(pId) ?? 0;
			const spread = Math.min(Math.PI * 0.72, Math.max(0.28, sectorStep * 0.88));
			children.forEach((cId, idx) => {
				const child = byId.get(cId);
				if (!child) return;
				const t = children.length === 1 ? 0 : idx / (children.length - 1) - 0.5;
				const angle = baseAngle + t * spread;
				const radiusJitter = (idx % 2 === 0 ? 0 : 42) + Math.min(120, children.length * 4);
				const r2 = r1 + 140 + radiusJitter;
				child.x = Math.cos(angle) * r2;
				child.y = Math.sin(angle) * r2;
			});
		}

		// Any remaining nodes
		let extraIdx = 0;
		for (const n of nodes) {
			if (!placed.has(n.id)) {
				const a = extraIdx * 2.3999632;
				const r = r1 + 310 + Math.sqrt(extraIdx + 1) * 28;
				n.x = Math.cos(a) * r;
				n.y = Math.sin(a) * r;
				extraIdx += 1;
			}
		}
		return;
	}

	// Global mode: connected components laid out on a golden-angle spiral
	const visited = new Set<string>();
	const components: GraphNode[][] = [];

	for (const node of nodes) {
		if (visited.has(node.id)) continue;
		const comp: GraphNode[] = [];
		const queue: string[] = [node.id];
		visited.add(node.id);
		while (queue.length > 0) {
			const curId = queue.shift()!;
			const curNode = byId.get(curId);
			if (curNode) comp.push(curNode);
			for (const nb of adjacency.get(curId) ?? []) {
				if (!visited.has(nb)) {
					visited.add(nb);
					queue.push(nb);
				}
			}
		}
		components.push(comp);
	}

	// Largest components near center, smaller constellations orbiting cleanly
	components.sort((a, b) => b.length - a.length);

	const GOLDEN_ANGLE = 2.399963229728653;
	let cursorRadius = 0;

	components.forEach((comp, cIdx) => {
		const compRadius = Math.max(44, Math.sqrt(comp.length) * 38);
		let cx = 0;
		let cy = 0;
		if (cIdx > 0) {
			const angle = cIdx * GOLDEN_ANGLE;
			cursorRadius = Math.max(cursorRadius + compRadius * 0.24, 95 + Math.sqrt(cIdx) * 92);
			cx = Math.cos(angle) * cursorRadius;
			cy = Math.sin(angle) * cursorRadius;
		}

		const hubs = comp.filter((n) => n.kind !== "media").sort((a, b) => b.degree - a.degree);
		const media = comp.filter((n) => n.kind === "media").sort((a, b) => b.degree - a.degree);

		hubs.forEach((hub, hIdx) => {
			if (hubs.length === 1) {
				hub.x = cx;
				hub.y = cy;
			} else {
				const a = hIdx * GOLDEN_ANGLE;
				const r = Math.min(compRadius * 0.75, 48 + Math.sqrt(hIdx + 1) * 44);
				hub.x = cx + Math.cos(a) * r;
				hub.y = cy + Math.sin(a) * r;
			}
		});

		media.forEach((m, mIdx) => {
			// Anchor near its first connected hub if available
			const firstHubId = Array.from(adjacency.get(m.id) ?? []).find(
				(id) => byId.get(id)?.kind !== "media"
			);
			const anchor = firstHubId ? byId.get(firstHubId) : undefined;
			const ax = anchor ? anchor.x : cx;
			const ay = anchor ? anchor.y : cy;
			const a = mIdx * GOLDEN_ANGLE;
			const r = 42 + (mIdx % 5) * 14 + Math.sqrt(mIdx + 1) * 5;
			m.x = ax + Math.cos(a) * r;
			m.y = ay + Math.sin(a) * r;
		});
	});
}

export function buildConnectionsGraph(
	allItems: MediaItem[],
	curatedLists: CuratedList[],
	options: ConnectionsGraphOptions = DEFAULT_CONNECTIONS_OPTIONS
): ConnectionsGraphData {
	const filteredItems = filterMediaForGraph(allItems, options);
	const itemByNodeId = new Map<string, MediaItem>();
	for (const item of filteredItems) {
		itemByNodeId.set(makeMediaNodeId(item.id), item);
	}

	const isFocusMode = Boolean(options.focusNodeId);
	// In Focus mode, always collect across all active layers (plus ensure direct hubs of a focused media exist)
	const effectiveLayers: ConnectionsLayerFlags = isFocusMode
		? {
				franchise: options.layers.franchise,
				director: options.layers.director,
				cast: options.layers.cast,
				list: options.layers.list,
				genre: options.layers.genre,
			}
		: options.layers;

	// If focusNodeId targets a media item and no layers are active, keep franchise+director+list on safely
	const anyLayerOn = Object.values(effectiveLayers).some(Boolean);
	if (!anyLayerOn) {
		effectiveLayers.franchise = true;
	}

	const rawHubs = collectRawHubs(filteredItems, curatedLists, effectiveLayers);

	// Determine qualifying hubs
	const keptHubs = new Map<string, RawHubBucket>();
	for (const [hubId, bucket] of rawHubs.entries()) {
		if (isFocusMode && hubId === options.focusNodeId) {
			keptHubs.set(hubId, bucket);
			continue;
		}
		if (isFocusMode) {
			// In Focus mode, keep any hub that touches the focused media node directly OR connects >= 2 works
			const touchesFocusMedia =
				options.focusNodeId?.startsWith("media:") &&
				bucket.mediaItems.some((m) => makeMediaNodeId(m.id) === options.focusNodeId);
			if (touchesFocusMedia) {
				// For cast in 2-hop focus, prioritize cast that connects >= 2 works so we highlight real bridges,
				// while still allowing single-work hubs in 1-hop inspection.
				if (bucket.kind === "cast" && options.focusDepth === 2 && bucket.mediaItems.length < 2) {
					continue;
				}
				keptHubs.set(hubId, bucket);
				continue;
			}
		}

		const threshold =
			bucket.kind === "list"
				? 1
				: bucket.kind === "cast"
					? Math.max(2, options.castMinConnections)
					: Math.max(1, options.minHubConnections);

		if (bucket.mediaItems.length >= threshold) {
			keptHubs.set(hubId, bucket);
		}
	}

	// Build candidate full adjacency before Focus subgraph slicing
	const fullEdges: GraphEdge[] = [];
	const fullAdj = new Map<string, Set<string>>();
	const connect = (a: string, b: string, kind: GraphEdgeKind) => {
		let sa = fullAdj.get(a);
		if (!sa) {
			sa = new Set();
			fullAdj.set(a, sa);
		}
		sa.add(b);
		let sb = fullAdj.get(b);
		if (!sb) {
			sb = new Set();
			fullAdj.set(b, sb);
		}
		sb.add(a);
		fullEdges.push({ id: `${a}--${b}`, source: a, target: b, kind });
	};

	for (const bucket of keptHubs.values()) {
		for (const item of bucket.mediaItems) {
			connect(makeMediaNodeId(item.id), bucket.id, bucket.kind);
		}
	}

	// Focus mode BFS extraction (1 or 2 hops)
	let focusResolvedId: string | null = null;
	let allowedIds: Set<string> | null = null;

	if (options.focusNodeId) {
		const targetId = options.focusNodeId;
		if (itemByNodeId.has(targetId) || keptHubs.has(targetId)) {
			focusResolvedId = targetId;
			allowedIds = new Set<string>([targetId]);
			let frontier = new Set<string>([targetId]);
			for (let hop = 0; hop < options.focusDepth; hop += 1) {
				const nextFrontier = new Set<string>();
				for (const id of frontier) {
					for (const nb of fullAdj.get(id) ?? []) {
						if (!allowedIds.has(nb)) {
							allowedIds.add(nb);
							nextFrontier.add(nb);
						}
					}
				}
				frontier = nextFrontier;
				if (frontier.size === 0) break;
			}
		}
	}

	// Filter edges to active node set
	const edges = allowedIds
		? fullEdges.filter((e) => allowedIds!.has(e.source) && allowedIds!.has(e.target))
		: fullEdges;

	const adjacency = new Map<string, Set<string>>();
	for (const e of edges) {
		let sa = adjacency.get(e.source);
		if (!sa) {
			sa = new Set();
			adjacency.set(e.source, sa);
		}
		sa.add(e.target);
		let sb = adjacency.get(e.target);
		if (!sb) {
			sb = new Set();
			adjacency.set(e.target, sb);
		}
		sb.add(e.source);
	}

	const nodes: GraphNode[] = [];
	const nodeById = new Map<string, GraphNode>();
	const hubCounts: Record<GraphEdgeKind, number> = {
		franchise: 0,
		director: 0,
		cast: 0,
		list: 0,
		genre: 0,
	};

	// Add Hub nodes
	for (const bucket of keptHubs.values()) {
		if (allowedIds && !allowedIds.has(bucket.id)) continue;
		const neighbors = adjacency.get(bucket.id);
		const degree = neighbors?.size ?? 0;
		if (degree === 0 && bucket.id !== focusResolvedId) continue;

		const connectedItems = bucket.mediaItems.filter((m) =>
			!allowedIds || allowedIds.has(makeMediaNodeId(m.id))
		);
		const node: GraphNode = {
			id: bucket.id,
			kind: bucket.kind,
			label: bucket.label,
			hubKey: bucket.hubKey,
			degree,
			radius: computeHubRadius(bucket.kind, degree),
			color: GRAPH_KIND_COLORS[bucket.kind],
			connectedMediaIds: connectedItems.map((m) => m.id),
			avgRating: computeAvgRating(connectedItems),
			watchedCount: connectedItems.filter(isWatchedItem).length,
			x: 0,
			y: 0,
			vx: 0,
			vy: 0,
		};
		nodes.push(node);
		nodeById.set(node.id, node);
		hubCounts[bucket.kind] += 1;
	}

	// Add Media nodes
	let mediaNodesCount = 0;
	for (const item of filteredItems) {
		const mId = makeMediaNodeId(item.id);
		if (allowedIds && !allowedIds.has(mId)) continue;
		const degree = adjacency.get(mId)?.size ?? 0;
		if (degree === 0 && !options.includeIsolatedMedia && mId !== focusResolvedId) continue;

		const node: GraphNode = {
			id: mId,
			kind: "media",
			label: item.title,
			subtitle: item.year ? String(item.year) : undefined,
			degree,
			radius: computeMediaRadius(item, degree),
			color: getMediaNodeColor(item),
			mediaItem: item,
			connectedMediaIds: [item.id],
			avgRating: item.rating ?? null,
			watchedCount: isWatchedItem(item) ? 1 : 0,
			x: 0,
			y: 0,
			vx: 0,
			vy: 0,
		};
		nodes.push(node);
		nodeById.set(node.id, node);
		mediaNodesCount += 1;
	}

	assignInitialLayout(nodes, adjacency, focusResolvedId);

	const topHubs = nodes
		.filter((n) => n.kind !== "media")
		.sort((a, b) => b.degree - a.degree || (b.avgRating ?? 0) - (a.avgRating ?? 0))
		.slice(0, 10);

	return {
		nodes,
		edges,
		nodeById,
		adjacency,
		focusResolvedId,
		stats: {
			totalNodes: nodes.length,
			mediaNodes: mediaNodesCount,
			hubNodes: nodes.length - mediaNodesCount,
			edgeCount: edges.length,
			hubCounts,
			topHubs,
		},
	};
}

/**
 * Spatial-hash accelerated force-directed step (O(N) local repulsion + springs + gentle gravity).
 * Mutates node x/y/vx/vy in place for 60fps Canvas rendering.
 */
export function stepForceSimulation(
	graph: ConnectionsGraphData,
	alpha: number,
	isFocusMode: boolean
): void {
	const { nodes, edges, nodeById } = graph;
	if (nodes.length === 0 || alpha <= 0.001) return;

	const CELL_SIZE = 140;
	const grid = new Map<string, GraphNode[]>();

	for (const n of nodes) {
		const cx = Math.floor(n.x / CELL_SIZE);
		const cy = Math.floor(n.y / CELL_SIZE);
		const key = `${cx},${cy}`;
		let bucket = grid.get(key);
		if (!bucket) {
			bucket = [];
			grid.set(key, bucket);
		}
		bucket.push(n);
	}

	// 1. Local cell-neighborhood repulsion (keeps clusters airy & legible without O(N^2))
	const repulsionStrength = isFocusMode ? 2600 : 2100;
	for (const n of nodes) {
		const cx = Math.floor(n.x / CELL_SIZE);
		const cy = Math.floor(n.y / CELL_SIZE);
		for (let dxCell = -1; dxCell <= 1; dxCell += 1) {
			for (let dyCell = -1; dyCell <= 1; dyCell += 1) {
				const cell = grid.get(`${cx + dxCell},${cy + dyCell}`);
				if (!cell) continue;
				for (const other of cell) {
					if (other === n) continue;
					const dx = n.x - other.x;
					const dy = n.y - other.y;
					const distSq = dx * dx + dy * dy + 16;
					const minDist = n.radius + other.radius + (isFocusMode ? 48 : 34);
					if (distSq > CELL_SIZE * CELL_SIZE * 1.8) continue;
					const dist = Math.sqrt(distSq);
					let force = (repulsionStrength * alpha) / distSq;
					if (dist < minDist) {
						force += ((minDist - dist) / minDist) * 2.5 * alpha;
					}
					const fx = (dx / dist) * force;
					const fy = (dy / dist) * force;
					if (!n.pinned) {
						n.vx += fx;
						n.vy += fy;
					}
				}
			}
		}
	}

	// 2. Edge springs (pull connected media <-> hub to crisp ideal distance)
	const idealLenBase = isFocusMode ? 142 : 86;
	for (const e of edges) {
		const a = nodeById.get(e.source);
		const b = nodeById.get(e.target);
		if (!a || !b) continue;
		const dx = b.x - a.x;
		const dy = b.y - a.y;
		const dist = Math.sqrt(dx * dx + dy * dy) || 0.001;
		const ideal = idealLenBase + a.radius + b.radius;
		const displacement = dist - ideal;
		const k = 0.062 * alpha;
		const fx = (dx / dist) * displacement * k;
		const fy = (dy / dist) * displacement * k;
		if (!a.pinned) {
			a.vx += fx;
			a.vy += fy;
		}
		if (!b.pinned) {
			b.vx -= fx;
			b.vy -= fy;
		}
	}

	// 3. Gentle center pull & velocity damping
	const centerGravity = isFocusMode ? 0.007 * alpha : 0.0045 * alpha;
	const damping = 0.78;
	const maxSpeed = 28;

	for (const n of nodes) {
		if (n.pinned) {
			n.vx = 0;
			n.vy = 0;
			continue;
		}
		n.vx = (n.vx - n.x * centerGravity) * damping;
		n.vy = (n.vy - n.y * centerGravity) * damping;
		const speed = Math.sqrt(n.vx * n.vx + n.vy * n.vy);
		if (speed > maxSpeed) {
			n.vx = (n.vx / speed) * maxSpeed;
			n.vy = (n.vy / speed) * maxSpeed;
		}
		n.x += n.vx;
		n.y += n.vy;
	}
}

export function searchGraphNodes(
	graph: ConnectionsGraphData,
	query: string,
	limit = 12
): GraphNode[] {
	const needle = normalizeEntityKey(query);
	if (!needle) return [];
	const scored: Array<{ node: GraphNode; score: number }> = [];

	for (const node of graph.nodes) {
		const norm = normalizeEntityKey(node.label);
		if (!norm.includes(needle)) continue;
		let score = norm === needle ? 100 : norm.startsWith(needle) ? 75 : 40;
		score += Math.min(20, node.degree * 1.5);
		if (node.kind !== "media") score += 4;
		scored.push({ node, score });
	}

	scored.sort((a, b) => b.score - a.score || a.node.label.localeCompare(b.node.label));
	return scored.slice(0, limit).map((s) => s.node);
}

/**
 * Returns 2nd-degree sibling media items connected to a media node via shared hubs,
 * ordered by number of shared connections then rating.
 */
export function getRelatedMediaForNode(
	graph: ConnectionsGraphData,
	mediaNodeId: string,
	limit = 12
): Array<{ node: GraphNode; sharedHubs: GraphNode[] }> {
	const directHubIds = graph.adjacency.get(mediaNodeId);
	if (!directHubIds || directHubIds.size === 0) return [];

	const map = new Map<string, GraphNode[]>();
	for (const hubId of directHubIds) {
		const hub = graph.nodeById.get(hubId);
		if (!hub || hub.kind === "media") continue;
		for (const siblingId of graph.adjacency.get(hubId) ?? []) {
			if (siblingId === mediaNodeId) continue;
			const sib = graph.nodeById.get(siblingId);
			if (!sib || sib.kind !== "media") continue;
			const arr = map.get(siblingId) ?? [];
			arr.push(hub);
			map.set(siblingId, arr);
		}
	}

	return Array.from(map.entries())
		.map(([id, sharedHubs]) => ({ node: graph.nodeById.get(id)!, sharedHubs }))
		.sort(
			(a, b) =>
				b.sharedHubs.length - a.sharedHubs.length ||
				(b.node.avgRating ?? 0) - (a.node.avgRating ?? 0) ||
				a.node.label.localeCompare(b.node.label)
		)
		.slice(0, limit);
}

export function computeGraphBounds(nodes: GraphNode[]): {
	minX: number;
	maxX: number;
	minY: number;
	maxY: number;
	width: number;
	height: number;
	cx: number;
	cy: number;
} {
	if (nodes.length === 0) {
		return { minX: -200, maxX: 200, minY: -200, maxY: 200, width: 400, height: 400, cx: 0, cy: 0 };
	}
	let minX = Infinity;
	let maxX = -Infinity;
	let minY = Infinity;
	let maxY = -Infinity;
	for (const n of nodes) {
		if (n.x - n.radius < minX) minX = n.x - n.radius;
		if (n.x + n.radius > maxX) maxX = n.x + n.radius;
		if (n.y - n.radius < minY) minY = n.y - n.radius;
		if (n.y + n.radius > maxY) maxY = n.y + n.radius;
	}
	const width = Math.max(120, maxX - minX);
	const height = Math.max(120, maxY - minY);
	return {
		minX,
		maxX,
		minY,
		maxY,
		width,
		height,
		cx: (minX + maxX) / 2,
		cy: (minY + maxY) / 2,
	};
}
