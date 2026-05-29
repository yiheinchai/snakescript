# ===== LANDING PAGE =====
def renderLanding(container):
    totalQ = 24294
    container.innerHTML = f"""
    <div class="landing">
      <section class="hero">
        <div class="hero-left">
          <div>
            <div class="tag-row"><span class="tag"><span class="dot coral"></span> Combines Quesmed, Passmed &amp; USMLE into one bank</span></div>
            <h1 class="display">
              <span class="hero-avatar" aria-hidden="true"></span>The <span class="it">one</span> question<br>
              bank medical<br>
              students actually <span class="it">revise</span><br>
              <span class="it">with.</span>
              <span class="pill-inline"><span class="play-tri"></span>See how it works</span>
            </h1>
            <div class="cta-row">
              <a href="#" class="btn-pill teal lg" onclick="event.preventDefault();navigate('dashboard')">Start revising →</a>
              <a href="#" class="link" onclick="event.preventDefault();navigate('questions')">Browse question bank</a>
            </div>
          </div>
          <div>
            <p class="sub-text">
              Omnimed brings Passmed, Quesmed and USMLE into a single adaptive bank with {totalQ.toLocaleString()} questions — so you stop stitching revision
              together from six tabs the week before finals.
            </p>
            <div class="trust" aria-label="Used at">
              <span>Oxford</span><span>UCL</span><span>Edinburgh</span><span>King's</span><span>Imperial</span>
            </div>
          </div>
        </div>
        <div class="hero-right">
          <div class="hcard big bg-hero">
            <div class="orb" aria-hidden="true"><svg viewBox="0 0 600 340" preserveAspectRatio="none"><defs><radialGradient id="g1" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#ffffff" stop-opacity="0.9"/><stop offset="60%" stop-color="#ffffff" stop-opacity="0.15"/><stop offset="100%" stop-color="#ffffff" stop-opacity="0"/></radialGradient></defs><ellipse cx="420" cy="180" rx="160" ry="120" fill="url(#g1)"/><circle cx="430" cy="160" r="22" fill="#ffffff" opacity="0.6"/></svg></div>
            <span class="meta-chip"><span class="d"></span> adaptive engine</span>
            <h3>Three question banks,<br>one adaptive<br>platform.</h3>
            <p style="margin-top:auto">Quesmed + Passmed + USMLE — mixed, filtered and served by an adaptive engine that targets your weak areas.</p>
            <div class="arrow"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 17L17 7M9 7h8v8"/></svg></div>
          </div>
          <div class="hcard sm bg-loc">
            <div class="orb" aria-hidden="true"><svg viewBox="0 0 300 260" preserveAspectRatio="none"><defs><radialGradient id="g3" cx="40%" cy="50%" r="50%"><stop offset="0%" stop-color="#ffffff" stop-opacity="0.95"/><stop offset="70%" stop-color="#ffd3c2" stop-opacity="0.25"/><stop offset="100%" stop-color="#ffffff" stop-opacity="0"/></radialGradient></defs><circle cx="120" cy="150" r="90" fill="url(#g3)"/></svg></div>
            <span class="tag-inline"  style="align-self:flex-start;background:#fff;color:var(--ink);padding:7px 14px;border-radius:999px;font-size:12.5px;font-weight:500">library</span>
            <h3>{totalQ.toLocaleString()}<br>questions</h3>
            <p style="margin-top:8px">From 3 trusted sources: Quesmed (9,165), Passmed (11,500) and USMLE (3,629). All in one place.</p>
            <div class="arrow tr"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 17L17 7M9 7h8v8"/></svg></div>
          </div>
          <div class="hcard sm bg-sci">
            <div class="orb" aria-hidden="true"><svg viewBox="0 0 300 260" preserveAspectRatio="none"><defs><radialGradient id="g4" cx="70%" cy="30%" r="60%"><stop offset="0%" stop-color="#ffffff" stop-opacity="0.9"/><stop offset="100%" stop-color="#ffffff" stop-opacity="0"/></radialGradient></defs><ellipse cx="200" cy="100" rx="120" ry="90" fill="url(#g4)"/></svg></div>
            <span style="align-self:flex-start;background:#fff;color:var(--ink);padding:7px 14px;border-radius:999px;font-size:12.5px;font-weight:500">OSCE</span>
            <div class="big-num" style="font-size:60px">{App.stationIndex.length if App.stationIndex else '100'}+</div>
            <p>OSCE stations with examiner checklists, patient scripts and model answers.</p>
            <div class="arrow tr"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 17L17 7M9 7h8v8"/></svg></div>
          </div>
        </div>
      </section>
      <div class="marquee">
        <span class="lead">Covers →</span>
        <span>PLAB 1</span><span>PLAB 2</span><span>UKMLA · AKT</span><span>UKMLA · CPSA</span>
        <span>Medical School Finals</span><span>SJT</span><span>USMLE Step 1</span><span>USMLE Step 2 CK</span>
      </div>
    </div>"""
