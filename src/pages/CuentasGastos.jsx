// Cuentas → Gastos (Fase 1 del plan docs/PLAN_CUENTAS_DIARIAS.md del backend).
// Gastos y otros movimientos de plata que no son ventas ni recompras: cada
// uno sale (o entra) de las cuentas de Resumen según "¿de dónde sale la
// plata?". Incluye los gastos fijos del mes y los préstamos entre tiendas.
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  RefreshCw, Plus, Trash2, Pencil, X, Check, AlertCircle, ChevronLeft, ChevronRight,
  Receipt, ArrowDownCircle, ArrowUpCircle, CalendarClock, Store, ChevronDown, Search,
} from 'lucide-react';
import {
  getExpenses, createExpense, updateExpense, deleteExpense,
  getFixedExpenses, createFixedExpense, updateFixedExpense, deleteFixedExpense, loadFixedTemplate,
  getInterStoreLoans, getLoans,
} from '../services/expensesService';
import LiveMoneyInput from '../components/common/LiveMoneyInput';
import EmployeeSelect from '../components/employees/EmployeeSelect';
import { getEmployeeNames } from '../utils/employeeGroups';
import { getColombiaDate } from '../utils/dateUtils';
import { textMatches, inDateRange, anyFilter } from '../utils/tableFilters';
import { distinctConcept } from '../utils/fixedPayments';

const fmt = (v) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(Math.round(v || 0));

const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
// 'AAAA-MM' -> 'noviembre'
const periodMonth = (p) => (p ? MONTHS[Number(p.slice(5, 7)) - 1]?.toLowerCase() || p : '');

// Medio de pago -> cuenta de Resumen de donde sale/entra la plata
const METHODS = [
  { key: 'efectivo', label: 'Efectivo' },
  { key: 'qr', label: 'QR (…5494)' },
  { key: 'datafono', label: 'Datáfono/Addi (…6018)' },
  { key: 'nequi', label: 'Nequi' },
  { key: 'daviplata', label: 'Daviplata' },
  { key: 'bbva', label: 'BBVA' },
  { key: 'ahorro', label: 'Ahorro (fondo)' },
];

const OUT_CATEGORIES = [
  { value: 'operativo', label: 'Gasto operativo', hint: 'Arriendo, servicios, aseo, bolsas, transporte', badge: 'bg-amber-100 text-amber-800' },
  { value: 'sueldo', label: 'Sueldo', hint: 'Con empleada: queda en Empleadas → Pagos', badge: 'bg-sky-100 text-sky-800' },
  { value: 'flete', label: 'Flete de mercancía', hint: 'Es parte del costo de la ropa', badge: 'bg-orange-100 text-orange-800' },
  { value: 'financiero', label: 'Gasto financiero', hint: '4x1000, cuota de manejo, intereses', badge: 'bg-gray-200 text-gray-800' },
  { value: 'cuota_credito', label: 'Cuota de crédito', hint: 'Mamá de Angie (Carreño), BBVA don Miguel (Primavera)', badge: 'bg-gray-200 text-gray-800' },
  { value: 'inversion', label: 'Inversión / activo', hint: 'Equipos, herrajería, cámaras: no es gasto del mes', badge: 'bg-violet-100 text-violet-800' },
  { value: 'prestamo_empleada', label: 'Préstamo a empleada', hint: 'Queda en Empleadas → Préstamos', badge: 'bg-rose-100 text-rose-800' },
  { value: 'prestamo_tienda', label: 'Préstamo a otra tienda', hint: 'Lo que esta tienda paga por la otra: suma a la deuda', badge: 'bg-indigo-100 text-indigo-800' },
  { value: 'pago_prestamo_tienda', label: 'Pago a otra tienda (abono a la deuda)', hint: 'Baja la deuda; no es gasto', badge: 'bg-indigo-100 text-indigo-800' },
  { value: 'retiro_socio', label: 'Retiro de socio', hint: 'Ganancia que retira un socio: no es gasto', badge: 'bg-emerald-100 text-emerald-800' },
  { value: 'otro', label: 'Otro', hint: '', badge: 'bg-gray-100 text-gray-700' },
];
const IN_CATEGORIES = [
  { value: 'devolucion_prestamo', label: 'Devolución de préstamo', hint: 'Con empleada: abona a su préstamo en Empleadas', badge: 'bg-emerald-100 text-emerald-800' },
  { value: 'devolucion_prestamo_tienda', label: 'Devolución de otra tienda', hint: 'Solo si la otra tienda NO lo registró como abono', badge: 'bg-emerald-100 text-emerald-800' },
  { value: 'prestamo_recibido_tienda', label: 'Préstamo recibido de otra tienda', hint: 'Se crea solo desde la otra tienda', badge: 'bg-indigo-100 text-indigo-800' },
  { value: 'ingreso_extra', label: 'Ingreso extra', hint: 'Plata que entra y no es venta', badge: 'bg-emerald-100 text-emerald-800' },
];
const CATEGORY_BY_VALUE = Object.fromEntries([...OUT_CATEGORIES, ...IN_CATEGORIES].map(c => [c.value, c]));

// Categoría detallada de las salidas (lista del usuario, 2026-10-09). Cada una
// suma en un grupo de OUT_CATEGORIES (ganancia, Mes, Año, Empleadas...); el
// backend la valida con EXPENSE_SUBCATEGORIES (app/models/expense.py).
const SUBCATEGORIES = [
  { value: 'cuota_banco', label: 'Cuota banco', group: 'cuota_credito' },
  { value: 'sueldos_empleadas_1', label: 'Sueldos empleadas 1 (15 de cada mes)', short: 'Sueldos empleadas 1', group: 'sueldo' },
  { value: 'sueldos_empleadas_2', label: 'Sueldos empleadas 2 (30 de cada mes)', short: 'Sueldos empleadas 2', group: 'sueldo' },
  { value: 'internet', label: 'Internet (5 de cada mes)', short: 'Internet', group: 'operativo' },
  { value: 'youtube', label: 'YouTube (20 de cada mes)', short: 'YouTube', group: 'operativo' },
  { value: 'alegra', label: 'Alegra (22 de cada mes)', short: 'Alegra', group: 'operativo' },
  { value: 'luz', label: 'Luz (30 de cada mes)', short: 'Luz', group: 'operativo' },
  { value: 'arriendo', label: 'Arriendo (30 de cada mes)', short: 'Arriendo', group: 'operativo' },
  { value: 'cuota_manejo', label: 'Cuota de manejo Bancolombia', group: 'financiero' },
  { value: 'sueldo_jhonatan_recompras', label: 'Sueldo Jhonatan por recompras', group: 'sueldo' },
  { value: 'incentivo_1', label: 'Incentivo 1 empleadas', group: 'sueldo' },
  { value: 'incentivo_2', label: 'Incentivo 2 empleadas', group: 'sueldo' },
  { value: 'ganancia_jhonatan', label: 'Ganancias mes a mes Jhonatan', group: 'retiro_socio' },
  { value: 'ganancia_cristian', label: 'Ganancias mes a mes Cristian', group: 'retiro_socio' },
  { value: 'ganancia_jose', label: 'Ganancias mes a mes José', group: 'retiro_socio' },
  { value: 'prestamo_empleada', label: 'Préstamo empleada', group: 'prestamo_empleada' },
  { value: 'prestamo_tienda', label: 'Préstamo a otra tienda (suma a la deuda)', short: 'Préstamo a otra tienda', group: 'prestamo_tienda' },
  { value: 'pago_prestamo_tienda', label: 'Pago a otra tienda (abono a la deuda)', short: 'Abono a otra tienda', group: 'pago_prestamo_tienda' },
  { value: 'flete', label: 'Flete mercancía', group: 'flete' },
  { value: 'aseo', label: 'Aseo', group: 'operativo' },
  { value: 'moto_carro', label: 'Moto carro', group: 'flete', hint: 'Mercancía del aeropuerto al local' },
  { value: 'inversion', label: 'Inversión / activo', group: 'inversion' },
  { value: 'operativo', label: 'Gasto operativo', group: 'operativo' },
  { value: 'otra', label: 'Otra…', short: 'Otra', group: 'otro' },
];
const SUB_BY_VALUE = Object.fromEntries(SUBCATEGORIES.map(c => [c.value, c]));
// Gastos guardados antes de la categoría detallada: se editan con su grupo
const LEGACY_PREFIX = 'cat:';
const subValueOf = (row) => row.subcategory || `${LEGACY_PREFIX}${row.category}`;
const groupOf = (subValue) => (subValue?.startsWith(LEGACY_PREFIX) ? subValue.slice(LEGACY_PREFIX.length) : SUB_BY_VALUE[subValue]?.group);
// Etiqueta y color para mostrar un movimiento o un gasto fijo
const categoryView = (row) => {
  const group = CATEGORY_BY_VALUE[row.category];
  const sub = row.subcategory && SUB_BY_VALUE[row.subcategory];
  let label = sub ? (sub.short || sub.label) : (group?.label || row.category);
  if (row.subcategory === 'otra' && row.category_detail) label = `Otra: ${row.category_detail}`;
  return { label, badge: group?.badge || 'bg-gray-100 text-gray-700', groupLabel: sub ? group?.label : null };
};

