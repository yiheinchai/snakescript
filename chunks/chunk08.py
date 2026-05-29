async def beginQuiz():
    btn = document.getElementById('start-quiz-btn')
    if btn:
        btn.disabled = True
        btn.textContent = 'Loading…'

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
        showToast('Select at least one source', 'error')
        if btn:
            btn.disabled = False
            btn.textContent = 'Start block'
        return

    _slider = document.getElementById('q-count-slider')
    count = parseInt((_slider.value if _slider is not None else None) or '20')
    statusPill = document.querySelector('#status-pills .pill.on')
    seenFilter = statusPill.dataset.val if statusPill else 'all'
    _quizSearch = document.getElementById('quiz-search')
    keyword = ((_quizSearch.value if _quizSearch is not None else None) or '').trim().toLowerCase()
    modeBtn = document.querySelector('#mode-control button.on')
    mode = modeBtn.textContent.trim().toLowerCase() if modeBtn else 'tutor'

    allQuestions = []
    for src in sources:
        data = await loadQuestions(src)
        allQuestions.push(*data.map(lambda q: normalizeQuestion(q, src)))
    allQuestions = allQuestions.filter(lambda q: q.choices.length >= 2 and q.question)
    if keyword:
        allQuestions = allQuestions.filter(lambda q: (q.question + ' ' + q.topic + ' ' + (q.specialty or '') + ' ' + q.explanation).toLowerCase().includes(keyword))
    if seenFilter == 'unseen':
        allQuestions = allQuestions.filter(lambda q: not isSeen(q.source, q.id))
    elif seenFilter == 'incorrect':
        allQuestions = allQuestions.filter(lambda q: App.progress.incorrectQuestions.includes(f"{q.source}_{q.id}"))
    elif seenFilter == 'flagged':
        allQuestions = allQuestions.filter(lambda q: App.bookmarks.some(lambda b: b.id == q.id and b.source == q.source))

    shuffle(allQuestions)
    if count > 0 and count < allQuestions.length:
        allQuestions = allQuestions.slice(0, count)
    if allQuestions.length == 0:
        showToast('No questions match your filters', 'error')
        if btn:
            btn.disabled = False
            btn.textContent = 'Start block'
        return

    App._lastQuizConfig = {"sources": sources, "count": count, "seen": seenFilter}

    if mode == 'exam':
        navigate('exam', {
            "questions": allQuestions, "sources": sources, "current": 0,
            "examAnswers": Array(allQuestions.length).fill(None),
            "flagged": Set(), "totalSeconds": 60 * 60, "timeLeft": 60 * 60, "timerInterval": None, "submitted": False
        })
    else:
        navigate('quiz', {
            "questions": allQuestions, "sources": sources, "current": 0, "correct": 0, "answered": 0,
            "answers": [], "timed": mode == 'timed', "tutorMode": mode == 'tutor',
            "timePerQ": 90, "timeLeft": 90, "timerInterval": None
        })


async def quickPreset(preset):
    presets = {
        "mixed-20": {"sources": ['quesmed', 'passmed', 'usmle'], "count": 20, "seen": 'all', "timed": False, "tutor": True},
        "exam-sim": {"sources": ['quesmed', 'passmed', 'usmle'], "count": 40, "seen": 'all', "timed": False, "tutor": False, "examMode": True, "examMinutes": 60},
    }
    p = presets[preset]
    if not p:
        return
    allQuestions = []
    for src in p.sources:
        data = await loadQuestions(src)
        allQuestions.push(*data.map(lambda q: normalizeQuestion(q, src)))
    allQuestions = allQuestions.filter(lambda q: q.choices.length >= 2 and q.question)
    if p.seen == 'unseen':
        allQuestions = allQuestions.filter(lambda q: not isSeen(q.source, q.id))
    shuffle(allQuestions)
    if p.count > 0 and p.count < allQuestions.length:
        allQuestions = allQuestions.slice(0, p.count)
    if allQuestions.length == 0:
        showToast('No questions available', 'error')
        return
    App._lastQuizConfig = p
    if p.examMode:
        navigate('exam', {"questions": allQuestions, "sources": p.sources, "current": 0, "examAnswers": Array(allQuestions.length).fill(None), "flagged": Set(), "totalSeconds": (p.examMinutes or 60) * 60, "timeLeft": (p.examMinutes or 60) * 60, "timerInterval": None, "submitted": False})
    else:
        navigate('quiz', {"questions": allQuestions, "sources": p.sources, "current": 0, "correct": 0, "answered": 0, "answers": [], "timed": p.timed, "tutorMode": p.tutor, "timePerQ": 90, "timeLeft": 90, "timerInterval": None})


async def startSpecialtyQuiz(name):
    spec = SPECIALTIES.find(lambda s: s.name == name)
    if not spec:
        return
    allQuestions = []
    for src in ['quesmed', 'passmed', 'usmle']:
        data = await loadQuestions(src)
        allQuestions.push(*data.map(lambda q: normalizeQuestion(q, src)))
    def _filterSpec(q):
        if q.choices.length < 2 or not q.question:
            return False
        return spec.keywords.some(lambda kw: (q.question + ' ' + q.topic + ' ' + (q.specialty or '')).toLowerCase().includes(kw))
    allQuestions = allQuestions.filter(_filterSpec)
    shuffle(allQuestions)
    if allQuestions.length == 0:
        showToast(f"No questions found for {name}", 'info')
        return
    navigate('quiz', {"questions": allQuestions.slice(0, 25), "sources": ['specialty-' + name], "current": 0, "correct": 0, "answered": 0, "answers": [], "timed": False, "tutorMode": True, "timePerQ": 0, "timeLeft": 0, "timerInterval": None})


async def beginQuickQuiz(count):
    allQuestions = []
    for src in ['quesmed', 'passmed', 'usmle']:
        data = await loadQuestions(src)
        allQuestions.push(*data.map(lambda q: normalizeQuestion(q, src)))
    allQuestions = allQuestions.filter(lambda q: q.choices.length >= 2 and q.question and not isSeen(q.source, q.id))
    if allQuestions.length < count:
        all = []
        for src in ['quesmed', 'passmed', 'usmle']:
            data = await loadQuestions(src)
            all.push(*data.map(lambda q: normalizeQuestion(q, src)))
        all = all.filter(lambda q: q.choices.length >= 2 and q.question)
        shuffle(all)
        allQuestions = [*Map([*allQuestions, *all].map(lambda q: [f"{q.source}_{q.id}", q])).values()]
    shuffle(allQuestions)
    navigate('quiz', {"questions": allQuestions.slice(0, count), "sources": ['mixed'], "current": 0, "correct": 0, "answered": 0, "answers": [], "timed": False, "tutorMode": True, "timePerQ": 0, "timeLeft": 0, "timerInterval": None})


async def beginMistakesQuiz():
    keys = App.progress.incorrectQuestions
    if keys.length == 0:
        return
    allQuestions = []
    for src in ['quesmed', 'passmed', 'usmle']:
        data = await loadQuestions(src)
        allQuestions.push(*data.map(lambda q: normalizeQuestion(q, src)))
    keySet = Set(keys)
    mistakes = allQuestions.filter(lambda q: keySet.has(f"{q.source}_{q.id}"))
    shuffle(mistakes)
    if mistakes.length == 0:
        showToast('Could not find mistake questions', 'info')
        return
    navigate('quiz', {"questions": mistakes.slice(0, 40), "sources": ['mistakes'], "current": 0, "correct": 0, "answered": 0, "answers": [], "timed": False, "tutorMode": True, "timePerQ": 0, "timeLeft": 0, "timerInterval": None})
