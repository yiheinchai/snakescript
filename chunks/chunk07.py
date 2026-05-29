# ===== QUESTION BANK BROWSER =====
def renderQuestionSetup(container):
    container.innerHTML = """<div class="page">
    <div class="qb-head">
      <div>
        <h1>Build a <span class="it">block</span></h1>
        <p class="sub">Pick your sources, filter to the topics you want to focus on, then choose how many questions and how you want them timed.</p>
      </div>
      <div style="display:flex;gap:10px">
        <button class="btn" onclick="quickPreset('mixed-20')"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 5v14l11-7z"/></svg> Quick 20</button>
        <button class="btn" onclick="quickPreset('exam-sim')"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18"/></svg> Exam sim</button>
      </div>
    </div>
    <div class="qb-main">
      <aside class="filter-panel">
        <h4>Sources</h4>
        <div class="check on" onclick="toggleFilterCheck(this, 'quesmed')"><span class="cb"></span> Quesmed <span class="n">9,165</span></div>
        <div class="check on" onclick="toggleFilterCheck(this, 'passmed')"><span class="cb"></span> Passmed <span class="n">11,500</span></div>
        <div class="check" onclick="toggleFilterCheck(this, 'usmle')"><span class="cb"></span> USMLE <span class="n">3,629</span></div>

        <div class="filter-divider"></div>
        <h4>Specialty</h4>
        <div id="specialty-checks"></div>

        <div class="filter-divider"></div>
        <h4>Question status</h4>
        <div class="pill-group" id="status-pills">
          <span class="pill on" data-val="all" onclick="setStatusFilter(this,'all')">All</span>
          <span class="pill" data-val="unseen" onclick="setStatusFilter(this,'unseen')">Unseen</span>
          <span class="pill" data-val="incorrect" onclick="setStatusFilter(this,'incorrect')">Incorrect</span>
          <span class="pill" data-val="flagged" onclick="setStatusFilter(this,'flagged')">Flagged</span>
        </div>

        <div class="filter-divider"></div>
        <h4>Keyword</h4>
        <input type="text" id="quiz-search" placeholder="e.g. diabetes, murmur…" style="width:100%;padding:8px 12px;border:1px solid var(--line);border-radius:10px;font:13px 'Inter';outline:none;background:#fff" oninput="debounceUpdateCount()">

        <a href="#" class="reset" onclick="event.preventDefault();resetFilters()">Reset filters</a>
      </aside>

      <div>
        <div class="config">
          <div class="eyebrow"><span class="dot" style="background:var(--coral)"></span> block configuration</div>
          <div class="config-row">
            <div class="field">
              <label>Questions</label>
              <div class="val"><span id="q-count-display">20</span> <small>questions</small></div>
              <input type="range" min="5" max="100" step="5" value="20" id="q-count-slider" oninput="document.getElementById('q-count-display').textContent=this.value" style="width:100%;margin-top:8px;accent-color:var(--ink)">
            </div>
            <div class="field">
              <label>Mode</label>
              <div class="seg-control" style="margin-top:14px" id="mode-control">
                <button class="on" onclick="setMode(this,'tutor')">Tutor</button>
                <button onclick="setMode(this,'timed')">Timed</button>
                <button onclick="setMode(this,'exam')">Exam</button>
              </div>
              <div style="font-size:11.5px;color:var(--muted);margin-top:8px" id="mode-desc">Explanations after each question</div>
            </div>
            <div class="field">
              <label>Matching</label>
              <div class="val"><span id="match-num" style="color:var(--teal)">—</span></div>
              <div style="font-size:11.5px;color:var(--muted);margin-top:8px" id="match-detail"></div>
            </div>
            <div class="launch">
              <button class="btn teal lg" onclick="beginQuiz()" id="start-quiz-btn">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
                Start block
              </button>
            </div>
          </div>
        </div>

        <div class="topic-table" id="topic-table">
          <div class="thead"><span>Specialty</span><span>Questions</span><span>Your accuracy</span><span>Status</span><span></span></div>
          <div id="topic-rows"></div>
        </div>
      </div>
    </div>
  </div>"""

    populateSpecialtyChecks()
    populateTopicRows()
    debounceUpdateCount()


def toggleFilterCheck(el, val):
    el.classList.toggle('on')
    debounceUpdateCount()


def setStatusFilter(el, val):
    document.querySelectorAll('#status-pills .pill').forEach(lambda p: p.classList.remove('on'))
    el.classList.add('on')
    debounceUpdateCount()


def setMode(el, mode):
    document.querySelectorAll('#mode-control button').forEach(lambda b: b.classList.remove('on'))
    el.classList.add('on')
    desc = document.getElementById('mode-desc')
    if mode == 'tutor':
        desc.textContent = 'Explanations after each question'
    elif mode == 'timed':
        desc.textContent = '90 seconds per question'
    else:
        desc.textContent = 'Full exam simulation with timer'


