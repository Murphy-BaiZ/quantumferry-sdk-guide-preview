import GithubSlugger from './vendor/github-slugger/index.js';

const $ = id => document.getElementById(id);
const chapters = await fetch('./chapters.json').then(r => {
  if (!r.ok) throw Error('无法载入章节目录');
  return r.json();
});
const names = new Set(chapters.map(c => c.file));
const originals = new Map();
const storagePrefix = 'quantumferry-sdk-review-20261201:';
const commentsStorageKey = 'quantumferry-sdk-mentor-comments-v1';
const authorStorageKey = 'quantumferry-sdk-mentor-author-v1';

let current = null;
let mode = 'read';
let timer = null;
let toastTimer = null;
let loadSerial = 0;
let storageOK = true;

let allComments = [];
let filterScope = 'current'; // 'current' | 'all'
let filterStatus = 'open';   // 'open' | 'resolved' | 'all'
let activeCommentId = null;
let pendingSelection = null;
let draftContext = {
  quote: '',
  section: '',
  line_start: null,
  line_end: null,
  tag: '建议修改',
};

const md = window.markdownit({ html: true, breaks: false, linkify: false, typographer: false });
const escape = md.utils.escapeHtml;

md.renderer.rules.fence = (tokens, i) => {
  const t = tokens[i];
  const sLine = t.map ? t.map[0] + 1 : '';
  const eLine = t.map ? t.map[1] : '';
  const sec = escape(t.meta?.section || '');
  return `<div class="code-block annotatable-block" data-line-start="${sLine}" data-line-end="${eLine}" data-section="${sec}"><div class="code-toolbar"><span>${escape(t.info || 'text')}</span><button class="copy-code" type="button">复制代码</button></div><pre><code>${escape(t.content)}</code></pre></div>`;
};
md.renderer.rules.table_open = (tokens, i) => {
  const t = tokens[i];
  const sLine = t.map ? t.map[0] + 1 : '';
  const eLine = t.map ? t.map[1] : '';
  const sec = escape(t.meta?.section || '');
  return `<div class="table-scroll annotatable-block" data-line-start="${sLine}" data-line-end="${eLine}" data-section="${sec}"><table>`;
};
md.renderer.rules.table_close = () => '</table></div>';

function toast(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 2800);
}

function notice(kind) {
  $('notice-title').textContent = kind === 'package' ? '公开预览无需下载安装包' : '该章节正在改写中';
  $('notice-text').textContent = kind === 'package'
    ? '本网页已内置全部正文、示例输出与批注功能，可直接阅读与添加审阅意见；SDK 安装包不包含在公开预览仓库中。'
    : '当前公开审阅范围为 SDK Core + Qiskit 共 13 章，PennyLane 等其余章节正在改写中。';
  $('notice-dialog').showModal();
}

function loadSavedComments() {
  try {
    const raw = localStorage.getItem(commentsStorageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.comments)) return parsed.comments;
  } catch {
    storageOK = false;
  }
  return [];
}

function persistComments() {
  try {
    localStorage.setItem(commentsStorageKey, JSON.stringify({
      updated_at: new Date().toISOString(),
      comments: allComments,
    }));
    storageOK = true;
  } catch {
    storageOK = false;
    toast('浏览器存储空间受限，请及时点击“导出批注”备份');
  }
  updateStatusText();
}

function readSavedMd(file) {
  try {
    return localStorage.getItem(storagePrefix + file);
  } catch {
    storageOK = false;
    return null;
  }
}

function saveMd() {
  if (!current) return;
  try {
    if ($('md-input').value === originals.get(current.file)) {
      localStorage.removeItem(storagePrefix + current.file);
    } else {
      localStorage.setItem(storagePrefix + current.file, $('md-input').value);
    }
    storageOK = true;
  } catch {
    storageOK = false;
  }
  updateStatusText();
}

function updateStatusText() {
  if (!current) return;
  const modified = $('md-input').value !== originals.get(current.file);
  const openCnt = allComments.filter(c => c.status !== 'resolved').length;
  if (!storageOK) {
    $('save-status').textContent = '浏览器暂存受限，请及时导出备份';
    $('save-status').classList.add('modified');
    return;
  }
  const parts = [];
  if (allComments.length > 0) parts.push(`已存 ${allComments.length} 条批注（待处理 ${openCnt}）`);
  if (modified) parts.push('本章正文已试改');
  $('save-status').textContent = parts.length ? parts.join(' · ') : '批注自动保存在本浏览器，审阅完可一键复制或导出';
  $('save-status').classList.toggle('modified', modified || openCnt > 0);
}

