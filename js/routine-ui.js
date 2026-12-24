// Personal routines UI; domain/date functions are shared by the preview, display and actions.
function routineControls({ getDoc, commit, button, confirmEditorDelete }) {
  const C = PaletteCalendar,
    R = PaletteRoutines,
    list = $('#routines'),
    waiting = $('#routine-waiting');
  const labels = {
    annual: '年次',
    semiannual: '半期',
    quarterly: '四半期',
    monthly: '月次',
    weekly: '週次',
    daily: '日次',
  };
  const modeLabels = {
    none: '調整しない',
    before: '直前に前倒し',
    after: '直後に繰り越し',
    skip: '今回はスキップ',
  };
  let expanded = false;
  const now = () => new Date();
  const active = () => R.list(getDoc()).active.map((x) => x.t);
  const live = (id) => getDoc().items.find((x) => x.kind === 'routine' && !x.deletedAt && x.id === id);
  const focus = (id, sel = '.task-grip') => {
    const row =
      [...list.children].find((x) => x.dataset.itemId === id) ||
      (waiting.hidden ? null : [...waiting.children].find((x) => x.dataset.itemId === id));
    (row?.querySelector(sel) || $('#new-routine')).focus();
  };
  const move = (id, pos) => {
    if (R.move(getDoc(), id, pos)) {
      commit();
      focus(id);
    }
  };
  const bind = listReorder(list, active, move);
  function content(title) {
    show(title, []);
    const box = $('#contents');
    box.replaceChildren();
    return box;
  }
  function details(s) {
    if (!s.origin) return s.reason;
    const clock = ' ' + s.time;
    if (s.uncertain) return '祝日調整未確定：元の指定日 ' + s.origin + clock + ' で暫定表示';
    return s.origin === s.day
      ? '指定日時：' + s.day + clock
      : '元の指定日：' + s.origin + ' → 出現：' + s.day + clock;
  }
  function action(id, op, completedRow) {
    const t = live(id);
    if (!t) return;
    const changed = op === 'return' ? R.revive(getDoc(), t) : R.take(getDoc(), t, op);
    if (changed) commit(op === 'complete' ? completedRow : null);
  }
  function edit(id) {
    const old = live(id),
      initial = { ...C.defaults(), ...(old || {}) };
    if (id && !old) return;
    const box = content(old ? 'ルーチンの編集' : 'ルーチン追加'),
      form = element('form', '', 'routine-editor');
    form.noValidate = true;
    box.append(form);
    function field(title, input) {
      const label = element('label', title);
      input.setAttribute('aria-label', title);
      label.append(input);
      form.append(label);
      return input;
    }
    function select(title, opts, value) {
      const s = field(title, document.createElement('select'));
      for (const [val, text] of opts) {
        const o = element('option', text);
        o.value = String(val);
        s.append(o);
      }
      s.value = String(value);
      return s;
    }
    function checks(legend, opts, checked) {
      const f = element('fieldset', '', 'checks');
      f.append(element('legend', legend));
      form.append(f);
      const inputs = opts.map(([val, text]) => {
        const l = element('label', ''),
          i = document.createElement('input');
        i.type = 'checkbox';
        i.value = String(val);
        i.checked = checked.includes(val);
        l.append(i, text);
        f.append(l);
        return i;
      });
      return [f, inputs];
    }
    const name = field('ルーチン名', document.createElement('input'));
    name.value = old?.name || '';
    name.required = true;
    const freq = select('周期', Object.entries(labels).reverse(), initial.frequency);
    const time = field('出現時刻', document.createElement('input'));
    time.type = 'time';
    time.value = initial.time;
    const [week, days] = checks(
      '曜日',
      [
        [1, '月'],
        [2, '火'],
        [3, '水'],
        [4, '木'],
        [5, '金'],
        [6, '土'],
        [0, '日'],
      ],
      initial.weekdays,
    );
    const month = select(
      '起点月・指定月',
      Array.from({ length: 12 }, (_, i) => [i + 1, i + 1 + '月']),
      initial.month,
    );
    let selectedMonthDay = String(initial.monthDay);
    const dom = element('fieldset', '', 'routine-day-picker');
    dom.append(element('legend', '指定日'));
    const domGrid = element('div', '', 'routine-day-grid');
    const domOptions = [
      ...Array.from({ length: 31 }, (_, i) => [String(i + 1), String(i + 1), i + 1 + '日']),
      ['last', '月末', '月末'],
    ];
    for (const [val, text, aria] of domOptions) {
      const b = button(text, () => {
        if (selectedMonthDay === val) return;
        selectedMonthDay = val;
        domGrid.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.value === val)));
        update();
      });
      b.dataset.value = val;
      b.setAttribute('aria-label', aria);
      b.setAttribute('aria-pressed', String(selectedMonthDay === val));
      if (val === 'last') b.className = 'routine-day-last';
      domGrid.append(b);
    }
    dom.append(domGrid);
    form.append(dom);
    const mode = select('休日の場合', Object.entries(modeLabels), initial.holidayMode);
    const [targets, flags] = checks(
      '調整対象',
      [
        ['weekend', '土日'],
        ['holidays', '祝日'],
      ],
      ['weekend', 'holidays'].filter((k) => initial[k]),
    );
    const preview = element('p', '', 'preview');
    preview.setAttribute('aria-live', 'polite');
    const err = element('span', '', 'task-error');
    err.setAttribute('role', 'alert');
    const save = element('button', old ? '保存' : '追加');
    save.type = 'submit';
    form.append(preview, err, save);
    const opts = () => ({
      frequency: freq.value,
      time: freq.value === 'daily' ? time.value : '00:00',
      weekdays: freq.value === 'weekly' ? days.filter((i) => i.checked).map((i) => +i.value) : [],
      monthDay: selectedMonthDay === 'last' ? 'last' : Number(selectedMonthDay),
      month: Number(month.value),
      holidayMode: mode.value,
      weekend: flags[0].checked,
      holidays: flags[1].checked,
    });
    function update() {
      const v = opts(),
        at = now();
      time.parentNode.hidden = v.frequency !== 'daily';
      week.hidden = v.frequency !== 'weekly';
      month.parentNode.hidden = !['quarterly', 'semiannual', 'annual'].includes(v.frequency);
      dom.hidden = ['daily', 'weekly'].includes(v.frequency);
      targets.hidden = v.holidayMode === 'none';
      err.textContent = '';
      if (!C.valid(v)) {
        preview.textContent = '曜日・時刻または休日の調整対象を選んでください。';
        return;
      }
      // Same migration/edit rule as saving. Never mutate the live item while previewing.
      const t = old ? { ...old } : R.initialize({ ...v, created: at.toISOString() }, at);
      if (old) {
        try {
          R.edit(t, old.name, v, at);
        } catch (error) {
          preview.textContent = error.message;
          return;
        }
      }
      const s = R.describe(t, at);
      preview.textContent = (s.active ? 'やること／' : '次回／') + details(s);
    }
    form.onchange = form.oninput = update;
    update();
    let composing = false,
      locked = false,
      lockTimer;
    function guardEnter() {
      locked = true;
      clearTimeout(lockTimer);
      lockTimer = setTimeout(() => {
        locked = false;
      }, 0);
    }
    name.oncompositionstart = () => {
      composing = true;
    };
    name.oncompositionend = () => {
      composing = false;
      guardEnter();
    };
    name.onkeydown = (e) => {
      if (e.key === 'Enter' && (e.isComposing || composing || e.keyCode === 229)) guardEnter();
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      if (composing || locked) return;
      if (!name.value.trim() || !C.valid(opts())) {
        err.textContent = '名前と周期の設定を確認してください。';
        return;
      }
      let targetId = id;
      if (old) {
        const t = live(id);
        let changed;
        try {
          changed = t && R.editDocument(getDoc(), t, name.value, opts());
        } catch (error) {
          err.textContent = error.message;
          return;
        }
        if (!changed) {
          dialog.close();
          focus(id, '.name');
          return;
        }
      } else {
        targetId = R.add(getDoc(), name.value, opts()).id;
      }
      dialog.close();
      commit();
      focus(targetId, '.name');
    };
    if (old) {
      const actions = element('div', '', 'task-actions');
      let op;
      const act = button('', () => {
        dialog.close();
        action(id, op);
        focus(op === 'return' ? id : null, '.name');
      });
      const refreshAction = () => {
        op = R.describe(live(id) || old).active ? 'skip' : 'return';
        act.textContent = op === 'skip' ? '今回はしない' : '今すぐ復活';
      };
      refreshAction();

      actions.append(
        act,
        button('削除…', () => {
          const current = live(id);
          if (!current) { dialog.close(); return; }
          confirmEditorDelete('ルーチンを削除しますか？', current.name, () => live(id), () => {
            const t = live(id);
            if (t) {
              t.deletedAt = t.updated = now().toISOString();
              commit();
            }
            dialog.close();
            $('#new-routine').focus();
          }, () => {
            // Time may have passed during confirmation. Refresh derived
            // status/preview only; retain inputs and the form's error message.
            const message = err.textContent;
            update();
            err.textContent = message;
            refreshAction();
          });
        }),
      );
      box.append(actions);
    }
    name.focus();
  }
  function render() {
    const groups = R.list(getDoc());
    list.replaceChildren();
    waiting.replaceChildren();
    for (const { t, s } of groups.active) {
      appendRow(list, t.name, ['', labels[t.frequency] + (s.uncertain ? '・未確定' : '')]);
      const row = list.lastElementChild;
      row.dataset.itemId = t.id;
      row.dataset.cycle = t.frequency;
      const title = row.querySelector('.name');
      title.title = t.name + '／' + details(s);
      title.onclick = () => edit(t.id);
      const grip = button('⠿', () => {
        const b = content('並び替え'),
          a = active(),
          ix = a.findIndex((x) => x.id === t.id),
          actions = element('div', '', 'task-actions');
        for (const [caption, delta] of [
          ['上へ', -1],
          ['下へ', 1],
        ]) {
          const btn = button(caption, () => {
            dialog.close();
            move(t.id, ix + delta);
          });
          btn.disabled = !a[ix + delta];
          actions.append(btn);
        }
        b.append(element('p', t.name, 'task-dialog-name'), actions);
      });
      grip.className = 'task-grip';
      grip.draggable = true;
      grip.title = '並び替え（上下キーでも移動）';
      grip.setAttribute('aria-label', t.name + '：' + grip.title);
      grip.onkeydown = (e) => {
        if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
          e.preventDefault();
          move(t.id, active().findIndex((x) => x.id === t.id) + (e.key === 'ArrowUp' ? -1 : 1));
        }
      };
      bind(grip, row, t.id);
      row.prepend(grip);
      row.querySelector('input').onchange = () => {
        const next = (row.nextElementSibling || row.previousElementSibling)?.dataset.itemId;
        action(t.id, 'complete', row);
        focus(next, 'input');
      };
    }
    $('#waiting').textContent = (expanded ? '▾' : '▸') + ' 待機中 ' + groups.waiting.length + '件';
    $('#waiting').setAttribute('aria-expanded', String(expanded));
    waiting.hidden = !expanded;
    if (expanded) {
      for (const { t, s } of groups.waiting) {
        const row = element('div', '', 'routine-wait-row'),
          name = button(t.name, () => edit(t.id)),
          back = button('今すぐ復活', () => {
            action(t.id, 'return');
            focus(t.id, '.name');
          });
        row.dataset.cycle = t.frequency;
        row.dataset.itemId = t.id;
        name.className = 'name';
        name.title = t.name;
        row.append(
          name,
          back,
          element('span', labels[t.frequency] + '／' + s.reason + '／' + details(s), 'detail'),
        );
        waiting.append(row);
      }
      if (!groups.waiting.length) waiting.textContent = '待機中のルーチンはありません。';
    }
    return groups.waiting[0]?.s.at ?? Infinity;
  }
  return {
    edit,
    render,
    toggle() {
      expanded = !expanded;
      render();
    },
    reset() {
      expanded = false;
      waiting.hidden = true;
      waiting.replaceChildren();
      $('#waiting').setAttribute('aria-expanded', 'false');
    },
  };
}
