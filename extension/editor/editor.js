import { COLORS, exportData, findGroup, hasGroup, makeGroup, makeItem, move, normalizeUrl, parseImport } from '../lib/model.js';
import { load, onChange, update } from '../lib/store.js';
import { el, openGroup, plural } from '../lib/ui.js';

const $ = (id) => document.getElementById(id);

let shown = []; // what the page currently displays
let stale = null; // outside change waiting for a text field to lose focus
let drag = null;
const undoStack = []; // { message, action }, newest last
let toastTimer;
let statusTimer;
let lastWrite = Promise.resolve(); // awaited before anything reads storage
const pending = new Map(); // field key -> { timer, run }

function status(message, { sticky = false } = {}) {
  $('status').textContent = message;
  clearTimeout(statusTimer);
  if (!sticky) statusTimer = setTimeout(() => ($('status').textContent = ''), 2500);
}

/** Applies a change to storage and to the on-screen copy. */
async function commit(mutate, { redraw = true } = {}) {
  mutate(shown);
  if (redraw) render();
  try {
    lastWrite = update(mutate);
    await lastWrite;
    status('Saved');
  } catch (error) {
    // The screen no longer matches storage, so show what is really saved.
    status(`Not saved: ${error.message}. Showing the last saved state.`, { sticky: true });
    try {
      shown = await load();
      render();
    } catch {}
  }
}

function flush(key) {
  const job = pending.get(key);
  if (!job) return;
  clearTimeout(job.timer);
  pending.delete(key);
  job.run();
}
const flushAll = () => [...pending.keys()].forEach(flush);

/** A text input that autosaves shortly after typing stops, and on leaving it. */
function field(key, value, write, props = {}) {
  const run = () => commit((groups) => write(groups, input.value), { redraw: false });
  const input = el('input', {
    type: 'text',
    value,
    spellcheck: false,
    ...props,
    oninput: () => {
      clearTimeout(pending.get(key)?.timer);
      pending.set(key, { run, timer: setTimeout(() => flush(key), 400) });
    },
    onchange: () => flush(key),
    onkeydown: (e) => e.key === 'Enter' && input.blur(),
  });
  input.dataset.key = key;
  return input;
}

function showToast() {
  const top = undoStack.at(-1);
  $('toast').hidden = !top;
  if (!top) return;
  $('toast-text').textContent = top.message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    undoStack.length = 0;
    showToast();
  }, 8000);
}

function offerUndo(message, action) {
  undoStack.push({ message, action });
  showToast();
}

const itemsOf = (groups, id) => findGroup(groups, id)?.items;

function moveItem(groupId, itemId, to) {
  flushAll();
  commit((groups) => {
    const items = itemsOf(groups, groupId);
    if (items) move(items, items.findIndex((i) => i.id === itemId), to);
  });
}

function moveGroup(groupId, to) {
  flushAll();
  commit((groups) => move(groups, groups.findIndex((g) => g.id === groupId), to));
}

function itemRow(group, item, index) {
  const patch = (key) => (groups, value) => {
    const target = itemsOf(groups, group.id)?.find((i) => i.id === item.id);
    if (target) target[key] = value;
  };
  const url = field(`${item.id}:url`, item.url, patch('url'), {
    className: 'url',
    placeholder: 'https://…',
    ariaLabel: `URL ${index + 1}`,
  });
  const check = () => url.setAttribute('aria-invalid', url.value !== '' && !normalizeUrl(url.value));
  url.addEventListener('input', check);
  url.addEventListener('change', () => {
    const fixed = normalizeUrl(url.value);
    if (fixed && fixed !== url.value) {
      url.value = fixed;
      commit((groups) => patch('url')(groups, fixed), { redraw: false });
    }
  });
  check();

  const button = (label, text, onclick, extra = {}) =>
    el('button', {
      type: 'button', ariaLabel: label, title: label, textContent: text, onclick,
      'data-key': `${item.id}:${label}`, ...extra,
    });

  const row = el('li', { className: 'item' },
    el('span', {
      className: 'handle', textContent: '⠿', title: 'Drag to reorder', ariaHidden: 'true',
      onmousedown: () => (row.draggable = true),
      onmouseup: () => (row.draggable = false),
    }),
    el('div', { className: 'fields' },
      field(`${item.id}:name`, item.name, patch('name'), { placeholder: 'Name', ariaLabel: `Name ${index + 1}` }),
      url,
    ),
    button('Remove', '✕', () => {
      if (!confirm('Remove this entry?')) return;
      flushAll();
      const removed = { ...itemsOf(shown, group.id)[index] };
      commit((groups) => {
        const items = itemsOf(groups, group.id);
        const at = items?.findIndex((i) => i.id === item.id) ?? -1;
        if (at >= 0) items.splice(at, 1);
      });
      offerUndo('Entry removed', () =>
        commit((groups) => itemsOf(groups, group.id)?.splice(index, 0, { ...removed })),
      );
    }),
  );

  row.ondragstart = (e) => {
    e.stopPropagation();
    drag = { kind: 'item', groupId: group.id, itemId: item.id };
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', item.id);
  };
  row.ondragover = (e) => {
    if (drag?.kind !== 'item' || drag.groupId !== group.id) return;
    e.preventDefault();
    row.classList.add('over');
  };
  row.ondragleave = () => row.classList.remove('over');
  row.ondrop = (e) => {
    if (drag?.kind !== 'item' || drag.groupId !== group.id) return;
    e.preventDefault();
    e.stopPropagation();
    moveItem(group.id, drag.itemId, index);
  };
  row.ondragend = (e) => {
    e.stopPropagation();
    drag = null;
    row.draggable = false;
    row.classList.remove('over');
  };
  return row;
}

