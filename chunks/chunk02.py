# ===== DATA LAYER =====
def getDailyCount():
    return App.progress.dailyProgress[Date().toDateString()] or 0

def incrementDaily():
    today = Date().toDateString()
    wasBelowGoal = (App.progress.dailyProgress[today] or 0) < (App.progress.dailyGoal or 30)
    App.progress.dailyProgress[today] = (App.progress.dailyProgress[today] or 0) + 1
    nowAtGoal = App.progress.dailyProgress[today] == (App.progress.dailyGoal or 30)
    if wasBelowGoal and nowAtGoal:
        setTimeout(lambda: showToast('Daily goal reached!', 'success'), 500)
    keys = Object.keys(App.progress.dailyProgress)
    if keys.length > 30:
        cutoff = Date(Date.now() - 30 * 86400000).toDateString()
        def _h(k):
            if Date(k) < Date(cutoff):
                del App.progress.dailyProgress[k]
        keys.forEach(_h)
    saveProgress()

def saveNotes():
    localStorage.setItem('omnimed_notes', JSON.stringify(App.notes))

def getNote(source, id):
    return App.notes[f"{source}_{id}"] or ''

def setNote(source, id, text):
    key = f"{source}_{id}"
    if text.trim():
        App.notes[key] = text.trim()
    else:
        del App.notes[key]
    saveNotes()

def markSeen(source, id, meta):
    App.progress.seenQuestions[f"{source}_{id}"] = meta or True

def isSeen(source, id):
    return not not App.progress.seenQuestions[f"{source}_{id}"]

def getSeenCount(source):
    return Object.keys(App.progress.seenQuestions).filter(lambda k: k.startsWith(source + '_')).length

def trackIncorrect(question):
    key = f"{question.source}_{question.id}"
    if not App.progress.incorrectQuestions.includes(key):
        App.progress.incorrectQuestions.push(key)
        if App.progress.incorrectQuestions.length > 500:
            App.progress.incorrectQuestions = App.progress.incorrectQuestions.slice(-500)
    saveProgress()

def removeFromIncorrect(source, id):
    App.progress.incorrectQuestions = App.progress.incorrectQuestions.filter(lambda k: k != f"{source}_{id}")
    saveProgress()

def saveProgress():
    localStorage.setItem('omnimed_progress', JSON.stringify(App.progress))

def saveQuizSession():
    q = App.quiz
    if not q or not q.questions or q.questions.length == 0:
        return
    localStorage.setItem('omnimed_quiz_session', JSON.stringify({
        "questions": q.questions, "sources": q.sources, "current": q.current, "correct": q.correct, "answered": q.answered,
        "answers": q.answers, "timed": q.timed, "tutorMode": q.tutorMode, "timePerQ": q.timePerQ, "_streak": q._streak or 0, "savedAt": Date.now()
    }))

def clearQuizSession():
    localStorage.removeItem('omnimed_quiz_session')

def getSavedQuizSession():
    try:
        raw = localStorage.getItem('omnimed_quiz_session')
        if not raw:
            return None
        s = JSON.parse(raw)
        if Date.now() - s.savedAt > 86400000:
            clearQuizSession()
            return None
        return s
    except:
        return None

def saveExamSession():
    ex = App.exam
    if not ex or not ex.questions or ex.questions.length == 0 or ex.submitted:
        return
    localStorage.setItem('omnimed_exam_session', JSON.stringify({
        "questions": ex.questions, "sources": ex.sources, "current": ex.current, "examAnswers": ex.examAnswers,
        "flagged": [*(ex.flagged or [])], "totalSeconds": ex.totalSeconds, "timeLeft": ex.timeLeft, "savedAt": Date.now()
    }))

def clearExamSession():
    localStorage.removeItem('omnimed_exam_session')

def getSavedExamSession():
    try:
        raw = localStorage.getItem('omnimed_exam_session')
        if not raw:
            return None
        s = JSON.parse(raw)
        if Date.now() - s.savedAt > 86400000:
            clearExamSession()
            return None
        return s
    except:
        return None

def saveBookmarks():
    localStorage.setItem('omnimed_bookmarks', JSON.stringify(App.bookmarks))
