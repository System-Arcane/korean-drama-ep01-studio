/* Screenplay text readers. Files are processed in the browser. */
(() => {
  'use strict';

  const FREE_SECTOR = 0xffffffff;
  const END_OF_CHAIN = 0xfffffffe;
  const MAX_BODY_BYTES = 64 * 1024 * 1024;
  const GZIP_HEADER = Uint8Array.of(0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 0xff);
  const utf8 = new TextDecoder('utf-8', { fatal: true });
  const utf16 = new TextDecoder('utf-16le');
  const asView = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (view, offset) => view.getUint16(offset, true);
  const u32 = (view, offset) => view.getUint32(offset, true);
  const invalidHwp = () => new Error('HWP 파일의 문서 구조를 읽을 수 없습니다.');
  const invalidHwpx = () => new Error('HWPX 파일의 문서 구조를 읽을 수 없습니다.');

  async function inflate(bytes, hwp = false) {
    let stream;
    try {
      stream = new DecompressionStream(hwp ? 'gzip' : 'deflate-raw');
    } catch {
      throw new Error('이 브라우저에서 압축된 한글 파일을 읽을 수 없습니다. 최신 브라우저 또는 TXT 파일을 사용해 주세요.');
    }
    // Compressed HWP streams carry the gzip checksum and size trailer but omit the header.
    const reader = new Blob(hwp ? [GZIP_HEADER, bytes] : [bytes])
      .stream().pipeThrough(stream).getReader();
    const chunks = [];
    let length = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > MAX_BODY_BYTES) {
          await reader.cancel();
          throw new Error('한글 파일의 본문이 너무 큽니다.');
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const output = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      output.set(chunk, offset);
      offset += chunk.length;
    }
    return output;
  }

  function readCompoundFile(bytes) {
    const header = asView(bytes);
    if (bytes.length < 512 || u32(header, 0) !== 0xe011cfd0 ||
        u32(header, 4) !== 0xe11ab1a1 || u16(header, 28) !== 0xfffe) {
      throw invalidHwp();
    }
    const major = u16(header, 26);
    const sectorShift = u16(header, 30);
    if (!((major === 3 && sectorShift === 9) || (major === 4 && sectorShift === 12)) ||
        u16(header, 32) !== 6) {
      throw invalidHwp();
    }
    const sectorSize = 2 ** sectorShift;
    const sectorCount = Math.floor(bytes.length / sectorSize) - 1;
    const sector = index => {
      if (index >= sectorCount) throw invalidHwp();
      const offset = (index + 1) * sectorSize;
      return bytes.subarray(offset, offset + sectorSize);
    };

    const fatSectorCount = u32(header, 44);
    const difatSectorCount = u32(header, 72);
    if (fatSectorCount + difatSectorCount > sectorCount) throw invalidHwp();
    const fatSectors = [];
    for (let offset = 76; offset < 512; offset += 4) {
      const index = u32(header, offset);
      if (index !== FREE_SECTOR) fatSectors.push(index);
    }
    let difatIndex = u32(header, 68);
    for (let i = 0; i < difatSectorCount; i += 1) {
      const data = asView(sector(difatIndex));
      for (let offset = 0; offset < sectorSize - 4; offset += 4) {
        const index = u32(data, offset);
        if (index !== FREE_SECTOR) fatSectors.push(index);
      }
      difatIndex = u32(data, sectorSize - 4);
    }
    if (fatSectors.length !== fatSectorCount || new Set(fatSectors).size !== fatSectorCount) {
      throw invalidHwp();
    }
    const fat = new Uint32Array(fatSectorCount * (sectorSize / 4));
    for (const [page, index] of fatSectors.entries()) {
      const data = asView(sector(index));
      const first = page * (sectorSize / 4);
      for (let offset = 0; offset < sectorSize; offset += 4) {
        fat[first + offset / 4] = u32(data, offset);
      }
    }

    function readChain(start, table, block, blockSize, length) {
      if (length === 0) return new Uint8Array();
      const parts = [];
      const visited = new Set();
      let index = start;
      while (index !== END_OF_CHAIN && (length === undefined || parts.length * blockSize < length)) {
        if (index >= table.length || visited.has(index)) throw invalidHwp();
        visited.add(index);
        parts.push(block(index));
        index = table[index];
      }
      const available = parts.length * blockSize;
      if (length > available) throw invalidHwp();
      const output = new Uint8Array(length ?? available);
      let offset = 0;
      for (const part of parts) {
        const take = Math.min(part.length, output.length - offset);
        output.set(part.subarray(0, take), offset);
        offset += take;
      }
      return output;
    }

    const directory = readChain(u32(header, 48), fat, sector, sectorSize);
    const entries = [];
    for (let offset = 0; offset < directory.length; offset += 128) {
      const entry = asView(directory.subarray(offset, offset + 128));
      const nameLength = u16(entry, 64);
      const type = entry.getUint8(66);
      if (type && (nameLength < 2 || nameLength > 64 || nameLength % 2)) throw invalidHwp();
      const size = major === 3 ? u32(entry, 120) : Number(entry.getBigUint64(120, true));
      entries.push({
        name: type ? utf16.decode(directory.subarray(offset, offset + nameLength - 2)) : '',
        type, size,
        left: u32(entry, 68),
        right: u32(entry, 72),
        child: u32(entry, 76),
        start: u32(entry, 116)
      });
    }
    const root = entries[0];
    if (!root || root.type !== 5) throw invalidHwp();

    function children(storage) {
      const output = [];
      const visited = new Set();
      const pending = [storage.child];
      while (pending.length) {
        const index = pending.pop();
        if (index === FREE_SECTOR) continue;
        const entry = entries[index];
        if (!entry?.type || visited.has(index)) throw invalidHwp();
        visited.add(index);
        output.push(entry);
        pending.push(entry.left, entry.right);
      }
      return output;
    }

    let miniFat;
    let miniStream;
    function read(entry) {
      if (entry?.type !== 2 || entry.size > bytes.length) throw invalidHwp();
      if (entry.size >= u32(header, 56)) {
        return readChain(entry.start, fat, sector, sectorSize, entry.size);
      }
      if (!miniFat) {
        const length = u32(header, 64) * sectorSize;
        if (length > bytes.length || root.size > bytes.length) throw invalidHwp();
        const data = asView(readChain(u32(header, 60), fat, sector, sectorSize, length));
        miniFat = new Uint32Array(length / 4);
        for (let i = 0; i < miniFat.length; i += 1) miniFat[i] = u32(data, i * 4);
        miniStream = readChain(root.start, fat, sector, sectorSize, root.size);
      }
      function miniSector(index) {
        const offset = index * 64;
        if (offset + 64 > miniStream.length) throw invalidHwp();
        return miniStream.subarray(offset, offset + 64);
      }
      return readChain(entry.start, miniFat, miniSector, 64, entry.size);
    }

    return { children, read, root };
  }

  // Hancom HWP 5.0 paragraph record, text controls, and range tags.
  function* hwpRecords(bytes) {
    const view = asView(bytes);
    let offset = 0;
    while (offset < bytes.length) {
      if (offset + 4 > bytes.length) throw invalidHwp();
      const header = u32(view, offset);
      const tag = header & 1023;
      const level = (header >>> 10) & 1023;
      let size = header >>> 20;
      offset += 4;
      if (size === 4095) {
        if (offset + 4 > bytes.length) throw invalidHwp();
        size = u32(view, offset);
        offset += 4;
      }
      if (offset + size > bytes.length) throw invalidHwp();
      yield { tag, level, data: asView(bytes.subarray(offset, offset + size)) };
      offset += size;
    }
  }

  function normalizeParagraph(text, ranges) {
    const leading = text.length - text.trimStart().length;
    const trimmed = text.trim();
    const highlights = [];
    for (const [start, end] of ranges.sort((a, b) => a[0] - b[0])) {
      const left = Math.max(0, start - leading);
      const right = Math.min(trimmed.length, end - leading);
      if (left >= right || !trimmed.slice(left, right).trim()) continue;
      const previous = highlights.at(-1);
      if (previous && left < previous[1]) previous[1] = Math.max(previous[1], right);
      else highlights.push([left, right]);
    }
    return highlights.length ? { text: trimmed, highlights } : { text: trimmed };
  }

  function hwpParagraph(record, yellowShapes) {
    const offsets = [0];
    const chars = [];
    for (const data of record.textParts) {
      if (data.byteLength % 2) throw invalidHwp();
      for (let i = 0; i < data.byteLength; i += 2) {
        const code = u16(data, i);
        const extended = (code >= 1 && code <= 9) || code === 11 || code === 12 ||
                         (code >= 14 && code <= 23);
        if (extended) {
          if (i + 16 > data.byteLength || u16(data, i + 14) !== code) throw invalidHwp();
          if (code === 9) chars.push('\t');
          for (let unit = 0; unit < 8; unit += 1) offsets.push(chars.length);
          i += 14;
        } else {
          if (code >= 32) chars.push(String.fromCharCode(code));
          else if (code === 10) chars.push('\n');
          else if (code === 24) chars.push('-');
          else if (code === 30 || code === 31) chars.push(' ');
          offsets.push(chars.length);
        }
      }
    }
    const ranges = record.ranges;
    for (const [i, [start, id]] of record.shapes.entries()) {
      if (yellowShapes.has(id)) ranges.push([start, record.shapes[i + 1]?.[0] ?? offsets.length - 1]);
    }
    const visible = ranges.map(([start, end]) => {
      if (start > end || end >= offsets.length) throw invalidHwp();
      return [offsets[start], offsets[end]];
    });
    const paragraph = normalizeParagraph(chars.join(''), visible);
    if (record.footnote) paragraph.footnote = true;
    if (record.noteId !== undefined) paragraph.noteId = 'HWP-M' + record.noteId;
    if (record.anchor !== undefined) paragraph.anchor = record.anchor;
    return paragraph;
  }

  async function readHwp(bytes) {
    const file = readCompoundFile(bytes);
    const children = file.children(file.root);
    const header = file.read(children.find(entry => entry.name === 'FileHeader'));
    const headerView = asView(header);
    if (header.length < 40 || utf8.decode(header.subarray(0, 17)) !== 'HWP Document File') {
      throw invalidHwp();
    }
    const flags = u32(headerView, 36);
    if (flags & 6) throw new Error('암호가 걸렸거나 배포용으로 저장된 HWP입니다. 일반 HWP, HWPX 또는 TXT로 저장해 주세요.');
    const storage = children.find(entry => entry.name === 'BodyText' && entry.type === 1);
    if (!storage) throw invalidHwp();
    const sections = file.children(storage).filter(entry => /^Section\d+$/.test(entry.name));
    sections.sort((a, b) => Number(a.name.slice(7)) - Number(b.name.slice(7)));
    if (!sections.length) throw invalidHwp();

    async function contents(entry) {
      const data = file.read(entry);
      return flags & 1 ? inflate(data, true) : data;
    }

    const yellowShapes = new Set();
    const docInfo = children.find(entry => entry.name === 'DocInfo');
    if (docInfo) {
      let shapeId = 0;
      for (const { tag, data } of hwpRecords(await contents(docInfo))) {
        if (tag !== 21) continue;
        if (data.byteLength >= 64 && (u32(data, 60) & 0xffffff) === 0x00ffff) yellowShapes.add(shapeId);
        shapeId += 1;
      }
    }

    const paragraphs = [];
    for (const section of sections) {
      const records = [];
      const parent = [];
      const anchors = new Map();
      let activeNote;
      let noteDepth;
      for (const { tag, level, data } of hwpRecords(await contents(section))) {
        if (tag === 66) {
          if (level === 0) activeNote = undefined;
          if (level < noteDepth) noteDepth = undefined;
          const record = { textParts: [], ranges: [], shapes: [] };
          if ((activeNote && level >= activeNote.level) ||
              (noteDepth !== undefined && level >= noteDepth)) {
            record.footnote = true;
            record.noteId = activeNote?.id;
          }
          record.index = paragraphs.length + records.length;
          records.push(record);
          parent[level] = record;
          parent.length = level + 1;
        } else if (tag === 93 && data.byteLength >= 4) {
          activeNote = { level, id: u32(data, 0) };
        } else if (tag === 71 && data.byteLength >= 4) {
          const id = u32(data, 0);
          // Extended controls use the little-endian order of the four-character identifier.
          if (id === 0x25756e6b && data.byteLength >= 8 && parent[level - 1]) {
            anchors.set(u32(data, data.byteLength - 4), parent[level - 1].index);
          } else if ([0x666e2020, 0x656e2020, 0x68656164, 0x666f6f74].includes(id)) {
            noteDepth = level + 1;
          }
        } else if ([67, 68, 70].includes(tag)) {
          const record = parent[level - 1];
          if (!record) throw invalidHwp();
          if (tag === 67) record.textParts.push(data);
          else if (tag === 68) {
            if (data.byteLength % 8) throw invalidHwp();
            for (let offset = 0; offset < data.byteLength; offset += 8) {
              record.shapes.push([u32(data, offset), u32(data, offset + 4)]);
            }
          } else {
            if (data.byteLength % 12) throw invalidHwp();
            for (let offset = 0; offset < data.byteLength; offset += 12) {
              if ((u32(data, offset + 8) & 0xffffff) === 0x00ffff) {
                record.ranges.push([u32(data, offset), u32(data, offset + 4)]);
              }
            }
          }
        }
      }
      for (const record of records) {
        record.anchor = anchors.get(record.noteId);
        paragraphs.push(hwpParagraph(record, yellowShapes));
      }
    }
    return paragraphs;
  }

  function zipEntries(bytes) {
    const view = asView(bytes);
    let end = bytes.length - 22;
    const earliest = Math.max(0, end - 65535);
    while (end >= earliest && (u32(view, end) !== 0x06054b50 ||
           end + 22 + u16(view, end + 20) !== bytes.length)) end -= 1;
    if (end < earliest || u16(view, end + 4) || u16(view, end + 6)) throw invalidHwpx();
    const count = u16(view, end + 10);
    const directoryEnd = u32(view, end + 12) + u32(view, end + 16);
    let offset = u32(view, end + 16);
    if (count === 0xffff || directoryEnd > end) throw invalidHwpx();
    const entries = [];
    const filenames = new TextDecoder();
    for (let i = 0; i < count; i += 1) {
      if (offset + 46 > directoryEnd || u32(view, offset) !== 0x02014b50) throw invalidHwpx();
      const nameEnd = offset + 46 + u16(view, offset + 28);
      const next = nameEnd + u16(view, offset + 30) + u16(view, offset + 32);
      if (next > directoryEnd) throw invalidHwpx();
      entries.push({
        name: filenames.decode(bytes.subarray(offset + 46, nameEnd)),
        flags: u16(view, offset + 8),
        method: u16(view, offset + 10),
        size: u32(view, offset + 24),
        compressedSize: u32(view, offset + 20),
        localOffset: u32(view, offset + 42)
      });
      offset = next;
    }
    return entries;
  }

  async function readHwpx(bytes) {
    const view = asView(bytes);
    const sections = zipEntries(bytes).filter(entry => /^Contents\/section\d+\.xml$/i.test(entry.name));
    const sectionNumber = entry => Number(entry.name.match(/\d+(?=\.xml$)/i)[0]);
    sections.sort((a, b) => sectionNumber(a) - sectionNumber(b));
    if (!sections.length) throw invalidHwpx();
    const paragraphs = [];
    const noteKinds = new Set(['footnote', 'endnote', 'memo', 'header', 'footer']);
    const xmlParser = new DOMParser();
    for (const entry of sections) {
      const offset = entry.localOffset;
      if (offset + 30 > bytes.length || u32(view, offset) !== 0x04034b50 ||
          entry.flags & 1 || entry.size > MAX_BODY_BYTES) throw invalidHwpx();
      const start = offset + 30 + u16(view, offset + 26) + u16(view, offset + 28);
      const end = start + entry.compressedSize;
      if (end > bytes.length || ![0, 8].includes(entry.method)) throw invalidHwpx();
      const payload = bytes.subarray(start, end);
      const content = entry.method === 8 ? await inflate(payload) : payload;
      if (content.length !== entry.size) throw invalidHwpx();
      const source = utf8.decode(content);
      if (/<!DOCTYPE\b/i.test(source)) throw invalidHwpx();
      const xml = xmlParser.parseFromString(source, 'application/xml');
      if (xml.getElementsByTagName('parsererror').length ||
          xml.documentElement?.localName !== 'sec') throw invalidHwpx();

      const paragraphIndexes = new WeakMap();
      const noteIds = new WeakMap();
      for (const element of xml.getElementsByTagNameNS('*', 'p')) {
        paragraphIndexes.set(element, paragraphs.length);
        let text = '';
        const ranges = [];
        let markStart;
        const includedNodes = NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT | NodeFilter.SHOW_CDATA_SECTION;
        const walker = xml.createTreeWalker(element, includedNodes, {
          acceptNode(node) {
            if (node.localName === 'p') return NodeFilter.FILTER_REJECT;
            if ((node.nodeType === Node.TEXT_NODE || node.nodeType === Node.CDATA_SECTION_NODE) &&
                node.parentElement?.localName !== 't') {
              return NodeFilter.FILTER_REJECT;
            }
            return NodeFilter.FILTER_ACCEPT;
          }
        });
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const name = node.localName?.toLowerCase();
          if (node.nodeType === Node.TEXT_NODE || node.nodeType === Node.CDATA_SECTION_NODE) {
            text += node.nodeValue;
          } else if (name === 'tab') text += '\t';
          else if (name === 'linebreak') text += '\n';
          else if (name === 'hyphen') text += '-';
          else if (name === 'nbspace' || name === 'fwspace') text += ' ';
          else if (name === 'markpenbegin') {
            const color = node.getAttribute('color') || node.getAttribute('Color') || '';
            if (/^#?ffff00$/i.test(color)) markStart = text.length;
          } else if (name === 'markpenend' && markStart !== undefined) {
            ranges.push([markStart, text.length]);
            markStart = undefined;
          }
        }
        if (markStart !== undefined) ranges.push([markStart, text.length]);
        const paragraph = normalizeParagraph(text, ranges);
        for (let parent = element.parentElement; parent; parent = parent.parentElement) {
          const name = parent.localName.toLowerCase();
          const memoField = name === 'fieldbegin' && parent.getAttribute('type')?.toUpperCase() === 'MEMO';
          if (!noteKinds.has(name) && !memoField) continue;
          paragraph.footnote = true;
          if (!noteIds.has(parent)) noteIds.set(parent, 'HWPX-M' + paragraphs.length);
          paragraph.noteId = noteIds.get(parent);
          let anchor = parent.parentElement;
          while (anchor && !paragraphIndexes.has(anchor)) anchor = anchor.parentElement;
          if (anchor) paragraph.anchor = paragraphIndexes.get(anchor);
          break;
        }
        paragraphs.push(paragraph);
      }
    }
    return paragraphs;
  }

  async function read(file) {
    const filename = file.name;
    const extension = filename.split('.').at(-1).toLowerCase();
    const bytes = new Uint8Array(await file.arrayBuffer());
    let paragraphs;
    if (extension === 'hwp') paragraphs = await readHwp(bytes);
    else if (extension === 'hwpx') paragraphs = await readHwpx(bytes);
    else if (['txt', 'md', 'markdown'].includes(extension)) {
      let text;
      try {
        text = utf8.decode(bytes);
      } catch {
        throw new Error('텍스트 파일을 UTF-8 인코딩으로 저장해 주세요.');
      }
      paragraphs = text.split(/\r\n?|\n/).map(line => ({ text: line }));
    } else {
      throw new Error('HWP, HWPX, TXT 또는 Markdown 파일을 선택해 주세요.');
    }
    const text = paragraphs.filter(paragraph => !paragraph.footnote).map(paragraph => paragraph.text).join('\n');
    if (!text.trim()) throw new Error('파일에 읽을 수 있는 대본이 없습니다.');
    return { filename, text, paragraphs };
  }

  window.StudioDocument = Object.freeze({ read });
})();
