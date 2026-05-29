# ===== SPACED REVIEW =====
async def renderSpacedReview(container):
    now = Date.now()
    dueCards = Object.entries(srData).filter(lambda pair: pair[1].dueDate <= now)
    if dueCards.length == 0:
        container.innerHTML = """<div class="fc"><div style="text-align:center;padding:80px 0"><h2 style="font-family:'Instrument Serif',serif;font-size:36px;font-weight:400">All caught up!</h2><p style="color:var(--muted);margin-top:10px">No cards are due right now. Answer more questions to add cards.</p><button class="btn-pill teal" style="margin-top:20px" onclick="navigate('dashboard')">Back to dashboard</button></div></div>"""
        return

    def _mapDeck(pair):
        key, card = pair
        return {"key": key, **card}
    App._srDeck = dueCards.map(_mapDeck)
    App._srIdx = 0
    App._srFlipped = False
    App._srReviewed = 0
    App._srAgain = 0
    renderSRCard(container)

async def renderSRCard(container):
    deck = App._srDeck
    if not deck or App._srIdx >= deck.length:
        container.innerHTML = f"""<div class="fc"><div style="text-align:center;padding:80px 0"><h2 style="font-family:'Instrument Serif',serif;font-size:36px;font-weight:400">Session complete!</h2><p style="color:var(--muted);margin-top:10px">{App._srReviewed} cards reviewed</p><button class="btn-pill teal" style="margin-top:20px" onclick="navigate('dashboard')">Done</button></div></div>"""
        return

    card = deck[App._srIdx]
    src, id = card.key.split('_')
    question = None
    try:
        data = await loadQuestions(src)
        raw = data.find(lambda q: String(q.id or q.question_id or q.new_question_id or q.questionId) == String(id))
        if raw:
            question = normalizeQuestion(raw, src)
    except:
        pass

    if not question:
        App._srIdx += 1
        renderSRCard(container)
        return
    correctChoice = question.choices.find(lambda c: c.correct)

    def _mapProgress(_, i):
        cls = 'done' if i < App._srIdx else 'current' if i == App._srIdx else ''
        return f"""<div class="s {cls}"></div>"""
    progressHtml = deck.map(_mapProgress).join('')

    dividerStyle = '' if App._srFlipped else 'display:none'
    answerCls = '' if App._srFlipped else 'fc-answer-hidden'
    correctText = correctChoice.text if correctChoice else 'N/A'
    explanationHtml = (f"""<p style="margin-top:8px">{question.explanation.substring(0, 300)}{'…' if question.explanation.length > 300 else ''}</p>""") if question.explanation else ''
    hintStyle = 'display:none' if App._srFlipped else ''
    rateStyle = '' if App._srFlipped else 'display:none'
    qText = stripHTML(question.question).substring(0, 200)
    qEllipsis = '…' if stripHTML(question.question).length > 200 else ''

    container.innerHTML = f"""<div class="fc">
    <div class="fc-top">
      <div class="left">
        <a class="exit" style="font-size:13px;color:var(--muted);display:flex;align-items:center;gap:6px;cursor:pointer" onclick="navigate('flashcards-home')"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg> Exit review</a>
        <div style="width:1px;height:18px;background:var(--line)"></div>
        <span style="font-weight:500">{question.topic or 'General'} <span style="color:var(--muted);font-weight:400;margin-left:6px">· spaced repetition</span></span>
      </div>
      <div style="display:flex;gap:8px;align-items:center">
        <button class="btn sm ink" onclick="navigate('flashcards-home')">Finish deck</button>
      </div>
    </div>
    <div class="fc-progress">
      {progressHtml}
    </div>
    <div class="card-stage">
      <div class="flashcard">
        <div class="head-row">
          <span class="chip">{question.source} · {question.topic or 'General'}</span>
          <span class="chip-muted">Card {App._srIdx + 1} of {deck.length}</span>
        </div>
        <div class="fc-q">{qText}{qEllipsis}</div>
        <div class="divider-a" id="sr-divider" style="{dividerStyle}"></div>
        <div class="fc-a {answerCls}" id="sr-answer">
          <p><b>Answer:</b> {correctText}</p>
          {explanationHtml}
        </div>
      </div>
    </div>
    <div class="flip-hint" id="flip-hint" style="{hintStyle}">Press <span class="kbd">Space</span> to flip</div>
    <div class="rate" id="sr-rate" style="{rateStyle}">
      <button class="r-again" onclick="rateSRCard('again')"><div class="top-r"><strong>Again</strong><small>1</small></div><span class="when">&lt; 1 min</span></button>
      <button class="r-hard" onclick="rateSRCard('hard')"><div class="top-r"><strong>Hard</strong><small>2</small></div><span class="when">6 mins</span></button>
      <button class="r-good" onclick="rateSRCard('good')"><div class="top-r"><strong>Good</strong><small>3</small></div><span class="when">3 days</span></button>
      <button class="r-easy" onclick="rateSRCard('easy')"><div class="top-r"><strong>Easy</strong><small>4</small></div><span class="when">9 days</span></button>
    </div>
    <div class="fc-stats">
      <div class="fc-stat"><span style="width:8px;height:8px;border-radius:50%;background:var(--teal);display:inline-block"></span> <b>{App._srReviewed}</b> reviewed</div>
      <div class="fc-stat"><span style="width:8px;height:8px;border-radius:50%;background:var(--coral);display:inline-block"></span> <b>{App._srAgain}</b> again</div>
      <div class="fc-stat"><span style="width:8px;height:8px;border-radius:50%;background:oklch(0.94 0.005 260);border:1px solid var(--line-strong);display:inline-block"></span> <b>{deck.length - App._srIdx}</b> remaining</div>
    </div>
  </div>"""

