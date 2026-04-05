const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY

const queryEl = document.getElementById('query')
const searchBtn = document.getElementById('search-btn')
const gradeFilter = document.getElementById('grade-filter')
const subjectFilter = document.getElementById('subject-filter')
const languageFilter = document.getElementById('language-filter')
const resultsSection = document.getElementById('results-section')
const resultsMeta = document.getElementById('results-meta')
const resultsGrid = document.getElementById('results')
const emptyState = document.getElementById('empty-state')
const errorState = document.getElementById('error-state')
const errorMessage = document.getElementById('error-message')
const loading = document.getElementById('loading')

searchBtn.addEventListener('click', doSearch)
queryEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') doSearch()
})

async function doSearch() {
  const query = queryEl.value.trim()
  if (!query) {
    queryEl.focus()
    return
  }

  const gradeVal = gradeFilter.value
  const subjectVal = subjectFilter.value
  const languageVal = languageFilter.value

  const body = { query, mode: 'list' }

  if (gradeVal === 'null') {
    body.grade_null_only = true
  } else if (gradeVal !== '') {
    body.grade = parseInt(gradeVal, 10)
  }

  if (subjectVal !== '') body.subject = subjectVal
  if (languageVal !== '') body.language = languageVal

  setLoading(true)
  hideAll()

  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/search`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
      },
      body: JSON.stringify(body),
    })

    const data = await res.json()

    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`)
    }

    renderResults(data.results || [])
  } catch (e) {
    showError(e.message)
  } finally {
    setLoading(false)
  }
}

function renderResults(results) {
  if (results.length === 0) {
    emptyState.classList.remove('hidden')
    return
  }

  resultsMeta.textContent = `Найдено: ${results.length}`
  resultsGrid.innerHTML = results.map(renderCard).join('')
  resultsSection.classList.remove('hidden')

  // Expand/collapse summaries
  resultsGrid.querySelectorAll('.toggle-summary').forEach((btn) => {
    btn.addEventListener('click', () => {
      const card = btn.closest('.card')
      const full = card.querySelector('.summary-full')
      const short = card.querySelector('.summary-short')
      if (full.classList.contains('hidden')) {
        full.classList.remove('hidden')
        short.classList.add('hidden')
        btn.textContent = 'Скрыть'
      } else {
        full.classList.add('hidden')
        short.classList.remove('hidden')
        btn.textContent = 'Показать больше'
      }
    })
  })
}

function renderCard(v) {
  const gradeLabel = v.grade == null ? 'Общее' : `${v.grade} класс`
  const published = v.published
    ? new Date(v.published).toLocaleDateString('ru-RU', { year: 'numeric', month: 'long' })
    : ''
  const summary = v.summary_gen || ''
  const SHORT = 200
  const needsToggle = summary.length > SHORT
  const summaryShort = needsToggle ? summary.slice(0, SHORT) + '…' : summary
  const score = Math.round(v.similarity * 100)

  return `
    <article class="card">
      <div class="card-header">
        <h2 class="card-title">${escHtml(v.title || 'Без названия')}</h2>
        <span class="similarity-badge" title="Схожесть с запросом">${score}%</span>
      </div>

      <div class="card-meta">
        <span class="meta-chip grade">${escHtml(gradeLabel)}</span>
        ${v.subject_gen ? `<span class="meta-chip subject">${escHtml(v.subject_gen)}</span>` : ''}
        ${v.language_gen ? `<span class="meta-chip lang">${escHtml(v.language_gen)}</span>` : ''}
        ${v.channel ? `<span class="meta-chip channel">${escHtml(v.channel)}</span>` : ''}
        ${published ? `<span class="meta-chip date">${escHtml(published)}</span>` : ''}
      </div>

      ${summary ? `
        <div class="card-summary">
          <p class="summary-short${needsToggle ? '' : ' hidden-toggle'}">${escHtml(summaryShort)}</p>
          ${needsToggle ? `
            <p class="summary-full hidden">${escHtml(summary)}</p>
            <button class="toggle-summary">Показать больше</button>
          ` : ''}
        </div>
      ` : ''}

      <div class="card-footer">
        <a href="${escHtml(v.url)}" target="_blank" rel="noopener" class="watch-btn">Смотреть →</a>
      </div>
    </article>
  `
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function hideAll() {
  resultsSection.classList.add('hidden')
  emptyState.classList.add('hidden')
  errorState.classList.add('hidden')
  resultsGrid.innerHTML = ''
}

function setLoading(on) {
  loading.classList.toggle('hidden', !on)
  searchBtn.disabled = on
}

function showError(msg) {
  errorMessage.textContent = `Ошибка: ${msg}`
  errorState.classList.remove('hidden')
}
