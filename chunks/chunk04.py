# ===== NAVIGATION =====
def navigate(page, data):
    if App.osceTimer:
        clearInterval(App.osceTimer)
        App.osceTimer = None
    if App.exam and App.exam.timerInterval and page != 'exam' and page != 'exam-review-submit':
        clearInterval(App.exam.timerInterval)
        App.exam.timerInterval = None
    if App.quiz and App.quiz.timerInterval and page != 'quiz':
        clearInterval(App.quiz.timerInterval)
        App.quiz.timerInterval = None
    App.currentPage = page

    # Update nav active state
    def _navActive(b):
        p = b.dataset.page
        b.classList.toggle('active', p == page or
            (page == 'quiz' and p == 'questions') or (page == 'quiz-summary' and p == 'questions') or
            (page == 'exam' and p == 'questions') or (page == 'exam-review-submit' and p == 'questions') or
            (page == 'osce-practice' and p == 'osce') or (page == 'osce-circuit' and p == 'osce') or
            (page == 'flashcards' and p == 'flashcards-home') or
            (page == 'spaced-review' and p == 'flashcards-home'))
    document.querySelectorAll('.nav-links button').forEach(_navActive)

    # Show/hide nav for landing vs app pages — must run BEFORE streak update
    isLanding = page == 'landing'
    document.getElementById('nav-links').style.display = 'none' if isLanding else ''
    document.getElementById('nav-links-marketing').style.display = '' if isLanding else 'none'
    document.getElementById('nav-right-area').innerHTML = '<a href="#" class="login" style="font-size:14.5px;color:var(--ink)" onclick="event.preventDefault();navigate(\'dashboard\')">Log in</a><a href="#" class="btn-pill teal" onclick="event.preventDefault();navigate(\'dashboard\')">Start free trial</a>' if isLanding else f"""<span class="streak" id="streak-chip" style="{'' if App.progress.streak > 0 else 'display:none'}"><svg viewBox="0 0 24 24" fill="currentColor" style="width:14px;height:14px;color:var(--coral-deep)"><path d="M12 2c1 4 4 5 4 9a4 4 0 1 1-8 0c0-2 1-3 1-5s1-3 3-4Zm0 12a3 3 0 0 0 3-3c0-2-2-3-2-5 0 0-2 1-2 3s-2 3-2 4a3 3 0 0 0 3 3Z"/></svg><b>{App.progress.streak}</b> day streak</span><span class="avatar-chip" style="cursor:pointer" onclick="navigate('settings')"><span class="av">U</span>Student</span>"""

    # Update streak display — runs after nav-right is rebuilt so elements exist
    streakChip = document.getElementById('streak-chip')
    if streakChip:
        streakChip.style.display = 'inline-flex' if (App.progress.streak > 0 and not isLanding) else 'none'

    main = document.getElementById('main-content')
    main.innerHTML = ''
    main.className = 'fade-in'
    window.scrollTo(0, 0)

    if page == 'landing':
        renderLanding(main)
    elif page == 'dashboard':
        renderDashboard(main)
    elif page == 'questions':
        renderQuestionSetup(main)
    elif page == 'quiz':
        startQuiz(main, data)
    elif page == 'quiz-summary':
        renderQuizSummary(main, data)
    elif page == 'osce':
        renderOSCE(main)
    elif page == 'osce-practice':
        renderOSCEPractice(main, data)
    elif page == 'osce-circuit':
        renderOSCECircuitSetup(main)
    elif page == 'performance':
        renderPerformance(main)
    elif page == 'flashcards-home':
        renderFlashcardsHome(main)
    elif page == 'flashcards':
        renderFlashcards(main, data)
    elif page == 'spaced-review':
        renderSpacedReview(main)
    elif page == 'exam':
        startExam(main, data)
    elif page == 'exam-review-submit':
        renderExamSubmitReview(main, data)
    elif page == 'bookmarks':
        renderBookmarks(main)
    elif page == 'settings':
        renderSettings(main)
