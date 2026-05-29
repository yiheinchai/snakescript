# ===== DASHBOARD =====
def renderDashboard(container):
    p = App.progress
    pct = Math.round((p.totalCorrect / p.totalAnswered) * 100) if p.totalAnswered > 0 else 0
    hour = Date().getHours()
    greeting = 'Good morning' if hour < 12 else ('Good afternoon' if hour < 17 else 'Good evening')
    dailyDone = getDailyCount()
    dailyGoal = p.dailyGoal or 30

    # Get top topics for readiness
    topicEntries = Object.entries(p.topicStats or {}).sort(lambda a, b: b[1].total - a[1].total).slice(0, 6)
    readiness = Math.min(99, Math.round(pct * 1.1)) if p.totalAnswered > 20 else 0
    savedSession = getSavedQuizSession()

    if p.totalAnswered > 0:
        _heroSub = f"""You've answered <b>{p.totalAnswered.toLocaleString()}</b> questions with <b>{pct}%</b> accuracy. {dailyDone}/{dailyGoal} today."""
    else:
        _heroSub = 'Welcome to Omnimed. Start a practice block to begin tracking your progress.'

    if savedSession:
        _savedCorrectPct = Math.round((savedSession.correct / savedSession.answered) * 100) if savedSession.answered > 0 else 0
        _savedProgPct = Math.round((savedSession.current / savedSession.questions.length) * 100)
        _resumeBlock = f"""
        <div class="resume">
          <div class="orb" aria-hidden="true"><svg viewBox="0 0 800 300" preserveAspectRatio="none"><defs><radialGradient id="r1" cx="70%" cy="30%" r="50%"><stop offset="0%" stop-color="#ffffff" stop-opacity="0.8"/><stop offset="60%" stop-color="#ffffff" stop-opacity="0.1"/><stop offset="100%" stop-color="#ffffff" stop-opacity="0"/></radialGradient></defs><ellipse cx="640" cy="110" rx="180" ry="130" fill="url(#r1)"/></svg></div>
          <span class="label"><span class="d"></span> resume session</span>
          <div class="resume-row">
            <div>
              <h2>{savedSession.sources[0] or 'Mixed'} · <span class="it">Q {savedSession.current + 1} of {savedSession.questions.length}</span></h2>
              <div class="r-meta">
                <span><b>{savedSession.answered}</b> answered</span>
                <span><b>{_savedCorrectPct}%</b> correct</span>
              </div>
              <div class="progress-bar"><span style="width:{_savedProgPct}%"></span></div>
            </div>
            <button class="btn resume-btn" onclick="resumeQuizSession()">
              <svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14"><path d="M8 5v14l11-7z"/></svg>
              Resume block
            </button>
          </div>
        </div>"""
    else:
        _resumeBlock = ''

    if p.totalAnswered > 5:
        def _topicSys(entry):
            name, s = entry
            tpct = Math.round((s.correct / s.total) * 100)
            cls = 'strong' if tpct >= 75 else ('mid' if tpct >= 55 else 'weak')
            return f"""<div class="sys {cls}"><span class="name">{name}</span><span class="pct">{tpct}%</span><div class="bar"><span style="width:{tpct}%"></span></div></div>"""
        _systemsHTML = topicEntries.map(_topicSys).join('')
        _emptyTopics = '<div style="font-size:13px;color:var(--muted);padding:12px 0">Answer more questions to see specialty breakdown</div>' if topicEntries.length == 0 else ''
        _ringOffset = 364 - (readiness / 100) * 364
        _tierLabel = '▲ On track' if readiness >= 70 else ('● Building' if readiness >= 50 else '▼ Keep going')
        _readinessCard = f"""
        <div class="card">
          <div class="row-between" style="margin-bottom:18px;align-items:flex-start">
            <div>
              <div class="eyebrow"><span class="dot" style="background:var(--coral)"></span> performance · all time</div>
              <h3>Readiness snapshot</h3>
            </div>
            <a href="#" class="link-ink" onclick="event.preventDefault();navigate('performance')">Full analytics</a>
          </div>
          <div class="perf-grid">
            <div class="ring-wrap">
              <div class="ring">
                <svg width="138" height="138" viewBox="0 0 138 138">
                  <circle cx="69" cy="69" r="58" fill="none" stroke="oklch(0.94 0.005 260)" stroke-width="10"/>
                  <circle cx="69" cy="69" r="58" fill="none" stroke="var(--teal)" stroke-width="10" stroke-linecap="round"
                    stroke-dasharray="364" stroke-dashoffset="{_ringOffset}"/>
                </svg>
                <div class="num">{readiness}<small>READINESS</small></div>
              </div>
              <div class="ring-info">
                <div class="tier">{_tierLabel}</div>
                <h3 style="font-size:22px;margin-bottom:6px">{pct}% accuracy</h3>
                <p>{p.totalAnswered.toLocaleString()} questions answered across all sources.</p>
              </div>
            </div>
            <div>
              <div class="row-between" style="margin-bottom:12px">
                <div style="font-size:12.5px;color:var(--muted);letter-spacing:0.05em;text-transform:uppercase">By specialty</div>
                <div style="font-size:12px;color:var(--muted)">accuracy</div>
              </div>
              <div class="systems">
                {_systemsHTML}
                {_emptyTopics}
              </div>
            </div>
          </div>
        </div>"""
    else:
        _readinessCard = ''

    if p.history.length > 0:
        def _recentItem(s):
            spct = Math.round((s.correct / s.total) * 100) if s.total > 0 else 0
            _scoreCls = 'good' if spct >= 70 else ('bad' if spct < 50 else '')
            return f"""<div class="recent-item">
                <div class="r-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></div>
                <div class="info"><strong>{s.sources or 'Mixed'} · {s.total} questions</strong><small>{Date(s.date).toLocaleDateString()}</small></div>
                <span class="score {_scoreCls}">{spct}%</span>
              </div>"""
        _recentHTML = p.history.slice(-4).reverse().map(_recentItem).join('')
        _activityCard = f"""
        <div class="card">
          <div class="eyebrow"><span class="dot" style="background:var(--coral)"></span> activity</div>
          <h3>Recent sessions</h3>
          <div class="recent-list">
            {_recentHTML}
          </div>
          <div class="divider" style="margin:18px 0 14px"></div>
          <div class="row-between">
            <div>
              <div style="font-size:12.5px;color:var(--muted);letter-spacing:0.05em;text-transform:uppercase;margin-bottom:4px">Consistency</div>
              <div style="font-size:13px"><b>{p.totalAnswered.toLocaleString()}</b> questions · <b>{p.streak}</b>-day streak</div>
            </div>
            <div class="heat-legend">less<div class="sw"><span style="background:oklch(0.94 0.005 260)"></span><span style="background:oklch(0.88 0.05 190)"></span><span style="background:oklch(0.75 0.07 190)"></span><span style="background:var(--teal)"></span></div>more</div>
          </div>
          <div class="heat" id="heat"></div>
        </div>"""
    else:
        _activityCard = ''

    _todayDate = Date().toLocaleDateString('en-GB', {"weekday": 'long', "day": 'numeric', "month": 'short'})
    _warmupCls = 'done' if dailyDone >= 10 else ''
    _warmupSmall = 'Completed' if dailyDone >= 10 else 'Quick unseen questions'

    if App.progress.incorrectQuestions.length > 0:
        _mistakesTask = f"""
            <div class="task" onclick="beginMistakesQuiz()" style="cursor:pointer">
              <div class="cb"></div>
              <div><strong>Review {Math.min(40, App.progress.incorrectQuestions.length)} mistakes</strong><small>Previously incorrect questions</small></div>
              <span class="dur">18m</span>
            </div>"""
    else:
        _mistakesTask = ''

    if getDueCount() > 0:
        _dueTask = f"""
            <div class="task" onclick="navigate('spaced-review')" style="cursor:pointer">
              <div class="cb"></div>
              <div><strong>Flashcards due</strong><small>{getDueCount()} cards ready for review</small></div>
              <span class="dur">8m</span>
            </div>"""
    else:
        _dueTask = ''

    if App.bookmarks.length > 0:
        def _bookmarkItem(b):
            return f"""
              <div class="recent-item" style="padding:10px 0">
                <div class="r-ico" style="background:oklch(0.94 0.04 30);color:var(--coral-deep);width:30px;height:30px"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h12l4 4v12H4z"/><path d="M14 4v6h6"/></svg></div>
                <div class="info"><strong>{stripHTML(b.question).substring(0, 50)}…</strong><small>{b.source} · {b.topic or 'General'}</small></div>
              </div>"""
        _bookmarksHTML = App.bookmarks.slice(0, 3).map(_bookmarkItem).join('')
        _bookmarksCard = f"""
        <div class="card tight">
          <div class="row-between" style="margin-bottom:10px">
            <div class="eyebrow" style="margin-bottom:0"><span class="dot" style="background:var(--coral)"></span> bookmarked</div>
            <a href="#" style="font-size:12.5px;color:var(--muted)" onclick="event.preventDefault();navigate('bookmarks')">All →</a>
          </div>
          <div class="recent-list">
            {_bookmarksHTML}
          </div>
        </div>"""
    else:
        _bookmarksCard = ''

    container.innerHTML = f"""<div class="page">
    <div class="dash-head">
      <div>
        <h1>{greeting}, <span class="it">Student</span>.</h1>
        <p class="sub">{_heroSub}</p>
      </div>
      <div class="dash-head-right">
        <div class="pill-input" onclick="openCommandPalette()" style="cursor:pointer">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
          Search questions, topics…
          <span class="kbd">⌘ K</span>
        </div>
        <button class="btn ink" onclick="navigate('questions')">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5v14M5 12h14"/></svg>
          New block
        </button>
      </div>
    </div>

    <div class="dash-grid">
      <div class="col">
        {_resumeBlock}

        <div>
          <div class="row-between" style="margin-bottom:12px">
            <h4 style="color:var(--muted);font-size:12px;letter-spacing:0.08em;text-transform:uppercase;font-weight:500">Start a new session</h4>
          </div>
          <div class="modes">
            <div class="mode" onclick="navigate('questions')">
              <div class="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></div>
              <div><strong>Timed block</strong><small>Exam-style, 90s per SBA</small></div>
              <div class="foot"><span>40 Q default</span><span>→</span></div>
            </div>
            <div class="mode coral" onclick="navigate('questions')">
              <div class="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2 3 7v6c0 5 4 8 9 9 5-1 9-4 9-9V7l-9-5Z"/><path d="M9 12l2 2 4-4"/></svg></div>
              <div><strong>Tutor mode</strong><small>Explanations after each Q</small></div>
              <div class="foot"><span>Untimed</span><span>→</span></div>
            </div>
            <div class="mode mint" onclick="quickPreset('exam-sim')">
              <div class="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M8 4v16"/></svg></div>
              <div><strong>Mock exam</strong><small>Full exam simulation</small></div>
              <div class="foot"><span>40 Q · 1h</span><span>→</span></div>
            </div>
            <div class="mode lilac" onclick="navigate('flashcards-home')">
              <div class="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="6" width="16" height="12" rx="2"/><path d="M8 6v12M16 6v12"/></svg></div>
              <div><strong>Flashcards</strong><small>Spaced repetition deck</small></div>
              <div class="foot"><span>{getDueCount()} due</span><span>→</span></div>
            </div>
          </div>
        </div>

        {_readinessCard}

        {_activityCard}
      </div>

      <div class="col">
        <div class="plan">
          <div class="today"><span class="dot green"></span> today · {_todayDate}</div>
          <h3>Quick actions</h3>
          <div class="tasks">
            <div class="task {_warmupCls}" onclick="beginQuickQuiz(10)" style="cursor:pointer">
              <div class="cb"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M5 12l5 5L20 7"/></svg></div>
              <div><strong>Warm-up · 10 mixed SBAs</strong><small>{_warmupSmall}</small></div>
              <span class="dur">12m</span>
            </div>
            <div class="task" onclick="navigate('questions')" style="cursor:pointer">
              <div class="cb"></div>
              <div><strong>Build a custom block</strong><small>Choose sources, filters, mode</small></div>
              <span class="dur">→</span>
            </div>
            {_mistakesTask}
            {_dueTask}
          </div>
          <div class="plan-foot">
            <span>{dailyDone}/{dailyGoal} questions today</span>
            <a href="#" class="link-ink" onclick="event.preventDefault();navigate('settings')">Set goal</a>
          </div>
        </div>

        <div class="card tight">
          <div class="eyebrow"><span class="dot" style="background:var(--coral)"></span> sources</div>
          <h3 style="margin-bottom:14px">Question banks</h3>
          <div class="exams">
            <div class="exam-card ukmla" onclick="navigate('questions')" style="cursor:pointer">
              <div class="badge">Q</div>
              <div class="e-info"><strong>Quesmed</strong><small>{getSeenCount('quesmed').toLocaleString()} / 9,165 seen</small></div>
              <div class="count"><div class="n">9,165</div><small>questions</small></div>
            </div>
            <div class="exam-card plab" onclick="navigate('questions')" style="cursor:pointer">
              <div class="badge">P</div>
              <div class="e-info"><strong>Passmed</strong><small>{getSeenCount('passmed').toLocaleString()} / 11,500 seen</small></div>
              <div class="count"><div class="n">11,500</div><small>questions</small></div>
            </div>
            <div class="exam-card usmle" onclick="navigate('questions')" style="cursor:pointer">
              <div class="badge">U</div>
              <div class="e-info"><strong>USMLE</strong><small>{getSeenCount('usmle').toLocaleString()} / 3,629 seen</small></div>
              <div class="count"><div class="n">3,629</div><small>questions</small></div>
            </div>
          </div>
        </div>

        {_bookmarksCard}
      </div>
    </div>
  </div>"""

    # Build heatmap
    buildHeatmap()


def buildHeatmap():
    wrap = document.getElementById('heat')
    if not wrap:
        return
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


def resumeQuizSession():
    session = getSavedQuizSession()
    if not session:
        showToast('No saved session found', 'error')
        return
    navigate('quiz', session)
