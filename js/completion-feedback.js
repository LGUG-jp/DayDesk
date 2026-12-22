// A completion and its draw are one document write. Only the acknowledged
// snapshot may change the mascot; an animation never performs a data mutation.
function completionFeedback(ui, enabled, personal) {
  const today = () => PaletteData.day(new Date());
  const blank = () => ({day:today(), pose:'normal', rare:null});
  let confirmed=blank(), planned=confirmed, pending=null;
  const pose=()=>confirmed.day===today() ? confirmed.pose : 'normal';
  function clear() { pending=null; ui.stop(personal() ? pose() : 'normal', enabled()); }
  return {
    load(doc) {
      planned=confirmed={day:today(),...PaletteCompletion.state(doc)};
      clear();
    },
    complete(doc,event,row) {
      const result=PaletteCompletion.record(doc,event.id);
      planned={day:event.day,pose:result.pose,rare:result.rare};
      // A second click can beat the first IndexedDB commit. If the first
      // draw won a rare scene, carry it into the coalesced durable result.
      const animation = result.animation || (result.rare && pending?.animation===result.rare ? result.rare : null);
      pending={next:planned, animation, rowSnapshot:ui.capture(row)};
      // Keep an already committed scene until its successor is actually saved.
    },
    undo(doc) {
      planned={day:today(),...PaletteCompletion.state(doc)};
      pending=null; ui.stop(confirmed.day===today() && confirmed.rare || 'normal',enabled());
    },
    checkpoint:()=>planned,
    settled(next) {
      confirmed=next;
      // On overlapping writes the newer operation owns the visual surface.
      if(next!==planned || !personal()) return;
      if(pending?.next===next && next.day===today()) {
        const effect=pending; pending=null;
        ui.play(effect.animation,pose(),enabled(),{rowSnapshot:effect.rowSnapshot});
      } else {
        pending=null; ui.sync(pose(),enabled());
      }
    },
    clear, sync() { ui.sync(personal() ? pose() : 'normal',enabled()); },
  };
}