function routeLink(a) {
  const href = a.getAttribute('href') || '';
  if (href.startsWith('#')) {
    if (href === '#next') a.setAttribute('href', '#下一步');
    return;
  }
  if (/^(https?:|mailto:)/i.test(href)) {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return;
  }
  const clean = href.split('#')[0];
  const base = clean.split('/').pop();
  const hash = href.includes('#') ? '#' + href.split('#').slice(1).join('#') : '';
  if (/\.whl$/.test(base) || base.startsWith('RELEASE_NOTES')) {
    a.href = './unavailable.html';
    a.dataset.notice = 'package';
    a.classList.add('pending-link');
    return;
  }
  if (base.endsWith('.ipynb')) {
    a.href = './' + base;
    a.setAttribute('download', '');
    return;
  }
  if (base.endsWith('.html') || base.endsWith('.md')) {
    const file = base.replace(/\.(html|md)$/, '.md');
    if (names.has(file)) {
      a.href = './index.html?file=' + encodeURIComponent(file) + hash;
      a.dataset.chapter = file;
    } else {
      a.href = './' + base.replace(/\.md$/, '.html');
      a.dataset.notice = 'chapter';
      a.classList.add('pending-link');
      a.title = '该章节正在改写中';
    }
  }
}

function highlightQuoteInBlock(blockEl, quote, commentId, isResolved) {
  if (!quote || quote.length < 2) return false;
  const target = quote.trim();
  if (!target || target.includes('\n')) return false;
  const walker = document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || !node.parentElement) return NodeFilter.FILTER_REJECT;
      const tag = node.parentElement.tagName;
      if (tag === 'BUTTON' || tag === 'MARK') return NodeFilter.FILTER_REJECT;
      return node.nodeValue.includes(target) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    }
  });
  const textNode = walker.nextNode();
  if (!textNode) return false;
  const idx = textNode.nodeValue.indexOf(target);
  if (idx < 0) return false;

  const before = textNode.nodeValue.slice(0, idx);
  const match = textNode.nodeValue.slice(idx, idx + target.length);
  const after = textNode.nodeValue.slice(idx + target.length);

  const mark = document.createElement('mark');
  mark.className = 'anno-highlight' + (isResolved ? ' resolved' : '');
  mark.dataset.commentId = commentId;
  mark.textContent = match;
  mark.title = '点击查看批注';

  const frag = document.createDocumentFragment();
  if (before) frag.appendChild(document.createTextNode(before));
  frag.appendChild(mark);
  if (after) frag.appendChild(document.createTextNode(after));
  textNode.parentNode.replaceChild(frag, textNode);
  return true;
}

function getBlockCleanText(block) {
  const clone = block.cloneNode(true);
  clone.querySelectorAll('.block-anno-btn, .code-toolbar').forEach(el => el.remove());
  return clone.textContent.trim().replace(/\s+/g, ' ').slice(0, 240);
}

function decorateBlocksWithComments() {
  if (!current) return;
  const fileComments = allComments.filter(c => c.file === current.file);
  const blocks = $('document').querySelectorAll('.annotatable-block');

  blocks.forEach(block => {
    const bStart = parseInt(block.dataset.lineStart || '0', 10);
    const bEnd = parseInt(block.dataset.lineEnd || '0', 10) || bStart;
    const matching = fileComments.filter(c => {
      if (!c.line_start) return false;
      const cEnd = c.line_end || c.line_start;
      return c.line_start <= bEnd && cEnd >= bStart;
    });

    matching.forEach(c => {
      highlightQuoteInBlock(block, c.quote, c.id, c.status === 'resolved');
    });

    const openList = matching.filter(c => c.status !== 'resolved');
    block.classList.remove('has-open-comments', 'has-resolved-comments');
    if (openList.length > 0) block.classList.add('has-open-comments');
    else if (matching.length > 0) block.classList.add('has-resolved-comments');

    const btn = document.createElement('button');
    btn.type = 'button';
    if (matching.length > 0) {
      const cls = openList.length > 0 ? 'open-count' : 'resolved-count';
      btn.className = `block-anno-btn has-count ${cls}`;
      btn.textContent = `💬 ${matching.length}`;
      btn.title = '点击定位该段落批注（按住 Shift 点击可继续追加批注）';
      btn.addEventListener('click', e => {
        e.stopPropagation();
        if (e.shiftKey) {
          openComposerForBlock(block);
          return;
        }
        showAnnoPanel();
        const target = openList[0] || matching[0];
        if (target.status === 'resolved' && filterStatus === 'open') {
          setStatusFilter('all');
        }
        focusCommentCard(target.id);
      });
    } else {
      btn.className = 'block-anno-btn';
      btn.textContent = '+ 批注';
      btn.title = '对此段落或代码块添加批注';
      btn.addEventListener('click', e => {
        e.stopPropagation();
        openComposerForBlock(block);
      });
    }
    block.appendChild(btn);
  });
}

