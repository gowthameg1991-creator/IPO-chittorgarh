'use strict';

// Owner-driven presentation changes from Telegram replies. Pure and require-free so the same code
// can be pasted into n8n Code nodes; this file stays the source of truth.

const CARDS_PER_IMAGE = 3;

const HELP_TEXT = [
  'IPO Watch commands (numbers = priority shown on the image):',
  '/run | /help',
  '/order 2 1 3 | /swap 1 2 | /put 2 first | /move 3 above 1',
  '/remove 2 | /add <name> back | /show only <name> and <name>',
  '/change the order to <name>, <name> | /change the title to <text>',
  'Names can be partial, e.g. "/put jio first".',
].join('\n');

function splitList(text) {
  return text.split(/\s*,\s*|\s+and\s+/i).map(value => value.trim()).filter(Boolean);
}

function parseCommand(rawText) {
  const text = String(rawText ?? '').trim().replace(/\s+/g, ' ');
  const commandText = text.replace(/^\/([a-z]+)(?:@\w+)?(?=\s|$)/i, '$1');
  let match;
  if (/^(help|start)$/i.test(commandText)) return { action: 'help' };
  if ((match = commandText.match(/^order ((?:\d+ ?)+)$/i))) return { action: 'order', refs: match[1].trim().split(' ') };
  if ((match = commandText.match(/^swap (.+?) (?:and |with )?(\d+|\S+)$/i))) return { action: 'swap', refs: [match[1], match[2]] };
  if ((match = commandText.match(/^put (.+) first$/i))) return { action: 'put_first', refs: [match[1]] };
  if ((match = commandText.match(/^move (.+) above (.+)$/i))) return { action: 'move_above', refs: [match[1], match[2]] };
  if ((match = commandText.match(/^change the order to (.+)$/i))) return { action: 'order', refs: splitList(match[1]) };
  if ((match = commandText.match(/^show only (.+)$/i))) return { action: 'show_only', refs: splitList(match[1]) };
  if ((match = commandText.match(/^add (.+) back$/i))) return { action: 'add_back', name: match[1] };
  if ((match = commandText.match(/^remove (.+)$/i))) return { action: 'remove', refs: [match[1]] };
  if ((match = commandText.match(/^change the title to (.+)$/i))) return { action: 'set_title', title: match[1] };
  return { error: `Unsupported instruction: "${text}". Send "/help" for the command list.` };
}

// Resolves a 1-based rank or a unique (exact, else partial) case-insensitive name to an index.
function resolve(items, ref) {
  const value = String(ref).trim();
  if (/^\d+$/.test(value)) {
    const index = Number(value) - 1;
    return index >= 0 && index < items.length ? { index } : { error: `There is no IPO #${value}; the image shows ${items.length}.` };
  }
  const needle = value.toLowerCase();
  const exact = items.findIndex(item => item.name.toLowerCase() === needle);
  if (exact >= 0) return { index: exact };
  const partial = items.map((item, index) => (item.name.toLowerCase().includes(needle) ? index : -1)).filter(index => index >= 0);
  if (partial.length === 1) return { index: partial[0] };
  if (partial.length === 0) return { error: `No IPO in the current report matches "${value}".` };
  return { error: `"${value}" matches several IPOs: ${partial.map(index => items[index].name).join(', ')}.` };
}

function resolveAll(items, refs) {
  const indexes = [];
  for (const ref of refs) {
    const found = resolve(items, ref);
    if (found.error) return found;
    if (indexes.includes(found.index)) return { error: `${items[found.index].name} is listed twice.` };
    indexes.push(found.index);
  }
  return { indexes };
}

function applyCommand(currentReport, command) {
  const report = JSON.parse(JSON.stringify(currentReport));
  const items = report.qualified;
  const removed = report.removed ?? [];
  if (command.action === 'set_title') {
    report.titleOverride = command.title;
  } else if (command.action === 'add_back') {
    const found = resolve(removed, command.name);
    if (found.error) return { error: found.error.replace('the current report', 'the removed list') };
    items.push(...removed.splice(found.index, 1));
  } else {
    const resolved = resolveAll(items, command.refs);
    if (resolved.error) return resolved;
    const [first, second] = resolved.indexes;
    const picked = resolved.indexes.map(index => items[index]);
    const rest = items.filter((item, index) => !resolved.indexes.includes(index));
    if (command.action === 'order') report.qualified = [...picked, ...rest];
    else if (command.action === 'put_first') report.qualified = [...picked, ...rest];
    else if (command.action === 'show_only') { report.qualified = picked; removed.push(...rest); }
    else if (command.action === 'remove') { report.qualified = rest; removed.push(...picked); }
    else if (command.action === 'swap') {
      if (resolved.indexes.length !== 2) return { error: 'Swap needs two different IPOs.' };
      [items[first], items[second]] = [items[second], items[first]];
    } else if (command.action === 'move_above') {
      const [moving] = items.splice(first, 1);
      items.splice(items.indexOf(picked[1]), 0, moving);
    } else {
      return { error: `Unsupported action: ${command.action}.` };
    }
  }
  report.removed = removed;
  report.version = Number(report.version ?? 1) + 1;
  return { report };
}

// Balanced pages (4 -> 2+2, 7 -> 3+2+2) so no image carries a lone card.
function paginate(items, size = CARDS_PER_IMAGE) {
  const pageCount = Math.ceil(items.length / size);
  const pages = [];
  let start = 0;
  for (let page = 0; page < pageCount; page += 1) {
    const length = Math.ceil((items.length - start) / (pageCount - page));
    pages.push(items.slice(start, start + length));
    start += length;
  }
  return pages;
}

if (typeof module !== 'undefined') module.exports = { CARDS_PER_IMAGE, HELP_TEXT, applyCommand, paginate, parseCommand };