def flipSRCard():
    App._srFlipped = True
    answer = document.getElementById('sr-answer')
    divider = document.getElementById('sr-divider')
    hint = document.getElementById('flip-hint')
    rate = document.getElementById('sr-rate')
    if answer:
        answer.classList.remove('fc-answer-hidden')
    if divider:
        divider.style.display = ''
    if hint:
        hint.style.display = 'none'
    if rate:
        rate.style.display = ''

def rateSRCard(rating):
    card = App._srDeck[App._srIdx]
    sr = srData[card.key]
    if sr:
        intervals = {"again": 0.007, "hard": 0.5, "good": 3, "easy": 9}
        sr.interval = intervals[rating]
        sr.dueDate = Date.now() + sr.interval * 86400000
        sr.reps = (sr.reps or 0) + 1
        saveSR()
    App._srReviewed += 1
    if rating == 'again':
        App._srAgain += 1
    App._srIdx += 1
    App._srFlipped = False
    renderSRCard(document.getElementById('main-content'))

# ===== OSCE =====
async def renderOSCE(container):
    stations = await loadStationIndex()
    categories = {}
    def _catForEach(s):
        if not categories[s.category]:
            categories[s.category] = []
        categories[s.category].push(s)
    (stations or []).forEach(_catForEach)

    def _mapCat(pair):
        cat, stns = pair
        def _mapStn(s):
            return f"""
              <div class="osce-station-item" onclick="event.stopPropagation();openStation('{s.slug}')">
                <div class="s-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2 3 7v6c0 5 4 8 9 9 5-1 9-4 9-9V7l-9-5Z"/></svg></div>
                <div class="s-info"><strong>{s.name}</strong><small>{s.topic or cat}</small></div>
              </div>"""
        stnHtml = stns.map(_mapStn).join('')
        practicedCount = Object.keys(App.progress.practicedStations or {}).filter(lambda k: stns.some(lambda s: s.slug == k)).length
        return f"""
        <div class="osce-cat-card" onclick="this.querySelector('.osce-station-list').style.display = this.querySelector('.osce-station-list').style.display === 'none' ? 'flex' : 'none'">
          <h4>{cat}</h4>
          <p>{stns.length} stations · {practicedCount} practiced</p>
          <div class="osce-station-list" style="display:none;margin-top:12px">
            {stnHtml}
          </div>
        </div>"""
    catHtml = Object.entries(categories).map(_mapCat).join('')

    container.innerHTML = f"""<div class="page">
    <div class="an-head">
      <div>
        <h1>OSCE <span class="it">stations</span></h1>
        <p class="sub">Practice clinical stations with examiner checklists, patient scripts and model answers.</p>
      </div>
      <div style="display:flex;gap:10px">
        <button class="btn" onclick="quickRandomOSCE()"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4l7.07 17 2.51-7.39L21 11.07z"/></svg> Random station</button>
      </div>
    </div>
    <div class="osce-categories">
      {catHtml}
    </div>
  </div>"""