function render() {
  const tokens = md.parse($('md-input').value, {});
  const slugger = new GithubSlugger();
  let currentSection = '';
  let blockquoteDepth = 0;

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === 'blockquote_open') blockquoteDepth++;
    if (t.type === 'blockquote_close') blockquoteDepth = Math.max(0, blockquoteDepth - 1);

    if (t.type === 'heading_open') {
      const label = md.renderInline(tokens[i + 1].content).replace(/<[^>]*>/g, '').trim();
      currentSection = label;
      t.attrSet('id', slugger.slug(label));
      if (t.map) {
        t.attrJoin('class', 'annotatable-block');
        t.attrSet('data-line-start', String(t.map[0] + 1));
        t.attrSet('data-line-end', String(t.map[1]));
        t.attrSet('data-section', currentSection);
      }
    } else if (t.type === 'fence' || t.type === 'table_open') {
      t.meta = { ...(t.meta || {}), section: currentSection };
    } else if (t.type === 'blockquote_open' && blockquoteDepth === 1 && t.map) {
      t.attrJoin('class', 'annotatable-block');
      t.attrSet('data-line-start', String(t.map[0] + 1));
      t.attrSet('data-line-end', String(t.map[1]));
      t.attrSet('data-section', currentSection);
    } else if ((t.type === 'paragraph_open' || t.type === 'list_item_open') && blockquoteDepth === 0 && t.map) {
      // Avoid double-annotating a paragraph right inside a list_item
      const prev = i > 0 ? tokens[i - 1] : null;
      if (t.type === 'paragraph_open' && prev && prev.type === 'list_item_open') continue;
      t.attrJoin('class', 'annotatable-block');
      t.attrSet('data-line-start', String(t.map[0] + 1));
      t.attrSet('data-line-end', String(t.map[1]));
      t.attrSet('data-section', currentSection);
    }
  }

  const html = md.renderer.render(tokens, md.options, {});
  $('document').innerHTML = DOMPurify.sanitize(html, {
    ADD_ATTR: ['target', 'data-line-start', 'data-line-end', 'data-section'],
    FORBID_TAGS: ['style', 'iframe', 'form', 'input', 'textarea', 'object', 'embed'],
    FORBID_ATTR: ['style'],
  });

  for (const quote of $('document').querySelectorAll('blockquote')) {
    const p = quote.querySelector('p');
    if (!p) continue;
    const m = p.textContent.match(/^\[!(NOTE|IMPORTANT|WARNING|TIP|CAUTION)\]/);
    if (!m) continue;
    const tag = m[1];
    p.innerHTML = p.innerHTML.replace(/^\[!(NOTE|IMPORTANT|WARNING|TIP|CAUTION)\]\s*/, '');
    if (!p.textContent.trim()) p.remove();
    quote.classList.add('admonition', tag.toLowerCase());
    const title = document.createElement('div');
    title.className = 'admonition-title';
    title.textContent = { NOTE: '提示', IMPORTANT: '重要', WARNING: '注意', TIP: '建议', CAUTION: '注意' }[tag];
    quote.prepend(title);
  }

  for (const a of $('document').querySelectorAll('a')) routeLink(a);

  for (const img of $('document').querySelectorAll('img')) {
    const src = img.getAttribute('src') || '';
    const baseName = src.split('/').pop();
    if (src.startsWith('attachment:')) {
      img.src = './' + src.slice(11);
    } else if (/^(experiment_flow\.(png|svg)|qiskit_flow\.svg)$/.test(baseName)) {
      img.src = './' + baseName;
    } else if (!src.startsWith('data:') && !src.startsWith('./')) {
      img.removeAttribute('src');
      img.alt = '外部图片未加载：' + img.alt;
    }
  }

  $('section-nav').replaceChildren();
  for (const h of $('document').querySelectorAll('h2,h3')) {
    const a = document.createElement('a');
    a.href = '#' + encodeURIComponent(h.id);
    a.textContent = h.textContent.replace(/\+\s*批注|\💬\s*\d+/g, '').trim();
    a.className = 'depth-' + h.tagName.slice(1);
    $('section-nav').append(a);
  }

  decorateBlocksWithComments();
}

function showAnnoPanel() {
  $('studio').classList.remove('anno-hidden');
  $('toggle-anno').classList.add('open');
}

function openComposer(ctx) {
  if (!current) return;
  showAnnoPanel();
  draftContext = {
    quote: (ctx.quote || '').trim().slice(0, 500),
    section: ctx.section || '',
    line_start: ctx.line_start || null,
    line_end: ctx.line_end || null,
    tag: draftContext.tag || '建议修改',
  };

  const locParts = [current.file];
  if (draftContext.line_start) {
    const lStr = draftContext.line_end && draftContext.line_end !== draftContext.line_start
      ? `L${draftContext.line_start}-L${draftContext.line_end}`
      : `L${draftContext.line_start}`;
    locParts.push(lStr);
  } else {
    locParts.push('整章意见');
  }
  if (draftContext.section) locParts.push(draftContext.section);
  $('composer-loc').textContent = locParts.join(' · ');

  if (draftContext.quote) {
    $('composer-quote').hidden = false;
    $('composer-quote').textContent = `“${draftContext.quote}”`;
  } else {
    $('composer-quote').hidden = true;
    $('composer-quote').textContent = '';
  }

  $('anno-composer').hidden = false;
  $('composer-input').focus();
}

function openComposerForBlock(block) {
  openComposer({
    quote: getBlockCleanText(block),
    section: block.dataset.section || '',
    line_start: parseInt(block.dataset.lineStart || '0', 10) || null,
    line_end: parseInt(block.dataset.lineEnd || '0', 10) || null,
  });
}

