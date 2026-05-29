# ===== QUIZ ENGINE =====
def startQuiz(container, data):
    App.quiz = data
    if not data._streak:
        data._streak = 0
    updateStreak()
    renderQuestion(container)

def renderQuestion(container):
    q = App.quiz
    if not q or q.current >= q.questions.length:
        navigate('quiz-summary', q)
        return
    if q.timerInterval:
        clearInterval(q.timerInterval)
        q.timerInterval = None
    prevAnswer = q.answers.find(lambda a: a.questionIndex == q.current)
    isRevisit = not not prevAnswer
    if not isRevisit:
        q.timeLeft = q.timePerQ
    question = q.questions[q.current]
    labels = 'ABCDEFGHIJ'
    isBookmarked = App.bookmarks.some(lambda b: b.id == question.id and b.source == question.source)

    def _seg(_, i):
        ans = q.answers.find(lambda a: a.questionIndex == i)
        cls = 'current' if i == q.current else ((ans.correct and 'done' or 'wrong') if ans else '')
        return f"""<div class="seg {cls}" onclick="jumpToQuestion({i})"></div>"""

    def _choice(c, i):
        return f"""
              <div class="q-choice" onclick="selectChoice({i})" oncontextmenu="event.preventDefault();ruleOutChoice({i})" data-index="{i}">
                <span class="k">{labels[i]}</span>
                <span>{c.text}</span>
                <span class="pct">{Math.round(((question.crowdVotes or [])[i] or 0) / question.totalVotes * 100) + '%' if question.totalVotes > 0 else ''}</span>
              </div>"""

    timer_html = f"""<span class="timer" id="timer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg><span id="timer-text">{formatTime(q.timeLeft)}</span></span>""" if q.timed else ''
    segs_html = q.questions.map(_seg).join('')
    choices_html = question.choices.map(_choice).join('')
    prev_attrs = 'disabled style="opacity:0.4"' if q.current == 0 else ''
    next_label = 'Finish' if q.current == q.questions.length - 1 else 'Next'

    container.innerHTML = f"""<div class="runner-shell">
    <div class="runner-top">
      <div class="left">
        <a class="exit" onclick="endQuizConfirm()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg> Exit block</a>
        <div class="divider-v"></div>
        <div class="block-name">{question.source} <small>{question.topic or ''}</small></div>
      </div>
      <div class="middle">
        <span style="color:var(--muted)">Q {q.current + 1} of {q.questions.length}</span>
        <span style="color:var(--muted)">·</span>
        <span style="color:var(--muted)">✓ {q.correct} · ✗ {q.answered - q.correct}</span>
        {timer_html}
      </div>
      <div style="display:flex;gap:8px">
        <button class="btn sm ink" onclick="endQuizConfirm()">End block</button>
      </div>
    </div>

    <div class="progress-strip">
      {segs_html}
    </div>

    <div class="runner-main">
      <div>
        <div class="q-card">
          <div class="meta-row">
            <span class="q-num">Q {q.current + 1} / {q.questions.length}</span>
            {sourceBadge(question.source)}{diffBadge(question.difficulty)}
            <span class="q-num">{question.topic or 'General'}</span>
            <div class="q-actions">
              <button class="icn-btn {'active' if isBookmarked else ''}" onclick="toggleBookmark()" id="bookmark-btn" title="Bookmark">
                <svg viewBox="0 0 24 24" fill="{'currentColor' if isBookmarked else 'none'}" stroke="currentColor" stroke-width="1.8"><path d="M5 3v18M5 4h12l-2 4 2 4H5"/></svg>
              </button>
            </div>
          </div>
          <div class="q-stem">{question.question}</div>
          <div class="q-choices" id="choices">
            {choices_html}
          </div>
          <div style="text-align:center;margin-top:18px">
            <button class="btn-pill teal" id="submit-btn" onclick="confirmAnswer()" style="display:none">Submit answer</button>
          </div>
        </div>
        <div id="explanation-area"></div>
        <div class="runner-footer">
          <button class="btn" onclick="prevQuestion()" {prev_attrs}><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg> Previous</button>
          <div style="font-size:12.5px;color:var(--muted)">Press <span class="kbd">A–E</span> to select, <span class="kbd">↵</span> to confirm</div>
          <div class="nav-btns">
            <button class="btn ink" onclick="nextQuestion()" id="next-btn">{next_label} <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18l6-6-6-6"/></svg></button>
          </div>
        </div>
      </div>
      <aside class="side">
        <div class="panel">
          <h4>Navigator</h4>
          <div class="nav-grid" id="nav-grid"></div>
        </div>
        <div class="panel">
          <h4>Your notes</h4>
          <div class="notes-box">
            <textarea id="question-note" placeholder="Add a note…" oninput="saveQuestionNote()">{getNote(question.source, question.id)}</textarea>
          </div>
        </div>
      </aside>
    </div>
  </div>"""

    # Build navigator grid
    grid = document.getElementById('nav-grid')
    for i in range(q.questions.length):
        b = document.createElement('button')
        b.textContent = i + 1
        ans = q.answers.find(lambda a: a.questionIndex == i)
        if i == q.current:
            b.classList.add('current')
        elif ans:
            b.classList.add(ans.correct and 'done' or 'wrong')
        def _onclick(i=i):
            jumpToQuestion(i)
        b.onclick = _onclick
        grid.appendChild(b)

    if isRevisit:
        showExplanation(question, prevAnswer.selected)
        choices = document.querySelectorAll('.q-choice')
        def _revisit(btn, i):
            btn.style.pointerEvents = 'none'
            if i == prevAnswer.selected and prevAnswer.correct:
                btn.classList.add('correct')
            elif i == prevAnswer.selected and not prevAnswer.correct:
                btn.classList.add('incorrect')
            if question.choices[i].correct and i != prevAnswer.selected:
                btn.classList.add('was-correct')
        choices.forEach(_revisit)
    if q.timed and not isRevisit:
        startTimer()

