def updateStreak():
    today = Date().toDateString()
    p = App.progress
    if p.lastStudyDate == today:
        return
    yesterday = Date(Date.now() - 86400000).toDateString()
    if p.lastStudyDate == yesterday:
        p.streak += 1
    elif p.lastStudyDate != today:
        p.streak = 1
    p.lastStudyDate = today
    saveProgress()

def updateTopicStats(topic, correct):
    if not topic or topic == 'General':
        return
    stats = App.progress.topicStats
    if not stats[topic]:
        stats[topic] = {"total": 0, "correct": 0}
    stats[topic].total += 1
    if correct:
        stats[topic].correct += 1
    saveProgress()

async def loadQuestions(source):
    if App.questions[source]:
        return App.questions[source]
    try:
        res = await fetch(f"questions/{source}.json")
        App.questions[source] = await res.json()
        return App.questions[source]
    except Exception as e:
        console.error(f"Failed to load {source}:", e)
        return []

async def loadStationIndex():
    if App.stationIndex:
        return App.stationIndex
    try:
        res = await fetch('stations/index.json')
        App.stationIndex = await res.json()
        return App.stationIndex
    except:
        return []

async def loadStation(slug):
    res = await fetch(f"stations/{slug}/data.json")
    return await res.json()

def shuffle(arr):
    for i in range(arr.length - 1, 0, -1):
        j = Math.floor(Math.random() * (i + 1))
        arr[i], arr[j] = arr[j], arr[i]
    return arr

def normalizeQuestion(q, source):
    if source == 'quesmed':
        return {
            "source": 'quesmed', "id": q.id, "question": q.question,
            "choices": (q.choices or []).map(lambda c: {"text": c.name, "correct": c.answer == True, "explanation": c.explanation or ''}),
            "explanation": q.learningPoint or '',
            "difficulty": q.difficulty,
            "topic": ((q.presentations or [])[0] or {}).name or 'General',
            "crowdVotes": (q.choices or []).map(lambda c: c.votes or 0),
            "totalVotes": q.totalVotes or 0
        }
    elif source == 'usmle':
        correctIdx = parseInt(q.correctAnswer or '1') - 1
        choices = (q.answerChoiceList or []).map(lambda c, i: {"text": c.choice, "correct": i == correctIdx, "explanation": ''})
        crowdVotes = (q.answerChoiceList or []).map(lambda c: c.correctTaken or 0)
        diff = (1 if q.correctPercentile >= 75 else 2 if q.correctPercentile >= 45 else 3) if q.correctPercentile != None else None
        return {
            "source": 'usmle', "id": q.questionId, "question": q.questionText or '', "choices": choices,
            "explanation": q.explanationText or '', "difficulty": diff,
            "topic": q.topic or q.title or 'General', "specialty": q.system or '', "subject": q.subject or '',
            "crowdVotes": crowdVotes, "totalVotes": q.peopleTaken or crowdVotes.reduce(lambda a, b: a + b, 0), "correctPercentile": q.correctPercentile
        }
    else:
        rawOptions = q.options or []
        correctAns = parseInt(q.correct_answer or q.answer or (q.answers and q.answers[0]) or '1')
        correctText = rawOptions[correctAns] or ''
        options = rawOptions.filter(lambda o: o and o.trim())
        correctIdx = options.indexOf(correctText) if correctText else Math.max(0, correctAns - 1)
        catName = PASSMED_CATEGORIES[String(q.category)] or ''
        return {
            "source": 'passmed', "id": q.question_id or q.new_question_id,
            "question": q.question or (q.questions and q.questions[0]) or '',
            "choices": options.map(lambda opt, i: {"text": opt, "correct": i == correctIdx, "explanation": ''}),
            "explanation": q.question_notes or (q.notes and q.notes[0]) or '',
            "studyNotes": q.body or '', "notesTitle": q.title or '', "difficulty": None,
            "topic": q.title or q.concept or 'General', "specialty": catName, "passmedCategory": q.category,
            "crowdVotes": (q.column_array or []).slice(1, 1 + (q.num_of_options or 5)).map(lambda v: parseInt(v) or 0),
            "totalVotes": parseInt(q.number_attempts) or 0
        }

def formatTime(s):
    m = Math.floor(s / 60)
    return f"{m}:{(s % 60).toString().padStart(2, '0')}"

def sourceBadge(source):
    names = {"quesmed": 'Quesmed', "passmed": 'Passmed', "usmle": 'USMLE'}
    return f"""<span class="source-badge {source}">{names[source] or source}</span>"""

def diffBadge(difficulty):
    if not difficulty:
        return ''
    levels = {1: ['Easy', 'easy'], 2: ['Medium', 'medium'], 3: ['Hard', 'hard']}
    label, cls = levels[difficulty] or []
    return f"""<span class="diff-badge {cls}">{label}</span>""" if label else ''

def saveSR():
    localStorage.setItem('omnimed_sr', JSON.stringify(srData))

def autoAddToSR(question):
    key = f"{question.source}_{question.id}"
    if not srData[key]:
        srData[key] = {"source": question.source, "id": question.id, "ease": 2.5, "interval": 1, "dueDate": Date.now() + 86400000, "reps": 0}
        saveSR()

def getDueCount():
    now = Date.now()
    return Object.values(srData).filter(lambda c: c.dueDate <= now).length
