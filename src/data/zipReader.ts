export interface ZipTextEntry {
	path: string;
	content: string;
}

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_DIR_SIGNATURE = 0x02014b50;
const LOCAL_HEADER_SIGNATURE = 0x04034b50;

function findEndOfCentralDirectory(view: DataView): number {
	const minOffset = Math.max(0, view.byteLength - 65557);
	for (let offset = view.byteLength - 22; offset >= minOffset; offset -= 1) {
		if (view.getUint32(offset, true) === EOCD_SIGNATURE) {
			return offset;
		}
	}
	return -1;
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
	if (typeof DecompressionStream === "undefined") {
		throw new Error("DecompressionStream is not available in this runtime.");
	}
	const ds = new DecompressionStream("deflate-raw");
	const writer = ds.writable.getWriter();
	const copy = new Uint8Array(compressed.byteLength);
	copy.set(compressed);
	const writePromise = writer.write(copy).then(() => writer.close());
	const response = new Response(ds.readable);
	const [buffer] = await Promise.all([response.arrayBuffer(), writePromise]);
	return new Uint8Array(buffer);
}

/**
 * Extracts text files matching `filter` (defaults to `.csv`) from a standard ZIP ArrayBuffer.
 * Uses the Central Directory for reliability with data-descriptor streams and zero external deps.
 */
export async function extractTextEntriesFromZip(
	buffer: ArrayBuffer,
	filter: (path: string) => boolean = (p) => /\.csv$/i.test(p)
): Promise<ZipTextEntry[]> {
	const bytes = new Uint8Array(buffer);
	const view = new DataView(buffer);
	const eocdOffset = findEndOfCentralDirectory(view);
	if (eocdOffset < 0) {
		throw new Error("Invalid ZIP archive: End of Central Directory not found.");
	}

	const entryCount = view.getUint16(eocdOffset + 10, true);
	const centralDirOffset = view.getUint32(eocdOffset + 16, true);

	const nameDecoder = new TextDecoder("utf-8", { fatal: false });
	const contentDecoder = new TextDecoder("utf-8", { fatal: false });
	const results: ZipTextEntry[] = [];

	let cursor = centralDirOffset;
	for (let i = 0; i < entryCount; i += 1) {
		if (cursor + 46 > view.byteLength) break;
		if (view.getUint32(cursor, true) !== CENTRAL_DIR_SIGNATURE) break;

		const compressionMethod = view.getUint16(cursor + 10, true);
		const compressedSize = view.getUint32(cursor + 20, true);
		const fileNameLength = view.getUint16(cursor + 28, true);
		const extraLength = view.getUint16(cursor + 30, true);
		const commentLength = view.getUint16(cursor + 32, true);
		const localHeaderOffset = view.getUint32(cursor + 42, true);

		const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + fileNameLength);
		const entryPath = nameDecoder.decode(nameBytes).replace(/\\/g, "/");
		cursor += 46 + fileNameLength + extraLength + commentLength;

		if (entryPath.endsWith("/") || !filter(entryPath)) continue;
		if (localHeaderOffset + 30 > view.byteLength) continue;
		if (view.getUint32(localHeaderOffset, true) !== LOCAL_HEADER_SIGNATURE) continue;

		const localNameLen = view.getUint16(localHeaderOffset + 26, true);
		const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
		const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
		const dataEnd = dataStart + compressedSize;
		if (dataEnd > bytes.byteLength) continue;

		const rawSlice = bytes.subarray(dataStart, dataEnd);
		let decodedBytes: Uint8Array;
		if (compressionMethod === 0) {
			decodedBytes = rawSlice;
		} else if (compressionMethod === 8) {
			decodedBytes = await inflateRawBytes(rawSlice);
		} else {
			continue;
		}

		results.push({
			path: entryPath,
			content: contentDecoder.decode(decodedBytes),
		});
	}

	return results;
}
