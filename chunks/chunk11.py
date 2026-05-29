# ===== QUIZ SUMMARY =====
def renderQuizSummary(container, data):
    if not data:
        navigate('dashboard')
        return
    App._lastSummaryData = data
    clearQuizSession()
    pct = Math.round((data.correct / data.answered) * 100) if data.answered > 0 else 0
    incorrect = data.answered - data.correct

    # Record session
    if data.answered > 0 and not data._recorded:
        data._recorded = True
        App.progress.sessionsCompleted += 1
        App.progress.history.push({ "date": Date.now(), "total": data.answered, "correct": data.correct, "sources": (data.sources or []).join(', ') })
        if App.progress.history.length > 50:
            App.progress.history = App.progress.history.slice(-50)
        saveProgress()

    container.innerHTML = f"""<div class="page">
    <div class="res-hero">
      <div style="display:grid;grid-template-columns:1.3fr 1fr;gap:60px;align-items:center">
        <div>
          <span style="display:inline-flex;align-items:center;gap:8px;background:rgba(255,255,255,0.18);border:1px solid rgba(255,255,255,0.3);color:#fff;padding:6px 12px;border-radius:999px;font-size:12px;margin-bottom:20px">
            <span style="width:6px;height:6px;border-radius:50%;background:#9cf2c4"></span> Block complete
          </span>
          <h1>{'Well <span class="it">done.</span>' if pct >= 70 else 'Getting <span class="it">there.</span>' if pct >= 50 else 'Keep <span class="it">going.</span>'}</h1>
          <p>You scored {pct}% — {data.correct} correct out of {data.answered} questions answered.</p>
          <div style="display:flex;gap:28px;margin-top:22px;font-size:13.5px;opacity:0.88">
            <span>Sources <b>{(data.sources or []).join(', ')}</b></span>
            <span>Questions <b>{data.questions.length}</b></span>
          </div>
        </div>
        <div style="position:relative;width:220px;height:220px;margin-left:auto">
          <svg width="220" height="220" viewBox="0 0 220 220">
            <circle cx="110" cy="110" r="90" fill="none" stroke="rgba(255,255,255,0.2)" stroke-width="12"/>
            <circle cx="110" cy="110" r="90" fill="none" stroke="#ffffff" stroke-width="12" stroke-linecap="round"
              transform="rotate(-90 110 110)" stroke-dasharray="565" stroke-dashoffset="{565 - (pct / 100) * 565}"/>
          </svg>
          <div style="position:absolute;inset:0;display:grid;place-items:center;text-align:center">
            <div><div style="font-family:'Instrument Serif',serif;font-size:80px;line-height:0.9;letter-spacing:-0.04em;color:#fff">{pct}<span style="font-size:36px;opacity:0.7">%</span></div><small style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;opacity:0.8">{data.correct}/{data.answered}</small></div>
          </div>
        </div>
      </div>
    </div>

    <div class="stats-strip">
      <div class="stat-big good"><span class="lbl">Correct</span><span class="v">{data.correct}</span><span class="s-sub">of {data.answered}</span></div>
      <div class="stat-big bad"><span class="lbl">Incorrect</span><span class="v">{incorrect}</span><span class="s-sub">{Math.round((incorrect / data.answered) * 100) if data.answered > 0 else 0}%</span></div>
      <div class="stat-big"><span class="lbl">Skipped</span><span class="v">{data.questions.length - data.answered}</span></div>
      <div class="stat-big"><span class="lbl">Streak best</span><span class="v">{data._streak or 0}</span></div>
    </div>

    <div style="display:flex;gap:12px;margin-top:22px;flex-wrap:wrap">
      <button class="btn-pill teal" onclick="navigate('questions')">New block</button>
      {f'<button class="btn-pill ghost" onclick="retryIncorrectFromSummary()">Review {incorrect} incorrect</button>' if incorrect > 0 else ''}
      <button class="btn-pill ghost" onclick="navigate('dashboard')">Back to dashboard</button>
    </div>
  </div>"""

def retryIncorrectFromSummary():
    data = App._lastSummaryData or App.quiz
    if not data:
        return
    incorrectQs = data.answers.filter(lambda a: not a.correct).map(lambda a: { **data.questions[a.questionIndex] })
    if incorrectQs.length == 0:
        return
    shuffle(incorrectQs)
    navigate('quiz', { "questions": incorrectQs, "sources": ['retry'], "current": 0, "correct": 0, "answered": 0, "answers": [], "timed": False, "tutorMode": True, "timePerQ": 0, "timeLeft": 0, "timerInterval": None })