def resetFilters():
    document.querySelectorAll('.filter-panel .check').forEach(lambda c: c.classList.remove('on'))
    def _resetCheck(c, i):
        if i < 2:
            c.classList.add('on')
    document.querySelectorAll('.filter-panel .check').forEach(_resetCheck)
    document.querySelectorAll('#status-pills .pill').forEach(lambda p: p.classList.remove('on'))
    document.querySelector('#status-pills .pill[data-val="all"]').classList.add('on')
    search = document.getElementById('quiz-search')
    if search:
        search.value = ''
    debounceUpdateCount()


def populateSpecialtyChecks():
    el = document.getElementById('specialty-checks')
    if not el:
        return
    el.innerHTML = SPECIALTIES.slice(0, 10).map(
        lambda s: f"""<div class="check" onclick="toggleFilterCheck(this)"><span class="cb"></span> {s.name}</div>"""
    ).join('')


def populateTopicRows():
    el = document.getElementById('topic-rows')
    if not el:
        return
    stats = App.progress.topicStats or {}
    def _renderRow(spec):
        topicEntries = Object.entries(stats).filter(lambda entry: spec.keywords.some(lambda kw: entry[0].toLowerCase().includes(kw)))
        total = topicEntries.reduce(lambda s, v: s + v[1].total, 0)
        correct = topicEntries.reduce(lambda s, v: s + v[1].correct, 0)
        tpct = Math.round((correct / total) * 100) if total > 0 else 0
        cls = '' if total == 0 else ('strong' if tpct >= 70 else ('mid' if tpct >= 50 else 'weak'))
        qcount = total if total > 0 else '—'
        icbg = '30' if spec.name == 'Cardiology' else '190'
        pdisplay = f"{tpct}%" if total > 0 else '—'
        statusHtml = f"""<span class="s-done">{total} done</span>""" if total > 0 else '<span style="color:var(--muted)">Not started</span>'
        return f"""<div class="topic-row" onclick="startSpecialtyQuiz('{spec.name}')">
      <div class="tname">
        <div class="ic" style="background:oklch(0.94 0.04 {icbg})"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/></svg></div>
        <div><strong>{spec.name}</strong></div>
      </div>
      <span class="qcount">{qcount}</span>
      <div class="accuracy {cls}"><div class="bar"><span style="width:{tpct}%"></span></div><span class="p">{pdisplay}</span></div>
      <div class="status">{statusHtml}</div>
      <span class="go">→</span>
    </div>"""
    el.innerHTML = SPECIALTIES.map(_renderRow).join('')


_matchTimer = None
def debounceUpdateCount():
    clearTimeout(_matchTimer)
    _matchTimer = setTimeout(updateMatchCount, 200)


async def updateMatchCount():
    numEl = document.getElementById('match-num')
    if not numEl:
        return
    numEl.textContent = '…'

    sources = []
    def _collectSource(c):
        txt = c.textContent.trim().toLowerCase()
        if txt.includes('quesmed'):
            sources.push('quesmed')
        elif txt.includes('passmed'):
            sources.push('passmed')
        elif txt.includes('usmle'):
            sources.push('usmle')
    document.querySelectorAll('.filter-panel .check.on').forEach(_collectSource)
    if sources.length == 0:
        numEl.textContent = '0'
        return

    statusPill = document.querySelector('#status-pills .pill.on')
    seenFilter = statusPill.dataset.val if statusPill else 'all'
    searchEl = document.getElementById('quiz-search')
    keyword = ((searchEl.value if searchEl is not None else None) or '').trim().toLowerCase()

    total = 0
    for src in sources:
        data = await loadQuestions(src)
        if not data:
            continue
        normed = data.map(lambda q: normalizeQuestion(q, src)).filter(lambda q: q.choices.length >= 2 and q.question)
        if keyword:
            normed = normed.filter(lambda q: (q.question + ' ' + q.topic + ' ' + (q.specialty or '') + ' ' + q.explanation).toLowerCase().includes(keyword))
        if seenFilter == 'unseen':
            normed = normed.filter(lambda q: not isSeen(q.source, q.id))
        elif seenFilter == 'incorrect':
            normed = normed.filter(lambda q: App.progress.incorrectQuestions.includes(f"{q.source}_{q.id}"))
        elif seenFilter == 'flagged':
            normed = normed.filter(lambda q: App.bookmarks.some(lambda b: b.id == q.id and b.source == q.source))
        total += normed.length
    if not document.getElementById('match-num'):
        return
    numEl.textContent = total.toLocaleString()
