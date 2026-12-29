// Der Tagesbericht aus Kippr. Ohne ihn bleibt die Seite, wie sie ist.
fetch('/app/api/bulletin').then(r => r.json()).then(b => {
  if (!b) return
  const box = document.getElementById('heute')
  box.querySelector('h2').textContent = b.title
  box.querySelector('p').textContent = b.body
  box.hidden = false
}).catch(() => {})