# ===== EXAM SIMULATION =====
def startExam(container, data):
    App.exam = data
    if isinstance(data.flagged, dict) and not isinstance(data.flagged, Set):
        data.flagged = Set(data.flagged)
    updateStreak()
    if not data.timerInterval:
        startExamTimer()
    renderExamQuestion(container)

def startExamTimer():
    ex = App.exam
    def _tick():
        ex.timeLeft -= 1
        updateExamTimerDisplay()
        if ex.timeLeft <= 0:
            clearInterval(ex.timerInterval)
            ex.timerInterval = None
            submitExam()
        if ex.timeLeft % 30 == 0:
            saveExamSession()
    ex.timerInterval = setInterval(_tick, 1000)

def updateExamTimerDisplay():
    el = document.getElementById('exam-timer')
    if not el:
        return
    h = Math.floor(App.exam.timeLeft / 3600)
    m = Math.floor((App.exam.timeLeft % 3600) / 60)
    s = App.exam.timeLeft % 60
    el.textContent = f"{h}:{m.toString().padStart(2,'0')}:{s.toString().padStart(2,'0')}"
    if App.exam.timeLeft <= 300:
        el.parentElement.classList.add('danger')
    elif App.exam.timeLeft <= 600:
        el.parentElement.classList.add('warning')

def renderExamQuestion(container):
    ex = App.exam
    question = ex.questions[ex.current]
    labels = 'ABCDEFGHIJ'
    isFlagged = ex.flagged.has(ex.current)
    answered = ex.examAnswers.filter(lambda a: a != None).length

    def _seg(_, i):
        cls = 'current' if i == ex.current else 'done' if ex.examAnswers[i] != None else ''
        if ex.flagged.has(i):
            cls += ' flag'
        return f'<div class="seg {cls}" onclick="examJumpTo({i})"></div>'

    def _choice(c, i):
        return f"""
              <div class="q-choice {'selected' if ex.examAnswers[ex.current] == i else ''}" onclick="selectExamAnswer({i})" data-index="{i}">
                <span class="k">{labels[i]}</span>
                <span>{c.text}</span>
              </div>"""

    container.innerHTML = f"""<div class="runner-shell">
    <div class="runner-top">
      <div class="left">
        <a class="exit" onclick="endExamConfirm()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg> Exit exam</a>
        <div class="divider-v"></div>
        <div class="block-name">Exam Simulation <small>{answered}/{ex.questions.length} answered</small></div>
      </div>
      <div class="middle">
        <span style="color:var(--muted)">Q {ex.current + 1} of {ex.questions.length}</span>
        <span class="timer" id="exam-timer-wrap"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg><span id="exam-timer">{formatTime(ex.timeLeft)}</span></span>
      </div>
      <div style="display:flex;gap:8px">
        <button class="btn sm {'teal' if isFlagged else 'ghost'}" onclick="toggleExamFlag()" id="flag-btn">{'⚑ Flagged' if isFlagged else '⚐ Flag'}</button>
        <button class="btn sm ink" onclick="reviewBeforeSubmit()">Review & submit</button>
      </div>
    </div>
    <div class="progress-strip">
      {ex.questions.map(_seg).join('')}
    </div>
    <div class="runner-main">
      <div>
        <div class="q-card">
          <div class="meta-row">
            <span class="q-num">Q {ex.current + 1} / {ex.questions.length} · {(question.source or '').toUpperCase()}</span>
          </div>
          <div class="q-stem">{question.question}</div>
          <div class="q-choices" id="exam-choices">
            {question.choices.map(_choice).join('')}
          </div>
        </div>
        <div class="runner-footer">
          <button class="btn" onclick="examNavPrev()" {'disabled style="opacity:0.4"' if ex.current == 0 else ''}><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg> Previous</button>
          <div style="font-size:12.5px;color:var(--muted)">Press <span class="kbd">1-5</span> to answer, <span class="kbd">F</span> to flag</div>
          <button class="btn ink" onclick="examNavNext()">{'Review' if ex.current == ex.questions.length - 1 else 'Next'} <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18l6-6-6-6"/></svg></button>
        </div>
      </div>
      <aside class="side">
        <div class="panel">
          <h4>Navigator</h4>
          <div class="nav-grid" id="exam-nav-grid"></div>
        </div>
      </aside>
    </div>
  </div>"""

    grid = document.getElementById('exam-nav-grid')
    for i in range(ex.questions.length):
        b = document.createElement('button')
        b.textContent = i + 1
        if i == ex.current:
            b.classList.add('current')
        elif ex.examAnswers[i] != None:
            b.classList.add('done')
        if ex.flagged.has(i):
            b.classList.add('flag')
        b.onclick = (lambda i: lambda: examJumpTo(i))(i)
        grid.appendChild(b)
    updateExamTimerDisplay()

