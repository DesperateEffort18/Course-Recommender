(function () {
  const searchInput = document.getElementById('course-search');
  const list = document.getElementById('course-list');
  const totalCountEl = document.getElementById('count-total');
  const shownCountEl = document.getElementById('count-shown');
  const selectedCountEl = document.getElementById('count-selected');
  const selectAllBtn = document.getElementById('select-all');
  const clearAllBtn = document.getElementById('clear-all');

  const rows = Array.from(list.querySelectorAll('.row'));
  totalCountEl.textContent = rows.length;

  function norm(s) {
    return s.toLowerCase().normalize('NFKD').replace(/\s+/g, ' ').trim();
  }

  function filter() {
    const q = norm(searchInput.value);
    let shown = 0;
    rows.forEach((row) => {
      const hay = row.getAttribute('data-search');
      const visible = !q || hay.includes(q);
      row.style.display = visible ? '' : 'none';
      if (visible) shown++;
    });
    shownCountEl.textContent = shown;
    updateSelectedCount();
  }

  function updateSelectedCount() {
    const selected = list.querySelectorAll('input[type="checkbox"]:checked').length;
    selectedCountEl.textContent = selected;
  }

  // Enter toggles first visible row
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const firstVisible = rows.find((r) => r.style.display !== 'none');
      if (firstVisible) {
        const cb = firstVisible.querySelector('input[type="checkbox"]');
        cb.checked = !cb.checked;
        updateSelectedCount();
      }
    }
  });

  searchInput.addEventListener('input', filter);

  list.addEventListener('change', (e) => {
    if (e.target.matches('input[type="checkbox"]')) {
      updateSelectedCount();
    }
  });

  selectAllBtn.addEventListener('click', () => {
    rows.forEach((row) => {
      if (row.style.display !== 'none') {
        row.querySelector('input[type="checkbox"]').checked = true;
      }
    });
    updateSelectedCount();
  });

  clearAllBtn.addEventListener('click', () => {
    rows.forEach((row) => (row.querySelector('input[type="checkbox"]').checked = false));
    updateSelectedCount();
  });

  // initial render
  filter();
})();