function formatNow() {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function submitComment() {
  if (!current) return;
  const content = $('composer-input').value.trim();
  if (!content) {
    $('composer-input').focus();
    return;
  }
  const author = $('author-input').value.trim() || 'Mentor';
  try { localStorage.setItem(authorStorageKey, author); } catch {}

  const now = formatNow();
  const item = {
    id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    file: current.file,
    author,
    tag: draftContext.tag || '建议修改',
    quote: draftContext.quote,
    section: draftContext.section,
    line_start: draftContext.line_start,
    line_end: draftContext.line_end,
    content,
    status: 'open',
    created_at: now,
    updated_at: now,
    replies: [],
  };
  allComments.push(item);
  activeCommentId = item.id;
  $('composer-input').value = '';
  $('anno-composer').hidden = true;
  if (filterStatus === 'resolved') setStatusFilter('open');
  persistComments();
  refreshCommentUI();
  render();
  toast('已保存批注（可继续审阅其他段落或章节）');
}

function setStatusFilter(st) {
  filterStatus = st;
  for (const btn of $('status-group').querySelectorAll('.seg-item')) {
    btn.classList.toggle('active', btn.dataset.status === st);
  }
  renderCommentCards();
}

function focusCommentCard(commentId) {
  activeCommentId = commentId;
  renderCommentCards();
  requestAnimationFrame(() => {
    const card = $('anno-list').querySelector(`[data-card-id="${commentId}"]`);
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
}

async function jumpToComment(c) {
  if (c.file && (!current || c.file !== current.file) && names.has(c.file)) {
    await openChapter(c.file);
  }
  if (!c.line_start) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  const blocks = Array.from($('document').querySelectorAll('.annotatable-block'));
  let targetBlock = blocks.find(b => {
    const s = parseInt(b.dataset.lineStart || '0', 10);
    const e = parseInt(b.dataset.lineEnd || '0', 10) || s;
    return c.line_start <= e && (c.line_end || c.line_start) >= s;
  });
  if (!targetBlock && blocks.length) {
    targetBlock = blocks.reduce((best, b) => {
      const s = parseInt(b.dataset.lineStart || '0', 10);
      const bs = parseInt(best.dataset.lineStart || '0', 10);
      return Math.abs(s - c.line_start) < Math.abs(bs - c.line_start) ? b : best;
    }, blocks[0]);
  }
  if (targetBlock) {
    targetBlock.scrollIntoView({ behavior: 'smooth', block: 'center' });
    targetBlock.classList.remove('flash-target');
    void targetBlock.offsetWidth;
    targetBlock.classList.add('flash-target');
  }
}

function updateChapterTabBadges() {
  for (const tab of $('chapter-nav').querySelectorAll('.chapter-tab')) {
    const file = tab.dataset.chapter;
    const oldBadge = tab.querySelector('.tab-anno-badge');
    if (oldBadge) oldBadge.remove();

    const list = allComments.filter(c => c.file === file);
    if (!list.length) continue;
    const openCnt = list.filter(c => c.status !== 'resolved').length;
    const badge = document.createElement('span');
    if (openCnt > 0) {
      badge.className = 'tab-anno-badge';
      badge.textContent = String(openCnt);
      badge.title = `${openCnt} 条待处理批注`;
    } else {
      badge.className = 'tab-anno-badge resolved';
      badge.textContent = `✓${list.length}`;
      badge.title = `${list.length} 条已解决批注`;
    }
    tab.querySelector('.tab-bottom').append(badge);
  }
}

function renderCommentCards() {
  const openAll = allComments.filter(c => c.status !== 'resolved').length;
  $('toolbar-open-count').textContent = String(openAll);
  const currentTotal = current ? allComments.filter(c => c.file === current.file).length : 0;
  $('cnt-current').textContent = String(currentTotal);
  $('cnt-all').textContent = String(allComments.length);

  let visible = allComments.slice();
  if (filterScope === 'current' && current) {
    visible = visible.filter(c => c.file === current.file);
  }
  if (filterStatus === 'open') visible = visible.filter(c => c.status !== 'resolved');
  else if (filterStatus === 'resolved') visible = visible.filter(c => c.status === 'resolved');

  const orderMap = new Map(chapters.map((c, idx) => [c.file, idx]));
  visible.sort((a, b) => {
    const oa = orderMap.get(a.file) ?? 99;
    const ob = orderMap.get(b.file) ?? 99;
    if (oa !== ob) return oa - ob;
    const la = a.line_start || 0;
    const lb = b.line_start || 0;
    if (la !== lb) return la - lb;
    return String(a.id).localeCompare(String(b.id));
  });

  const listEl = $('anno-list');
  listEl.replaceChildren();

  if (!visible.length) {
    const empty = document.createElement('div');
    empty.className = 'anno-empty';
    empty.textContent = filterStatus === 'open'
      ? '当前暂无待处理批注。在左侧正文中划词选中文字，或点击任意段落右上角「+ 批注」即可添加意见。'
      : '暂无符合当前筛选条件的批注。';
    listEl.append(empty);
    return;
  }

  for (const c of visible) {
    const isResolved = c.status === 'resolved';
    const card = document.createElement('div');
    card.className = 'anno-card' + (isResolved ? ' resolved' : '') + (c.id === activeCommentId ? ' active-card' : '');
    card.dataset.cardId = c.id;

    const top = document.createElement('div');
    top.className = 'card-top';
    const chips = document.createElement('div');
    chips.className = 'card-chips';

    if (filterScope === 'all') {
      const fChip = document.createElement('span');
      fChip.className = 'c-chip file';
      fChip.textContent = c.file;
      fChip.onclick = () => { activeCommentId = c.id; jumpToComment(c); };
      chips.append(fChip);
    }

    const lineChip = document.createElement('span');
    lineChip.className = 'c-chip line';
    lineChip.textContent = c.line_start
      ? (c.line_end && c.line_end !== c.line_start ? `L${c.line_start}-L${c.line_end}` : `L${c.line_start}`)
      : '整章';
    lineChip.title = '点击定位到原文位置';
    lineChip.onclick = () => { activeCommentId = c.id; jumpToComment(c); };
    chips.append(lineChip);

    if (c.tag) {
      const tChip = document.createElement('span');
      tChip.className = 'c-chip tag';
      tChip.textContent = c.tag;
      chips.append(tChip);
    }
    if (isResolved) {
      const dChip = document.createElement('span');
      dChip.className = 'c-chip done';
      dChip.textContent = '已解决';
      chips.append(dChip);
    }

    const metaAuthor = document.createElement('span');
    metaAuthor.textContent = `${c.author || 'Mentor'} · ${c.created_at || ''}`;
    top.append(chips, metaAuthor);
    card.append(top);

    if (c.section) {
      const sec = document.createElement('div');
      sec.className = 'card-sec';
      sec.textContent = `§ ${c.section}`;
      card.append(sec);
    }

    if (c.quote) {
      const q = document.createElement('div');
      q.className = 'card-quote';
      q.textContent = `“${c.quote}”`;
      q.title = '点击定位原文';
      q.onclick = () => { activeCommentId = c.id; jumpToComment(c); };
      card.append(q);
    }

    const body = document.createElement('div');
    body.className = 'card-body card-text';
    body.textContent = c.content;
    card.append(body);

    if (Array.isArray(c.replies) && c.replies.length) {
      const repWrap = document.createElement('div');
      repWrap.className = 'card-replies';
      for (const r of c.replies) {
        const row = document.createElement('div');
        row.className = 'reply-row';
        const strong = document.createElement('strong');
        strong.textContent = `${r.author || '回复'}：`;
        row.append(strong, document.createTextNode(r.content || ''));
        repWrap.append(row);
      }
      card.append(repWrap);
    }

    const slot = document.createElement('div');
    card.append(slot);

    const foot = document.createElement('div');
    foot.className = 'card-foot';

    const leftBtns = document.createElement('div');
    const jumpBtn = document.createElement('button');
    jumpBtn.type = 'button';
    jumpBtn.className = 'act-link';
    jumpBtn.textContent = '定位原文';
    jumpBtn.onclick = () => { activeCommentId = c.id; jumpToComment(c); };

    const replyBtn = document.createElement('button');
    replyBtn.type = 'button';
    replyBtn.className = 'act-link';
    replyBtn.textContent = '回复';
    replyBtn.onclick = () => {
      slot.replaceChildren();
      const box = document.createElement('div');
      box.className = 'inline-editor';
      const area = document.createElement('textarea');
      area.placeholder = '补充说明或回复…';
      const btns = document.createElement('div');
      btns.className = 'composer-actions';
      const cancelB = document.createElement('button');
      cancelB.type = 'button'; cancelB.className = 'mini-ghost'; cancelB.textContent = '取消';
      cancelB.onclick = () => slot.replaceChildren();
      const saveB = document.createElement('button');
      saveB.type = 'button'; saveB.className = 'mini-primary'; saveB.textContent = '发送';
      saveB.onclick = () => {
        const val = area.value.trim();
        if (!val) return;
        c.replies = Array.isArray(c.replies) ? c.replies : [];
        c.replies.push({ author: $('author-input').value.trim() || 'Mentor', content: val, created_at: formatNow() });
        c.updated_at = formatNow();
        persistComments();
        refreshCommentUI();
      };
      btns.append(cancelB, saveB);
      box.append(area, btns);
      slot.append(box);
      area.focus();
    };

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'act-link';
    editBtn.textContent = '编辑';
    editBtn.onclick = () => {
      slot.replaceChildren();
      const box = document.createElement('div');
      box.className = 'inline-editor';
      const area = document.createElement('textarea');
      area.value = c.content;
      const btns = document.createElement('div');
      btns.className = 'composer-actions';
      const cancelB = document.createElement('button');
      cancelB.type = 'button'; cancelB.className = 'mini-ghost'; cancelB.textContent = '取消';
      cancelB.onclick = () => slot.replaceChildren();
      const saveB = document.createElement('button');
      saveB.type = 'button'; saveB.className = 'mini-primary'; saveB.textContent = '保存';
      saveB.onclick = () => {
        const val = area.value.trim();
        if (!val) return;
        c.content = val;
        c.updated_at = formatNow();
        persistComments();
        refreshCommentUI();
      };
      btns.append(cancelB, saveB);
      box.append(area, btns);
      slot.append(box);
      area.focus();
    };

    leftBtns.append(jumpBtn, replyBtn, editBtn);

    const rightBtns = document.createElement('div');
    const resolveBtn = document.createElement('button');
    resolveBtn.type = 'button';
    resolveBtn.className = 'act-link ok';
    resolveBtn.textContent = isResolved ? '↺ 重新打开' : '✓ 标为已解决';
    resolveBtn.onclick = () => {
      c.status = isResolved ? 'open' : 'resolved';
      c.updated_at = formatNow();
      persistComments();
      refreshCommentUI();
      render();
    };

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'act-link del';
    delBtn.textContent = '删除';
    delBtn.onclick = () => {
      if (!confirm('确定删除这条批注吗？')) return;
      allComments = allComments.filter(x => x.id !== c.id);
      persistComments();
      refreshCommentUI();
      render();
    };

    rightBtns.append(resolveBtn, delBtn);
    foot.append(leftBtns, rightBtns);
    card.append(foot);
    listEl.append(card);
  }
}

function refreshCommentUI() {
  updateChapterTabBadges();
  renderCommentCards();
}

function buildCommentsMarkdown() {
  const openCnt = allComments.filter(c => c.status !== 'resolved').length;
  const lines = [
    `# QuantumFerry SDK 手册 · Mentor 审阅批注汇总`,
    ``,
    `- 导出时间：${new Date().toLocaleString('zh-CN')}`,
    `- 批注总数：${allComments.length} 条（待处理 ${openCnt} 条 / 已解决 ${allComments.length - openCnt} 条）`,
    ``,
  ];
  const byFile = new Map();
  for (const c of allComments) {
    if (!byFile.has(c.file)) byFile.set(c.file, []);
    byFile.get(c.file).push(c);
  }
  for (const ch of chapters) {
    const items = byFile.get(ch.file);
    if (!items || !items.length) continue;
    items.sort((a, b) => (a.line_start || 0) - (b.line_start || 0));
    lines.push(`## ${ch.number} ${ch.title} (${ch.file}) — ${items.length} 条`);
    lines.push(``);
    items.forEach((c, idx) => {
      const st = c.status === 'resolved' ? '已解决' : '待处理';
      const loc = c.line_start
        ? (c.line_end && c.line_end !== c.line_start ? `L${c.line_start}-L${c.line_end}` : `L${c.line_start}`)
        : '整章';
      lines.push(`${idx + 1}. **[${st}] [${c.file} · ${loc}]** ${c.tag ? `(${c.tag}) ` : ''}${c.section ? `§ ${c.section}` : ''}`);
      if (c.quote) lines.push(`   > 原文：${c.quote.replace(/\n+/g, ' ')}`);
      lines.push(`   - **${c.author || 'Mentor'}**：${c.content}`);
      if (Array.isArray(c.replies)) {
        for (const r of c.replies) {
          lines.push(`   - *回复 (${r.author || 'Author'})*：${r.content}`);
        }
      }
      lines.push(``);
    });
  }
  return lines.join('\n');
}

function downloadBlob(content, filename, mime) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyText(text, okMsg = '已复制，可直接粘贴发送') {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg);
  } catch {
    toast('浏览器限制剪贴板，请使用旁边的“导出批注 .md”下载发送');
  }
}

async function openChapter(file, { push = true, hash = '' } = {}) {
  const serial = ++loadSerial;
  const chapter = chapters.find(c => c.file === file);
  if (!chapter) { notice('chapter'); return; }
  if (current) saveMd();
  clearTimeout(timer);

  if (!originals.has(file)) {
    const res = await fetch('./chapters/' + encodeURIComponent(file));
    if (!res.ok) throw Error('章节载入失败');
    originals.set(file, (await res.text()).replace(/\r\n?/g, '\n'));
  }
  if (serial !== loadSerial) return;

  current = chapter;
  $('md-input').value = readSavedMd(file) ?? originals.get(file);
  $('source-title').textContent = file;
  $('chapter-kicker').textContent = `${chapter.number} / ${chapter.group || 'SDK GUIDE'}`;
  $('download-notebook').href = './' + chapter.notebook;
  $('chapter-counter').textContent = `${chapter.number} / ${String(chapters.length).padStart(2, '0')}`;
  $('previous').disabled = chapters.indexOf(chapter) === 0;
  $('next').disabled = chapters.indexOf(chapter) === chapters.length - 1;
  document.title = `${chapter.title} · QuantumFerry SDK 审阅与批注`;
  $('anno-composer').hidden = true;

  for (const a of $('chapter-nav').querySelectorAll('a')) {
    const active = a.dataset.chapter === file;
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (push) history.pushState({ file }, '', './index.html?file=' + encodeURIComponent(file) + hash);
  render();
  refreshCommentUI();
  updateStatusText();
  requestAnimationFrame(() => {
    if (hash) document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView();
    else window.scrollTo({ top: 0, behavior: 'instant' });
  });
}

function setMode(next) {
  mode = next;
  $('studio').classList.toggle('editing', mode === 'edit');
  document.querySelector('.source-pane').hidden = mode !== 'edit';
  for (const name of ['read', 'edit']) {
    $(name + '-mode').classList.toggle('selected', mode === name);
    $(name + '-mode').setAttribute('aria-pressed', String(mode === name));
  }
}

function downloadChapterMd() {
  saveMd();
  downloadBlob($('md-input').value, current.file, 'text/markdown;charset=utf-8');
  toast('已导出 ' + current.file);
}

// Initialize chapter navigation tabs
for (const c of chapters) {
  const a = document.createElement('a');
  a.className = 'chapter-tab' + (c.group === 'QISKIT 插件' ? ' qiskit-tab' : '');
  a.href = './index.html?file=' + encodeURIComponent(c.file);
  a.dataset.chapter = c.file;

  const heading = document.createElement('span');
  heading.className = 'tab-heading';
  const num = document.createElement('span');
  num.className = 'tab-number';
  num.textContent = c.number;
  heading.append(num, document.createTextNode(c.title));

  const bottom = document.createElement('span');
  bottom.className = 'tab-bottom';
  const file = document.createElement('span');
  file.className = 'tab-file';
  file.textContent = c.file;
  bottom.append(file);

  a.append(heading, bottom);
  $('chapter-nav').append(a);
}

// Initialize saved author & comments
try {
  const savedAuthor = localStorage.getItem(authorStorageKey);
  if (savedAuthor) $('author-input').value = savedAuthor;
} catch {}
$('author-input').addEventListener('change', () => {
  const val = $('author-input').value.trim() || 'Mentor';
  $('author-input').value = val;
  try { localStorage.setItem(authorStorageKey, val); } catch {}
});
allComments = loadSavedComments();

// Selection popover for text selection inside #document
const popover = $('selection-popover');
document.addEventListener('selectionchange', () => {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) {
    popover.hidden = true;
    pendingSelection = null;
    return;
  }
  const text = sel.toString().trim();
  if (!text) {
    popover.hidden = true;
    pendingSelection = null;
    return;
  }
  const range = sel.getRangeAt(0);
  const startNode = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
  const endNode = range.endContainer.nodeType === 1 ? range.endContainer : range.endContainer.parentElement;
  if (!startNode || !$('document').contains(startNode)) {
    popover.hidden = true;
    pendingSelection = null;
    return;
  }
  const startBlock = startNode.closest('.annotatable-block');
  const endBlock = endNode ? endNode.closest('.annotatable-block') : startBlock;

  let lineStart = null, lineEnd = null, section = '';
  if (startBlock) {
    lineStart = parseInt(startBlock.dataset.lineStart || '0', 10) || null;
    lineEnd = parseInt(startBlock.dataset.lineEnd || '0', 10) || lineStart;
    section = startBlock.dataset.section || '';
  }
  if (endBlock) {
    const eStart = parseInt(endBlock.dataset.lineStart || '0', 10) || lineStart;
    const eEnd = parseInt(endBlock.dataset.lineEnd || '0', 10) || lineEnd;
    if (lineStart && eStart) lineStart = Math.min(lineStart, eStart);
    if (lineEnd && eEnd) lineEnd = Math.max(lineEnd, eEnd);
  }

  pendingSelection = { quote: text, section, line_start: lineStart, line_end: lineEnd };
  const rect = range.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return;

  popover.hidden = false;
  const top = Math.max(62, rect.top - 42);
  const left = Math.min(window.innerWidth - 180, Math.max(12, rect.left + rect.width / 2 - 75));
  popover.style.top = `${top}px`;
  popover.style.left = `${left}px`;
});

popover.addEventListener('mousedown', e => e.preventDefault());
popover.addEventListener('click', () => {
  if (pendingSelection) {
    openComposer(pendingSelection);
    window.getSelection()?.removeAllRanges();
    popover.hidden = true;
  }
});

// Event listeners
document.addEventListener('click', e => {
  const mark = e.target.closest('mark.anno-highlight');
  if (mark && mark.dataset.commentId) {
    showAnnoPanel();
    const c = allComments.find(x => x.id === mark.dataset.commentId);
    if (c && c.status === 'resolved' && filterStatus === 'open') setStatusFilter('all');
    focusCommentCard(mark.dataset.commentId);
    return;
  }
  const copyButton = e.target.closest('.copy-code');
  if (copyButton) {
    copyText(copyButton.closest('.code-block').querySelector('code').textContent, '代码已复制');
    return;
  }
  const a = e.target.closest('a');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  if (a.dataset.notice) {
    e.preventDefault();
    notice(a.dataset.notice);
  } else if (a.dataset.chapter) {
    e.preventDefault();
    const url = new URL(a.href);
    openChapter(a.dataset.chapter, { hash: url.hash }).catch(showError);
  }
});

$('toggle-anno').onclick = () => {
  const hidden = $('studio').classList.toggle('anno-hidden');
  $('toggle-anno').classList.toggle('open', !hidden);
};

$('new-anno-btn').onclick = () => {
  if (mode === 'edit' && $('md-input').selectionStart !== $('md-input').selectionEnd) {
    const val = $('md-input').value;
    const selected = val.slice($('md-input').selectionStart, $('md-input').selectionEnd).trim();
    const startLine = val.slice(0, $('md-input').selectionStart).split('\n').length;
    const endLine = startLine + selected.split('\n').length - 1;
    openComposer({ quote: selected.slice(0, 400), section: '', line_start: startLine, line_end: endLine });
    return;
  }
  openComposer({ quote: '', section: '', line_start: null, line_end: null });
};

$('composer-clear-quote').onclick = () => openComposer({ quote: '', section: '', line_start: null, line_end: null });
$('composer-cancel').onclick = () => { $('anno-composer').hidden = true; $('composer-input').value = ''; };
$('composer-submit').onclick = submitComment;
$('composer-input').addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    submitComment();
  }
});

