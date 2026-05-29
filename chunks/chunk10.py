def showExplanation(question, selectedIdx):
    area = document.getElementById('explanation-area')
    if not area:
        return
    isCorrect = selectedIdx >= 0 and (question.choices[selectedIdx].correct if question.choices[selectedIdx] is not None else None)
    correctIdx = question.choices.findIndex(lambda c: c.correct)
    labels = 'ABCDEFGHIJ'
    totalVotes = question.totalVotes or 1

    def _choiceRow(c, i):
        pct = Math.round((((question.crowdVotes or [])[i] or 0) / totalVotes * 100)) if question.totalVotes > 0 else 0
        cls = 'correct-c' if i == correctIdx else ('yours-wrong' if i == selectedIdx and not isCorrect else '')
        label = '<span class="label-key">CORRECT</span>' if i == correctIdx else ('<span class="label-yours">YOUR ANSWER</span>' if i == selectedIdx and not isCorrect else '')
        return f'<div class="rev-choice {cls}"><span class="k">{labels[i]}</span><span>{c.text} {label}</span><div class="r-bar"><span style="width:{pct}%"></span></div><span class="rpct">{pct}%</span></div>'

    def _choiceExpl(c, i):
        return f"""
          <div style="display:grid;grid-template-columns:auto 1fr;gap:14px;padding:14px 18px;border-bottom:1px solid var(--line);font-size:13.5px;line-height:1.55">
            <span style="width:24px;height:24px;border-radius:7px;background:{'oklch(0.94 0.04 145)' if i == correctIdx else 'oklch(0.94 0.04 25)'};color:{'var(--green-deep)' if i == correctIdx else 'var(--red-deep)'};display:grid;place-items:center;font-family:'JetBrains Mono',monospace;font-size:11px;font-weight:600;flex-shrink:0">{labels[i]}</span>
            <div><b style="display:block;margin-bottom:2px">{c.text}</b>{c.explanation}</div>
          </div>""" if c.explanation else ''

    _yourAnswer = f"<span>Your answer <b>{labels[selectedIdx]} · {(question.choices[selectedIdx].text if question.choices[selectedIdx] is not None else None) or ''}</b></span>" if selectedIdx >= 0 else '<span>Time ran out</span>'
    _correctText = (question.choices[correctIdx].text if question.choices[correctIdx] is not None else None) or ''
    _vStats = f"""<div class="v-stats">
          <div>{Math.round((((question.crowdVotes or [])[correctIdx] or 0) / totalVotes * 100))}%<small>got it right</small></div>
          <div>{question.totalVotes.toLocaleString()}<small>attempts</small></div>
        </div>""" if question.totalVotes > 0 else ''
    _explBlock = f"""
      <div class="expl" style="margin-top:26px">
        <h3>Explanation</h3>
        <div style="font-size:14.5px;line-height:1.7">{question.explanation}</div>
      </div>""" if question.explanation else ''
    _perChoiceBlock = f"""
      <div style="margin-top:20px;border:1px solid var(--line);border-radius:14px;overflow:hidden">
        {question.choices.map(_choiceExpl).join('')}
      </div>""" if question.choices.some(lambda c: c.explanation) else ''

    area.innerHTML = f"""
    <div class="verdict {'correct-v' if isCorrect else 'wrong-v'}">
      <div class="v-row">
        <div>
          <h2>{'Correct.' if isCorrect else 'Not <span class="it">quite.</span>'}</h2>
          <div class="v-meta">
            {_yourAnswer}
            <span>Correct answer <b>{labels[correctIdx]} · {_correctText}</b></span>
          </div>
        </div>
        {_vStats}
      </div>
    </div>
    <div style="background:#fff;border:1px solid var(--line);border-radius:22px;padding:26px 30px;margin-top:20px">
      <div class="eyebrow"><span class="dot" style="background:var(--coral)"></span> answer review</div>
      <div class="rev-choices">
        {question.choices.map(_choiceRow).join('')}
      </div>
      {_explBlock}
      {_perChoiceBlock}
    </div>"""

    area.scrollIntoView({"behavior": 'smooth', "block": 'nearest'})


def startTimer():
    q = App.quiz
    def _tick():
        q.timeLeft -= 1
        el = document.getElementById('timer-text')
        timerEl = document.getElementById('timer')
        if el:
            el.textContent = formatTime(q.timeLeft)
        if timerEl:
            timerEl.classList.remove('warning', 'danger')
            if q.timeLeft <= 10:
                timerEl.classList.add('danger')
            elif q.timeLeft <= 30:
                timerEl.classList.add('warning')
        if q.timeLeft <= 0:
            clearInterval(q.timerInterval)
            q.timerInterval = None
            autoTimeOut()
    q.timerInterval = setInterval(_tick, 1000)


def autoTimeOut():
    q = App.quiz
    question = q.questions[q.current]
    def _disable(btn, i):
        btn.style.pointerEvents = 'none'
        if question.choices[i].correct:
            btn.classList.add('was-correct')
    document.querySelectorAll('.q-choice').forEach(_disable)
    q.answered += 1
    q.answers.push({"questionIndex": q.current, "selected": -1, "correct": False, "timedOut": True, "confidence": None})
    q._streak = 0
    App.progress.totalAnswered += 1
    markSeen(question.source, question.id)
    updateTopicStats(question.topic, False)
    trackIncorrect(question)
    incrementDaily()
    saveProgress()
    showExplanation(question, -1)


def prevQuestion():
    if App.quiz.current > 0:
        App.quiz.current -= 1
        renderQuestion(document.getElementById('main-content'))


def nextQuestion():
    q = App.quiz
    if q.current < q.questions.length - 1:
        q.current += 1
        q._selectedChoice = None
        renderQuestion(document.getElementById('main-content'))
    else:
        navigate('quiz-summary', q)


def jumpToQuestion(idx):
    App.quiz.current = idx
    App.quiz._selectedChoice = None
    renderQuestion(document.getElementById('main-content'))


def endQuizConfirm():
    def _onConfirm():
        clearQuizSession()
        navigate('quiz-summary', App.quiz)
    showModal({
        "title": 'End this block?',
        "message": f"You've answered {App.quiz.answered} of {App.quiz.questions.length} questions.",
        "confirmText": 'End block',
        "onConfirm": _onConfirm
    })


def toggleBookmark():
    q = App.quiz.questions[App.quiz.current]
    idx = App.bookmarks.findIndex(lambda b: b.id == q.id and b.source == q.source)
    if idx >= 0:
        App.bookmarks.splice(idx, 1)
    else:
        App.bookmarks.push({**q})
    saveBookmarks()
    btn = document.getElementById('bookmark-btn')
    isNow = App.bookmarks.some(lambda b: b.id == q.id and b.source == q.source)
    if btn:
        btn.className = f"icn-btn {'active' if isNow else ''}"


def saveQuestionNote():
    q = App.quiz.questions[App.quiz.current]
    textarea = document.getElementById('question-note')
    if textarea:
        setNote(q.source, q.id, textarea.value)