def selectExamAnswer(index):
    ex = App.exam
    ex.examAnswers[ex.current] = index
    document.querySelectorAll('.q-choice').forEach(lambda b, i: b.classList.toggle('selected', i == index))
    segs = document.querySelectorAll('.progress-strip .seg')
    if segs[ex.current]:
        segs[ex.current].classList.add('done')
    saveExamSession()

def toggleExamFlag():
    ex = App.exam
    if ex.flagged.has(ex.current):
        ex.flagged.delete(ex.current)
    else:
        ex.flagged.add(ex.current)
    btn = document.getElementById('flag-btn')
    btn.className = f"btn sm {'teal' if ex.flagged.has(ex.current) else 'ghost'}"
    btn.textContent = '⚑ Flagged' if ex.flagged.has(ex.current) else '⚐ Flag'
    saveExamSession()

def examNavPrev():
    if App.exam.current > 0:
        App.exam.current -= 1
        renderExamQuestion(document.getElementById('main-content'))

def examNavNext():
    if App.exam.current < App.exam.questions.length - 1:
        App.exam.current += 1
        renderExamQuestion(document.getElementById('main-content'))
    else:
        reviewBeforeSubmit()

def examJumpTo(idx):
    App.exam.current = idx
    renderExamQuestion(document.getElementById('main-content'))

def endExamConfirm():
    showModal({ "title": 'End exam?', "message": 'Your answers will be submitted.', "confirmText": 'Submit', "onConfirm": submitExam })

def reviewBeforeSubmit():
    renderExamSubmitReview(document.getElementById('main-content'), App.exam)

def renderExamSubmitReview(container, ex):
    answered = ex.examAnswers.filter(lambda a: a != None).length
    unanswered = ex.questions.length - answered
    flagged = ex.flagged.size

    def _btn(_, i):
        cls = 'done' if ex.examAnswers[i] != None else ''
        if ex.flagged.has(i):
            cls += ' flag'
        return f'<button class="{cls}" onclick="App.exam.current={i};navigate(\'exam\',App.exam)" style="cursor:pointer">{i+1}</button>'

    container.innerHTML = f"""<div class="page">
    <div style="margin-top:30px">
      <h1 style="font-family:'Instrument Serif',serif;font-size:48px;font-weight:400;letter-spacing:-0.025em">Review before <span style="font-style:italic;color:var(--teal)">submitting</span></h1>
      <p style="color:var(--muted);margin-top:10px">{answered} answered · {unanswered} unanswered · {flagged} flagged</p>
    </div>
    <div class="nav-grid" style="margin-top:24px;grid-template-columns:repeat(10,1fr);max-width:600px">
      {ex.questions.map(_btn).join('')}
    </div>
    <div style="display:flex;gap:12px;margin-top:30px">
      <button class="btn-pill teal lg" onclick="submitExam()">Submit exam</button>
      <button class="btn-pill ghost" onclick="navigate('exam', App.exam)">Back to exam</button>
    </div>
  </div>"""

def submitExam():
    ex = App.exam
    if ex.timerInterval:
        clearInterval(ex.timerInterval)
        ex.timerInterval = None
    ex.submitted = True
    clearExamSession()

    correct = 0
    def _grade(q, i):
        nonlocal correct
        ans = ex.examAnswers[i]
        if ans != None and (q.choices[ans].correct if q.choices[ans] is not None else None):
            correct += 1
        App.progress.totalAnswered += 1
        if ans != None and (q.choices[ans].correct if q.choices[ans] is not None else None):
            App.progress.totalCorrect += 1
        markSeen(q.source, q.id)
        updateTopicStats(q.topic, ans != None and (q.choices[ans].correct if q.choices[ans] is not None else None))
    ex.questions.forEach(_grade)
    App.progress.sessionsCompleted += 1
    App.progress.history.push({ "date": Date.now(), "total": ex.questions.length, "correct": correct, "sources": 'Exam simulation' })
    saveProgress()

    pct = Math.round((correct / ex.questions.length) * 100)
    def _ansmap(q, i):
        return { "questionIndex": i, "selected": ex.examAnswers[i], "correct": ex.examAnswers[i] != None and (q.choices[ex.examAnswers[i]].correct if q.choices[ex.examAnswers[i]] is not None else None) }
    navigate('quiz-summary', { "questions": ex.questions, "answers": ex.questions.map(_ansmap), "correct": correct, "answered": ex.questions.length, "sources": ex.sources, "_streak": 0 })