function groupCard(group, index) {
  const patch = (key) => (groups, value) => {
    const target = findGroup(groups, group.id);
    if (target) target[key] = value;
  };
  const dot = el('span', { className: `dot ${group.color}` });
  const color = el('select', {
    ariaLabel: 'Group color',
    onchange: () => {
      dot.className = `dot ${color.value}`;
      commit((groups) => patch('color')(groups, color.value), { redraw: false });
    },
  }, ...COLORS.map((c) => el('option', { value: c, textContent: c })));
  color.value = group.color;

  const section = el('section', {},
    el('div', { className: 'head' },
      el('span', {
        className: 'handle', textContent: '⠿', title: 'Drag to reorder group', ariaHidden: 'true',
        onmousedown: () => (section.draggable = true),
        onmouseup: () => (section.draggable = false),
      }),
      dot,
      field(`${group.id}:name`, group.name, patch('name'), { placeholder: 'Group name', ariaLabel: 'Group name' }),
      color,
      el('button', {
        type: 'button', textContent: 'Open all',
        onclick: async () => {
          flushAll();
          await lastWrite.catch(() => {});
          const problem = await openGroup(group.id, group.items.length);
          if (problem) status(problem);
        },
      }),
      el('button', {
        type: 'button', textContent: 'Delete group',
        onclick: () => {
          if (!confirm(`Delete the group "${group.name || 'Untitled'}" (${group.items.length} ${group.items.length === 1 ? 'entry' : 'entries'})?`)) return;
          flushAll();
          const removed = structuredClone(findGroup(shown, group.id));
          commit((groups) => {
            const at = groups.findIndex((g) => g.id === group.id);
            if (at >= 0) groups.splice(at, 1);
          });
          offerUndo('Group deleted', () =>
            commit((groups) => groups.splice(index, 0, structuredClone(removed))),
          );
        },
      }),
    ),
    el('ol', {}, ...group.items.map((item, i) => itemRow(group, item, i))),
    el('button', {
      type: 'button', textContent: 'Add URL',
      onclick: () => {
        const item = makeItem();
        commit((groups) => itemsOf(groups, group.id)?.push({ ...item }));
        document.querySelector(`[data-key="${item.id}:name"]`)?.focus();
      },
    }),
  );

  section.ondragstart = (e) => {
    if (e.target !== section) return;
    drag = { kind: 'group', groupId: group.id };
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', group.id);
  };
  section.ondragover = (e) => {
    if (drag?.kind !== 'group') return;
    e.preventDefault();
    section.classList.add('over');
  };
  section.ondragleave = (e) => section.contains(e.relatedTarget) || section.classList.remove('over');
  section.ondrop = (e) => {
    if (drag?.kind !== 'group') return;
    e.preventDefault();
    section.classList.remove('over');
    moveGroup(drag.groupId, index);
  };
  section.ondragend = () => {
    drag = null;
    section.draggable = false;
    section.classList.remove('over');
  };
  return section;
}

function render() {
  const focused = document.activeElement?.dataset?.key;
  const scroll = window.scrollY;
  $('groups').replaceChildren(...shown.map(groupCard));
  if (!shown.length) {
    $('groups').append(el('p', { className: 'muted', textContent: 'No groups yet. Create one here, or save tabs from the toolbar icon.' }));
  }
  if (focused) document.querySelector(`[data-key="${focused}"]`)?.focus();
  window.scrollTo(0, scroll);
}

const editing = () => document.activeElement?.matches('input[type="text"]');

function applyStale() {
  if (!stale || editing()) return;
  const changed = JSON.stringify(stale) !== JSON.stringify(shown);
  shown = stale;
  stale = null;
  if (changed) render();
}

onChange(async () => {
  stale = await load();
  applyStale();
});
// Delayed, so a click that caused the blur still reaches its button.
document.addEventListener('focusout', () => setTimeout(applyStale, 200));
window.addEventListener('pagehide', flushAll);
document.addEventListener('visibilitychange', () => document.hidden && flushAll());

$('undo').onclick = () => {
  undoStack.pop()?.action();
  showToast();
};

$('add-group').onclick = () => {
  const group = makeGroup({ name: 'New group', color: COLORS[shown.length % COLORS.length] });
  commit((groups) => groups.push(structuredClone(group)));
  document.querySelector(`[data-key="${group.id}:name"]`)?.select();
};

$('export').onclick = async () => {
  flushAll();
  await lastWrite.catch(() => {});
  const blob = new Blob([exportData(await load())], { type: 'application/json' });
  const href = URL.createObjectURL(blob);
  el('a', { href, download: 'tabmanager-export.json' }).click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
};

$('import').onclick = () => $('file').click();
$('file').onchange = async () => {
  const [file] = $('file').files;
  $('file').value = '';
  if (!file) return;
  try {
    const parsed = parseImport(await file.text());
    // Skip groups already present (same name and URLs), so importing a file twice is harmless.
    const imported = parsed.filter((g) => !hasGroup(shown, g));
    const skipped = parsed.length - imported.length;
    await commit((groups) => groups.push(...structuredClone(imported)));
    status(`Imported ${plural(imported.length, 'group')}${skipped ? `, skipped ${skipped} already there` : ''}`);
  } catch (error) {
    status(`Import failed: ${error.message}`);
  }
};

shown = await load();
render();
