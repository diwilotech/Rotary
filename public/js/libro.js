// Libro de caja en pantalla: la MISMA lista de movimientos en Caja menor, Caja mayor y Cuotas (solo cambia el filtro).
// Cada fila tiene las mismas acciones: ver/subir comprobante, editar (notas incluidas), anular (tachar) y reactivar.
// Una cuota (pago_id) se edita como cuota: monto, fecha, medio y notas (también cambia en Cuotas y en «Lo tuyo» del socio).
//   RO.libro({ el, fijo: { caja: 'menor' } | { cuotas: '1' }, nuevo, campos(row), defaults(), tipo, onChanged })
(() => {
  const METODOS = [['transferencia', 'Transferencia'], ['nequi', 'Nequi'], ['daviplata', 'Daviplata'], ['efectivo', 'Efectivo'], ['bre-b', 'Bre-B'], ['otro', 'Otro']];
  const ANT = /\s*comprobante en el sistema anterior:\s*(\S+)/i;   // comprobante que quedó en el sistema anterior
  const notas = (o) => String(o || '').replace(ANT, '').replace(/\s*·\s*$/, '').trim();
  // Los 12 meses del año rotario en curso (julio a junio) para el filtro
  const mesesAnio = (C) => {
    const hoy = C.todayCo(), y = +hoy.slice(0, 4) - (+hoy.slice(5, 7) < 7 ? 1 : 0);
    return Array.from({ length: 12 }, (_, i) => { const m = ((6 + i) % 12) + 1, a = y + (m < 7 ? 1 : 0); return `${a}-${String(m).padStart(2, '0')}`; }).reverse();
  };

  window.RO.libro = function libro(cfg) {
    const { api, esc, toast } = window.App, C = window.App.Crud, RO = window.RO, me = window.DW.me;
    const W = !me.business.readOnly, CUO = me.canManage && me.modules.some((x) => x.id === 'cuotas');
    const recargar = async () => { await cfg.onChanged?.(); t.load(); };
    const pie = document.createElement('div'); pie.className = 'small text-body-secondary mt-2 text-end';

    async function editarCuota(m) {
      if (!CUO) return toast('Las cuotas las edita quien tiene el módulo Cuotas', false);
      const out = await C.form({ title: `Editar cuota · ${m.socio || ''}`, fields: [{ k: 'monto', label: 'Monto', type: 'money', required: true }, { k: 'fecha', label: 'Fecha del pago', type: 'date', required: true },
        { k: 'metodo', label: 'Medio', type: 'select', options: METODOS }, { k: 'observaciones', label: 'Notas', type: 'long' }],
        values: { monto: m.monto, fecha: m.fecha, metodo: m.cuota?.metodo || 'transferencia', observaciones: m.cuota?.observaciones ?? m.observaciones ?? '' }, okText: 'Guardar' });
      if (!out) return;
      try { await api(`/api/cuotas/pagos/${m.pago_id}`, { method: 'PATCH', body: out }); toast('Cuota actualizada'); recargar(); } catch (x) { toast(x.message, false); }
    }
    async function accion(a, m) {
      try {
        if (a === 'editar') return m.pago_id ? editarCuota(m) : t.edit(m);
        if (a === 'subir') { const f = await RO.elegirArchivo(); if (!f) return; await RO.subir(`/api/cajas/movimientos/${m.id}/comprobante`, f); toast('Comprobante adjunto'); return recargar(); }
        if (a === 'anular') {
          const out = await C.form({ title: `Anular «${m.concepto}»`, fields: [{ k: 'motivo', label: 'Por qué (no se dio, se devolvió, quedó repetido…)', type: 'text', full: true }], okText: 'Anular' });
          if (!out) return;
          await api(`/api/cajas/movimientos/${m.id}/anular`, { method: 'POST', body: out });
          toast(m.traslado ? 'Traslado anulado (en las dos cajas)' : 'Anulado: queda tachado y ya no suma'); return recargar();
        }
        if (a === 'reactivar') { await api(`/api/cajas/movimientos/${m.id}/reactivar`, { method: 'POST', body: {} }); toast('Reactivado: vuelve a contar'); return recargar(); }
      } catch (x) { toast(x.message, false); }
    }

    const t = C.table({ el: cfg.el, base: '/api/cajas', entity: 'movimientos', title: 'movimiento', newText: 'Nuevo movimiento', readOnly: !W || !cfg.nuevo, fixed: cfg.fijo,
      emptyIcon: 'bi-cash-stack', empty: cfg.vacio || 'Aún no hay movimientos.', defaults: cfg.defaults, onChanged: cfg.onChanged, fields: cfg.campos || [],
      filters: [{ k: 'estado', options: [['', 'Vigentes y anulados'], ['vigentes', 'Solo vigentes'], ['anulados', 'Solo anulados']] },
        ...(cfg.tipo === false ? [] : [{ k: 'tipo', options: [['', 'Ingresos y egresos'], ['ingreso', 'Ingresos'], ['egreso', 'Egresos']] }]),
        { k: 'mes', options: [['', 'Todo el año'], ...mesesAnio(C).map((m) => [m, C.monthName(m)])] }],
      columns: [{ label: 'Fecha', html: (m) => C.day(m.fecha) },
        { label: 'Concepto', main: true, html: (m) => `${m.anulado_at ? `<s class="text-body-secondary">${esc(m.concepto)}</s> <span class="badge text-bg-secondary">Anulado</span>` : esc(m.concepto)}
          <div class="small text-body-secondary fw-normal">${[esc(m.categoria || ''), m.proyecto ? esc(m.proyecto) : '', m.cuota ? `<i class="bi bi-wallet2"></i> <span class="text-capitalize">${esc(m.cuota.metodo || 'cuota')}</span>` : '', m.traslado ? '<i class="bi bi-arrow-left-right"></i> traslado' : ''].filter(Boolean).join(' · ')}</div>
          ${notas(m.observaciones) ? `<div class="small fw-normal"><i class="bi bi-sticky me-1 text-body-secondary"></i>${esc(notas(m.observaciones))}</div>` : ''}
          ${m.anulado_motivo ? `<div class="small text-danger fw-normal fst-italic">Anulado: ${esc(m.anulado_motivo)}</div>` : ''}` },
        { label: 'Monto', cls: 'text-end', html: (m) => { const v = `${m.tipo === 'egreso' ? '−' : '+'}${C.money(m.anulado_at ? m.monto_anulado : m.monto)}`;
          return m.anulado_at ? `<s class="text-body-secondary">${v}</s>` : `<b class="${m.tipo === 'egreso' ? 'text-danger' : 'text-success'}">${v}</b>`; } }],
      // Mismas acciones en todas las filas, vengan de una caja o de una cuota
      rowActions: (m) => `${m.comprobante ? `<a class="btn btn-sm btn-light" href="/api/cajas/movimientos/${m.id}/comprobante" target="_blank" rel="noopener" title="Ver comprobante"><i class="bi bi-paperclip"></i></a>`
          : ANT.test(m.observaciones || '') ? `<span class="badge text-bg-light border" title="${esc(ANT.exec(m.observaciones)[1])}"><i class="bi bi-archive me-1"></i>Sistema anterior</span>` : ''}${!W ? ''
          : m.anulado_at ? ` <button class="btn btn-sm btn-outline-success" data-act="reactivar" title="Reactivar: vuelve a contar"><i class="bi bi-arrow-counterclockwise me-1"></i>Reactivar</button>`
          : ` <button class="btn btn-sm btn-light" data-act="subir" title="${m.comprobante ? 'Cambiar' : 'Subir'} comprobante"><i class="bi bi-upload"></i></button> <button class="btn btn-sm btn-light" data-act="editar" title="Editar y notas"><i class="bi bi-pencil"></i></button> <button class="btn btn-sm btn-light text-danger" data-act="anular" title="Anular (tachar): no se dio"><i class="bi bi-slash-circle"></i></button>`}`,
      onRow: (m) => { if (!W) return false; if (m.anulado_at) { toast('Está anulado: reactívalo para editarlo', false); return false; } if (m.pago_id) { editarCuota(m); return false; } return true; },
      onAction: (a, m) => accion(a, m),
      onLoad: (rows) => {
        const vig = rows.filter((m) => !m.anulado_at), ent = vig.filter((m) => m.tipo === 'ingreso').reduce((s, m) => s + m.monto, 0), sal = vig.filter((m) => m.tipo === 'egreso').reduce((s, m) => s + m.monto, 0);
        const an = rows.length - vig.length;
        pie.innerHTML = rows.length ? `${vig.length} vigentes: <span class="text-success">+${C.money(ent)}</span>${sal ? ` · <span class="text-danger">−${C.money(sal)}</span>` : ''}${an ? ` · ${an} anulado${an > 1 ? 's' : ''} (no suman)` : ''}` : '';
        if (!pie.isConnected) cfg.el.appendChild(pie);
      } });
    t.load();
    return t;
  };
})();