$('composer-tags').addEventListener('click', e => {
  const pill = e.target.closest('.tag-pill');
  if (!pill) return;
  for (const p of $('composer-tags').querySelectorAll('.tag-pill')) p.classList.toggle('active', p === pill);
  draftContext.tag = pill.dataset.tag;
});

$('scope-group').addEventListener('click', e => {
  const btn = e.target.closest('.seg-item');
  if (!btn) return;
  filterScope = btn.dataset.scope;
  for (const b of $('scope-group').querySelectorAll('.seg-item')) b.classList.toggle('active', b === btn);
  renderCommentCards();
});

$('status-group').addEventListener('click', e => {
  const btn = e.target.closest('.seg-item');
  if (!btn) return;
  setStatusFilter(btn.dataset.status);
});

$('copy-comments').onclick = () => {
  if (!allComments.length) {
    toast('当前还没有批注，可先在正文中划词或点段落旁“+ 批注”添加');
    return;
  }
  copyText(buildCommentsMarkdown(), `已复制全部 ${allComments.length} 条批注，可直接粘贴发给作者`);
};

$('export-comments-md').onclick = () => {
  if (!allComments.length) {
    toast('当前还没有批注可导出');
    return;
  }
  downloadBlob(buildCommentsMarkdown(), 'mentor_comments.md', 'text/markdown;charset=utf-8');
  toast('已导出 mentor_comments.md');
};

