const { open } = require('node:fs/promises');

const chunkSize = 16 * 1024;

function parseLine(text, offset) {
  const match = /^\[([^\]]+)\] (\S+) (\S+) (\d{3}) \((\d+) ms\)$/u.exec(text.trim());
  if (!match) return { offset, path: 'Запись неизвестного формата' };
  const [, at, method, url, status, duration] = match;
  return { offset, at, method, path: url.split('?')[0], status: Number(status), duration: Number(duration) };
}

async function readRequestLogs(file, { limit, before, search = '', status }) {
  const records = [];
  const needle = search.toLowerCase();
  const fileHandle = await open(file, 'r').catch((error) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (!fileHandle) return { records, nextBefore: null };

  function collect(line, offset) {
    if (!line.length) return;
    const record = parseLine(line.toString('utf8'), offset);
    if ((!status || record.status === status) && record.path.toLowerCase().includes(needle)) records.push(record);
  }

  try {
    const { size } = await fileHandle.stat();
    let cursor = Math.min(before ?? size, size);
    let prefix = Buffer.alloc(0);

    while (cursor > 0 && records.length <= limit) {
      const start = Math.max(0, cursor - chunkSize);
      const chunk = Buffer.alloc(cursor - start);
      const { bytesRead } = await fileHandle.read(chunk, 0, chunk.length, start);
      const data = Buffer.concat([chunk.subarray(0, bytesRead), prefix]);
      let end = data.length;

      let newline = data.lastIndexOf(10);
      while (newline >= 0 && records.length <= limit) {
        collect(data.subarray(newline + 1, end), start + newline + 1);
        end = newline;
        newline = newline === 0 ? -1 : data.lastIndexOf(10, newline - 1);
      }

      prefix = data.subarray(0, end);
      cursor = start;
    }

    if (cursor === 0 && records.length <= limit) collect(prefix, 0);
    return {
      records: records.slice(0, limit),
      nextBefore: records.length > limit ? records[limit - 1].offset : null,
    };
  } finally {
    await fileHandle.close();
  }
}

module.exports = readRequestLogs;
