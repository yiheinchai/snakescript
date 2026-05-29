# ===== BOOKMARKS =====
def renderBookmarks(container):
    def _renderBookmark(b, i):
        return f"""
        <div class="card tight" style="display:flex;gap:14px;align-items:center">
          <div style="flex:1;min-width:0">
            <div style="font-size:14px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{stripHTML(b.question).substring(0, 100)}</div>
            <div style="font-size:12px;color:var(--muted);margin-top:4px">{b.source} · {b.topic or 'General'}</div>
          </div>
          <button class="btn sm" onclick="App.bookmarks.splice({i},1);saveBookmarks();navigate('bookmarks')">Remove</button>
        </div>"""
    container.innerHTML = f"""<div class="page">
    <div class="an-head">
      <div>
        <h1>Bookmarked <span class="it">questions</span></h1>
        <p class="sub">{App.bookmarks.length} questions saved for review.</p>
      </div>
      <div style="display:flex;gap:10px">
        {f'<button class="btn-pill teal" onclick="beginBookmarkQuiz()">Quiz all ({App.bookmarks.length})</button>' if App.bookmarks.length > 0 else ''}
      </div>
    </div>
    {'<div style="text-align:center;padding:60px 0;color:var(--muted)">No bookmarks yet. Flag questions during practice to save them here.</div>' if App.bookmarks.length == 0 else ''}
    <div style="display:flex;flex-direction:column;gap:10px;margin-top:16px">
      {App.bookmarks.map(_renderBookmark).join('')}
    </div>
  </div>"""

# ===== FLASHCARDS (from quiz) =====
def renderFlashcards(container, data):
    renderSpacedReview(container)

# ===== SETTINGS =====
def renderSettings(container):
    container.innerHTML = f"""<div class="page">
    <div class="an-head">
      <div>
        <h1><span class="it">Settings</span></h1>
      </div>
    </div>
    <div class="settings-grid">
      <div class="setting-card">
        <h4>Daily goal</h4>
        <div class="setting-row">
          <span>Questions per day</span>
          <div style="display:flex;align-items:center;gap:8px">
            <input type="range" min="5" max="100" step="5" value="{App.progress.dailyGoal or 30}" id="daily-goal-slider" oninput="document.getElementById('daily-goal-val').textContent=this.value" style="accent-color:var(--teal)">
            <span id="daily-goal-val" style="font-family:'JetBrains Mono',monospace;min-width:30px;text-align:right">{App.progress.dailyGoal or 30}</span>
          </div>
        </div>
        <button class="btn teal sm" style="margin-top:12px" onclick="App.progress.dailyGoal=parseInt(document.getElementById('daily-goal-slider').value);saveProgress();showToast('Goal updated','success')">Save</button>
      </div>
      <div class="setting-card">
        <h4>Data</h4>
        <div class="setting-row"><span>Progress</span><span style="font-family:'JetBrains Mono',monospace;font-size:12px;color:var(--muted)">{App.progress.totalAnswered} Q answered</span></div>
        <div class="setting-row"><span>Bookmarks</span><span style="font-family:'JetBrains Mono',monospace;font-size:12px;color:var(--muted)">{App.bookmarks.length}</span></div>
        <div style="display:flex;gap:8px;margin-top:12px">
          <button class="btn sm" onclick="exportData()">Export</button>
          <label class="btn sm" style="cursor:pointer">Import <input type="file" accept=".json" style="display:none" onchange="importData(event)"></label>
          <button class="btn sm" style="color:var(--red)" onclick="resetAllData()">Reset all</button>
        </div>
      </div>
    </div>
  </div>"""

def exportData():
    data = {"progress": App.progress, "bookmarks": App.bookmarks, "notes": App.notes, "sr": srData}
    blob = new_(Blob, [JSON.stringify(data, None, 2)], {"type": 'application/json'})
    a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = f"omnimed-backup-{Date().toISOString().slice(0,10)}.json"
    a.click()

async def importData(event):
    file = event.target.files[0]
    if not file:
        return
    try:
        text = await file.text()
        data = JSON.parse(text)
        if data.progress:
            App.progress = data.progress
            saveProgress()
        if data.bookmarks:
            App.bookmarks = data.bookmarks
            saveBookmarks()
        if data.notes:
            App.notes = data.notes
            saveNotes()
        if data.sr:
            srData = data.sr
            saveSR()
        showToast('Data imported successfully', 'success')
        navigate('settings')
    except:
        showToast('Invalid backup file', 'error')

def resetAllData():
    def _onConfirm():
        localStorage.clear()
        location.reload()
    showModal({
        "title": 'Reset all data?',
        "message": 'This will permanently delete all progress, bookmarks, notes and flashcards.',
        "confirmText": 'Reset everything',
        "onConfirm": _onConfirm
    })

# ===== UTILITIES =====
def stripHTML(s):
    d = document.createElement('div')
    d.innerHTML = s
    return d.textContent or d.innerText or ''

def showToast(message, type='info', duration=3000):
    container = document.getElementById('toast-container')
    toast = document.createElement('div')
    toast.className = f"toast {type}"
    toast.textContent = message
    container.appendChild(toast)
    def _fade():
        toast.style.opacity = '0'
        toast.style.transition = 'opacity .3s'
        setTimeout(lambda: toast.remove(), 300)
    setTimeout(_fade, duration)

def showModal(opts):
    overlay = document.createElement('div')
    overlay.className = 'modal-overlay'
    overlay.innerHTML = f"""<div class="modal-box">
    <h3>{opts.title}</h3>
    <p>{opts.message}</p>
    <div class="modal-btns">
      <button class="btn ghost" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
      <button class="btn teal" id="modal-confirm">{opts.confirmText or 'Confirm'}</button>
    </div>
  </div>"""
    document.body.appendChild(overlay)
    def _confirm():
        overlay.remove()
        if opts.onConfirm:
            opts.onConfirm()
    overlay.querySelector('#modal-confirm').onclick = _confirm
    def _overlayClick(e):
        if e.target == overlay:
            overlay.remove()
    overlay.addEventListener('click', _overlayClick)