const ACCOUNT_MODES = [
  { value: 'cuentas', label: 'De las cuentas', hint: 'Descuenta (o suma) en Cuentas → Resumen' },
  { value: 'caja', label: 'De la caja del día', hint: 'Ya se descontó en el cierre de caja: no se vuelve a restar' },
  { value: 'sin_mover', label: 'No mover cuentas', hint: 'Solo queda anotado (históricos o ya descontado)' },
];
const MODE_LABEL = { cuentas: 'Cuentas', caja: 'Caja del día', sin_mover: 'Sin mover' };

const EMPLOYEE_CATEGORIES = ['prestamo_empleada', 'devolucion_prestamo', 'sueldo'];
const STORE_CATEGORIES = ['prestamo_tienda', 'pago_prestamo_tienda', 'devolucion_prestamo_tienda'];
// Para qué fue un préstamo o abono entre tiendas (Radiografía Fase 0b; el
// backend lo valida en app/services/inter_store_debt.py)
const PURPOSES = {
  prestamo_tienda: [
    { value: 'recompra', label: 'Recompra de la otra tienda', hint: 'Allá queda la recompra sin mover sus cuentas' },
    { value: 'cuenta', label: 'Llegó a una cuenta de la otra tienda', hint: 'Allá entra a la cuenta que elijas' },
    { value: 'otro', label: 'Otra cosa de la otra tienda', hint: 'Solo suma a la deuda' },
  ],
  pago_prestamo_tienda: [
    { value: 'recompra', label: 'Recompra de la otra tienda', hint: 'Allá queda la recompra sin mover sus cuentas' },
    { value: 'cuenta', label: 'Llegó a una cuenta de la otra tienda', hint: 'Allá entra a la cuenta que elijas' },
    { value: 'ganancias', label: 'Ganancias de los dueños', hint: 'Solo baja la deuda' },
    { value: 'otro', label: 'Otra cosa de la otra tienda', hint: 'Solo baja la deuda' },
  ],
};
const PURPOSE_LABEL = Object.fromEntries([...PURPOSES.prestamo_tienda, ...PURPOSES.pago_prestamo_tienda].map(p => [p.value, p.label]));

