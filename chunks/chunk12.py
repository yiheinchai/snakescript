# ===== PERFORMANCE / ANALYTICS =====
def renderPerformance(container):
    p = App.progress
    pct = Math.round((p.totalCorrect / p.totalAnswered) * 100) if p.totalAnswered > 0 else 0
    topicEntries = Object.entries(p.topicStats or {}).sort(lambda a, b: (a[1].correct/a[1].total) - (b[1].correct/b[1].total))
    weakTopics = topicEntries.filter(lambda e: e[1].total >= 3 and (e[1].correct / e[1].total) < 0.6).slice(0, 5)

    def _weakRow(e):
        name = e[0]
        s = e[1]
        tpct = Math.round((s.correct / s.total) * 100)
        return f"""<div class="w-row">
                <div class="wtopic"><strong>{name}</strong></div>
                <span class="wp">{s.total}</span>
                <span class="wp bad">{tpct}%</span>
                <span class="wp">{s.correct}/{s.total}</span>
                <span style="font-size:11.5px;color:var(--red-deep)">needs work</span>
              </div>"""

    def _topicRow(e):
        name = e[0]
        s = e[1]
        tpct = Math.round((s.correct / s.total) * 100)
        cls = 'strong' if tpct >= 75 else ('mid' if tpct >= 55 else 'weak')
        return f"""<div class="sys {cls}"><span class="name">{name}</span><span class="pct">{tpct}%</span><div class="bar"><span style="width:{tpct}%"></span></div></div>"""

    def _recentItem(s):
        spct = Math.round((s.correct / s.total) * 100) if s.total > 0 else 0
        return f"""<div class="recent-item"><div class="r-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></div><div class="info"><strong>{s.sources or 'Mixed'}</strong><small>{s.total} Q · {Date(s.date).toLocaleDateString()}</small></div><span class="score {'good' if spct >= 70 else ('bad' if spct < 50 else '')}">{spct}%</span></div>"""

    weakPanel = f"""
        <div class="an-panel">
          <div class="eyebrow"><span class="dot" style="background:var(--coral)"></span> attention needed</div>
          <h3>Weakest sub-topics</h3>
          <div class="w-table">
            <div class="thead"><span>Topic</span><span>Attempts</span><span>Accuracy</span><span>Status</span><span></span></div>
            {weakTopics.map(_weakRow).join('')}
          </div>
        </div>""" if weakTopics.length > 0 else ''

    byTopicRows = Object.entries(p.topicStats or {}).sort(lambda a, b: b[1].total - a[1].total).slice(0, 12).map(_topicRow).join('')

    recentPanel = f"""
        <div class="an-panel">
          <div class="eyebrow"><span class="dot" style="background:var(--coral)"></span> recent</div>
          <h3>Last 5 sessions</h3>
          <div class="recent-list" style="margin-top:8px">
            {p.history.slice(-5).reverse().map(_recentItem).join('')}
          </div>
        </div>""" if p.history.length > 0 else ''

    container.innerHTML = f"""<div class="page">
    <div class="an-head">
      <div>
        <h1>Your <span class="it">analytics</span></h1>
        <p class="sub">Everything about your revision — accuracy, weak areas, and how you're progressing over time.</p>
      </div>
    </div>
    <div class="kpi-grid">
      <div class="kpi"><span class="lbl">Questions answered</span><div class="kv">{p.totalAnswered.toLocaleString()}</div><div class="k-delta up">across all sources</div></div>
      <div class="kpi"><span class="lbl">Overall accuracy</span><div class="kv">{pct}<small>%</small></div></div>
      <div class="kpi"><span class="lbl">Sessions completed</span><div class="kv">{p.sessionsCompleted}</div></div>
      <div class="kpi"><span class="lbl">Current streak</span><div class="kv">{p.streak}<small>days</small></div></div>
    </div>
    <div class="an-grid">
      <div style="display:flex;flex-direction:column;gap:22px">
        {weakPanel}
        <div class="an-panel">
          <div class="eyebrow"><span class="dot" style="background:var(--coral)"></span> all specialties</div>
          <h3>By topic</h3>
          <div class="systems" style="margin-top:14px">
            {byTopicRows}
          </div>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:22px">
        <div class="an-panel">
          <div class="eyebrow"><span class="dot" style="background:var(--coral)"></span> coverage</div>
          <h3>Source progress</h3>
          <div class="compare-bars">
            <div class="compare"><span>Quesmed</span><span><b style="color:var(--teal-deep)">{getSeenCount('quesmed')}</b> / 9,165</span><div class="cbar"><span class="me" style="width:{Math.round((getSeenCount('quesmed')/9165)*100)}%"></span></div></div>
            <div class="compare"><span>Passmed</span><span><b style="color:var(--teal-deep)">{getSeenCount('passmed')}</b> / 11,500</span><div class="cbar"><span class="me" style="width:{Math.round((getSeenCount('passmed')/11500)*100)}%"></span></div></div>
            <div class="compare"><span>USMLE</span><span><b style="color:var(--teal-deep)">{getSeenCount('usmle')}</b> / 3,629</span><div class="cbar"><span class="me" style="width:{Math.round((getSeenCount('usmle')/3629)*100)}%"></span></div></div>
          </div>
        </div>
        <div class="an-panel">
          <div class="eyebrow"><span class="dot" style="background:var(--coral)"></span> consistency</div>
          <h3>Activity</h3>
          <div class="heat" id="heat-analytics" style="margin-top:12px"></div>
          <div class="heat-legend" style="margin-top:8px">less<div class="sw"><span style="background:oklch(0.94 0.005 260)"></span><span style="background:oklch(0.88 0.05 190)"></span><span style="background:oklch(0.75 0.07 190)"></span><span style="background:var(--teal)"></span></div>more</div>
        </div>
        {recentPanel}
      </div>
    </div>
  </div>"""

    # Build analytics heatmap
    wrap = document.getElementById('heat-analytics')
    if wrap:
        dailyData = App.progress.dailyProgress or {}
        for w in range(19, -1, -1):
            col = document.createElement('div')
            col.className = 'col-h'
            for d in range(7):
                date = Date(Date.now() - (w * 7 + (6 - d)) * 86400000).toDateString()
                count = dailyData[date] or 0
                c = document.createElement('div')
                cls = ''
                if count >= 30:
                    cls = 'l4'
                elif count >= 20:
                    cls = 'l3'
                elif count >= 10:
                    cls = 'l2'
                elif count >= 1:
                    cls = 'l1'
                c.className = 'cell ' + cls
                col.appendChild(c)
            wrap.appendChild(col)


