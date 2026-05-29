# ===== COMMAND PALETTE =====
_cmdOpen = False
_cmdItems = []
_cmdHighlight = 0

def openCommandPalette():
    global _cmdOpen
    _cmdOpen = True
    overlay = document.createElement('div')
    overlay.className = 'cmd-overlay'
    overlay.id = 'cmd-overlay'
    overlay.innerHTML = """<div class="cmd-box">
    <div class="cmd-input">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
      <input type="text" id="cmd-input" placeholder="Search questions, topics, stations…" oninput="updateCmdResults(this.value.toLowerCase())" onkeydown="handleCmdKey(event)">
    </div>
    <div class="cmd-results" id="cmd-results"></div>
  </div>"""
    document.body.appendChild(overlay)
    def _onOverlayClick(e):
        if e.target == overlay:
            closeCommandPalette()
    overlay.addEventListener('click', _onOverlayClick)
    setTimeout(lambda: document.getElementById('cmd-input').focus(), 50)
    updateCmdResults('')

def closeCommandPalette():
    global _cmdOpen
    _cmdOpen = False
    overlay = document.getElementById('cmd-overlay')
    if overlay:
        overlay.remove()

def handleCmdKey(e):
    global _cmdHighlight
    if e.key == 'Escape':
        closeCommandPalette()
        return
    if e.key == 'ArrowDown':
        e.preventDefault()
        _cmdHighlight += 1
        highlightCmdItem()
    if e.key == 'ArrowUp':
        e.preventDefault()
        _cmdHighlight -= 1
        highlightCmdItem()
    if e.key == 'Enter':
        e.preventDefault()
        if _cmdItems[_cmdHighlight]:
            executeCmdItem(_cmdItems[_cmdHighlight])

def highlightCmdItem():
    global _cmdHighlight
    items = document.querySelectorAll('.cmd-item')
    _cmdHighlight = Math.max(0, Math.min(_cmdHighlight, items.length - 1))
    items.forEach(lambda item, i: item.classList.toggle('highlighted', i == _cmdHighlight))

def executeCmdItem(item):
    closeCommandPalette()
    if item.action:
        item.action()

def updateCmdResults(q):
    global _cmdItems, _cmdHighlight
    _cmdItems = []
    _cmdHighlight = 0
    html = ''

    navItems = [
        { "title": 'Dashboard', "sub": 'Go to dashboard', "icon": '🏠', "action": lambda: navigate('dashboard') },
        { "title": 'Question Bank', "sub": 'Build a new block', "icon": '📝', "action": lambda: navigate('questions') },
        { "title": 'OSCE Stations', "sub": 'Practice clinical skills', "icon": '🩺', "action": lambda: navigate('osce') },
        { "title": 'Flashcards', "sub": f"{getDueCount()} cards due", "icon": '🃏', "action": lambda: navigate('flashcards-home') },
        { "title": 'Analytics', "sub": 'View your progress', "icon": '📊', "action": lambda: navigate('performance') },
        { "title": 'Quick 20', "sub": 'Mixed 20 questions', "icon": '⚡', "action": lambda: quickPreset('mixed-20') },
        { "title": 'Exam Simulation', "sub": '40 questions, timed', "icon": '🎯', "action": lambda: quickPreset('exam-sim') },
    ]
    if App.progress.incorrectQuestions.length > 0:
        navItems.push({ "title": 'Review Mistakes', "sub": f"{App.progress.incorrectQuestions.length} incorrect", "icon": '❌', "action": lambda: beginMistakesQuiz() })

    filtered = navItems.filter(lambda n: (n.title + ' ' + n.sub).toLowerCase().includes(q)) if q else navItems.slice(0, 8)
    if filtered.length > 0:
        html += f"""<div class="cmd-group-label">{'Results' if q else 'Quick Actions'}</div>"""
        def _addNav(n):
            global html
            _cmdItems.push(n)
            html += f"""<div class="cmd-item" onclick="executeCmdItem(_cmdItems[{_cmdItems.length - 1}])"><div class="cmd-item-icon">{n.icon}</div><div><div class="cmd-item-title">{n.title}</div><div class="cmd-item-sub">{n.sub}</div></div></div>"""
        filtered.forEach(_addNav)

    if q.length >= 2 and App.stationIndex:
        stations = App.stationIndex.filter(lambda s: s.name.toLowerCase().includes(q) or s.topic.toLowerCase().includes(q)).slice(0, 5)
        if stations.length > 0:
            html += """<div class="cmd-group-label">OSCE Stations</div>"""
            def _addStation(s):
                global html
                item = { "title": s.name, "sub": s.category, "icon": '🩺', "action": lambda: openStation(s.slug) }
                _cmdItems.push(item)
                html += f"""<div class="cmd-item" onclick="executeCmdItem(_cmdItems[{_cmdItems.length - 1}])"><div class="cmd-item-icon">🩺</div><div><div class="cmd-item-title">{s.name}</div><div class="cmd-item-sub">{s.category}</div></div></div>"""
            stations.forEach(_addStation)

    results = document.getElementById('cmd-results')
    if results:
        results.innerHTML = html
        highlightCmdItem()

# ===== KEYBOARD SHORTCUTS =====
def _onKeydown(e):
    if (e.metaKey or e.ctrlKey) and e.key == 'k':
        e.preventDefault()
        if _cmdOpen:
            closeCommandPalette()
        else:
            openCommandPalette()
        return
    if _cmdOpen:
        return

    if App.currentPage == 'quiz' and App.quiz:
        labels = 'abcde'
        if labels.includes(e.key.toLowerCase()) and not e.metaKey and not e.ctrlKey:
            idx = labels.indexOf(e.key.toLowerCase())
            _curQ = App.quiz.questions[App.quiz.current]
            if idx < ((_curQ.choices.length if _curQ is not None else None) or 0):
                selectChoice(idx)
        if e.key == ' ' or e.key == 'Enter':
            e.preventDefault()
            confirmAnswer()
        if e.key == 'ArrowRight':
            nextQuestion()
        if e.key == 'ArrowLeft':
            prevQuestion()
        if e.key == 'b' or e.key == 'B':
            toggleBookmark()

    if App.currentPage == 'exam' and App.exam:
        nums = '12345'
        if nums.includes(e.key):
            selectExamAnswer(parseInt(e.key) - 1)
        if e.key == 'ArrowRight':
            examNavNext()
        if e.key == 'ArrowLeft':
            examNavPrev()
        if e.key == 'f' or e.key == 'F':
            toggleExamFlag()

    if App.currentPage == 'spaced-review':
        if e.key == ' ':
            e.preventDefault()
            flipSRCard()
        if e.key == '1':
            rateSRCard('again')
        if e.key == '2':
            rateSRCard('hard')
        if e.key == '3':
            rateSRCard('good')
        if e.key == '4':
            rateSRCard('easy')

document.addEventListener('keydown', _onKeydown)

# ===== INIT =====
def _onBeforeUnload():
    if App.currentPage == 'quiz' and App.quiz and App.quiz.answered > 0:
        saveQuizSession()
    if App.currentPage == 'exam' and App.exam and not App.exam.submitted:
        saveExamSession()

window.addEventListener('beforeunload', _onBeforeUnload)

navigate('landing')

def _initLoad():
    loadQuestions('quesmed')
    loadQuestions('passmed')
    loadQuestions('usmle')
    loadStationIndex()

setTimeout(_initLoad, 500)