async def openStation(slug):
    try:
        station = await loadStation(slug)
        navigate('osce-practice', {"slug": slug, "station": station})
    except Exception as e:
        showToast('Could not load station', 'error')

def renderOSCEPractice(container, data):
    slug = data.slug
    station = data.station
    App.progress.practicedStations[slug] = True
    App.progress.osceViewed += 1
    saveProgress()

    tabs = ['student', 'examiner', 'patient']
    available = tabs.filter(lambda t: station[t])

    def _mapTab(t, i):
        cls = 'active' if i == 0 else ''
        label = t.charAt(0).toUpperCase() + t.slice(1)
        return f"""<button class="{cls}" onclick="switchOSCETab('{t}',this)">{label}</button>"""
    tabsHtml = available.map(_mapTab).join('')
    contentHtml = station[available[0]] or '<p>No content available for this tab.</p>'

    container.innerHTML = f"""<div class="page">
    <div style="margin-top:20px">
      <button class="btn" onclick="navigate('osce')" style="margin-bottom:16px"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg> Back to OSCE</button>
      <h1 style="font-family:'Instrument Serif',serif;font-size:42px;font-weight:400;letter-spacing:-0.02em">{station.name or slug}</h1>
      <p style="color:var(--muted);margin-top:6px">{station.topic or ''} · {station.category or ''}</p>
    </div>
    <div class="osce-tabs">
      {tabsHtml}
    </div>
    <div class="osce-timer" style="margin-bottom:16px">
      <div class="timer-display" id="osce-timer-display">8:00</div>
      <button class="btn sm" onclick="toggleOsceTimer()" id="osce-timer-btn">Start</button>
      <button class="btn sm ghost" onclick="resetOsceTimer()">Reset</button>
    </div>
    <div class="osce-content" id="osce-content">
      {contentHtml}
    </div>
  </div>"""

    App._osceStation = station
    App._osceAvailable = available
    App._osceTime = 480
    App._osceRunning = False

def switchOSCETab(tab, btn):
    document.querySelectorAll('.osce-tabs button').forEach(lambda b: b.classList.remove('active'))
    btn.classList.add('active')
    content = document.getElementById('osce-content')
    if content and App._osceStation:
        content.innerHTML = App._osceStation[tab] or '<p>No content available.</p>'

def toggleOsceTimer():
    if App._osceRunning:
        clearInterval(App.osceTimer)
        App.osceTimer = None
        App._osceRunning = False
        document.getElementById('osce-timer-btn').textContent = 'Resume'
    else:
        App._osceRunning = True
        document.getElementById('osce-timer-btn').textContent = 'Pause'
        def _tick():
            App._osceTime -= 1
            display = document.getElementById('osce-timer-display')
            if display:
                display.textContent = formatTime(App._osceTime)
            if App._osceTime <= 0:
                clearInterval(App.osceTimer)
                App.osceTimer = None
                App._osceRunning = False
                showToast('Time is up!', 'error')
        App.osceTimer = setInterval(_tick, 1000)

def resetOsceTimer():
    if App.osceTimer:
        clearInterval(App.osceTimer)
        App.osceTimer = None
    App._osceTime = 480
    App._osceRunning = False
    display = document.getElementById('osce-timer-display')
    if display:
        display.textContent = '8:00'
    document.getElementById('osce-timer-btn').textContent = 'Start'

async def quickRandomOSCE():
    stations = await loadStationIndex()
    if not stations or stations.length == 0:
        showToast('No stations available', 'error')
        return
    random = stations[Math.floor(Math.random() * stations.length)]
    openStation(random.slug)
