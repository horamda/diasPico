from contextlib import contextmanager
from datetime import date
from decimal import Decimal

from flask import Flask

from app.routes.rechazos import bp
from app.services import rechazos_metricas as met, rechazos_svc as rec, pico_svc


def raw():
    return {
        'rec_base_pedidos': 10, 'rec_completos_pedidos': 3,
        'rec_parciales_pedidos': 4, 'rec_combinados_pedidos': 6,
        'rec_base_hl': Decimal('100.054'), 'rec_completos_hl': Decimal('0.491'),
        'rec_parciales_hl': Decimal('0.200'), 'rec_combinados_hl': Decimal('0.691'),
        'rec_base_importe': 1000, 'rec_completos_importe': 30,
        'rec_parciales_importe': 40, 'rec_combinados_importe': 70,
    }


def test_overlap_is_not_counted_twice_and_rates_use_unrounded_source():
    d = met.desglose(raw())
    assert d['clientes_en_ambos'] == 1
    assert d['completos']['pedidos'] == 3
    assert d['parciales']['pedidos'] == 4
    assert d['combinados']['pedidos'] == 6
    assert d['combinados']['pct_pedidos'] == 60
    assert d['completos']['pct_hl'] == 0.49
    assert d['combinados']['pct_importe'] == 7
    assert d['completos']['pct_bultos'] is None


def test_disjoint_period_totals_use_weighted_rate():
    a = raw()
    b = raw()
    b['rec_base_pedidos'] = 90
    combined = met.sumar_desgloses([a, b])
    assert combined['completos']['pedidos'] == 6
    assert combined['completos']['pct_pedidos'] == 6
    assert combined['clientes_en_ambos'] == 2


def test_missing_breakdown_is_not_fabricated_and_rankings_have_no_sales_rates():
    assert met.desglose({}) is None
    ranked = met.solo_rechazados(raw())
    assert 'base' not in ranked
    assert 'pct_hl' not in ranked['completos']
    assert ranked['completos']['hl'] == 0.491


def test_rmcyo_uses_its_own_base():
    r = raw()
    r.update({'rmcyo_base_pedidos': 2, 'rmcyo_completos_pedidos': 1,
              'rmcyo_parciales_pedidos': 1, 'rmcyo_combinados_pedidos': 1})
    d = met.desglose(r)
    assert d['rmcyo']['completos']['pct_pedidos'] == 50
    assert d['rmcyo']['clientes_en_ambos'] == 1


def test_route_passes_period_branch_and_customer(monkeypatch):
    def fake(desde, hasta, sucursal, cliente):
        assert (desde, hasta, sucursal, cliente) == (date(2026, 11, 1), date(2026, 11, 30), '1', '23')
        return {'rechazos_desglose': met.desglose(raw())}
    monkeypatch.setattr(rec, 'get_desglose', fake)
    app = Flask(__name__)
    app.register_blueprint(bp)
    r = app.test_client().get('/api/rechazos/desglose?desde=2026-11-01&hasta=2026-11-30&sucursal=1&cliente=23')
    assert r.status_code == 200
    assert r.json['rechazos_desglose']['clientes_en_ambos'] == 1
    assert app.test_client().get('/api/rechazos/desglose?desde=invalid').status_code == 400


def test_monthly_kpis_expose_breakdown_without_changing_combined_metrics(monkeypatch):
    row = raw() | {'p_tot': 10, 'p_rec': 6, 'hl_tot': 100.054, 'hl_rec': 0.691}
    class Cursor:
        def execute(self, sql, params):
            assert 'rec_completos_pedidos' in sql
            assert 'rec_parciales_pedidos' in sql
        def fetchone(self):
            return row
    @contextmanager
    def cursor():
        yield Cursor()
    from app.services import kpi_objetivos_svc
    monkeypatch.setattr(pico_svc, 'pg_cursor', cursor)
    monkeypatch.setattr(pico_svc, 'ensure_ventas_detalle_table', lambda: None)
    monkeypatch.setattr(kpi_objetivos_svc, 'evaluar', lambda *args: {})
    d = pico_svc.get_kpis('1', '2026-11')
    assert d['rechazo_pedidos'] == 6
    assert d['rechazos_desglose']['completos']['pedidos'] == 3
