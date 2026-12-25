type Drop = (id: string, index: number) => void

export function enableReordering(root: HTMLElement, drop: Drop) {
  let drag: { handle: HTMLElement; stack: HTMLElement; rows: HTMLElement[]; id: string;
    pointer: number; y: number; start: number; destination: number; frame: number; moving: boolean } | undefined

  function cancel() {
    if (!drag) return
    const { handle, frame, rows, stack, pointer } = drag
    drag = undefined
    cancelAnimationFrame(frame)
    if (handle.hasPointerCapture(pointer)) handle.releasePointerCapture(pointer)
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

  root.addEventListener('pointerdown', event => {
    const handle = (event.target as HTMLElement).closest<HTMLElement>('[data-drag]')
    const stack = handle?.closest<HTMLElement>('.stack')
    if (!handle || !stack || drag || event.button !== 0 || !event.isPrimary) return
    event.preventDefault()
    const rows = [...stack.querySelectorAll<HTMLElement>('[data-card-row]')]
    const id = handle.dataset.drag!
    drag = { handle, stack, rows, id, pointer: event.pointerId, y: event.clientY,
      start: event.clientY, destination: rows.findIndex(row => row.dataset.cardRow === id), frame: 0, moving: false }
    handle.setPointerCapture(event.pointerId)
  })
  root.addEventListener('pointermove', event => {
    if (!drag || drag.pointer !== event.pointerId) return
    drag.y = event.clientY
    if (drag.moving || Math.abs(drag.y - drag.start) < 5) return
    drag.moving = true
    drag.stack.classList.add('is-dragging')
    drag.handle.closest('[data-card-row]')?.classList.add('drag-source')
    update()
  })
  root.addEventListener('pointerup', event => {
    if (!drag || drag.pointer !== event.pointerId) return
    const { id, destination, moving } = drag
    const rootBounds = drag.stack.getBoundingClientRect()
    cancel()
    if (moving && event.clientX >= rootBounds.left - 20 && event.clientX <= rootBounds.right + 20 &&
        event.clientY >= rootBounds.top - 30 && event.clientY <= rootBounds.bottom + 30) drop(id, destination)
  })
  root.addEventListener('pointercancel', cancel)
  root.addEventListener('lostpointercapture', cancel)
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') cancel()
  })
  return cancel
}