const todayStr = () => {
  const d = getColombiaDate();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const emptyForm = (direction = 'out') => ({
  direction,
  date: todayStr(),
  period: '',
  concept: '',
  category: direction === 'out' ? 'operativo' : 'ingreso_extra',
  subcategory: '', // solo salidas: valor de SUBCATEGORIES (o 'cat:<grupo>' en los viejos)
  category_detail: '',
  account_mode: 'cuentas',
  employee_name: '',
  related_store_code: '',
  purpose: '',
  arrived_method: '',
  loan_id: '',
  fixed_expense_id: '',
  apply_fee: true,
  feeOverride: null,
  notes: '',
  ...Object.fromEntries(METHODS.map(m => [m.key, ''])),
});

const toNum = (v) => parseFloat(v) || 0;

const STATUS_STYLE = {
  pagado: 'bg-emerald-100 text-emerald-800',
  pendiente: 'bg-gray-100 text-gray-700',
  vencido: 'bg-red-100 text-red-700',
};

const inputCls = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300 bg-white';
const filterCls = 'w-full border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-300 bg-white';

const EMPTY_FILTERS = { text: '', from: '', to: '', category: '', method: '', mode: '', direction: '' };

const matchesFilters = (row, f) => {
  if (f.direction && row.direction !== f.direction) return false;
  if (f.mode && row.account_mode !== f.mode) return false;
  if (f.method && !(toNum(row[f.method]) > 0)) return false;
  if (f.category && categoryView(row).label !== f.category) return false;
  if (!inDateRange(row.date, f.from, f.to)) return false;
  return textMatches(f.text, [row.concept, row.notes, row.employee_name, row.category_detail]);
};

const CuentasGastos = ({ onEntriesChanged } = {}) => {
  const now = getColombiaDate();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const ym = `${year}-${String(month).padStart(2, '0')}`;

  const [items, setItems] = useState([]);
  const [totals, setTotals] = useState({});
  const [fixed, setFixed] = useState({ items: [], inactive: [], summary: {}, template_available: false });
  const [interStore, setInterStore] = useState({ lent: [], owed: [] });
  // Préstamos de la tienda (Radiografía Fase 0c): a cuál abona una cuota de crédito
  const [loans, setLoans] = useState([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm());
  const [editingId, setEditingId] = useState(null);
  // Movimiento tal como estaba antes de corregirlo (para mostrar la diferencia)
  const [editingOriginal, setEditingOriginal] = useState(null);
  // Gasto fijo desde el que se abrió "Registrar pago" (aviso del pago del mes anterior)
  const [fixedContext, setFixedContext] = useState(null);
  const [saving, setSaving] = useState(false);

  const [fixedForm, setFixedForm] = useState(null); // null = cerrado; {id?, name, amount, due_day, category, default_method}
  const [showInactive, setShowInactive] = useState(false);
  const [openLoan, setOpenLoan] = useState(null);

  // Filtros de "Movimientos del mes" (como los de Excel). Solo filtran la tabla:
  // los resúmenes por categoría y por medio de abajo siguen con todo el mes.
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const setFilter = (key, value) => setFilters(f => ({ ...f, [key]: value }));

  const flash = (msg) => { setSuccess(msg); setTimeout(() => setSuccess(''), 3000); };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [exp, fx, inter, ln] = await Promise.all([
        getExpenses({ year, month }),
        getFixedExpenses({ year, month }),
        getInterStoreLoans(),
        getLoans().catch(() => ({ groups: [] })),
      ]);
      setLoans((ln.groups || []).flatMap(g => g.loans.map(l => ({ ...l, label: g.loans.length > 1 ? `${g.group_name} · ${l.name}` : g.group_name }))));
      setItems(exp.items || []);
      setTotals(exp.totals || {});
      setFixed(fx);
      setInterStore(inter);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [year, month]);

  useEffect(() => { load(); }, [load]);

  const prevMonth = () => { if (month === 1) { setMonth(12); setYear(y => y - 1); } else setMonth(m => m - 1); };
  const nextMonth = () => { if (month === 12) { setMonth(1); setYear(y => y + 1); } else setMonth(m => m + 1); };

  // Tiendas a las que se les puede prestar (las "otras", vienen del backend)
  const otherStores = useMemo(
    () => (interStore.lent || []).map(l => ({ code: l.borrower, name: l.borrower_name })),
    [interStore],
  );
  const storeName = (code) => otherStores.find(s => s.code === code)?.name || code;

  // ── Filtros de la tabla ───────────────────────────────────────────────────
  // Opciones: solo las que aparecen en el mes (como el filtro de Excel)
  const categoryOptions = useMemo(
    () => [...new Set(items.map(r => categoryView(r).label))].sort((a, b) => a.localeCompare(b, 'es')),
    [items],
  );
  const methodOptions = useMemo(() => METHODS.filter(m => items.some(r => toNum(r[m.key]) > 0)), [items]);
  const filtersOn = anyFilter(filters);
  const filteredItems = useMemo(() => items.filter(r => matchesFilters(r, filters)), [items, filters]);
  const filteredTotals = useMemo(() => {
    // out/in: total con 4x1000; methodOut/methodIn: solo lo pagado por el medio elegido
    const t = { out: 0, in: 0, methodOut: 0, methodIn: 0 };
    filteredItems.forEach(r => {
      const dir = r.direction === 'out' ? 'out' : 'in';
      t[dir] += r.total_with_fee || 0;
      if (filters.method) t[dir === 'out' ? 'methodOut' : 'methodIn'] += toNum(r[filters.method]);
    });
    return t;
  }, [filteredItems, filters.method]);

  // ── Formulario ────────────────────────────────────────────────────────────
  const set = (key, value) => setForm(f => ({ ...f, [key]: value }));
  const formTotal = METHODS.reduce((s, m) => s + toNum(form[m.key]), 0);
  const formNonCash = formTotal - toNum(form.efectivo);
  const formFeeAuto = form.direction === 'out' && form.apply_fee ? Math.round(formNonCash * 4 / 1000) : 0;
  const formFee = form.direction !== 'out' ? 0 : (form.feeOverride !== null ? toNum(form.feeOverride) : formFeeAuto);
  // Grupo con el que se guarda: en salidas sale de la categoría detallada
  const formCategory = form.direction === 'out' ? (groupOf(form.subcategory) || '') : form.category;
  const formSub = SUB_BY_VALUE[form.subcategory];

  const openNew = (direction) => {
    setForm(emptyForm(direction));
    setEditingId(null);
    setEditingOriginal(null);
    setFixedContext(null);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openFromFixed = (f) => {
    const method = f.default_method || 'efectivo';
    setForm({
      ...emptyForm('out'),
      concept: f.name,
      category: f.category,
      subcategory: subValueOf(f),
      period: ym,
      fixed_expense_id: String(f.id),
      [method]: String(Math.round(f.amount || 0)),
    });
    setEditingId(null);
    setEditingOriginal(null);
    setFixedContext(f);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openEdit = (row) => {
    setForm({
      direction: row.direction,
      date: row.date,
      period: row.period,
      concept: row.concept,
      category: row.category,
      subcategory: row.direction === 'out' ? subValueOf(row) : '',
      category_detail: row.category_detail || '',
      account_mode: row.account_mode,
      employee_name: row.employee_name || '',
      related_store_code: row.related_store_code || '',
      purpose: row.purpose || '',
      arrived_method: row.arrived_method || '',
      loan_id: row.loan_id ? String(row.loan_id) : '',
      fixed_expense_id: row.fixed_expense_id ? String(row.fixed_expense_id) : '',
      apply_fee: row.apply_fee,
      feeOverride: row.fee_override != null ? String(row.fee_override) : null,
      notes: row.notes || '',
      ...Object.fromEntries(METHODS.map(m => [m.key, row[m.key] ? String(Math.round(row[m.key])) : ''])),
    });
    setEditingId(row.id);
    setEditingOriginal(row);
    setFixedContext(null);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Gastos fijos: el último pago del mes (lo abre el lápiz para corregirlo) y la
  // ficha (nombre, referencia, día de pago), que no toca la plata.
  // Con un solo pago, el lápiz lo abre; con varios (sueldo por empleada, cuota
  // por préstamo) cada pago tiene su propio lápiz en la lista de la fila.
  const onlyPayment = (f) => ((f.payments || []).length === 1 ? f.payments[0] : null);
  const PaymentList = ({ f }) => ((f.payments || []).length > 1 ? (
    <ul className="mt-1 space-y-0.5">
      {f.payments.map((p, i, all) => (
        <li key={p.id}>
          <button type="button" onClick={() => openEdit(p)} title={`Corregir: ${p.concept}`}
            className="inline-flex items-center gap-1 text-[11px] text-gray-600 hover:text-blue-700">
            <Pencil className="w-3 h-3 flex-shrink-0" />
            <span className="max-w-[11rem] truncate">{distinctConcept(p, all)}</span>
            <span className="whitespace-nowrap">{fmt(p.total)}</span>
          </button>
        </li>
      ))}
    </ul>
  ) : null);
  const openFixedCard = (f) => setFixedForm({ ...f, subcategory: subValueOf(f), amount: String(Math.round(f.amount || 0)) });

  const closeForm = () => {
    setShowForm(false); setEditingId(null); setEditingOriginal(null); setFixedContext(null); setForm(emptyForm());
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (form.direction === 'out' && !formCategory) throw new Error('Elige la categoría');
      const isLegacy = form.subcategory.startsWith(LEGACY_PREFIX);
      const payload = {
        direction: form.direction,
        date: form.date,
        period: form.period || form.date.slice(0, 7),
        concept: form.concept.trim(),
        category: formCategory,
        subcategory: form.direction === 'out' && !isLegacy ? form.subcategory : null,
        category_detail: form.subcategory === 'otra' ? form.category_detail.trim() : '',
        account_mode: form.account_mode,
        employee_name: EMPLOYEE_CATEGORIES.includes(formCategory) ? form.employee_name : '',
        related_store_code: STORE_CATEGORIES.includes(formCategory) ? form.related_store_code : '',
        purpose: PURPOSES[formCategory] ? form.purpose : '',
        arrived_method: PURPOSES[formCategory] && form.purpose === 'cuenta' ? form.arrived_method : '',
        loan_id: formCategory === 'cuota_credito' && form.loan_id ? Number(form.loan_id) : null,
        fixed_expense_id: form.fixed_expense_id ? Number(form.fixed_expense_id) : null,
        apply_fee: form.apply_fee,
        fee_override: form.feeOverride !== null ? toNum(form.feeOverride) : null,
        notes: form.notes,
        ...Object.fromEntries(METHODS.map(m => [m.key, toNum(form[m.key])])),
      };
      const send = (p) => (editingId ? updateExpense(editingId, p) : createExpense(p));
      try {
        await send(payload);
      } catch (err) {
        // Ya hay un pago de esto en el mes (ej. Alegra dos veces): preguntar antes de guardar
        if (!err.duplicate) throw err;
        if (!window.confirm(`${err.message}\n\nAceptar = guardarlo igual. Cancelar = no guardar.`)) {
          setError('No se guardó: ya había un pago de esto en el mes.');
          return;
        }
        await send({ ...payload, confirm_duplicate: true });
      }
      flash(editingId
        ? 'Movimiento corregido: las cuentas se ajustaron por la diferencia'
        : 'Movimiento registrado');
      closeForm();
      await load();
      onEntriesChanged?.(); // puede haber movido saldos de Resumen
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (row) => {
    if (!window.confirm(`¿Eliminar "${row.concept}"?${row.account_mode === 'cuentas' ? ' Se devuelve el saldo a las cuentas.' : ''}`)) return;
    try {
      await deleteExpense(row.id);
      await load();
      onEntriesChanged?.();
    } catch (err) { setError(err.message); }
  };

  // ── Gastos fijos ──────────────────────────────────────────────────────────
  const saveFixed = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const payload = {
        name: fixedForm.name,
        amount: toNum(fixedForm.amount),
        due_day: Number(fixedForm.due_day) || 30,
        category: groupOf(fixedForm.subcategory) || 'operativo',
        subcategory: fixedForm.subcategory.startsWith(LEGACY_PREFIX) ? null : fixedForm.subcategory,
        default_method: fixedForm.default_method || null,
        active: fixedForm.active !== false,
      };
      if (fixedForm.id) await updateFixedExpense(fixedForm.id, payload);
      else await createFixedExpense(payload);
      setFixedForm(null);
      await load();
    } catch (err) { setError(err.message); }
  };

  const toggleFixedActive = async (f) => {
    try { await updateFixedExpense(f.id, { active: !f.active }); await load(); }
    catch (err) { setError(err.message); }
  };

  const removeFixed = async (f) => {
    if (!window.confirm(`¿Eliminar el gasto fijo "${f.name}"? Los pagos ya registrados se conservan.`)) return;
    try { await deleteFixedExpense(f.id); setFixedForm(null); await load(); }
    catch (err) { setError(err.message); }
  };

  const handleLoadTemplate = async () => {
    try { await loadFixedTemplate(); flash('Gastos fijos del Excel cargados'); await load(); }
    catch (err) { setError(err.message); }
  };

  // ── Derivados para mostrar ────────────────────────────────────────────────
  const byCategory = totals.by_category || {};
  const outCategoryRows = OUT_CATEGORIES.filter(c => byCategory[c.value]);
  const inCategoryRows = IN_CATEGORIES.filter(c => byCategory[c.value]);
  const periodOutTotal = outCategoryRows.reduce((s, c) => s + byCategory[c.value].total + byCategory[c.value].fee, 0);
  const byMethod = totals.by_method || {};
  const fixedById = Object.fromEntries((fixed.items || []).map(f => [f.id, f]));

  return (
    <div className="space-y-5">
      {/* ── Encabezado ─────────────────────────────────────────────────── */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Gastos</h2>
          <p className="text-sm text-gray-500 mt-1">Gastos, préstamos, retiros y otras entradas o salidas de plata (no ventas ni recompras)</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={load} className="flex items-center gap-1.5 px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-600 hover:bg-gray-50">
            <RefreshCw className="w-4 h-4" /> Actualizar
          </button>
          <button onClick={() => openNew('in')} className="flex items-center gap-1.5 px-3 py-2 border border-emerald-300 text-emerald-700 rounded-lg text-sm font-medium hover:bg-emerald-50">
            <ArrowDownCircle className="w-4 h-4" /> Registrar entrada
          </button>
          <button onClick={() => openNew('out')} className="flex items-center gap-2 px-4 py-2 bg-gray-900 text-white rounded-lg text-sm font-medium hover:bg-gray-800">
            <Plus className="w-4 h-4" /> Registrar gasto
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          <AlertCircle className="w-4 h-4 flex-shrink-0" /> {error}
        </div>
      )}
      {success && (
        <div className="flex items-center gap-2 p-3 bg-green-50 border border-green-200 rounded-lg text-sm text-green-700">
          <Check className="w-4 h-4" /> {success}
        </div>
      )}

      {/* ── Formulario ─────────────────────────────────────────────────── */}
      {showForm && (
        <form onSubmit={handleSubmit} className={`bg-white border rounded-xl p-5 sm:p-6 shadow-sm space-y-5 ${form.direction === 'out' ? 'border-indigo-200' : 'border-emerald-300'}`}>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className="font-semibold text-gray-900 text-base">
              {editingId ? 'Corregir movimiento' : form.direction === 'out' ? 'Nuevo gasto / salida de plata' : 'Nueva entrada de plata'}
            </h3>
            {!editingId && (
              <div className="inline-flex rounded-lg border border-gray-200 p-0.5 text-sm">
                {[['out', 'Salida'], ['in', 'Entrada']].map(([d, label]) => (
                  <button type="button" key={d}
                    onClick={() => setForm(f => ({ ...f, direction: d, category: d === 'out' ? 'operativo' : 'ingreso_extra', subcategory: d === 'in' ? '' : f.subcategory, fixed_expense_id: d === 'in' ? '' : f.fixed_expense_id }))}
                    className={`px-3 py-1 rounded-md ${form.direction === d ? 'bg-gray-900 text-white' : 'text-gray-600'}`}>
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Corregir = ajustar el mismo movimiento, nunca anotar otro (pedido del usuario, 2026-12-09) */}
          {editingId && editingOriginal && (() => {
            const before = editingOriginal.total_with_fee || 0;
            const after = formTotal + formFee;
            const diff = after - before;
            const movesBoth = editingOriginal.account_mode === 'cuentas' && form.account_mode === 'cuentas'
              && editingOriginal.direction === form.direction;
            let effect = '';
            if (movesBoth && diff !== 0) {
              const backToAccounts = form.direction === 'out' ? diff < 0 : diff > 0;
              effect = backToAccounts
                ? `Al guardar, ${fmt(Math.abs(diff))} vuelven a las cuentas.`
                : `Al guardar, salen ${fmt(Math.abs(diff))} más de las cuentas.`;
            }
            return (
              <div className="px-4 py-3 rounded-lg bg-blue-50 border border-blue-200 text-sm text-blue-900">
                <p className="font-medium">
                  Estás corrigiendo este movimiento{editingOriginal.period !== ym ? ` (corresponde a ${periodMonth(editingOriginal.period)})` : ''}: no se anota uno nuevo.
                </p>
                <p className="text-xs mt-0.5">
                  Antes {fmt(before)} · ahora {fmt(after)}{(editingOriginal.fee || formFee) ? ' (con 4x1000)' : ''}. {effect || (movesBoth ? 'Las cuentas no cambian.' : 'Las cuentas se ajustan por la diferencia.')}
                </p>
              </div>
            );
          })()}

          {/* Registrar pago de un gasto fijo: si el recibo es del mes anterior (ese pago se anotó
              con un estimado, ej. la luz), se corrige ese pago en vez de anotar otro. */}
          {!editingId && fixedContext?.previous_payment && (() => {
            // Varios pagos a propósito (sueldo por empleada, cuota por préstamo): uno por botón
            const prevs = fixedContext.previous_payments?.length ? fixedContext.previous_payments : [fixedContext.previous_payment];
            const prev = prevs[prevs.length - 1];
            const prevName = periodMonth(prev.period);
            const prevTotal = prevs.reduce((s, p) => s + (p.total || 0), 0);
            return (
              <div className="px-4 py-3 rounded-lg bg-amber-50 border border-amber-300 text-sm text-amber-900 space-y-2">
                <p>
                  {prevs.length === 1 ? (
                    <>En <strong>{prevName}</strong>, «{fixedContext.name}» se anotó por <strong>{fmt(prev.total)}</strong> (fecha {prev.date}).</>
                  ) : (
                    <>En <strong>{prevName}</strong>, «{fixedContext.name}» se anotó en {prevs.length} pagos por <strong>{fmt(prevTotal)}</strong> en total.</>
                  )}{' '}
                  Si el recibo que llegó es el de {prevName} (por ejemplo, porque se anotó un valor estimado), <strong>no anotes otro pago</strong>: corrige ese y las cuentas se ajustan solo por la diferencia.
                </p>
                {prevs.length === 1 ? (
                  <button type="button" onClick={() => openEdit(prev)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-amber-600 text-white rounded-lg hover:bg-amber-700">
                    <Pencil className="w-3.5 h-3.5" /> Corregir el pago de {prevName}
                  </button>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {prevs.map((p, i, all) => (
                      <button type="button" key={p.id} onClick={() => openEdit(p)} title={p.concept}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-amber-600 text-white rounded-lg hover:bg-amber-700">
                        <Pencil className="w-3.5 h-3.5 flex-shrink-0" />
                        <span className="max-w-[14rem] truncate">{distinctConcept(p, all)}</span>
                        <span className="whitespace-nowrap">{fmt(p.total)}</span>
                      </button>
                    ))}
                  </div>
                )}
                <p className="text-xs text-amber-800">Si es el pago de este mes, sigue llenando el formulario.</p>
              </div>
            );
          })()}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-gray-600 mb-1">Concepto *</label>
              <input aria-label="Concepto" type="text" required value={form.concept} placeholder="Ej.: Pago internet, bolsas, préstamo Mónica…"
                onChange={e => set('concept', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Fecha en que salió/entró la plata *</label>
              <input aria-label="Fecha" type="date" required value={form.date} onChange={e => set('date', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Mes al que corresponde</label>
              <input aria-label="Mes al que corresponde" type="month" value={form.period || form.date.slice(0, 7)}
                onChange={e => set('period', e.target.value)} className={inputCls} />
              <p className="text-[11px] text-gray-500 mt-1">Para la ganancia. Ej.: internet de septiembre pagado en octubre.</p>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Categoría *</label>
              {form.direction === 'out' ? (
                <>
                  <select aria-label="Categoría" required value={form.subcategory} onChange={e => set('subcategory', e.target.value)} className={inputCls}>
                    <option value="" disabled>Selecciona…</option>
                    {form.subcategory.startsWith(LEGACY_PREFIX) && (
                      <option value={form.subcategory}>{CATEGORY_BY_VALUE[groupOf(form.subcategory)]?.label || groupOf(form.subcategory)} (anterior)</option>
                    )}
                    {SUBCATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                  {formCategory && (
                    <p className="text-[11px] text-gray-500 mt-1">
                      {formSub?.hint ? `${formSub.hint}. ` : ''}Suma en: {CATEGORY_BY_VALUE[formCategory]?.label}
                      {CATEGORY_BY_VALUE[formCategory]?.hint ? ` (${CATEGORY_BY_VALUE[formCategory].hint})` : ''}
                    </p>
                  )}
                </>
              ) : (
                <>
                  <select aria-label="Categoría" value={form.category} onChange={e => set('category', e.target.value)} className={inputCls}>
                    {IN_CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                  {CATEGORY_BY_VALUE[form.category]?.hint && (
                    <p className="text-[11px] text-gray-500 mt-1">{CATEGORY_BY_VALUE[form.category].hint}</p>
                  )}
                </>
              )}
            </div>

            {form.direction === 'out' && form.subcategory === 'otra' && (
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">¿Qué otra categoría es? *</label>
                <input aria-label="Otra categoría" type="text" required maxLength={120} value={form.category_detail}
                  placeholder="Ej.: Papelería, publicidad…" onChange={e => set('category_detail', e.target.value)} className={inputCls} />
              </div>
            )}

            {EMPLOYEE_CATEGORIES.includes(formCategory) && (
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  Empleada {formCategory === 'prestamo_empleada' ? '*' : '(opcional)'}
                </label>
                {formCategory === 'prestamo_empleada' ? (
                  <EmployeeSelect value={form.employee_name} onChange={e => set('employee_name', e.target.value)} />
                ) : (
                  <select aria-label="Empleada" value={form.employee_name} onChange={e => set('employee_name', e.target.value)} className={inputCls}>
                    <option value="">Sin empleada</option>
                    {/* mismas opciones que Empleadas, sin hacerlo obligatorio */}
                    {getEmployeeNames().map(name => <option key={name} value={name}>{name}</option>)}
                  </select>
                )}
              </div>
            )}

            {STORE_CATEGORIES.includes(formCategory) && (
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  {formCategory === 'prestamo_tienda' ? 'Tienda a la que se le presta *'
                    : formCategory === 'pago_prestamo_tienda' ? 'Tienda a la que se le abona *' : 'Tienda que devuelve *'}
                </label>
                <select aria-label="Otra tienda" required value={form.related_store_code} onChange={e => set('related_store_code', e.target.value)} className={inputCls}>
                  <option value="" disabled>Selecciona…</option>
                  {otherStores.map(s => <option key={s.code} value={s.code}>{s.name}</option>)}
                </select>
              </div>
            )}

            {formCategory === 'cuota_credito' && loans.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">¿A qué préstamo abona?</label>
                <select aria-label="Préstamo" value={form.loan_id} onChange={e => set('loan_id', e.target.value)} className={inputCls}>
                  <option value="">Ninguno</option>
                  {loans.filter(l => l.active).map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
                </select>
                <p className="text-[11px] text-gray-500 mt-1">Baja la deuda en la tarjeta de Resumen (un solo registro).</p>
              </div>
            )}

            {PURPOSES[formCategory] && (
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">¿Para qué fue? *</label>
                <select aria-label="Para qué fue" required={!editingId || !!form.purpose} value={form.purpose} onChange={e => set('purpose', e.target.value)} className={inputCls}>
                  <option value="" disabled>Selecciona…</option>
                  {PURPOSES[formCategory].map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
                </select>
                {form.purpose && <p className="text-[11px] text-gray-500 mt-1">{PURPOSES[formCategory].find(p => p.value === form.purpose)?.hint}</p>}
              </div>
            )}

            {PURPOSES[formCategory] && form.purpose === 'cuenta' && (
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">¿A qué cuenta de la otra tienda llegó? *</label>
                <select aria-label="Cuenta de llegada" required value={form.arrived_method} onChange={e => set('arrived_method', e.target.value)} className={inputCls}>
                  <option value="" disabled>Selecciona…</option>
                  {METHODS.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}
                </select>
              </div>
            )}

            {form.direction === 'out' && (fixed.items || []).length > 0 && (
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Gasto fijo que se paga (opcional)</label>
                <select aria-label="Gasto fijo" value={form.fixed_expense_id} onChange={e => set('fixed_expense_id', e.target.value)} className={inputCls}>
                  <option value="">Ninguno</option>
                  {fixed.items.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
              </div>
            )}
          </div>

          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">¿De dónde {form.direction === 'out' ? 'sale' : 'entra'} la plata?</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {ACCOUNT_MODES.map(m => (
                <label key={m.value} className={`flex items-start gap-2 p-3 rounded-lg border cursor-pointer text-sm ${form.account_mode === m.value ? 'border-indigo-400 bg-indigo-50' : 'border-gray-200'}`}>
                  <input type="radio" name="account_mode" value={m.value} checked={form.account_mode === m.value}
                    disabled={m.value === 'caja' && form.direction === 'in'}
                    onChange={() => set('account_mode', m.value)} className="mt-0.5" />
                  <span>
                    <span className="font-medium text-gray-800">{m.label}</span>
                    <span className="block text-[11px] text-gray-500">{m.hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Valor por medio de pago</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {METHODS.map(m => (
                <div key={m.key}>
                  <label className="block text-xs font-medium text-gray-600 mb-1">{m.label}</label>
                  <LiveMoneyInput value={form[m.key]} onChange={v => set(m.key, v)}
                    className={`${inputCls} ${form.account_mode === 'caja' && m.key !== 'efectivo' ? 'opacity-40' : ''}`} />
                </div>
              ))}
            </div>
            {form.account_mode === 'caja' && <p className="text-[11px] text-gray-500 mt-1">De la caja del día solo puede salir efectivo.</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="px-4 py-3 bg-gray-50 rounded-xl">
              <p className="text-xs text-gray-600 font-medium">Valor</p>
              <p className="text-lg font-bold text-gray-900">{fmt(formTotal)}</p>
            </div>
            {form.direction === 'out' && (
              <div className="px-4 py-3 bg-orange-50 rounded-xl">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-orange-700 font-medium">4x1000 {form.feeOverride === null ? '(automático, sin efectivo)' : '(editado)'}</span>
                  <label className="flex items-center gap-1 text-[11px] text-orange-700">
                    <input type="checkbox" checked={form.apply_fee} onChange={e => set('apply_fee', e.target.checked)} /> cobrar
                  </label>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-lg font-bold text-orange-800">$</span>
                  <LiveMoneyInput value={form.feeOverride !== null ? form.feeOverride : String(formFeeAuto)}
                    onChange={v => set('feeOverride', v)}
                    className="w-full bg-transparent text-lg font-bold text-orange-800 focus:outline-none" />
                </div>
                {form.feeOverride !== null && (
                  <button type="button" onClick={() => set('feeOverride', null)} className="text-[11px] text-orange-700 underline">Volver a automático</button>
                )}
              </div>
            )}
            <div className={`px-4 py-3 rounded-xl border-2 ${form.direction === 'out' ? 'bg-red-50 border-red-200' : 'bg-emerald-50 border-emerald-200'}`}>
              <p className={`text-xs font-medium ${form.direction === 'out' ? 'text-red-700' : 'text-emerald-700'}`}>
                {form.account_mode !== 'cuentas' ? 'No mueve las cuentas' : form.direction === 'out' ? 'Sale de las cuentas' : 'Entra a las cuentas'}
              </p>
              <p className={`text-lg font-bold ${form.direction === 'out' ? 'text-red-800' : 'text-emerald-800'}`}>{fmt(formTotal + formFee)}</p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Notas</label>
            <textarea aria-label="Notas" rows={2} value={form.notes} placeholder="Observaciones…"
              onChange={e => set('notes', e.target.value)} className={`${inputCls} resize-none`} />
          </div>

          <div className="flex gap-3">
            <button type="submit" disabled={saving}
              className="flex items-center gap-2 px-5 py-2.5 bg-gray-900 text-white rounded-lg text-sm font-medium hover:bg-gray-800 disabled:opacity-50">
              <Check className="w-4 h-4" /> {saving ? 'Guardando...' : 'Guardar'}
            </button>
            <button type="button" onClick={closeForm}
              className="flex items-center gap-2 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm hover:bg-gray-100">
              <X className="w-4 h-4" /> Cancelar
            </button>
          </div>
        </form>
      )}

      {/* ── Mes + totales ──────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-gray-200 rounded-xl p-4 flex items-center justify-between shadow-sm">
          <button onClick={prevMonth} aria-label="Mes anterior" className="p-2 rounded-lg hover:bg-gray-100"><ChevronLeft className="w-5 h-5 text-gray-600" /></button>
          <div className="text-center">
            <p className="text-xl font-bold text-gray-900">{MONTHS[month - 1]} {year}</p>
            <p className="text-xs text-gray-500 mt-0.5">{items.length} movimiento{items.length !== 1 ? 's' : ''}</p>
          </div>
          <button onClick={nextMonth} aria-label="Mes siguiente" className="p-2 rounded-lg hover:bg-gray-100"><ChevronRight className="w-5 h-5 text-gray-600" /></button>
        </div>
        <div className="bg-red-50 border border-red-200 rounded-xl p-4">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Salió en el mes</p>
          <p className="text-2xl font-bold text-red-700">{fmt(totals.out_total)}</p>
          <p className="text-xs text-gray-500 mt-0.5">Con fecha de {MONTHS[month - 1].toLowerCase()}, incluye {fmt(totals.fee_total)} de 4x1000</p>
        </div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Entró en el mes (no ventas)</p>
          <p className="text-2xl font-bold text-emerald-700">{fmt(totals.in_total)}</p>
          <p className="text-xs text-gray-500 mt-0.5">Devoluciones de préstamos e ingresos extra</p>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="w-8 h-8 border-2 border-indigo-300 border-t-indigo-600 rounded-full animate-spin" />
        </div>
      ) : (
        <>
          {/* ── Gastos fijos del mes ─────────────────────────────────────── */}
          <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-indigo-500" />
                <span className="text-sm font-semibold text-gray-700">Gastos fijos de {MONTHS[month - 1].toLowerCase()}</span>
                {fixed.summary && (fixed.items || []).length > 0 && (
                  <span className="text-xs text-gray-500">
                    {fixed.summary.pagado} pagados · {fixed.summary.pendiente} pendientes
                    {fixed.summary.vencido > 0 && <span className="text-red-600 font-semibold"> · {fixed.summary.vencido} vencidos</span>}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {fixed.template_available && (
                  <button onClick={handleLoadTemplate} className="px-3 py-1.5 text-xs font-medium border border-indigo-300 text-indigo-700 rounded-lg hover:bg-indigo-50">
                    Cargar los gastos fijos del Excel
                  </button>
                )}
                <button onClick={() => setFixedForm({ name: '', amount: '', due_day: 30, subcategory: 'operativo', default_method: '' })}
                  className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-gray-300 rounded-lg hover:bg-gray-50">
                  <Plus className="w-3.5 h-3.5" /> Gasto fijo
                </button>
              </div>
            </div>

            {fixedForm && (
              <form onSubmit={saveFixed} className="px-4 py-3 bg-gray-50 border-b border-gray-100 grid grid-cols-2 sm:grid-cols-6 gap-3 items-end">
                <p className="col-span-2 sm:col-span-6 text-xs text-gray-600">
                  {fixedForm.id ? 'Ficha del gasto fijo' : 'Nuevo gasto fijo'}: nombre, valor de referencia y día de pago para los próximos meses.
                  No toca la plata ni los pagos ya anotados (para corregir un pago, usa el lápiz).
                </p>
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-gray-600 mb-1">Nombre *</label>
                  <input aria-label="Nombre del gasto fijo" required value={fixedForm.name} onChange={e => setFixedForm(f => ({ ...f, name: e.target.value }))} className={inputCls} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Valor de referencia</label>
                  <LiveMoneyInput value={fixedForm.amount} onChange={v => setFixedForm(f => ({ ...f, amount: v }))} className={inputCls} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Día de pago</label>
                  <input aria-label="Día de pago" type="number" min="1" max="31" value={fixedForm.due_day} onChange={e => setFixedForm(f => ({ ...f, due_day: e.target.value }))} className={inputCls} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Categoría</label>
                  <select aria-label="Categoría del gasto fijo" value={fixedForm.subcategory} onChange={e => setFixedForm(f => ({ ...f, subcategory: e.target.value }))} className={inputCls}>
                    {fixedForm.subcategory.startsWith(LEGACY_PREFIX) && (
                      <option value={fixedForm.subcategory}>{CATEGORY_BY_VALUE[groupOf(fixedForm.subcategory)]?.label} (anterior)</option>
                    )}
                    {SUBCATEGORIES.filter(c => c.value !== 'otra').map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Se paga por</label>
                  <select aria-label="Medio por defecto" value={fixedForm.default_method || ''} onChange={e => setFixedForm(f => ({ ...f, default_method: e.target.value }))} className={inputCls}>
                    <option value="">Efectivo</option>
                    {METHODS.filter(m => m.key !== 'efectivo').map(m => <option key={m.key} value={m.key}>{m.label}</option>)}
                  </select>
                </div>
                <div className="col-span-2 sm:col-span-6 flex gap-2">
                  <button type="submit" className="flex items-center gap-1 px-4 py-2 bg-gray-900 text-white rounded-lg text-sm"><Check className="w-4 h-4" /> Guardar</button>
                  <button type="button" onClick={() => setFixedForm(null)} className="px-4 py-2 border border-gray-300 rounded-lg text-sm">Cancelar</button>
                  {fixedForm.id && (
                    <button type="button" onClick={() => removeFixed(fixedForm)} className="ml-auto px-3 py-2 text-sm text-red-600 hover:bg-red-50 rounded-lg">Eliminar</button>
                  )}
                </div>
              </form>
            )}

            {(fixed.items || []).length === 0 && !fixedForm ? (
              <p className="px-4 py-6 text-sm text-gray-500 text-center">
                Todavía no hay gastos fijos. Agrégalos o carga los del Excel (arriendo, sueldos, internet, cuotas…).
              </p>
            ) : (
              <>
              <ul className="sm:hidden divide-y divide-gray-100">
                {(fixed.items || []).map(f => (
                  <li key={f.id} className={`px-4 py-3 ${!f.active ? 'opacity-60' : ''}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-gray-800 text-sm">{f.name}</p>
                        <p className="text-[11px] text-gray-500">Vence {f.due_date} · Ref. {fmt(f.amount)}</p>
                        {f.paid_amount > 0 && <p className="text-[11px] text-gray-700">Pagado {fmt(f.paid_amount)} el {f.paid_date}</p>}
                        <PaymentList f={f} />
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize flex-shrink-0 ${STATUS_STYLE[f.status]}`}>{f.status}</span>
                    </div>
                    <div className="flex items-center gap-2 mt-2">
                      {f.status !== 'pagado' && f.active && (
                        <button onClick={() => openFromFixed(f)} className="px-3 py-1.5 text-xs font-medium bg-gray-900 text-white rounded-lg">Registrar pago</button>
                      )}
                      {onlyPayment(f) && (
                        <button onClick={() => openEdit(onlyPayment(f))} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-gray-300 rounded-lg">
                          <Pencil className="w-3.5 h-3.5" /> Corregir pago
                        </button>
                      )}
                      <button onClick={() => openFixedCard(f)} title="Nombre, valor de referencia y día de pago (no toca la plata)" className="px-3 py-1.5 text-xs text-gray-600 border border-gray-200 rounded-lg">Ficha</button>
                      <button onClick={() => toggleFixedActive(f)} className="px-2 py-1.5 text-xs text-gray-500">Desactivar</button>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-sm min-w-[720px]">
                  <thead>
                    <tr className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                      <th className="text-left px-4 py-2">Gasto fijo</th>
                      <th className="text-left px-3 py-2">Vence</th>
                      <th className="text-right px-3 py-2">Referencia</th>
                      <th className="text-right px-3 py-2">Pagado</th>
                      <th className="text-left px-3 py-2">Estado</th>
                      <th className="px-3 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {(fixed.items || []).map(f => (
                      <tr key={f.id} className={!f.active ? 'opacity-60' : ''}>
                        <td className="px-4 py-2.5">
                          <span className="font-medium text-gray-800">{f.name}</span>
                          <span className="block text-[11px] text-gray-500">{categoryView(f).label}</span>
                        </td>
                        <td className="px-3 py-2.5 text-gray-600 whitespace-nowrap">{f.due_date}</td>
                        <td className="px-3 py-2.5 text-right text-gray-600 whitespace-nowrap">{fmt(f.amount)}</td>
                        <td className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">{f.paid_amount ? fmt(f.paid_amount) : '—'}</td>
                        <td className="px-3 py-2.5">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${STATUS_STYLE[f.status]}`}>{f.status}</span>
                          {f.paid_date && <span className="block text-[11px] text-gray-500 mt-0.5">{f.paid_date}</span>}
                          <PaymentList f={f} />
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-1 justify-end">
                            {f.status !== 'pagado' && f.active && (
                              <button onClick={() => openFromFixed(f)} className="px-2.5 py-1 text-xs font-medium bg-gray-900 text-white rounded-lg hover:bg-gray-800 whitespace-nowrap">Registrar pago</button>
                            )}
                            {/* El lápiz corrige el pago (no anota otro); la ficha va aparte (2026-12-09) */}
                            {onlyPayment(f) && (
                              <button aria-label={`Corregir el pago de ${f.name}`} title="Corregir este pago: las cuentas se ajustan por la diferencia"
                                onClick={() => openEdit(onlyPayment(f))} className="p-1.5 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg"><Pencil className="w-3.5 h-3.5" /></button>
                            )}
                            <button onClick={() => openFixedCard(f)} title="Nombre, valor de referencia y día de pago (no toca la plata)"
                              className="px-2 py-1 text-[11px] text-gray-600 hover:bg-gray-100 rounded-lg">Ficha</button>
                            <button onClick={() => toggleFixedActive(f)} className="px-2 py-1 text-[11px] text-gray-500 hover:bg-gray-100 rounded-lg">Desactivar</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
            {(fixed.inactive || []).length > 0 && (
              <div className="px-4 py-2 border-t border-gray-100 text-xs">
                <button onClick={() => setShowInactive(v => !v)} className="text-gray-500 underline">
                  {showInactive ? 'Ocultar' : 'Ver'} desactivados ({fixed.inactive.length})
                </button>
                {showInactive && (
                  <ul className="mt-2 space-y-1">
                    {fixed.inactive.map(f => (
                      <li key={f.id} className="flex items-center gap-2">
                        <span className="text-gray-600">{f.name}</span>
                        <button onClick={() => toggleFixedActive(f)} className="text-indigo-600 underline">Activar</button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* ── Movimientos del mes ──────────────────────────────────────── */}
          <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-100 flex items-center gap-2">
              <Receipt className="w-4 h-4 text-indigo-500" />
              <span className="text-sm font-semibold text-gray-700">Movimientos de {MONTHS[month - 1].toLowerCase()}</span>
            </div>
            {items.length > 0 && (
              <div className="px-4 py-3 border-b border-gray-100 bg-gray-50/60 space-y-2">
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                  <div className="col-span-2 relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                    <input aria-label="Buscar en concepto, notas o empleada" type="search" value={filters.text}
                      onChange={e => setFilter('text', e.target.value)} placeholder="Buscar concepto, nota, empleada…"
                      className={`${filterCls} pl-8`} />
                  </div>
                  <select aria-label="Filtrar por medio de pago" value={filters.method} onChange={e => setFilter('method', e.target.value)} className={filterCls}>
                    <option value="">Todos los medios</option>
                    {methodOptions.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}
                  </select>
                  <select aria-label="Filtrar por categoría" value={filters.category} onChange={e => setFilter('category', e.target.value)} className={filterCls}>
                    <option value="">Todas las categorías</option>
                    {categoryOptions.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <select aria-label="Filtrar por de dónde" value={filters.mode} onChange={e => setFilter('mode', e.target.value)} className={filterCls}>
                    <option value="">De dónde: todos</option>
                    {ACCOUNT_MODES.map(m => <option key={m.value} value={m.value}>{MODE_LABEL[m.value]}</option>)}
                  </select>
                  <select aria-label="Filtrar salidas o entradas" value={filters.direction} onChange={e => setFilter('direction', e.target.value)} className={filterCls}>
                    <option value="">Salidas y entradas</option>
                    <option value="out">Solo salidas</option>
                    <option value="in">Solo entradas</option>
                  </select>
                  <div className="col-span-2 sm:col-span-4 lg:col-span-1 flex items-center gap-1">
                    <input aria-label="Desde" type="date" value={filters.from} onChange={e => setFilter('from', e.target.value)} className={filterCls} title="Desde" />
                    <span className="text-gray-400 text-xs">–</span>
                    <input aria-label="Hasta" type="date" value={filters.to} onChange={e => setFilter('to', e.target.value)} className={filterCls} title="Hasta" />
                  </div>
                </div>
                {filtersOn && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-700">
                    <span><b>{filteredItems.length}</b> de {items.length} movimientos</span>
                    {filteredTotals.out > 0 && <span>Salidas <b className="text-red-700">{fmt(filteredTotals.out)}</b></span>}
                    {filteredTotals.in > 0 && <span>Entradas <b className="text-emerald-700">{fmt(filteredTotals.in)}</b></span>}
                    {filters.method && (
                      <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800">
                        Por {METHODS.find(m => m.key === filters.method)?.label}:
                        {filteredTotals.methodOut > 0 && <> salió <b>{fmt(filteredTotals.methodOut)}</b></>}
                        {filteredTotals.methodIn > 0 && <> entró <b>{fmt(filteredTotals.methodIn)}</b></>}
                        {' '}(sin 4x1000)
                      </span>
                    )}
                    <button type="button" onClick={() => setFilters(EMPTY_FILTERS)} className="flex items-center gap-1 text-indigo-700 font-medium hover:underline">
                      <X className="w-3.5 h-3.5" /> Quitar filtros
                    </button>
                  </div>
                )}
              </div>
            )}
            {items.length === 0 ? (
              <p className="px-4 py-10 text-sm text-gray-500 text-center">No hay gastos ni entradas registrados en {MONTHS[month - 1].toLowerCase()}.</p>
            ) : filteredItems.length === 0 ? (
              <p className="px-4 py-10 text-sm text-gray-500 text-center">Ningún movimiento de {MONTHS[month - 1].toLowerCase()} coincide con los filtros.</p>
            ) : (
              <>
              <ul className="sm:hidden divide-y divide-gray-100">
                {filteredItems.map(row => {
                  const cat = categoryView(row);
                  return (
                    <li key={row.id} className="px-4 py-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium text-gray-800 text-sm">{row.concept}</p>
                          <p className="text-[11px] text-gray-500">
                            {row.date} · {MODE_LABEL[row.account_mode]}{row.period !== ym && ` · corresponde a ${row.period}`}
                          </p>
                        </div>
                        <span className={`text-sm font-bold whitespace-nowrap ${row.direction === 'out' ? 'text-red-700' : 'text-emerald-700'}`}>
                          {row.direction === 'out' ? '−' : '+'}{fmt(row.total_with_fee)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                        <span title={cat.groupLabel ? `Suma en: ${cat.groupLabel}` : undefined} className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${cat.badge}`}>{cat.label}</span>
                        <span className="text-[11px] text-gray-600">
                          {METHODS.filter(m => row[m.key]).map(m => `${m.label} ${fmt(row[m.key])}`).join(' · ')}
                          {row.fee ? ` · 4x1000 ${fmt(row.fee)}` : ''}
                        </span>
                      </div>
                      {(row.employee_name || row.related_store_code || row.notes) && (
                        <p className="text-[11px] text-gray-500 mt-1">
                          {[row.employee_name && `Empleada: ${row.employee_name}`, row.related_store_code && `Tienda: ${storeName(row.related_store_code)}`, row.purpose && PURPOSE_LABEL[row.purpose], row.notes].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      {row.linked_from_id ? (
                        <p className="text-[11px] text-indigo-700 mt-2">Se creó solo desde la otra tienda: se edita allá.</p>
                      ) : (
                        <div className="flex gap-2 mt-2">
                          <button onClick={() => openEdit(row)} className="px-3 py-1 text-xs border border-gray-300 rounded-lg">Editar</button>
                          <button onClick={() => handleDelete(row)} className="px-3 py-1 text-xs text-red-600 border border-red-200 rounded-lg">Eliminar</button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-sm min-w-[900px]">
                  <thead>
                    <tr className="bg-gray-800 text-white text-xs uppercase tracking-wide">
                      <th className="text-left px-3 py-2.5">Fecha</th>
                      <th className="text-left px-3 py-2.5">Concepto</th>
                      <th className="text-left px-3 py-2.5">Categoría</th>
                      <th className="text-left px-3 py-2.5">Medios</th>
                      <th className="text-left px-3 py-2.5">De dónde</th>
                      <th className="text-right px-3 py-2.5">4x1000</th>
                      <th className="text-right px-3 py-2.5">Total</th>
                      <th className="px-2 py-2.5" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredItems.map(row => {
                      const cat = categoryView(row);
                      const otherPeriod = row.period !== ym;
                      const otherDate = row.date.slice(0, 7) !== ym;
                      return (
                        <tr key={row.id} className="hover:bg-indigo-50/40 align-top">
                          <td className="px-3 py-2.5 whitespace-nowrap text-gray-700">
                            {row.date}
                            {(otherPeriod || otherDate) && (
                              <span className="block text-[11px] text-amber-700">Corresponde a {row.period}</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <span className="font-medium text-gray-800">{row.concept}</span>
                            {row.employee_name && <span className="block text-[11px] text-gray-500">Empleada: {row.employee_name}</span>}
                            {row.related_store_code && <span className="block text-[11px] text-gray-500">Tienda: {storeName(row.related_store_code)}</span>}
                            {row.fixed_expense_id && <span className="block text-[11px] text-gray-500">Gasto fijo: {fixedById[row.fixed_expense_id]?.name || 'sí'}</span>}
                            {row.notes && <span className="block text-[11px] text-gray-500 italic">{row.notes}</span>}
                          </td>
                          <td className="px-3 py-2.5">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${cat.badge}`}>{cat.label}</span>
                            {cat.groupLabel && <span className="block text-[11px] text-gray-500 mt-0.5">{cat.groupLabel}</span>}
                          </td>
                          <td className="px-3 py-2.5 text-xs text-gray-600">
                            {METHODS.filter(m => row[m.key]).map(m => (
                              <span key={m.key} className="block whitespace-nowrap">{m.label}: {fmt(row[m.key])}</span>
                            ))}
                          </td>
                          <td className="px-3 py-2.5 text-xs text-gray-600 whitespace-nowrap">{MODE_LABEL[row.account_mode]}</td>
                          <td className="px-3 py-2.5 text-right text-orange-700 whitespace-nowrap">
                            {row.fee ? fmt(row.fee) : '—'}{row.fee_override != null && <span title="4x1000 editado a mano" className="ml-1 text-orange-400">✎</span>}
                          </td>
                          <td className={`px-3 py-2.5 text-right font-bold whitespace-nowrap ${row.direction === 'out' ? 'text-red-700' : 'text-emerald-700'}`}>
                            {row.direction === 'out' ? '−' : '+'}{fmt(row.total_with_fee)}
                          </td>
                          <td className="px-2 py-2.5">
                            {row.linked_from_id ? (
                              <span className="text-[11px] text-indigo-700" title="Se creó solo desde la otra tienda: se edita allá">Espejo</span>
                            ) : (
                              <div className="flex items-center gap-1 justify-end">
                                <button aria-label="Editar" onClick={() => openEdit(row)} className="p-1.5 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg"><Pencil className="w-3.5 h-3.5" /></button>
                                <button aria-label="Eliminar" onClick={() => handleDelete(row)} className="p-1.5 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-lg"><Trash2 className="w-3.5 h-3.5" /></button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </div>

          {/* ── Resumen por categoría y por medio ───────────────────────── */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-gray-200 rounded-xl shadow-sm p-4">
              <p className="text-sm font-semibold text-gray-700">Lo que corresponde a {MONTHS[month - 1].toLowerCase()}, por categoría</p>
              <p className="text-[11px] text-gray-500 mb-3">Por "mes al que corresponde" (para la ganancia). Incluye el 4x1000 de cada gasto.</p>
              {outCategoryRows.length === 0 && inCategoryRows.length === 0 ? (
                <p className="text-sm text-gray-500">Sin movimientos.</p>
              ) : (
                <table className="w-full text-sm">
                  <tbody className="divide-y divide-gray-100">
                    {outCategoryRows.map(c => (
                      <tr key={c.value}>
                        <td className="py-1.5"><span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${c.badge}`}>{c.label}</span></td>
                        <td className="py-1.5 text-xs text-gray-500 text-right">{byCategory[c.value].count}</td>
                        <td className="py-1.5 text-right font-semibold text-red-700">{fmt(byCategory[c.value].total + byCategory[c.value].fee)}</td>
                      </tr>
                    ))}
                    {outCategoryRows.length > 0 && (
                      <tr className="font-bold">
                        <td className="py-2">Total salidas</td><td />
                        <td className="py-2 text-right text-red-800">{fmt(periodOutTotal)}</td>
                      </tr>
                    )}
                    {inCategoryRows.map(c => (
                      <tr key={c.value}>
                        <td className="py-1.5"><span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${c.badge}`}>{c.label}</span></td>
                        <td className="py-1.5 text-xs text-gray-500 text-right">{byCategory[c.value].count}</td>
                        <td className="py-1.5 text-right font-semibold text-emerald-700">+{fmt(byCategory[c.value].total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="bg-white border border-gray-200 rounded-xl shadow-sm p-4">
              <p className="text-sm font-semibold text-gray-700">Por medio de pago en {MONTHS[month - 1].toLowerCase()}</p>
              <p className="text-[11px] text-gray-500 mb-3">Solo lo que movió las cuentas de Resumen (por fecha), con 4x1000. Lo de la caja del día no aparece aquí.</p>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-gray-500 uppercase"><th className="text-left py-1">Medio</th><th className="text-right py-1">Salió</th><th className="text-right py-1">Entró</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {METHODS.filter(m => byMethod[m.key]?.out || byMethod[m.key]?.in).map(m => (
                    <tr key={m.key}>
                      <td className="py-1.5 text-gray-700">{m.label}</td>
                      <td className="py-1.5 text-right text-red-700">{byMethod[m.key].out ? fmt(byMethod[m.key].out) : '—'}</td>
                      <td className="py-1.5 text-right text-emerald-700">{byMethod[m.key].in ? fmt(byMethod[m.key].in) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* ── Préstamos entre tiendas ──────────────────────────────────── */}
          {[...(interStore.lent || []), ...(interStore.owed || [])].some(l => l.items.length > 0) && (
            <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-100 flex items-center gap-2">
                <Store className="w-4 h-4 text-indigo-500" />
                <span className="text-sm font-semibold text-gray-700">Préstamos entre tiendas</span>
                <span className="text-xs text-gray-500">(todos los meses)</span>
              </div>
              <div className="divide-y divide-gray-100">
                {[...(interStore.lent || []).map(l => ({ ...l, kind: 'lent' })), ...(interStore.owed || []).map(l => ({ ...l, kind: 'owed' }))]
                  .filter(l => l.items.length > 0)
                  .map(l => {
                    const key = `${l.lender}-${l.borrower}`;
                    return (
                      <div key={key} className="px-4 py-3">
                        <button onClick={() => setOpenLoan(o => (o === key ? null : key))} className="w-full flex items-center justify-between gap-3 text-left flex-wrap">
                          <span className="text-sm text-gray-800">
                            {l.kind === 'lent' ? <>Le prestamos a <b>{l.borrower_name}</b></> : <>Le debemos a <b>{l.lender_name}</b></>}
                          </span>
                          <span className="flex items-center gap-4 text-sm">
                            <span className="text-gray-500">Prestado {fmt(l.lent)}</span>
                            <span className="text-gray-500">Devuelto {fmt(l.returned)}</span>
                            <span className={`font-bold ${l.kind === 'lent' ? 'text-indigo-700' : 'text-red-700'}`}>Saldo {fmt(l.balance)}</span>
                            <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${openLoan === key ? 'rotate-180' : ''}`} />
                          </span>
                        </button>
                        {openLoan === key && (
                          <table className="w-full text-xs mt-3">
                            <tbody className="divide-y divide-gray-100">
                              {l.items.map(it => (
                                <tr key={it.id}>
                                  <td className="py-1.5 text-gray-600 whitespace-nowrap">{it.date}</td>
                                  <td className="py-1.5 text-gray-800">{it.concept}{it.notes && <span className="text-gray-500 italic"> · {it.notes}</span>}</td>
                                  <td className={`py-1.5 text-right font-semibold whitespace-nowrap ${it.category === 'prestamo_tienda' ? 'text-red-700' : 'text-emerald-700'}`}>
                                    {it.category === 'prestamo_tienda' ? 'Préstamo ' : 'Devolución '}{fmt(it.total)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          <p className="text-[11px] text-gray-500 flex items-start gap-1.5">
            <ArrowUpCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
            "De la caja del día": el cierre de caja ya abona a EFECTIVO lo que queda después de sacar los gastos y préstamos del día, así que esos se anotan aquí solo para la ganancia y para Empleadas, sin volver a restarlos.
          </p>
        </>
      )}
    </div>
  );
};

export default CuentasGastos;
