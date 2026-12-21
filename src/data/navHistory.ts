export interface NavHistoryState<T> {
	entries: T[];
	index: number;
}

export function createNavHistory<T>(initial: T): NavHistoryState<T> {
	return {
		entries: [initial],
		index: 0,
	};
}

export function currentNavState<T>(history: NavHistoryState<T>): T {
	return history.entries[history.index];
}

export function canGoBack<T>(history: NavHistoryState<T>): boolean {
	return history.index > 0;
}

export function canGoForward<T>(history: NavHistoryState<T>): boolean {
	return history.index < history.entries.length - 1;
}

export function pushNavHistory<T>(
	history: NavHistoryState<T>,
	next: T,
	isEqual: (a: T, b: T) => boolean,
	maxEntries = 50
): NavHistoryState<T> {
	const current = history.entries[history.index];
	if (current !== undefined && isEqual(current, next)) {
		return history;
	}
	const truncated = history.entries.slice(0, history.index + 1);
	truncated.push(next);
	if (truncated.length > maxEntries) {
		const trimmed = truncated.slice(truncated.length - maxEntries);
		return {
			entries: trimmed,
			index: trimmed.length - 1,
		};
	}
	return {
		entries: truncated,
		index: truncated.length - 1,
	};
}

export function replaceNavHistory<T>(
	history: NavHistoryState<T>,
	next: T
): NavHistoryState<T> {
	const nextEntries = history.entries.slice();
	nextEntries[history.index] = next;
	return {
		entries: nextEntries,
		index: history.index,
	};
}

export function goBack<T>(history: NavHistoryState<T>): NavHistoryState<T> {
	if (!canGoBack(history)) return history;
	return {
		entries: history.entries,
		index: history.index - 1,
	};
}

export function goForward<T>(history: NavHistoryState<T>): NavHistoryState<T> {
	if (!canGoForward(history)) return history;
	return {
		entries: history.entries,
		index: history.index + 1,
	};
}
