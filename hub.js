const el = id => document.getElementById(id)
let revision = 0
function refresh() {
  const current = ++revision
  function display(name, pet) {
    if (current !== revision) return
    el('profile').textContent = name
    el('level').textContent = 'Pingo · Lv ' + (1 + Math.floor(pet.xp / 5))
    el('xp').textContent = pet.xp % 5 + ' / 5 XP to next level'
    document.querySelector('progress').value = pet.xp % 5
    el('inventory').textContent = pet.food + ' snacks · ' + pet.points + ' skill pts'
  }
  function unavailable() {
    if (current !== revision) return
    el('profile').textContent = 'Save unavailable'
    el('level').textContent = 'Pingo'
    el('xp').textContent = el('inventory').textContent = ''
    document.querySelector('progress').value = 0
  }
  el('record').textContent = 'Record unavailable'
  try {
    el('record').textContent = 'Device best · ' + (Number(localStorage.pingoBest) || 0) + ' m'
    const key = localStorage.pingoProfile || ''
    const open = indexedDB.open('pingo-tamagotchi')
    // Leave database creation and migrations to Tamagotchi.
    let fresh = false
    open.onupgradeneeded = () => {
      fresh = true
      open.transaction.abort()
    }
    const show = pet => display(key ? '@' + key : 'Guest', pet || hatch(Date.now()))
    open.onerror = () => fresh ? show() : unavailable()
    open.onblocked = unavailable
    open.onsuccess = () => {
      const db = open.result
      try {
        const read = db.transaction('pets').objectStore('pets').get(key)
        read.onsuccess = () => show(read.result)
        read.onerror = unavailable
      } catch { unavailable() }
      finally { db.close() }
    }
  } catch { unavailable() }
}
function route() {
  const game = location.hash.slice(1)
  const playing = ['tamagotchi','skyrunner'].includes(game)
  document.querySelector('main').hidden = playing
  el('game').hidden = !playing
  document.querySelector('iframe')?.remove()
  if (!playing) return refresh()
  const frame = document.createElement('iframe')
  frame.title = 'Pingo ' + game
  frame.src = 'pingo-' + game + '/index.html'
  frame.onload = () => frame.contentWindow.focus()
  el('game').append(frame)
}
window.onhashchange = route
window.onfocus = () => { if (el('game').hidden) refresh() }
route()