def selectChoice(index):
    if document.querySelector('.q-choice.correct, .q-choice.incorrect'):
        return
    btn = document.querySelector(f'.q-choice[data-index="{index}"]')
    if not btn or btn.classList.contains('ruled-out'):
        return
    document.querySelectorAll('.q-choice').forEach(lambda b: b.classList.remove('selected'))
    btn.classList.add('selected')
    App.quiz._selectedChoice = index
    submitBtn = document.getElementById('submit-btn')
    if submitBtn:
        submitBtn.style.display = 'inline-flex'

def ruleOutChoice(index):
    if document.querySelector('.q-choice.correct, .q-choice.incorrect'):
        return
    btn = document.querySelector(f'.q-choice[data-index="{index}"]')
    if not btn:
        return
    btn.classList.toggle('ruled-out')
    if btn.classList.contains('selected'):
        btn.classList.remove('selected')
        App.quiz._selectedChoice = None
        submitBtn = document.getElementById('submit-btn')
        if submitBtn:
            submitBtn.style.display = 'none'

def confirmAnswer():
    q = App.quiz
    index = q._selectedChoice
    if index == None or index == None:
        return
    if document.querySelector('.q-choice.correct, .q-choice.incorrect'):
        return
    question = q.questions[q.current]
    if q.timerInterval:
        clearInterval(q.timerInterval)
        q.timerInterval = None
    isCorrect = question.choices[index].correct

    def _mark(btn, i):
        btn.style.pointerEvents = 'none'
        btn.classList.remove('selected', 'ruled-out')
        if i == index:
            btn.classList.add('correct' if isCorrect else 'incorrect')
        if question.choices[i].correct and i != index:
            btn.classList.add('was-correct')
    document.querySelectorAll('.q-choice').forEach(_mark)
    document.getElementById('submit-btn').style.display = 'none'

    q.answered += 1
    if isCorrect:
        q.correct += 1
    q.answers.push({"questionIndex": q.current, "selected": index, "correct": isCorrect, "confidence": None})
    q._selectedChoice = None
    if not q._streak:
        q._streak = 0
    if isCorrect:
        q._streak += 1
    else:
        q._streak = 0
    App.progress.totalAnswered += 1
    if isCorrect:
        App.progress.totalCorrect += 1
    markSeen(question.source, question.id)
    updateTopicStats(question.topic, isCorrect)
    if not isCorrect:
        trackIncorrect(question)
    else:
        removeFromIncorrect(question.source, question.id)
    incrementDaily()
    saveProgress()
    autoAddToSR(question)
    saveQuizSession()

    # Update progress strip
    segs = document.querySelectorAll('.progress-strip .seg')
    if segs[q.current]:
        segs[q.current].className = f"seg {'done' if isCorrect else 'wrong'}"

    # Update nav grid
    navBtns = document.querySelectorAll('.nav-grid button')
    if navBtns[q.current]:
        navBtns[q.current].className = 'done' if isCorrect else 'wrong'

    if q.tutorMode != False:
        showExplanation(question, index)
    document.getElementById('next-btn').focus()