$('export-json-btn').onclick = () => {
  if (!allComments.length) {
    toast('当前还没有批注可备份');
    return;
  }
  const payload = JSON.stringify({ updated_at: new Date().toISOString(), comments: allComments }, null, 2);
  downloadBlob(payload, 'mentor_comments.json', 'application/json;charset=utf-8');
  toast('已导出 mentor_comments.json');
};

$('import-json-btn').onclick = () => $('import-json-file').click();
$('import-json-file').addEventListener('change', async e => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const incoming = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.comments) ? parsed.comments : null);
    if (!incoming) throw Error('格式无效');
    const existingIds = new Set(allComments.map(c => c.id));
    let added = 0;
    for (const item of incoming) {
      if (item && item.file && item.content && !existingIds.has(item.id)) {
        allComments.push(item);
        existingIds.add(item.id);
        added++;
      }
    }
    persistComments();
    refreshCommentUI();
    render();
    toast(`成功导入 ${added} 条批注`);
  } catch {
    toast('导入失败：请选择有效的 mentor_comments.json 文件');
  }
  e.target.value = '';
});

$('md-input').addEventListener('input', () => { saveMd(); clearTimeout(timer); timer = setTimeout(render, 160); });
$('read-mode').onclick = () => setMode('read');
$('edit-mode').onclick = () => setMode('edit');
$('download-md').onclick = downloadChapterMd;
$('restore').onclick = () => {
  if ($('md-input').value === originals.get(current.file)) {
    toast('当前正文已是初始样稿');
    return;
  }
  if (confirm('恢复当前章节的初始正文？本浏览器中该章节的正文试改将被清除（批注不受影响）。')) {
    $('md-input').value = originals.get(current.file);
    saveMd();
    render();
    toast('已恢复初始正文');
  }
};
$('previous').onclick = () => openChapter(chapters[chapters.indexOf(current) - 1].file);
$('next').onclick = () => openChapter(chapters[chapters.indexOf(current) + 1].file);

window.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    if (allComments.length > 0 && mode === 'read') {
      downloadBlob(buildCommentsMarkdown(), 'mentor_comments.md', 'text/markdown;charset=utf-8');
      toast('已导出 mentor_comments.md');
    } else {
      downloadChapterMd();
    }
  }
});
window.addEventListener('popstate', () => openChapter(new URLSearchParams(location.search).get('file') || 'index.md', { push: false, hash: location.hash }).catch(showError));
window.addEventListener('beforeunload', () => current && saveMd());

function showError(error) {
  $('document').textContent = '载入失败，请刷新页面重试。';
  toast(error.message);
}

$('toggle-anno').classList.add('open');
await openChapter(new URLSearchParams(location.search).get('file') || 'index.md', { push: false, hash: location.hash }).catch(showError);