# ===== FLASHCARDS HOME =====
def renderFlashcardsHome(container):
    dueCount = getDueCount()
    reviewBtn = f"""<button class="btn-pill teal lg" onclick="navigate('spaced-review')"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg> Review {dueCount} due cards</button>""" if dueCount > 0 else ''
    bookmarkBtn = f"""<button class="btn-pill ghost" onclick="beginBookmarkQuiz()">Quiz bookmarks ({App.bookmarks.length})</button>""" if App.bookmarks.length > 0 else ''
    container.innerHTML = f"""<div class="page">
    <div class="an-head">
      <div>
        <h1>Your <span class="it">flashcards</span></h1>
        <p class="sub">Spaced repetition review of questions you've answered. Cards are scheduled based on how well you recall them.</p>
      </div>
    </div>
    <div class="kpi-grid" style="grid-template-columns:repeat(3,1fr)">
      <div class="kpi"><span class="lbl">Cards in deck</span><div class="kv">{Object.keys(srData).length}</div></div>
      <div class="kpi"><span class="lbl">Due today</span><div class="kv">{dueCount}</div><div class="k-delta {'up' if dueCount > 0 else ''}">{'Ready for review' if dueCount > 0 else 'All caught up'}</div></div>
      <div class="kpi"><span class="lbl">Bookmarked</span><div class="kv">{App.bookmarks.length}</div></div>
    </div>
    <div style="display:flex;gap:12px;margin-top:10px">
      {reviewBtn}
      {bookmarkBtn}
      <button class="btn-pill ghost" onclick="navigate('bookmarks')">Manage bookmarks</button>
    </div>
  </div>"""


def beginBookmarkQuiz():
    if App.bookmarks.length == 0:
        return
    navigate('quiz', {"questions": shuffle([*App.bookmarks]), "sources": ['bookmarks'], "current": 0, "correct": 0, "answered": 0, "answers": [], "timed": False, "tutorMode": True, "timePerQ": 0, "timeLeft": 0, "timerInterval": None})
