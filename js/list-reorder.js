// Shared pointer guide, edge scrolling and drop ordering. Lists cannot exchange items.
function listReorder(list, getRows, onMove) {
  let dragged = null,
    frame = 0,
    pointerY = null,
    before = null,
    marker = null;
  let guidedY = null,
    guidedScroll = null;
  function clearGuide() {
    marker?.classList.remove('drop-before', 'drop-after');
    marker = null;
    before = null;
    guidedY = null;
    guidedScroll = null;
  }
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    dragged = null;
    pointerY = null;
    clearGuide();
  }
  function guide(force = false) {
    const scrollTop = list.scrollTop;
    if (!force && guidedY === pointerY && guidedScroll === scrollTop && (!marker || marker.isConnected))
      return;
    clearGuide();
    guidedY = pointerY;
    guidedScroll = scrollTop;
    const peers = [...list.children].filter((r) => r.dataset.itemId !== dragged);
    const target = peers.find((r) => {
      const b = r.getBoundingClientRect();
      return pointerY < b.top + b.height / 2;
    });
    marker = target || peers.at(-1);
    before = target?.dataset.itemId || null;
    marker?.classList.add(target ? 'drop-before' : 'drop-after');
  }
  function scroll() {
    frame = 0;
    if (!dragged || pointerY === null) return;
    const rect = list.getBoundingClientRect();
    if (pointerY < rect.top + 35) list.scrollTop -= 10;
    else if (pointerY > rect.bottom - 35) list.scrollTop += 10;
    guide();
    frame = requestAnimationFrame(scroll);
  }
  list.addEventListener('dragover', (e) => {
    if (!dragged) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    pointerY = e.clientY;
    guide();
    if (!frame) frame = requestAnimationFrame(scroll);
  });
  list.addEventListener('dragleave', (e) => {
    if (!list.contains(e.relatedTarget)) {
      pointerY = null;
      clearGuide();
    }
  });
  list.addEventListener('drop', (e) => {
    if (!dragged) return;
    e.preventDefault();
    pointerY = e.clientY;
    guide(true);
    const id = dragged,
      others = getRows().filter((t) => t.id !== id);
    const pos = before ? others.findIndex((t) => t.id === before) : others.length;
    stop();
    onMove(id, pos);
  });
  document.addEventListener('dragend', stop);
  return (grip, row, id) => {
    grip.ondragstart = (e) => {
      dragged = id;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', id);
      e.dataTransfer.setDragImage(row, 12, row.clientHeight / 2);
    };
  };
}
