type Drop = (id: string, index: number) => void

export function enableReordering(root: HTMLElement, drop: Drop) {
  let drag: { handle: HTMLElement; stack: HTMLElement; rows: HTMLElement[]; id: string;
    input: 'pointer' | 'touch'; pointer: number; y: number; start: number; destination: number; frame: number; moving: boolean } | undefined

  function cancel() {
    if (!drag) return
    const { handle, frame, rows, stack, pointer, input } = drag
    drag = undefined
    cancelAnimationFrame(frame)
    if (input === 'pointer' && handle.hasPointerCapture(pointer)) handle.releasePointerCapture(pointer)
    stack.classList.remove('is-dragging')
    for (const row of rows) row.classList.remove('insert-before', 'insert-after', 'drag-source')
  }

  function update() {
    if (!drag?.moving) return
    const { y, rows, stack, id } = drag
    const bounds = stack.getBoundingClientRect()
    if (y > bounds.bottom - 30) stack.scrollTop += 12
    else if (y < bounds.top + 30) stack.scrollTop -= 12
    if (y > innerHeight - 45) window.scrollBy(0, 10)
    else if (y < 45) window.scrollBy(0, -10)
    for (const row of rows) row.classList.remove('insert-before', 'insert-after')
    const otherRows = rows.filter(row => row.dataset.cardRow !== id)
    const index = otherRows.findIndex(row => {
      const { top, height } = row.getBoundingClientRect()
      return y < top + height / 2
    })
    drag.destination = index < 0 ? otherRows.length : index
    if (index < 0) otherRows.at(-1)?.classList.add('insert-after')
    else otherRows[index].classList.add('insert-before')
    drag.frame = requestAnimationFrame(update)
  }

  function start(event: Event, input: 'pointer' | 'touch', pointer: number, y: number) {
    const handle = (event.target as HTMLElement).closest<HTMLElement>('[data-drag]')
    const stack = handle?.closest<HTMLElement>('.stack')
    if (!handle || !stack || drag) return
    event.preventDefault()
    const rows = [...stack.querySelectorAll<HTMLElement>('[data-card-row]')]
    const id = handle.dataset.drag!
    drag = { handle, stack, rows, id, input, pointer, y, start: y,
      destination: rows.findIndex(row => row.dataset.cardRow === id), frame: 0, moving: false }
    if (input === 'pointer') handle.setPointerCapture(pointer)
  }

  function move(y: number) {
    if (!drag) return
    drag.y = y
    if (drag.moving || Math.abs(drag.y - drag.start) < 5) return
    drag.moving = true
    drag.stack.classList.add('is-dragging')
    drag.handle.closest('[data-card-row]')?.classList.add('drag-source')
    update()
  }

  function finish(x: number, y: number) {
    if (!drag) return
    const bounds = drag.stack.getBoundingClientRect()
    const { id, destination, moving } = drag
    cancel()
    if (moving && x >= bounds.left - 20 && x <= bounds.right + 20 &&
        y >= bounds.top - 30 && y <= bounds.bottom + 30) drop(id, destination)
  }

  root.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' && event.button === 0 && event.isPrimary) {
      start(event, 'pointer', event.pointerId, event.clientY)
    }
  })
  root.addEventListener('pointermove', event => {
    if (drag?.input === 'pointer' && drag.pointer === event.pointerId) move(event.clientY)
  })
  root.addEventListener('pointerup', event => {
    if (drag?.input === 'pointer' && drag.pointer === event.pointerId) finish(event.clientX, event.clientY)
  })
  const cancelPointer = (event: PointerEvent) => {
    if (drag?.input === 'pointer' && drag.pointer === event.pointerId) cancel()
  }
  root.addEventListener('pointercancel', cancelPointer)
  root.addEventListener('lostpointercapture', cancelPointer)

  function draggedTouch(event: TouchEvent) {
    if (drag?.input === 'touch') return Array.from(event.changedTouches).find(touch => touch.identifier === drag?.pointer)
  }

  root.addEventListener('touchstart', event => {
    if (event.touches.length !== 1) {
      if (drag?.input === 'touch') cancel()
      return
    }
    const touch = event.changedTouches[0]
    start(event, 'touch', touch.identifier, touch.clientY)
  }, { passive: false })
  root.addEventListener('touchmove', event => {
    const touch = draggedTouch(event)
    if (!touch) return
    event.preventDefault()
    move(touch.clientY)
  }, { passive: false })
  root.addEventListener('touchend', event => {
    const touch = draggedTouch(event)
    if (touch) finish(touch.clientX, touch.clientY)
  })
  root.addEventListener('touchcancel', event => {
    if (draggedTouch(event)) cancel()
  })
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') cancel()
  })
  return cancel
}
