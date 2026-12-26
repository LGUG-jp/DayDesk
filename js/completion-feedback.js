// A completion and its draw are one document write. Only the acknowledged
// snapshot may change the mascot; an animation never performs a data mutation.
function completionFeedback(ui, enabled, personal) {
  const today = () => PaletteData.day(new Date());
  const blank = () => ({day:today(), days:new Map()});
  // Each checkpoint owns a map of daily poses, never a mutable reference to
  // the document. Changing the local clock/zone can revisit an earlier day.
  function checkpointFor(doc) {
    const days = new Map();
    for (const [day,{pose,rare}] of PaletteData.replay(doc).celebrationDays)
      days.set(day,{pose,rare});
    return {day:today(),days};
  }
  let confirmed=blank(), planned=confirmed, pending=null, displayedDay=today();
  const state=()=>confirmed.days.get(today());
  const pose=()=>personal() ? state()?.pose || 'normal' : 'normal';
  function clear() {
    pending=null;
    displayedDay=today();
    ui.stop(pose(),enabled());
  }
  function syncDay() {
    const day=today();
    if(day===displayedDay) return false;
    displayedDay=day;
    // Do not replay a scene from a previous local day, even when both poses
    // are normal or a pending write completes after the clock changes.
    pending=null;
    ui.stop(pose(),enabled());
    return true;
  }
  return {
    load(doc) {
      planned=confirmed=checkpointFor(doc);
      clear();
    },
    complete(doc,event,row,replay) {
      syncDay();
      const result=PaletteCompletion.record(doc,event.id,undefined,replay);
      const days=new Map(planned.days);
      days.set(event.day,{pose:result.pose,rare:result.rare});
      planned={day:event.day,days};
      // A second click can beat the first IndexedDB commit. If the first
      // draw won a rare scene, carry it into the coalesced durable result.
      const animation = result.animation || (result.rare && pending?.animation===result.rare ? result.rare : null);
      const shot = ui.capture(row);
      const rowSnapshots = [...(pending?.rowSnapshots || []), ...(shot ? [shot] : [])];
      pending={next:planned, animation, rowSnapshot:shot, rowSnapshots};
      // Keep an already committed scene until its successor is actually saved.
    },
    undo(doc) {
      syncDay();
      planned=checkpointFor(doc);
      pending=null; ui.stop(personal() ? state()?.rare || 'normal' : 'normal',enabled());
    },
    checkpoint:()=>planned,
    settled(next) {
      confirmed=next;
      syncDay();
      // On overlapping writes the newer operation owns the visual surface.
      if(next!==planned || !personal()) return;
      if(pending?.next===next && next.day===today()) {
        const effect=pending; pending=null;
        ui.play(effect.animation,pose(),enabled(),{rowSnapshot:effect.rowSnapshot,rowSnapshots:effect.rowSnapshots});
      } else {
        pending=null; ui.sync(pose(),enabled());
      }
    },
    clear, sync() { if(!syncDay()) ui.sync(pose(),enabled()); },
    syncLayout() { ui.syncLayout?.(); },
    clearListAccents(list) { ui.clearListAccents?.(list); },
  };
}
